// src/app/api/agreements/[id]/pdf/route.ts
// Generates a real PDF via @react-pdf/renderer and streams it to the client.
// Both landlord and tenant can download the agreement they are party to.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as ReactPDF from '@react-pdf/renderer';
import React from 'react';
import { AgreementPDF } from '@/lib/pdf/AgreementPDF';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, pdfDownloadRateLimit } from '@/lib/ratelimit';
import { buildPdfContentDisposition } from '@/lib/pdf/filename';
import { linkedCorporateOccupantWhere } from '@/lib/corporate-tenancy-access';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    pdfDownloadRateLimit,
    session.user.id,
    'Too many PDF downloads. Please wait a while before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const agreement = await prisma.agreement.findFirst({
    where: {
      id,
      ...(isAdmin
        ? {}
        : {
            tenancy: {
              OR: [
                { room: { property: { landlordId: session.user.id } } },
                { tenantId: session.user.id },
                { authorizedSignatoryUserId: session.user.id },
                linkedCorporateOccupantWhere(session.user.id),
              ],
            },
          }),
    },
    include: {
      tenancy: {
        include: {
          room: {
            include: {
              property: {
                select: {
                  address: true,
                  city: true,
                  state: true,
                  landlordId: true,
                },
              },
            },
          },
          tenant: { select: { name: true } },
        },
      },
    },
  });

  if (!agreement) {
    return NextResponse.json(
      { error: 'Agreement not found or access denied' },
      { status: 404 },
    );
  }

  const isLandlord = agreement.tenancy.room.property.landlordId === session.user.id;
  if (!isLandlord && !isAdmin && agreement.status === 'DRAFT') {
    return NextResponse.json(
      { error: 'This agreement is still a draft and cannot be downloaded yet.' },
      { status: 403 },
    );
  }

  const { address, city, state } = agreement.tenancy.room.property;
  const displayName =
    agreement.tenancy.leasePartyType === 'CORPORATE' && agreement.tenancy.companyName
      ? agreement.tenancy.companyName
      : agreement.tenancy.tenant.name;

  const baseUrl = (process.env.NEXTAUTH_URL ?? '').replace(/\/+$/, '');
  const verifyParam = agreement.txHash
    ? `tx=${encodeURIComponent(agreement.txHash)}`
    : agreement.contentHash
      ? `hash=${encodeURIComponent(agreement.contentHash)}`
      : null;
  const verifyUrl = verifyParam && baseUrl ? `${baseUrl}/verify?${verifyParam}` : null;

  try {
    const element = React.createElement(AgreementPDF, {
      rawContent: agreement.rawContent,
      tenantName: agreement.tenancy.tenant.name,
      address,
      city,
      state,
      roomLabel: agreement.tenancy.room.label,
      agreementId: agreement.id,
      status: agreement.status,
      contentHash: agreement.contentHash,
      signedAt: agreement.signedAt,
      signedByIp: agreement.signedByIp,
      txHash: agreement.txHash,
      verifyUrl,
      leasePartyType: agreement.tenancy.leasePartyType,
      companyName: agreement.tenancy.companyName,
      companyRegistrationNo: agreement.tenancy.companyRegistrationNo,
      authorizedSignatoryName: agreement.tenancy.authorizedSignatoryName,
      authorizedSignatoryRole: agreement.tenancy.authorizedSignatoryRole,
    }) as React.ReactElement<ReactPDF.DocumentProps>;

    const pdfBuffer = await ReactPDF.renderToBuffer(element);

    // Convert Buffer → Uint8Array so NextResponse accepts it as BodyInit
    const body = new Uint8Array(pdfBuffer);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': buildPdfContentDisposition(displayName),
        'Content-Length': String(body.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('PDF generation error:', error);
    return NextResponse.json({ error: 'PDF generation failed' }, { status: 500 });
  }
}
