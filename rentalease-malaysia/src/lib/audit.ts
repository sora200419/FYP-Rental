import { prisma } from '@/lib/prisma';
import { extractClientIp } from './requestIp';

export async function logAudit({
  actorId,
  action,
  entityName,
  entityId,
  previousData,
  ipAddress,
  reason,
}: {
  actorId: string | null;
  action: string;
  entityName: string;
  entityId: string;
  previousData: object;
  ipAddress?: string | null;
  reason?: string | null;
}) {
  await prisma.auditLog.create({
    data: {
      actorId,
      action,
      entityName,
      entityId,
      previousData,
      ipAddress: ipAddress ?? null,
      reason: reason ?? null,
    },
  });
}

export function getIp(request: Request): string | null {
  return extractClientIp(request.headers);
}
