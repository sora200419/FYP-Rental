// GET /api/payments/[id]/receipt
// Generates a downloadable official PDF rent receipt for a PAID rent payment.
import { NextRequest, NextResponse } from 'next/server';
import * as ReactPDF from '@react-pdf/renderer';
import React from 'react';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, pdfDownloadRateLimit } from '@/lib/ratelimit';
import { buildReceiptPdfContentDisposition } from '@/lib/pdf/filename';
import { RentReceiptPDF } from '@/lib/pdf/RentReceiptPDF';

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
    'Too many receipt downloads. Please wait a while before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const payment = await prisma.rentPayment.findFirst({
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
              ],
            },
          }),
    },
    include: {
      proofs: {
        orderBy: { createdAt: 'desc' },
        select: { id: true },
        take: 1,
      },
      tenancy: {
        include: {
          tenant: { select: { name: true, email: true } },
          room: {
            include: {
              property: {
                select: {
                  address: true,
                  city: true,
                  state: true,
                  landlord: { select: { name: true, email: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!payment) {
    return NextResponse.json(
      { error: 'Payment not found or access denied' },
      { status: 404 },
    );
  }

  if (payment.status !== 'PAID') {
    return NextResponse.json(
      { error: 'Receipts are only available for confirmed PAID rent payments.' },
      { status: 409 },
    );
  }

  const receiptCode = `RE-RCP-${payment.id.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
  const dueDateIso = payment.dueDate.toISOString();
  const property = payment.tenancy.room.property;

  try {
    const element = React.createElement(RentReceiptPDF, {
      receiptCode,
      paymentId: payment.id,
      issuedAt: new Date(),
      paidDate: payment.paidDate,
      dueDate: payment.dueDate,
      amount: Number(payment.amount),
      propertyAddress: property.address,
      propertyCity: property.city,
      propertyState: property.state,
      roomLabel: payment.tenancy.room.label,
      landlordName: property.landlord.name,
      landlordEmail: property.landlord.email,
      tenantName: payment.tenancy.tenant.name,
      tenantEmail: payment.tenancy.tenant.email,
      isCorporate: payment.tenancy.leasePartyType === 'CORPORATE',
      companyName: payment.tenancy.companyName,
      companyRegistrationNo: payment.tenancy.companyRegistrationNo,
      proofRefId: payment.proofs[0]?.id ?? null,
    }) as React.ReactElement<ReactPDF.DocumentProps>;

    const pdfBuffer = await ReactPDF.renderToBuffer(element);
    const body = new Uint8Array(pdfBuffer);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': buildReceiptPdfContentDisposition(receiptCode, dueDateIso),
        'Content-Length': String(body.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Receipt PDF generation error:', error);
    return NextResponse.json({ error: 'Receipt generation failed' }, { status: 500 });
  }
}
