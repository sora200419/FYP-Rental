// src/app/api/agreements/generate/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  buildAgreementEvent,
  buildAgreementRevision,
} from '@/lib/agreements/history';
import { generateTenancyAgreement, translateAgreementOutputs } from '@/lib/ai';
import { agreementGenerateLimit, enforceLimit } from '@/lib/ratelimit';
import { requireActiveSession } from '@/lib/authz';
import { z } from 'zod';

export const maxDuration = 60;

class AgreementLockedError extends Error {}

const bodySchema = z.object({
  tenancyId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  try {
    const body = await request.json();
    const { tenancyId } = bodySchema.parse(body);

    // Rate limit: 5 agreement generations per tenancy per hour (IMP-02)
    const { allowed, message } = await enforceLimit(
      agreementGenerateLimit,
      `${session.user.id}:${tenancyId}`,
      'Too many agreement generations for this tenancy. Please wait up to an hour before regenerating.',
    );
    if (!allowed) {
      return NextResponse.json({ error: message }, { status: 429 });
    }

    // Authorization chain: Tenancy → Room → Property → landlordId
    const tenancy = await prisma.tenancy.findFirst({
      where: {
        id: tenancyId,
        room: { property: { landlordId: session.user.id } },
      },
      include: {
        room: {
          include: {
            property: true,
          },
        },
        tenant: {
          select: {
            name: true,
            email: true,
            phone: true,
            icNumber: true,
          },
        },
        corporateOccupants: {
          where: { status: { in: ['UNLINKED', 'LINKED'] } },
          select: { name: true, roleLabel: true },
          orderBy: { createdAt: 'asc' },
        },
        coTenants: {
          select: { name: true, icNumber: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!tenancy)
      return NextResponse.json(
        { error: 'Tenancy not found or access denied' },
        { status: 404 },
      );

    if (tenancy.status === 'INVITED')
      return NextResponse.json(
        { error: 'The tenant has not yet accepted the invitation. Please wait for them to accept before generating an agreement.' },
        { status: 409 },
      );

    if (!['PENDING', 'ACTIVE'].includes(tenancy.status))
      return NextResponse.json(
        { error: 'Agreement cannot be generated for a tenancy that has ended.' },
        { status: 409 },
      );

    const landlord = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { name: true, email: true, phone: true, icNumber: true },
    });

    if (!landlord)
      return NextResponse.json(
        { error: 'Landlord not found' },
        { status: 404 },
      );

    const existingAgreement = await prisma.agreement.findUnique({
      where: { tenancyId },
      select: { id: true, status: true, negotiationNotes: true, negotiationRound: true },
    });

    // Once the tenant has signed (digitally or with an approved hard copy) the
    // agreement text is fixed: its contentHash, signature audit trail and
    // blockchain anchor all refer to that exact text. Regenerating would reset
    // it to DRAFT while leaving that evidence pointing at different content.
    if (
      existingAgreement &&
      (existingAgreement.status === 'SIGNED' ||
        existingAgreement.status === 'PENDING_SIGNATURE_PROOF')
    ) {
      return NextResponse.json(
        { error: 'This agreement has already been signed and cannot be regenerated.' },
        { status: 409 },
      );
    }

    // BUG-15: Cap negotiation rounds to prevent unlimited regeneration.
    // negotiationRound starts at 1 on first generation and is incremented only
    // when the tenant requests changes (see agreements/[id]/respond), so
    // round - 1 is the number of change-request rounds so far.
    const MAX_NEGOTIATION_ROUNDS = 5;
    if (existingAgreement && existingAgreement.negotiationRound - 1 > MAX_NEGOTIATION_ROUNDS) {
      return NextResponse.json(
        { error: `Maximum negotiation rounds (${MAX_NEGOTIATION_ROUNDS}) reached. Please contact support if further changes are needed.` },
        { status: 409 },
      );
    }

    // Load wizard preferences — required for generation
    const preferences = await prisma.agreementPreferences.findUnique({
      where: { tenancyId },
    });

    if (!preferences || !preferences.isComplete) {
      return NextResponse.json(
        {
          error:
            'Please complete the Agreement Wizard before generating. The wizard captures the policy decisions needed to produce an accurate agreement.',
          requiresWizard: true,
        },
        { status: 400 },
      );
    }

    const generated = await generateTenancyAgreement({
      id: tenancy.id,
      startDate: tenancy.startDate,
      endDate: tenancy.endDate,
      monthlyRent: tenancy.monthlyRent,
      depositAmount: tenancy.depositAmount,
      leasePartyType: tenancy.leasePartyType,
      companyName: tenancy.companyName,
      companyRegistrationNo: tenancy.companyRegistrationNo,
      authorizedSignatoryName: tenancy.authorizedSignatoryName,
      authorizedSignatoryRole: tenancy.authorizedSignatoryRole,
      authorizedSignatoryIC: tenancy.authorizedSignatoryIC,
      property: {
        address: tenancy.room.property.address,
        city: tenancy.room.property.city,
        state: tenancy.room.property.state,
        postcode: tenancy.room.property.postcode,
        type: tenancy.room.property.type,
      },
      // Phase 13: pass all rich room fields so the AI generates accurate clauses
      room: {
        label: tenancy.room.label,
        bathrooms: tenancy.room.bathrooms,
        roomType: tenancy.room.roomType,
        bathroomType: tenancy.room.bathroomType,
        furnishing: tenancy.room.furnishing,
        maxOccupants: tenancy.room.maxOccupants,
        wifiIncluded: tenancy.room.wifiIncluded,
        waterIncluded: tenancy.room.waterIncluded,
        electricIncluded: tenancy.room.electricIncluded,
        genderPreference: tenancy.room.genderPreference,
        sizeSqFt: tenancy.room.sizeSqFt,
        notes: tenancy.room.notes,
      },
      tenant: tenancy.tenant,
      landlord,
      negotiationContext: existingAgreement?.negotiationNotes ?? null,
      coTenants: tenancy.coTenants,
      corporateOccupants: tenancy.corporateOccupants,
    }, preferences);

    // Second call: translate summary and red flags into Malay.
    // Failures here are non-blocking — the English generation already succeeded.
    let plainLanguageSummaryMs: string | null = null;
    let redFlagsMs: string | null = null;
    try {
      const translated = await translateAgreementOutputs(
        generated.plainLanguageSummary,
        generated.redFlags,
      );
      plainLanguageSummaryMs = translated.plainLanguageSummaryMs;
      redFlagsMs = translated.redFlagsMs;
    } catch (translationError) {
      console.error('Bilingual translation failed (non-blocking):', translationError);
    }

    const agreement = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${tenancyId} FOR UPDATE`;

      const currentAgreement = await tx.agreement.findUnique({
        where: { tenancyId },
        select: { id: true, status: true },
      });

      if (
        currentAgreement &&
        (currentAgreement.status === 'SIGNED' ||
          currentAgreement.status === 'PENDING_SIGNATURE_PROOF')
      ) {
        throw new AgreementLockedError(
          'This agreement was signed while regeneration was in progress and can no longer be overwritten.',
        );
      }

      const maxRev = currentAgreement
        ? await tx.agreementRevision.aggregate({
            where: { agreementId: currentAgreement.id },
            _max: { versionNumber: true },
          })
        : null;
      const versionNumber = (maxRev?._max.versionNumber ?? 0) + 1;

      const savedAgreement = await tx.agreement.upsert({
        where: { tenancyId },
        create: {
          tenancyId,
          rawContent: generated.rawContent,
          plainLanguageSummary: generated.plainLanguageSummary,
          plainLanguageSummaryMs,
          redFlags: generated.redFlags,
          redFlagsMs,
          status: 'DRAFT',
          negotiationRound: 1,
        },
        update: {
          rawContent: generated.rawContent,
          plainLanguageSummary: generated.plainLanguageSummary,
          plainLanguageSummaryMs,
          redFlags: generated.redFlags,
          redFlagsMs,
          status: 'DRAFT',
          updatedAt: new Date(),
        },
        select: {
          id: true,
          status: true,
          negotiationRound: true,
          createdAt: true,
          rawContent: true,
          plainLanguageSummary: true,
          plainLanguageSummaryMs: true,
          redFlags: true,
          redFlagsMs: true,
        },
      });

      await tx.agreementRevision.create({
        data: buildAgreementRevision({
          agreementId: savedAgreement.id,
          versionNumber,
          rawContent: savedAgreement.rawContent,
          plainLanguageSummary: savedAgreement.plainLanguageSummary,
          plainLanguageSummaryMs: savedAgreement.plainLanguageSummaryMs,
          redFlags: savedAgreement.redFlags ?? '[]',
          redFlagsMs: savedAgreement.redFlagsMs,
          createdByUserId: session.user.id,
        }),
      });

      await tx.agreementEvent.create({
        data: buildAgreementEvent({
          agreementId: savedAgreement.id,
          type: 'GENERATED',
          actorRole: 'LANDLORD',
          actorUserId: session.user.id,
          summary:
            versionNumber === 1
              ? 'Version 1 generated from the agreement wizard.'
              : `Version ${versionNumber} regenerated for landlord review.`,
        }),
      });

      return savedAgreement;
    });

    return NextResponse.json(
      {
        message: 'Agreement generated successfully',
        agreement: {
          id: agreement.id,
          status: agreement.status,
          negotiationRound: agreement.negotiationRound,
          createdAt: agreement.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AgreementLockedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: 'Invalid input', details: error.issues },
        { status: 400 },
      );

    const message =
      error instanceof Error ? error.message : 'Failed to generate agreement';
    console.error('Agreement generation error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
