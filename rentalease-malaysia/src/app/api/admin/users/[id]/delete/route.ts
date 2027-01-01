import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getIp } from '@/lib/audit';
import { requireActiveSession } from '@/lib/authz';
import { maskIcNumber } from '@/lib/icRedaction';
import { malaysiaTodayIso } from '@/lib/malaysiaTime';

export function getUserDeleteBlockers({
  activeTenancyCount,
  overduePaymentCount,
  pendingDepositCount,
  unfinishedAgreementCount,
}: {
  activeTenancyCount: number;
  overduePaymentCount: number;
  pendingDepositCount: number;
  unfinishedAgreementCount: number;
}): string[] {
  const blockers: string[] = [];
  if (activeTenancyCount > 0)
    blockers.push(
      `${activeTenancyCount} active ${activeTenancyCount === 1 ? 'tenancy' : 'tenancies'}`,
    );
  if (overduePaymentCount > 0)
    blockers.push(
      `${overduePaymentCount} overdue payment${overduePaymentCount > 1 ? 's' : ''}`,
    );
  if (pendingDepositCount > 0)
    blockers.push(
      `${pendingDepositCount} pending deposit refund${pendingDepositCount > 1 ? 's' : ''}`,
    );
  if (unfinishedAgreementCount > 0)
    blockers.push(
      `${unfinishedAgreementCount} unfinished agreement${unfinishedAgreementCount > 1 ? 's' : ''}`,
    );
  return blockers;
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['ADMIN']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const url = new URL(request.url);
  let rawReason = url.searchParams.get('reason') ?? '';
  if (!rawReason) {
    const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;
    if (body && typeof body.reason === 'string') {
      rawReason = body.reason;
    }
  }
  const trimmedReason = rawReason.trim().slice(0, 500);
  const reason = trimmedReason.length > 0 ? trimmedReason : undefined;

  const now = new Date();
  const todayUtc = new Date(`${malaysiaTodayIso(now)}T00:00:00.000Z`);
  const userTenancyScope = {
    OR: [
      { tenantId: id },
      { authorizedSignatoryUserId: id },
      { room: { property: { landlordId: id } } },
    ],
  };

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;

    const userRecord = await tx.user.findUnique({ where: { id } });
    if (!userRecord) {
      return { status: 404 as const, error: 'User not found' };
    }
    if (userRecord.role === 'ADMIN') {
      return { status: 403 as const, error: 'Forbidden' };
    }
    if (userRecord.deletedAt) {
      return { status: 409 as const, error: 'User already deleted' };
    }

    const [activeTenancies, overduePayments, pendingDeposits, unfinishedAgreements] =
      await Promise.all([
        tx.tenancy.count({
          where: {
            ...userTenancyScope,
            status: { in: ['INVITED', 'PENDING', 'ACTIVE'] },
          },
        }),
        tx.rentPayment.count({
          where: {
            tenancy: userTenancyScope,
            status: { in: ['PENDING', 'LATE'] },
            dueDate: { lt: todayUtc },
          },
        }),
        tx.depositRefund.count({
          where: {
            tenancy: userTenancyScope,
            status: { not: 'PAID' },
          },
        }),
        tx.agreement.count({
          where: {
            tenancy: {
              ...userTenancyScope,
              status: { in: ['INVITED', 'PENDING', 'ACTIVE'] },
            },
            status: {
              in: ['DRAFT', 'FINALIZED', 'NEGOTIATING', 'PENDING_SIGNATURE_PROOF'],
            },
          },
        }),
      ]);

    const blockers = getUserDeleteBlockers({
      activeTenancyCount: activeTenancies,
      overduePaymentCount: overduePayments,
      pendingDepositCount: pendingDeposits,
      unfinishedAgreementCount: unfinishedAgreements,
    });

    if (blockers.length > 0) {
      return {
        status: 400 as const,
        error: `Cannot delete: ${blockers.join(', ')}.`,
      };
    }

    await tx.user.update({
      where: { id },
      data: {
        deletedAt: now,
        deletedById: session.user.id,
        deletedReason: reason ?? null,
      },
    });
    await tx.passwordResetToken.deleteMany({ where: { userId: id } });
    await tx.emailVerificationToken.deleteMany({ where: { userId: id } });
    await tx.corporateOccupant.updateMany({
      where: { linkedUserId: id, status: 'LINKED' },
      data: { linkedUserId: null, status: 'UNLINKED' },
    });

    // Snapshot for the audit log — never include the password hash or raw IC number.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _password, icNumber, ...safeUser } = userRecord;
    const redactedSnapshot = {
      ...safeUser,
      icNumber: icNumber ? maskIcNumber(icNumber) : null,
    };

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'USER_DELETED',
        entityName: 'User',
        entityId: id,
        previousData: redactedSnapshot,
        ipAddress: getIp(request),
        reason: reason ?? null,
      },
    });

    return { status: 200 as const, error: null };
  });

  if (result.status !== 200) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ message: 'User deleted successfully' });
}
