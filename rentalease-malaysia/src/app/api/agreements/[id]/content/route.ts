import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  buildAgreementEvent,
  buildAgreementRevision,
} from '@/lib/agreements/history';
import { requireActiveSession } from '@/lib/authz';
import { z } from 'zod';

const bodySchema = z.object({
  rawContent: z
    .string()
    .min(
      100,
      'Agreement content is too short — please do not delete the entire document.',
    )
    .max(100_000, 'Agreement content is too long.'),
  resolvedChangeRequestIds: z.array(z.string().min(1)).max(50).optional().default([]),
});

// PATCH /api/agreements/[id]/content
// Allows the landlord to save a manually edited (or AI-assisted) version
// of the agreement rawContent. The status is reset to DRAFT so they must
// re-finalize before the tenant can see the changes.
// Blocked if the agreement is SIGNED or PENDING_SIGNATURE_PROOF.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: agreementId } = await params;

  // Authorization: landlord must own this agreement via the room chain
  const agreement = await prisma.agreement.findFirst({
    where: {
      id: agreementId,
      tenancy: {
        room: { property: { landlordId: session.user.id } },
      },
    },
    select: {
      id: true,
      status: true,
      plainLanguageSummary: true,
      plainLanguageSummaryMs: true,
      redFlags: true,
      redFlagsMs: true,
    },
  });

  if (!agreement)
    return NextResponse.json(
      { error: 'Agreement not found or access denied' },
      { status: 404 },
    );

  if (agreement.status === 'SIGNED' || agreement.status === 'PENDING_SIGNATURE_PROOF')
    return NextResponse.json(
      {
        error:
          'This agreement has been signed by the tenant and can no longer be edited. If changes are required, please discuss with your tenant.',
      },
      { status: 409 },
    );

  try {
    const body = await request.json();
    const { rawContent, resolvedChangeRequestIds } = bodySchema.parse(body);

    const txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${agreementId} FOR UPDATE`;

      const fresh = await tx.agreement.findUnique({
        where: { id: agreementId },
        select: {
          status: true,
          plainLanguageSummary: true,
          plainLanguageSummaryMs: true,
          redFlags: true,
          redFlagsMs: true,
        },
      });
      if (
        !fresh ||
        fresh.status === 'SIGNED' ||
        fresh.status === 'PENDING_SIGNATURE_PROOF'
      ) {
        return { conflict: true as const, savedAgreement: null };
      }

      const maxRev = await tx.agreementRevision.aggregate({
        where: { agreementId },
        _max: { versionNumber: true },
      });
      const versionNumber = (maxRev._max.versionNumber ?? 0) + 1;

      const savedAgreement = await tx.agreement.update({
        where: { id: agreementId },
        data: {
          rawContent,
          status: 'DRAFT',
          updatedAt: new Date(),
        },
        select: { id: true, status: true, updatedAt: true, negotiationNotes: true },
      });

      if (resolvedChangeRequestIds.length > 0) {
        await tx.agreementChangeRequest.updateMany({
          where: {
            agreementId,
            id: { in: resolvedChangeRequestIds },
          },
          data: {
            status: 'RESOLVED',
            resolvedAt: new Date(),
          },
        });
      }

      const pendingRequests = await tx.agreementChangeRequest.count({
        where: { agreementId, status: 'PENDING' },
      });

      if (pendingRequests === 0 && savedAgreement.negotiationNotes) {
        await tx.agreement.update({
          where: { id: agreementId },
          data: { negotiationNotes: null },
        });
      }

      await tx.agreementRevision.create({
        data: buildAgreementRevision({
          agreementId,
          versionNumber,
          rawContent,
          plainLanguageSummary: fresh.plainLanguageSummary,
          plainLanguageSummaryMs: fresh.plainLanguageSummaryMs,
          redFlags: fresh.redFlags ?? '[]',
          redFlagsMs: fresh.redFlagsMs,
          createdByUserId: session.user.id,
        }),
      });

      await tx.agreementEvent.create({
        data: buildAgreementEvent({
          agreementId,
          type: 'EDITED',
          actorRole: 'LANDLORD',
          actorUserId: session.user.id,
          summary:
            resolvedChangeRequestIds.length > 0
              ? `Landlord edited the agreement and marked ${resolvedChangeRequestIds.length} change request(s) as addressed.`
              : 'Landlord edited the agreement draft.',
        }),
      });

      return { conflict: false as const, savedAgreement };
    });

    if (txResult.conflict) {
      return NextResponse.json(
        {
          error:
            'This agreement has been signed by the tenant and can no longer be edited. If changes are required, please discuss with your tenant.',
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { message: 'Agreement updated successfully.', agreement: txResult.savedAgreement },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 },
      );
    console.error('Agreement content update error:', error);
    return NextResponse.json(
      { error: 'Failed to save agreement.' },
      { status: 500 },
    );
  }
}
