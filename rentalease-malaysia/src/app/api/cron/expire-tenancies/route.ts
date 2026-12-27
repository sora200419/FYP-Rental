// GET /api/cron/expire-tenancies
// Runs once a day (scheduled in vercel.json). It:
//   1. moves ACTIVE tenancies whose endDate has passed to EXPIRED and frees
//      their rooms, and
//   2. clears invitations with no response after INVITATION_EXPIRY_DAYS, and
//   3. sends TENANCY_ENDING_SOON notifications and emails 30 and 7 days before
//      the end date.
//
// Protected with CRON_SECRET. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
// automatically when the CRON_SECRET environment variable is set.
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { sendTenancyEndingSoonEmail } from '@/lib/email';
import { syncRoomAvailability } from '@/lib/roomAvailability';
import {
  deleteUnstartedTenancy,
  TenancyCancellationBlockedError,
  TenancyNotFoundError,
} from '@/lib/tenancyCancellation';
import { INVITATION_EXPIRY_DAYS } from '@/lib/tenancyLifecycle';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { addCalendarDaysIso, malaysiaTodayIso } from '@/lib/malaysiaTime';
import { processPendingAnchorsForCron } from '@/lib/blockchainAnchors';

export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

function safeBearerEquals(header: string | null, secret: string): boolean {
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  const a = crypto.createHash('sha256').update(header).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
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
  const authHeader = request.headers.get('authorization');
  if (!safeBearerEquals(authHeader, secret)) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }

  const now = new Date();
  const todayMyt = malaysiaTodayIso(now);
  const expireCutoff = new Date(`${todayMyt}T00:00:00.000Z`);

  // 1. Expire tenancies whose endDate calendar day has passed in Malaysia time,
  //    then recompute availability per room in separate small transactions.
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

  // 2. Invitations nobody answered. Recorded in the audit log under the
  //    landlord (AuditLog needs a user), with the reason saying it was automatic.
  const staleInvitations = await prisma.tenancy.findMany({
    where: {
      status: 'INVITED',
      createdAt: { lt: new Date(now.getTime() - INVITATION_EXPIRY_DAYS * DAY_MS) },
    },
    select: {
      id: true,
      tenantId: true,
      room: { select: { label: true, property: { select: { landlordId: true, address: true } } } },
    },
  });
  let expiredInvitations = 0;
  for (const invitation of staleInvitations) {
    const { landlordId, address } = invitation.room.property;
    try {
      await deleteUnstartedTenancy({
        tenancyId: invitation.id,
        actorId: landlordId,
        action: 'TENANCY_INVITATION_EXPIRED',
        reason: `Automatically removed: no response within ${INVITATION_EXPIRY_DAYS} days`,
      });
      expiredInvitations += 1;
      const results = await Promise.allSettled([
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
      ]);
      for (const r of results) {
        if (r.status === 'rejected') {
          console.error('[cron] Invitation-expired notification failed:', r.reason);
        }
      }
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

  // 3. Ending-soon reminders aligned to Malaysia calendar days.
  //    Skip tenancies that already have an open renewal, and de-duplicate against
  //    retries or dashboard triggers using matching (userId, type, link, title).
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

    let sentForWindow = 0;

    for (const t of ending) {
      const { address, landlord } = t.room.property;
      // Same in-app links as lib/endingSoonNotifications.ts, which de-duplicates
      // by link — a different link here would produce duplicate notifications.
      const landlordLink = `/dashboard/landlord/tenancies/${t.id}`;
      const tenantLink = tenantTenancyHref(t.id);
      const landlordEmailLink =
        daysLeft === 30
          ? `${baseUrl}/dashboard/landlord/tenancies/${t.id}/renew`
          : `${baseUrl}${landlordLink}`;

      const [existingLandlord, existingTenant] = await Promise.all([
        prisma.notification.findFirst({
          where: {
            userId: landlord.id,
            type: 'TENANCY_ENDING_SOON',
            link: landlordLink,
            title: landlordTitle,
          },
          select: { id: true },
        }),
        prisma.notification.findFirst({
          where: {
            userId: t.tenantId,
            type: 'TENANCY_ENDING_SOON',
            link: tenantLink,
            title: tenantTitle,
          },
          select: { id: true },
        }),
      ]);

      let notifiedAny = false;
      if (!existingLandlord) {
        notifiedAny = true;
        notifyPromises.push(
          createNotification(
            landlord.id,
            'TENANCY_ENDING_SOON',
            landlordTitle,
            landlordMessage,
            landlordLink,
          ),
          sendTenancyEndingSoonEmail(
            landlord.email,
            landlord.name,
            address,
            daysLeft,
            landlordEmailLink,
          ),
        );
      }
      if (!existingTenant) {
        notifiedAny = true;
        notifyPromises.push(
          createNotification(
            t.tenantId,
            'TENANCY_ENDING_SOON',
            tenantTitle,
            tenantMessage,
            tenantLink,
          ),
          sendTenancyEndingSoonEmail(
            t.tenant.email,
            t.tenant.name,
            address,
            daysLeft,
            `${baseUrl}${tenantLink}`,
          ),
        );
      }
      if (notifiedAny) sentForWindow += 1;
    }

    notifiedCounts[daysLeft] = sentForWindow;
  }

  const results = await Promise.allSettled(notifyPromises);
  for (const r of results) {
    if (r.status === 'rejected') {
      console.error('[cron] Ending-soon notification/email failed:', r.reason);
    }
  }

  // 4. Retry pending/failed blockchain anchors, backfill legacy agreements, and sync receipts.
  let anchorsRetried = 0;
  let anchorsConfirmed = 0;
  try {
    const anchorSummary = await processPendingAnchorsForCron();
    anchorsRetried = anchorSummary.anchorsRetried;
    anchorsConfirmed = anchorSummary.anchorsConfirmed;
  } catch (error) {
    console.error('[cron] Blockchain anchor catch-up failed:', error);
  }

  return NextResponse.json({
    expired: expiredCount,
    expiredInvitations,
    notified30Days: notifiedCounts[30] ?? 0,
    notified7Days: notifiedCounts[7] ?? 0,
    anchorsRetried,
    anchorsConfirmed,
  });
}
