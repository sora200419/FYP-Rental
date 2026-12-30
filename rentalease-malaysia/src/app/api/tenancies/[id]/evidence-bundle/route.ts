// GET /api/tenancies/[id]/evidence-bundle
// Exports a PDPA-safe tenancy dispute dossier as PDF (default) or JSON manifest (?format=json).
import { NextRequest, NextResponse } from 'next/server';
import * as ReactPDF from '@react-pdf/renderer';
import React from 'react';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, pdfDownloadRateLimit } from '@/lib/ratelimit';
import { buildEvidenceBundleContentDisposition } from '@/lib/pdf/filename';
import { EvidenceBundlePDF } from '@/lib/pdf/EvidenceBundlePDF';
import { canonicalSha256, maskMalaysianIc } from '@/lib/evidenceHash';
import {
  defaultAnchorLabel,
  formatAnchorReferenceCode,
} from '@/lib/blockchainAnchors';
import { linkedCorporateOccupantWhere } from '@/lib/corporate-tenancy-access';

export const dynamic = 'force-dynamic';

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function receiptCodeFor(paymentId: string): string {
  return `RE-RCP-${paymentId.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    pdfDownloadRateLimit,
    session.user.id,
    'Too many bundle downloads. Please wait a while before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';
  const formatParam = request.nextUrl.searchParams.get('format') === 'json' ? 'json' : 'pdf';

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      ...(isAdmin
        ? {}
        : {
            OR: [
              { room: { property: { landlordId: session.user.id } } },
              { tenantId: session.user.id },
              { authorizedSignatoryUserId: session.user.id },
              linkedCorporateOccupantWhere(session.user.id),
            ],
          }),
    },
    include: {
      tenant: { select: { name: true, icNumber: true } },
      room: {
        select: {
          label: true,
          property: {
            select: {
              address: true,
              city: true,
              state: true,
              postcode: true,
              landlord: { select: { name: true, icNumber: true } },
            },
          },
        },
      },
      agreement: {
        select: {
          id: true,
          status: true,
          signedAt: true,
          contentHash: true,
          txHash: true,
          createdAt: true,
        },
      },
      blockchainAnchors: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          recordType: true,
          entityId: true,
          label: true,
          payloadHash: true,
          txHash: true,
          network: true,
          status: true,
          blockNumber: true,
          blockTimestamp: true,
          createdAt: true,
        },
      },
      conditionReports: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          type: true,
          status: true,
          electricityMeterKwh: true,
          waterMeterM3: true,
          reviewedAt: true,
          photos: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              room: true,
              capturedAt: true,
              cameraModel: true,
              fileSha256: true,
            },
          },
        },
      },
      rentPayments: {
        orderBy: { dueDate: 'asc' },
        select: {
          id: true,
          dueDate: true,
          paidDate: true,
          amount: true,
          status: true,
        },
      },
      depositRefund: {
        select: {
          id: true,
          status: true,
          originalAmount: true,
          refundAmount: true,
          paidAt: true,
          paidProofSha256: true,
          deductions: {
            orderBy: { createdAt: 'asc' },
            select: {
              reason: true,
              amount: true,
              status: true,
              tenantDisputeNote: true,
            },
          },
        },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found or access denied' }, { status: 404 });
  }

  const generatedAt = new Date().toISOString();
  const shortId =
    tenancy.id
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-8)
      .toUpperCase() || 'TENANCY';
  const bundleRef = `RE-EVD-${shortId}`;

  const baseUrl = (process.env.NEXTAUTH_URL ?? '').replace(/\/+$/, '');
  const verifyPortalUrl = baseUrl ? `${baseUrl}/verify` : null;

  const anchors: Array<{
    referenceCode: string;
    recordType: string;
    label: string;
    payloadHash: string;
    txHash: string | null;
    status: string;
    blockNumber: number | null;
    blockTimestamp: string | null;
  }> = tenancy.blockchainAnchors.map((a) => ({
    referenceCode: formatAnchorReferenceCode(a.id),
    recordType: a.recordType,
    label: a.label,
    payloadHash: a.payloadHash,
    txHash: a.txHash,
    status: a.status,
    blockNumber: a.blockNumber,
    blockTimestamp: a.blockTimestamp?.toISOString() ?? null,
  }));

  if (
    !anchors.some((a) => a.recordType === 'AGREEMENT_TEXT') &&
    tenancy.agreement?.contentHash
  ) {
    anchors.unshift({
      referenceCode: formatAnchorReferenceCode(tenancy.agreement.id),
      recordType: 'AGREEMENT_TEXT',
      label: defaultAnchorLabel('AGREEMENT_TEXT'),
      payloadHash: tenancy.agreement.contentHash.toLowerCase(),
      txHash: tenancy.agreement.txHash,
      status: tenancy.agreement.txHash ? 'LEGACY' : 'PENDING',
      blockNumber: null,
      blockTimestamp: null,
    });
  }

  const moveIn = tenancy.conditionReports.find((r) => r.type === 'MOVE_IN');
  const moveOut = [...tenancy.conditionReports]
    .reverse()
    .find((r) => r.type === 'MOVE_OUT');

  const moveInElectric =
    moveIn?.electricityMeterKwh != null ? Number(moveIn.electricityMeterKwh) : null;
  const moveOutElectric =
    moveOut?.electricityMeterKwh != null ? Number(moveOut.electricityMeterKwh) : null;
  const moveInWater = moveIn?.waterMeterM3 != null ? Number(moveIn.waterMeterM3) : null;
  const moveOutWater = moveOut?.waterMeterM3 != null ? Number(moveOut.waterMeterM3) : null;

  const meterDeltas = {
    moveInElectric,
    moveOutElectric,
    electricDelta:
      moveInElectric !== null && moveOutElectric !== null
        ? Number((moveOutElectric - moveInElectric).toFixed(2))
        : null,
    moveInWater,
    moveOutWater,
    waterDelta:
      moveInWater !== null && moveOutWater !== null
        ? Number((moveOutWater - moveInWater).toFixed(2))
        : null,
  };

  const prop = tenancy.room.property;
  const propertyAddress = `${prop.address}, ${prop.postcode} ${prop.city}, ${prop.state}`;

  const tenancySummary = {
    tenancyId: tenancy.id,
    status: tenancy.status,
    propertyAddress,
    roomLabel: tenancy.room.label,
    startDate: formatIsoDate(tenancy.startDate),
    endDate: formatIsoDate(tenancy.endDate),
    monthlyRent: Number(tenancy.monthlyRent),
    depositAmount: Number(tenancy.depositAmount),
    landlordName: prop.landlord.name,
    landlordMaskedIc: maskMalaysianIc(prop.landlord.icNumber),
    tenantName: tenancy.tenant.name,
    tenantMaskedIc: maskMalaysianIc(tenancy.tenant.icNumber),
    isCorporate: tenancy.leasePartyType === 'CORPORATE',
    companyName: tenancy.companyName,
  };

  const conditionReports = tenancy.conditionReports.map((cr) => ({
    type: cr.type,
    status: cr.status,
    electricityMeterKwh:
      cr.electricityMeterKwh != null ? Number(cr.electricityMeterKwh) : null,
    waterMeterM3: cr.waterMeterM3 != null ? Number(cr.waterMeterM3) : null,
    photoCount: cr.photos.length,
    reviewedAt: cr.reviewedAt?.toISOString() ?? null,
    photos: cr.photos.map((p) => ({
      room: p.room,
      capturedAt: p.capturedAt?.toISOString() ?? null,
      cameraModel: p.cameraModel,
      fileSha256: p.fileSha256,
    })),
  }));

  const payments = tenancy.rentPayments.map((p) => ({
    receiptCode: receiptCodeFor(p.id),
    dueDate: formatIsoDate(p.dueDate),
    paidDate: p.paidDate?.toISOString() ?? null,
    amount: Number(p.amount),
    status: p.status,
  }));

  const depositSettlement = tenancy.depositRefund
    ? {
        status: tenancy.depositRefund.status,
        originalAmount: Number(tenancy.depositRefund.originalAmount),
        refundAmount: Number(tenancy.depositRefund.refundAmount),
        paidAt: tenancy.depositRefund.paidAt?.toISOString() ?? null,
        paidProofSha256: tenancy.depositRefund.paidProofSha256,
        deductions: tenancy.depositRefund.deductions.map((d) => ({
          reason: d.reason,
          amount: Number(d.amount),
          status: d.status,
          tenantDisputeNote: d.tenantDisputeNote,
        })),
      }
    : null;

  const manifestCore = {
    schema: 'rentalease.evidence-manifest.v1',
    bundleRef,
    generatedAt,
    verifyPortalUrl,
    tenancySummary,
    agreement: tenancy.agreement
      ? {
          status: tenancy.agreement.status,
          signedAt: tenancy.agreement.signedAt?.toISOString() ?? null,
          contentHash: tenancy.agreement.contentHash,
          txHash: tenancy.agreement.txHash,
        }
      : null,
    anchors,
    meterDeltas,
    conditionReports,
    paymentsSummary: {
      totalScheduled: payments.length,
      totalPaid: payments.filter((p) => p.status === 'PAID').length,
      payments,
    },
    depositSummary: depositSettlement,
  };

  const manifestSha256 = canonicalSha256(manifestCore);

  if (formatParam === 'json') {
    const jsonPayload = JSON.stringify({ ...manifestCore, manifestSha256 }, null, 2);
    return new NextResponse(jsonPayload, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': buildEvidenceBundleContentDisposition(tenancy.id, 'json'),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  try {
    const element = React.createElement(EvidenceBundlePDF, {
      bundleRef,
      generatedAt,
      verifyPortalUrl,
      tenancyId: tenancy.id,
      status: tenancy.status,
      propertyAddress,
      roomLabel: tenancy.room.label,
      startDate: tenancySummary.startDate,
      endDate: tenancySummary.endDate,
      monthlyRent: tenancySummary.monthlyRent,
      depositAmount: tenancySummary.depositAmount,
      landlordName: tenancySummary.landlordName,
      landlordMaskedIc: tenancySummary.landlordMaskedIc,
      tenantName: tenancySummary.tenantName,
      tenantMaskedIc: tenancySummary.tenantMaskedIc,
      isCorporate: tenancySummary.isCorporate,
      companyName: tenancySummary.companyName,
      agreementStatus: tenancy.agreement?.status ?? null,
      agreementSignedAt: tenancy.agreement?.signedAt?.toISOString() ?? null,
      agreementContentHash: tenancy.agreement?.contentHash ?? null,
      anchors,
      meterDeltas,
      conditionReports,
      payments,
      depositSettlement,
      manifestSha256,
    }) as React.ReactElement<ReactPDF.DocumentProps>;

    const pdfBuffer = await ReactPDF.renderToBuffer(element);
    const body = new Uint8Array(pdfBuffer);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': buildEvidenceBundleContentDisposition(tenancy.id, 'pdf'),
        'Content-Length': String(body.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Evidence bundle PDF generation error:', error);
    return NextResponse.json(
      { error: 'Evidence bundle generation failed' },
      { status: 500 },
    );
  }
}
