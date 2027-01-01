// GET /api/cron/expire-tenancies
// Runs once a day (scheduled in vercel.json). Protected with CRON_SECRET.
// Uses batch notification de-duplication (1 query per notification type instead
// of N+1 per row) and attributes automated deletions to actorId: null (System).
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { NotificationType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import {
  sendRentDueSoonEmail,
  sendRentOverdueEmail,
  sendStampDutyDeadlineEmail,
  sendTenancyEndingSoonEmail,
} from '@/lib/email';
import { syncRoomAvailability } from '@/lib/roomAvailability';
import {
  deleteUnstartedTenancy,
  TenancyCancellationBlockedError,
  TenancyNotFoundError,
} from '@/lib/tenancyCancellation';
import {
  INVITATION_EXPIRY_DAYS,
  PENDING_TENANCY_EXPIRY_DAYS,
} from '@/lib/tenancyLifecycle';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { addCalendarDaysIso, malaysiaTodayIso, utcDateOnly } from '@/lib/malaysiaTime';
import { processPendingAnchorsForCron } from '@/lib/blockchainAnchors';
import {
  formatRentMonthLabel,
  getRentOverdueDays,
  shouldSendOverdueReminder,
} from '@/lib/rentReminders';
import { getStampingDeadlineInfo } from '@/lib/stampDuty';

export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

function safeBearerEquals(header: string | null, secret: string): boolean {
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  const a = crypto.createHash('sha256').update(header).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

const notifKey = (userId: string, title: string, link: string) =>
  `${userId}|${title}|${link}`;

/**
 * Fetches existing notifications for a batch of users & type in a single query
 * and returns a Set of `userId|title|link` keys for O(1) de-duplication.
 */
async function loadExistingNotifKeys(
  userIds: string[],
  type: NotificationType,
  titles?: string[],
): Promise<Set<string>> {
  const uniqueIds = Array.from(new Set(userIds));
  if (uniqueIds.length === 0) return new Set();
  const rows = await prisma.notification.findMany({
    where: {
      userId: { in: uniqueIds },
      type,
      ...(titles && titles.length > 0 ? { title: { in: titles } } : {}),
    },
    select: { userId: true, title: true, link: true },
  });
  return new Set(rows.map((r) => notifKey(r.userId, r.title, r.link ?? '')));
}

const tenancyEndingSelect = {
  id: true,
  tenantId: true,
  room: {
    select: {
      property: {
        select: {
          address: true,
          landlord: { select: { id: true, name: true, email: true } },
        },
      },
    },
  },
  tenant: { select: { name: true, email: true } },
} as const;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }
  if (!safeBearerEquals(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }

  const now = new Date();
  const todayMyt = malaysiaTodayIso(now);
  const expireCutoff = new Date(`${todayMyt}T00:00:00.000Z`);

  // 1. Expire ACTIVE tenancies whose final calendar day has passed in Malaysia time.
  const toExpire = await prisma.tenancy.findMany({
    where: { status: 'ACTIVE', endDate: { lt: expireCutoff } },
    select: { id: true, roomId: true },
  });

  const expiredByRoom = new Map<string, string[]>();
  for (const t of toExpire) {
    const list = expiredByRoom.get(t.roomId) ?? [];
    list.push(t.id);
    expiredByRoom.set(t.roomId, list);
  }

  let expiredCount = 0;
  for (const [roomId, ids] of expiredByRoom.entries()) {
    try {
      const count = await prisma.$transaction(async (tx) => {
        const res = await tx.tenancy.updateMany({
          where: { id: { in: ids }, status: 'ACTIVE' },
          data: { status: 'EXPIRED' },
        });
        await syncRoomAvailability(tx, roomId);
        return res.count;
      });
      expiredCount += count;
    } catch (error) {
      console.error(`[cron] Could not expire tenancies for room ${roomId}:`, error);
    }
  }

  // 2. Clear unanswered INVITED tenancies (>30d) and abandoned unstarted PENDING tenancies (>60d).
  //    Recorded under actorId: null (System) since AuditLog.actorId is nullable.
  const [staleInvitations, stalePending] = await Promise.all([
    prisma.tenancy.findMany({
      where: {
        status: 'INVITED',
        createdAt: { lt: new Date(now.getTime() - INVITATION_EXPIRY_DAYS * DAY_MS) },
      },
      select: {
        id: true,
        tenantId: true,
        room: { select: { label: true, property: { select: { landlordId: true, address: true } } } },
      },
    }),
    prisma.tenancy.findMany({
      where: {
        status: 'PENDING',
        depositStatus: { in: ['PENDING', 'REJECTED'] },
        updatedAt: { lt: new Date(now.getTime() - PENDING_TENANCY_EXPIRY_DAYS * DAY_MS) },
        OR: [
          { agreement: null },
          { agreement: { status: { in: ['DRAFT', 'FINALIZED', 'NEGOTIATING'] } } },
        ],
      },
      select: {
        id: true,
        tenantId: true,
        room: { select: { label: true, property: { select: { landlordId: true, address: true } } } },
      },
    }),
  ]);

  let expiredInvitations = 0;
  let expiredPending = 0;
  const expiryNotifTasks: Promise<unknown>[] = [];

  for (const invitation of staleInvitations) {
    const { landlordId, address } = invitation.room.property;
    try {
      await deleteUnstartedTenancy({
        tenancyId: invitation.id,
        actorId: null,
        action: 'TENANCY_INVITATION_EXPIRED',
        reason: `Automatically removed: no response within ${INVITATION_EXPIRY_DAYS} days`,
      });
      expiredInvitations += 1;
      expiryNotifTasks.push(
        createNotification(
          landlordId,
          'INVITATION_RESPONDED',
          'Invitation expired',
          `Your invitation for ${invitation.room.label} at ${address} received no response within ${INVITATION_EXPIRY_DAYS} days and was removed. The room is available again.`,
          '/dashboard/landlord/tenancies',
        ),
        createNotification(
          invitation.tenantId,
          'INVITATION_RESPONDED',
          'Invitation expired',
          `The tenancy invitation for ${address} expired because it was not answered within ${INVITATION_EXPIRY_DAYS} days.`,
          '/dashboard/tenant',
        ),
      );
    } catch (error) {
      if (
        error instanceof TenancyNotFoundError ||
        error instanceof TenancyCancellationBlockedError
      ) {
        continue;
      }
      console.error(`[cron] Could not expire invitation ${invitation.id}:`, error);
    }
  }

  for (const tenancy of stalePending) {
    const { landlordId, address } = tenancy.room.property;
    try {
      await deleteUnstartedTenancy({
        tenancyId: tenancy.id,
        actorId: null,
        action: 'TENANCY_PENDING_EXPIRED',
        reason: `Automatically removed: unstarted pending tenancy inactive for ${PENDING_TENANCY_EXPIRY_DAYS} days`,
      });
      expiredPending += 1;
      expiryNotifTasks.push(
        createNotification(
          landlordId,
          'INVITATION_RESPONDED',
          'Pending tenancy expired',
          `The unstarted tenancy for ${tenancy.room.label} at ${address} was inactive for ${PENDING_TENANCY_EXPIRY_DAYS} days (no deposit or signature) and was cleared. The room is available again.`,
          '/dashboard/landlord/tenancies',
        ),
        createNotification(
          tenancy.tenantId,
          'INVITATION_RESPONDED',
          'Pending tenancy expired',
          `The unstarted tenancy for ${address} expired after ${PENDING_TENANCY_EXPIRY_DAYS} days of inactivity.`,
          '/dashboard/tenant',
        ),
      );
    } catch (error) {
      if (
        error instanceof TenancyNotFoundError ||
        error instanceof TenancyCancellationBlockedError
      ) {
        continue;
      }
      console.error(`[cron] Could not expire pending tenancy ${tenancy.id}:`, error);
    }
  }

  if (expiryNotifTasks.length > 0) {
    const expiryResults = await Promise.allSettled(expiryNotifTasks);
    for (const r of expiryResults) {
      if (r.status === 'rejected') {
        console.error('[cron] Expiry notification failed:', r.reason);
      }
    }
  }

  // 3. Ending-soon reminders (30 and 7 days out) with batched de-duplication.
  const baseUrl = (process.env.NEXTAUTH_URL ?? '').replace(/\/+$/, '');
  const notifyPromises: Promise<unknown>[] = [];
  const notifiedCounts: Record<number, number> = {};

  for (const daysLeft of [30, 7]) {
    const targetIso = addCalendarDaysIso(todayMyt, daysLeft);
    const windowStart = new Date(`${targetIso}T00:00:00.000Z`);
    const windowEnd = new Date(`${addCalendarDaysIso(targetIso, 1)}T00:00:00.000Z`);

    const ending = await prisma.tenancy.findMany({
      where: {
        status: 'ACTIVE',
        endDate: { gte: windowStart, lt: windowEnd },
        renewalBy: { none: { status: { in: ['INVITED', 'PENDING', 'ACTIVE'] } } },
      },
      select: tenancyEndingSelect,
    });

    const landlordTitle = `Tenancy ending in ${daysLeft} days`;
    const tenantTitle = `Your tenancy ends in ${daysLeft} days`;
    const landlordMessage =
      daysLeft === 30
        ? 'A tenancy you manage is ending in 30 days. Consider offering a renewal.'
        : 'A tenancy you manage is ending in 7 days. Please prepare for move-out.';
    const tenantMessage =
      daysLeft === 30
        ? 'Your tenancy is ending in 30 days. Contact your landlord about renewal.'
        : 'Your tenancy is ending in 7 days. Please prepare for move-out.';

    const existingKeys = await loadExistingNotifKeys(
      ending.flatMap((t) => [t.room.property.landlord.id, t.tenantId]),
      'TENANCY_ENDING_SOON',
      [landlordTitle, tenantTitle],
    );

    let sentForWindow = 0;
    for (const t of ending) {
      const { address, landlord } = t.room.property;
      const landlordLink = `/dashboard/landlord/tenancies/${t.id}`;
      const tenantLink = tenantTenancyHref(t.id);
      const landlordEmailLink =
        daysLeft === 30
          ? `${baseUrl}/dashboard/landlord/tenancies/${t.id}/renew`
          : `${baseUrl}${landlordLink}`;

      let notifiedAny = false;
      if (!existingKeys.has(notifKey(landlord.id, landlordTitle, landlordLink))) {
        notifiedAny = true;
        notifyPromises.push(
          createNotification(landlord.id, 'TENANCY_ENDING_SOON', landlordTitle, landlordMessage, landlordLink),
          sendTenancyEndingSoonEmail(landlord.email, landlord.name, address, daysLeft, landlordEmailLink),
        );
      }
      if (!existingKeys.has(notifKey(t.tenantId, tenantTitle, tenantLink))) {
        notifiedAny = true;
        notifyPromises.push(
          createNotification(t.tenantId, 'TENANCY_ENDING_SOON', tenantTitle, tenantMessage, tenantLink),
          sendTenancyEndingSoonEmail(t.tenant.email, t.tenant.name, address, daysLeft, `${baseUrl}${tenantLink}`),
        );
      }
      if (notifiedAny) sentForWindow += 1;
    }

    notifiedCounts[daysLeft] = sentForWindow;
  }

  // 4. Retry pending/failed blockchain anchors and sync receipts.
  let anchorsRetried = 0;
  let anchorsConfirmed = 0;
  try {
    const anchorSummary = await processPendingAnchorsForCron();
    anchorsRetried = anchorSummary.anchorsRetried;
    anchorsConfirmed = anchorSummary.anchorsConfirmed;
  } catch (error) {
    console.error('[cron] Blockchain anchor catch-up failed:', error);
  }

  // 5. Rent due in 3 days reminder (batched de-duplication).
  let rentDueSoonNotified = 0;
  const dueSoonTasks: Promise<unknown>[] = [];
  try {
    const dueSoonIso = addCalendarDaysIso(todayMyt, 3);
    const dueSoonStart = new Date(`${dueSoonIso}T00:00:00.000Z`);
    const dueSoonEnd = new Date(`${addCalendarDaysIso(dueSoonIso, 1)}T00:00:00.000Z`);

    const upcomingPayments = await prisma.rentPayment.findMany({
      where: {
        status: 'PENDING',
        dueDate: { gte: dueSoonStart, lt: dueSoonEnd },
        tenancy: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        amount: true,
        dueDate: true,
        tenancy: {
          select: {
            tenantId: true,
            tenant: { select: { name: true, email: true } },
            room: { select: { property: { select: { address: true } } } },
          },
        },
      },
    });

    const dueSoonEntries = upcomingPayments.map((payment) => {
      const monthLabel = formatRentMonthLabel(payment.dueDate);
      return {
        payment,
        monthLabel,
        title: `Rent due in 3 days (${monthLabel})`,
        link: '/dashboard/tenant/payments',
      };
    });

    const existingDueSoon = await loadExistingNotifKeys(
      dueSoonEntries.map((e) => e.payment.tenancy.tenantId),
      'RENT_DUE_SOON',
      Array.from(new Set(dueSoonEntries.map((e) => e.title))),
    );

    for (const { payment, monthLabel, title, link } of dueSoonEntries) {
      if (existingDueSoon.has(notifKey(payment.tenancy.tenantId, title, link))) continue;
      const amountStr = Number(payment.amount).toFixed(2);
      const address = payment.tenancy.room.property.address;
      const dueDateIso = utcDateOnly(payment.dueDate);
      rentDueSoonNotified += 1;

      dueSoonTasks.push(
        createNotification(
          payment.tenancy.tenantId,
          'RENT_DUE_SOON',
          title,
          `Your rent of RM ${amountStr} for ${address} is due on ${dueDateIso}. Upload your transfer slip once paid.`,
          link,
        ),
        sendRentDueSoonEmail(
          payment.tenancy.tenant.email,
          payment.tenancy.tenant.name,
          address,
          monthLabel,
          amountStr,
          dueDateIso,
        ),
      );
    }
  } catch (error) {
    console.error('[cron] Rent due-soon reminder failed:', error);
  }

  // 6. Overdue rent reminders on day 1, 7, and 14 after grace period (batched de-duplication).
  let rentOverdueNotified = 0;
  const overdueTasks: Promise<unknown>[] = [];
  try {
    const overdueCandidates = await prisma.rentPayment.findMany({
      where: {
        status: 'PENDING',
        dueDate: { lt: expireCutoff },
        tenancy: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        amount: true,
        dueDate: true,
        tenancy: {
          select: {
            tenantId: true,
            agreementPreferences: { select: { gracePeriodDays: true } },
            tenant: { select: { name: true, email: true } },
            room: {
              select: {
                property: {
                  select: {
                    address: true,
                    landlord: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const eligibleOverdue = overdueCandidates.flatMap((payment) => {
      const graceDays = payment.tenancy.agreementPreferences?.gracePeriodDays ?? 0;
      const overdueDays = getRentOverdueDays(payment.dueDate, graceDays, now);
      if (!shouldSendOverdueReminder(overdueDays)) return [];
      const monthLabel = formatRentMonthLabel(payment.dueDate);
      return [
        {
          payment,
          overdueDays,
          monthLabel,
          tenantTitle: `Rent overdue by ${overdueDays} day(s) (${monthLabel})`,
          landlordTitle: `Tenant rent overdue by ${overdueDays} day(s) (${monthLabel})`,
        },
      ];
    });

    const existingOverdue = await loadExistingNotifKeys(
      eligibleOverdue.flatMap((e) => [
        e.payment.tenancy.tenantId,
        e.payment.tenancy.room.property.landlord.id,
      ]),
      'RENT_OVERDUE',
      Array.from(new Set(eligibleOverdue.flatMap((e) => [e.tenantTitle, e.landlordTitle]))),
    );

    for (const { payment, overdueDays, monthLabel, tenantTitle, landlordTitle } of eligibleOverdue) {
      const amountStr = Number(payment.amount).toFixed(2);
      const address = payment.tenancy.room.property.address;
      const landlord = payment.tenancy.room.property.landlord;
      const tenantLink = '/dashboard/tenant/payments';
      const landlordLink = '/dashboard/landlord/payments';

      let sentAny = false;
      if (!existingOverdue.has(notifKey(payment.tenancy.tenantId, tenantTitle, tenantLink))) {
        sentAny = true;
        overdueTasks.push(
          createNotification(
            payment.tenancy.tenantId,
            'RENT_OVERDUE',
            tenantTitle,
            `Your rent of RM ${amountStr} for ${address} is ${overdueDays} day(s) overdue. Please upload your payment proof soon.`,
            tenantLink,
          ),
          sendRentOverdueEmail(
            payment.tenancy.tenant.email,
            payment.tenancy.tenant.name,
            address,
            monthLabel,
            amountStr,
            overdueDays,
            'TENANT',
          ),
        );
      }
      if (!existingOverdue.has(notifKey(landlord.id, landlordTitle, landlordLink))) {
        sentAny = true;
        overdueTasks.push(
          createNotification(
            landlord.id,
            'RENT_OVERDUE',
            landlordTitle,
            `Rent of RM ${amountStr} for ${address} (${payment.tenancy.tenant.name}) is ${overdueDays} day(s) overdue.`,
            landlordLink,
          ),
          sendRentOverdueEmail(
            landlord.email,
            landlord.name,
            address,
            monthLabel,
            amountStr,
            overdueDays,
            'LANDLORD',
          ),
        );
      }
      if (sentAny) rentOverdueNotified += 1;
    }
  } catch (error) {
    console.error('[cron] Rent overdue reminder failed:', error);
  }

  // 7. LHDN 30-day stamping deadline reminders (7d left & 1d overdue, batched de-dup).
  let stampDeadlineNotified = 0;
  const stampTasks: Promise<unknown>[] = [];
  try {
    const unstamped = await prisma.agreement.findMany({
      where: {
        status: 'SIGNED',
        signedAt: { not: null },
        stampedAt: null,
        tenancy: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        tenancyId: true,
        signedAt: true,
        tenancy: {
          select: {
            tenantId: true,
            tenant: { select: { name: true, email: true } },
            room: {
              select: {
                property: {
                  select: {
                    address: true,
                    landlord: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const eligibleStamp = unstamped.flatMap((ag) => {
      if (!ag.signedAt) return [];
      const deadlineInfo = getStampingDeadlineInfo(ag.signedAt, now);
      if (deadlineInfo.daysRemaining !== 7 && deadlineInfo.daysRemaining !== -1) return [];
      const title =
        deadlineInfo.daysRemaining < 0
          ? 'LHDN stamp duty deadline passed'
          : 'LHDN stamp duty due in 7 days';
      return [{ ag, deadlineInfo, title }];
    });

    const existingStamp = await loadExistingNotifKeys(
      eligibleStamp.flatMap((e) => [
        e.ag.tenancy.room.property.landlord.id,
        e.ag.tenancy.tenantId,
      ]),
      'STAMP_DUTY_DEADLINE',
      Array.from(new Set(eligibleStamp.map((e) => e.title))),
    );

    for (const { ag, deadlineInfo, title } of eligibleStamp) {
      const address = ag.tenancy.room.property.address;
      const landlord = ag.tenancy.room.property.landlord;
      const landlordLink = `/dashboard/landlord/tenancies/${ag.tenancyId}`;
      const tenantLink = tenantTenancyHref(ag.tenancyId);
      const body =
        deadlineInfo.daysRemaining < 0
          ? `The 30-day stamping deadline (${deadlineInfo.deadlineIso}) for ${address} has passed. Upload your e-Duti Setem certificate promptly.`
          : `Stamping for ${address} is due on ${deadlineInfo.deadlineIso} via LHDN MyTax (e-Duti Setem).`;

      let sentAny = false;
      if (!existingStamp.has(notifKey(landlord.id, title, landlordLink))) {
        sentAny = true;
        stampTasks.push(
          createNotification(landlord.id, 'STAMP_DUTY_DEADLINE', title, body, landlordLink),
          sendStampDutyDeadlineEmail(landlord.email, landlord.name, address, deadlineInfo.deadlineIso, deadlineInfo.daysRemaining, landlordLink),
        );
      }
      if (!existingStamp.has(notifKey(ag.tenancy.tenantId, title, tenantLink))) {
        sentAny = true;
        stampTasks.push(
          createNotification(ag.tenancy.tenantId, 'STAMP_DUTY_DEADLINE', title, body, tenantLink),
          sendStampDutyDeadlineEmail(ag.tenancy.tenant.email, ag.tenancy.tenant.name, address, deadlineInfo.deadlineIso, deadlineInfo.daysRemaining, tenantLink),
        );
      }
      if (sentAny) stampDeadlineNotified += 1;
    }
  } catch (error) {
    console.error('[cron] Stamp duty deadline reminder failed:', error);
  }

  const allResults = await Promise.allSettled([
    ...notifyPromises,
    ...dueSoonTasks,
    ...overdueTasks,
    ...stampTasks,
  ]);
  for (const r of allResults) {
    if (r.status === 'rejected') {
      console.error('[cron] Notification/email task failed:', r.reason);
    }
  }

  return NextResponse.json({
    expired: expiredCount,
    expiredInvitations,
    expiredPending,
    notified30Days: notifiedCounts[30] ?? 0,
    notified7Days: notifiedCounts[7] ?? 0,
    anchorsRetried,
    anchorsConfirmed,
    rentDueSoonNotified,
    rentOverdueNotified,
    stampDeadlineNotified,
  });
}
