import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import {
  analyzeAgreementContent,
  translateAgreementOutputs,
} from '@/lib/ai';
import { agreementAnalysisLimit, enforceLimit } from '@/lib/ratelimit';

export const maxDuration = 60;

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: agreementId } = await params;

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
      rawContent: true,
      revisions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
        select: { id: true },
      },
    },
  });

  if (!agreement) {
    return NextResponse.json(
      { error: 'Agreement not found or access denied' },
      { status: 404 },
    );
  }

  if (agreement.status === 'SIGNED' || agreement.status === 'PENDING_SIGNATURE_PROOF') {
    return NextResponse.json(
      { error: 'Signed agreements do not support analysis refresh.' },
      { status: 409 },
    );
  }

  const { allowed, message } = await enforceLimit(
    agreementAnalysisLimit,
    `${session.user.id}:${agreementId}`,
    'Too many analysis requests. Please wait before trying again.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  try {
    const analysis = await analyzeAgreementContent(agreement.rawContent);

    let plainLanguageSummaryMs: string | null = null;
    let redFlagsMs: string | null = null;

    try {
      const translated = await translateAgreementOutputs(
        analysis.plainLanguageSummary,
        analysis.redFlags,
      );
      plainLanguageSummaryMs = translated.plainLanguageSummaryMs;
      redFlagsMs = translated.redFlagsMs;
    } catch (translationError) {
      console.error(
        'Agreement analysis translation failed; saving English analysis only.',
        translationError,
      );
    }

    const saved = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${agreementId} FOR UPDATE`;
      const fresh = await tx.agreement.findUnique({
        where: { id: agreementId },
        select: { status: true },
      });
      if (
        !fresh ||
        fresh.status === 'SIGNED' ||
        fresh.status === 'PENDING_SIGNATURE_PROOF'
      ) {
        return false;
      }

      await tx.agreement.update({
        where: { id: agreementId },
        data: {
          plainLanguageSummary: analysis.plainLanguageSummary,
          plainLanguageSummaryMs,
          redFlags: analysis.redFlags,
          redFlagsMs,
          updatedAt: new Date(),
        },
      });

      if (agreement.revisions[0]?.id) {
        await tx.agreementRevision.update({
          where: { id: agreement.revisions[0].id },
          data: {
            plainLanguageSummary: analysis.plainLanguageSummary,
            plainLanguageSummaryMs,
            redFlags: analysis.redFlags,
            redFlagsMs,
          },
        });
      }
      return true;
    });

    if (!saved) {
      return NextResponse.json(
        { error: 'Agreement was signed while analysis was running and can no longer be modified.' },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { message: 'AI analysis refreshed successfully.' },
      { status: 200 },
    );
  } catch (error) {
    console.error('Agreement analysis refresh error:', error);
    return NextResponse.json(
      { error: 'Failed to refresh AI analysis.' },
      { status: 500 },
    );
  }
}
