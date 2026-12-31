// One tenancy, as seen by its tenant (or corporate signatory).
// /dashboard/tenant/tenancy lists them all.
import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import AgreementViewer from '@/components/ui/AgreementViewer';
import TenantAgreementActions from '@/components/ui/TenantAgreementActions';
import TenantDepositReview from '@/components/ui/TenantDepositReview';
import TenantInvitationActions from '@/components/ui/TenantInvitationActions';
import TenantWithdrawButton from '@/components/ui/TenantWithdrawButton';
import DepositProofUploader from '@/components/ui/DepositProofUploader';
import TenantAgreementSignatureProofUploader from '@/components/ui/TenantAgreementSignatureProofUploader';
import CorporateSignatoryInvitationCard from '@/components/ui/CorporateSignatoryInvitationCard';
import CorporateOccupantRosterManager from '@/components/ui/CorporateOccupantRosterManager';
import Link from 'next/link';
import PropertyCover from '@/components/ui/PropertyCover';
import { PageHeader } from '@/components/ui/RedesignPrimitives';
import { getPropertyCover, getTenancyStep } from '@/lib/uiRedesign';
import { attachEvidencePhotosToDeductions } from '@/lib/depositSettlementWorkflow';
import { getTenantConditionsHref } from '@/lib/conditionReports';
import { getUnstartedTenancyCancellationBlocker } from '@/lib/tenancyLifecycle';
import LandlordPaymentInfoCard from '@/components/ui/LandlordPaymentInfoCard';
import StampDutyCalculator from '@/components/ui/StampDutyCalculator';
import { calculateDurationMonths } from '@/lib/stampDuty';
import {
  conditionPhotoFileHref,
  depositProofFileHref,
  duitNowQrFileHref,
  isPdfAssetUrl,
  refundProofFileHref,
  stampCertificateFileHref,
} from '@/lib/privateFiles';
import { tenantMessagesHref } from '@/lib/tenantLinks';
import TenancyBlockchainPanel from '@/components/ui/TenancyBlockchainPanel';
import LhdnStampCertificateCard from '@/components/ui/LhdnStampCertificateCard';
import { buildTenancyAnchorItems } from '@/lib/anchorItems';
import { formatCalendarDateUTC } from '@/lib/format';
import { formatRM } from '@/lib/money';
import { TenancyStepTimeline } from '@/components/ui/tenancy/TenancyStepTimeline';
import { CorporateLeasePartyCard } from '@/components/ui/tenancy/CorporateLeasePartyCard';
import { TenancyQuickLinksAside } from '@/components/ui/tenancy/TenancyQuickLinksAside';
import {
  resolveTenantTenancyAccess,
  tenantReadableTenancyWhere,
} from '@/lib/corporate-tenancy-access';
import { t, toLanguage, type MessageKey } from '@/lib/i18n';



export default async function TenantTenancyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'TENANT') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { id } = await params;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      ...tenantReadableTenancyWhere(session.user.id),
    },
    include: {
      room: {
        include: {
          property: {
            include: {
              landlord: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  phone: true,
                  bankName: true,
                  bankAccountNo: true,
                  bankAccountHolder: true,
                  duitNowQrUrl: true,
                },
              },
              photos: {
                select: { imageUrl: true, caption: true, order: true, createdAt: true },
                orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
                take: 1,
              },
            },
          },
        },
      },
      authorizedSignatoryUser: {
        select: { id: true, name: true, email: true },
      },
      agreement: {
        include: {
          events: { orderBy: { createdAt: 'desc' } },
          revisions: { orderBy: { versionNumber: 'desc' } },
          changeRequests: { orderBy: { createdAt: 'desc' } },
          signatureProofs: { orderBy: { createdAt: 'desc' } },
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
          status: true,
          blockNumber: true,
          blockTimestamp: true,
          lastError: true,
          createdAt: true,
        },
      },
      corporateOccupants: {
        where: { status: { in: ['UNLINKED', 'LINKED'] } },
        include: {
          linkedUser: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
      depositProofs: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, imageUrl: true },
      },
      depositRefund: {
        include: { deductions: { orderBy: { createdAt: 'asc' } } },
      },
      conditionReports: {
        where: {
          type: { in: ['MOVE_OUT', 'MOVE_IN'] },
          OR: [{ status: { not: 'DRAFT' } }, { createdById: session.user.id }],
        },
        select: {
          id: true,
          type: true,
          status: true,
          photos: {
            select: { id: true, room: true, imageUrl: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  });

  const formatDate = (date: Date) => formatCalendarDateUTC(date, lang);

  type RedFlag = {
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    clause: string;
    issue: string;
    recommendation: string;
  };

  let redFlags: RedFlag[] = [];
  if (tenancy?.agreement?.redFlags) {
    try { redFlags = JSON.parse(tenancy.agreement.redFlags); } catch { redFlags = []; }
  }

  let redFlagsMs: RedFlag[] | null = null;
  if (tenancy?.agreement?.redFlagsMs) {
    try { redFlagsMs = JSON.parse(tenancy.agreement.redFlagsMs); } catch { redFlagsMs = null; }
  }

  if (!tenancy) redirect('/dashboard/tenant/tenancy');

  const property = tenancy.room.property;
  const landlord = property.landlord;
  const accessLevel = resolveTenantTenancyAccess(
    {
      tenantId: tenancy.tenantId,
      authorizedSignatoryUserId: tenancy.authorizedSignatoryUserId,
      leasePartyType: tenancy.leasePartyType,
      corporateOccupants: tenancy.corporateOccupants,
    },
    session.user.id,
  );
  const isLinkedCorporateOccupantOnly = accessLevel === 'CORPORATE_OCCUPANT';
  const isCorporate = tenancy.leasePartyType === 'CORPORATE';
  const ended = tenancy.status === 'EXPIRED' || tenancy.status === 'TERMINATED';
  const depositAmountNumber = Number(tenancy.depositAmount);
  const signerLabel =
    tenancy.authorizedSignatoryRole?.trim() || 'authorized signatory';
  const isCurrentUserAuthorizedSignatory =
    !isLinkedCorporateOccupantOnly &&
    (!isCorporate || tenancy.authorizedSignatoryUserId === session.user.id);
  const tenantDisplayName =
    isCorporate && tenancy.companyName
      ? tenancy.companyName
      : (session.user.name ?? 'Tenant');
  const fullAddress = `${property.address}, ${property.city} — ${tenancy.room.label}`;
  const canWithdraw =
    tenancy.status === 'PENDING' &&
    isCurrentUserAuthorizedSignatory &&
    getUnstartedTenancyCancellationBlocker({
      tenancyStatus: tenancy.status,
      depositStatus: tenancy.depositStatus,
      depositAmount: tenancy.depositAmount,
      agreementStatus: tenancy.agreement?.status,
    }) === null;

  const depositProofsWithProxy = tenancy.depositProofs.map((proof) => ({
    id: proof.id,
    imageUrl: depositProofFileHref(proof.id),
    isPdf: isPdfAssetUrl(proof.imageUrl),
  }));

  const cover = getPropertyCover(property.photos ?? []);
  const hasMoveInReport = tenancy.conditionReports.some((r) => r.type === 'MOVE_IN');
  const activeStep = getTenancyStep(
    tenancy.status,
    tenancy.agreement?.status,
    tenancy.depositStatus,
    tenancy.depositAmount,
    { hasMoveInReport },
  );
  const statusInfo = ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'].includes(tenancy.status)
    ? {
        headline: t(`tenancy_headline_${tenancy.status}` as MessageKey, lang),
        description: t(`tenancy_headline_desc_${tenancy.status}` as MessageKey, lang),
      }
    : { headline: tenancy.status, description: '' };
  const deductionEvidencePhotos = tenancy.conditionReports
    .filter((report) => report.type === 'MOVE_OUT')
    .flatMap((report) =>
      report.photos.map((photo) => ({
        id: photo.id,
        area: photo.room,
        imageUrl: conditionPhotoFileHref(photo.id),
      })),
    );

  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow={t('my_tenancy_eyebrow', lang)}
        title={property.address}
        description={`${property.city} · ${tenancy.room.label}`}
        action={
          <Link
            href="/dashboard/tenant/tenancy"
            className="text-sm font-medium text-[#C49A3C] hover:text-[#E8B84B]"
          >
            {t('all_my_tenancies', lang)}
          </Link>
        }
      />

      {isLinkedCorporateOccupantOnly && (
        <div className="mb-6 rounded-xl border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.08)] px-5 py-4">
          <p className="text-sm font-semibold text-[#E8B84B]">
            {t('corp_readonly_banner_title', lang)}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#E8B84B]/80">
            {t('corp_readonly_banner_desc', lang)}
          </p>
        </div>
      )}

      <TenancyStepTimeline activeStep={activeStep} lang={lang} />

      {/* Two-column guided layout */}
      <div className="mb-6 grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        {/* Left: property cover + status */}
        <section className="overflow-hidden rounded-2xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740]">
          <PropertyCover
            address={property.address}
            imageUrl={cover?.imageUrl}
            caption={cover?.caption}
            className="rounded-none border-0"
            heightClassName="h-56"
          />
          <div className="p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Current status</p>
            <h2 className="mt-2 text-xl font-bold text-white">{statusInfo.headline}</h2>
            <p className="mt-2 text-sm text-white/50">{statusInfo.description}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              {tenancy.agreement?.status === 'FINALIZED' && !isLinkedCorporateOccupantOnly && (
                <a
                  href="#agreement-section"
                  className="bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] text-[#1C2740] text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
                >
                  Review Agreement
                </a>
              )}
            </div>
          </div>
        </section>

        <TenancyQuickLinksAside
          lang={lang}
          links={[
            { href: '#agreement-section', label: t('ten_link_agreement', lang), icon: 'agreement', anchor: true },
            { href: getTenantConditionsHref(tenancy.id), label: t('ten_link_conditions', lang), icon: 'conditions' },
            ...(!isLinkedCorporateOccupantOnly
              ? [
                  { href: '/dashboard/tenant/payments', label: t('ten_link_payments', lang), icon: 'payments' as const },
                  { href: tenantMessagesHref(tenancy.id), label: t('ten_link_messages', lang), icon: 'messages' as const },
                  { href: `/dashboard/tenant/maintenance?tenancyId=${encodeURIComponent(tenancy.id)}`, label: t('ten_link_maintenance', lang), icon: 'maintenance' as const },
                ]
              : []),
          ]}
        />
      </div>

      <div className="space-y-5">
        {/* ── Tenancy summary card ───────────────────────────────────────────── */}
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
          <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-4">
            Tenancy Details
          </h2>
          <div className="grid grid-cols-2 gap-4 text-sm mb-5">
            <div>
              <p className="text-white/40">Property</p>
              <p className="font-medium text-white mt-0.5">
                {property.address}
              </p>
              <p className="text-white/40 text-xs">
                {property.city}, {property.state}
              </p>
            </div>
            <div>
              <p className="text-white/40">Room</p>
              <p className="font-medium text-white mt-0.5">
                {tenancy.room.label}
              </p>
              <p className="text-white/40 text-xs capitalize">
                {property.type}
              </p>
            </div>
            <div>
              <p className="text-white/40">Status</p>
              <span
                className={`inline-block mt-0.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
                  tenancy.status === 'ACTIVE'
                    ? 'bg-[rgba(74,222,128,0.12)] text-[#4ade80]'
                    : 'bg-[rgba(251,191,36,0.08)] text-[#facc15]'
                }`}
              >
                {tenancy.status.charAt(0) +
                  tenancy.status.slice(1).toLowerCase()}
              </span>
            </div>
            <div>
              <p className="text-white/40">Tenancy Period</p>
              <p className="font-medium text-white mt-0.5 text-xs">
                {formatDate(tenancy.startDate)} — {formatDate(tenancy.endDate)}
              </p>
            </div>
            <div>
              <p className="text-white/40">Monthly Rent</p>
              <p className="font-medium text-white mt-0.5">
                {formatRM(tenancy.monthlyRent)}
              </p>
            </div>
            <div>
              <p className="text-white/40">Security Deposit</p>
              <p className="font-medium text-white mt-0.5">
                {formatRM(tenancy.depositAmount)}
              </p>
            </div>
          </div>

          <div className="border-t border-[rgba(196,154,60,0.12)] pt-4">
            <p className="text-xs text-white/40 mb-2">Landlord</p>
            <p className="text-sm font-medium text-white/70">{landlord.name}</p>
            <p className="text-xs text-white/40">{landlord.email}</p>
            {landlord.phone && (
              <p className="text-xs text-white/40">{landlord.phone}</p>
            )}
          </div>
        </div>

        {/* ── Corporate lease party & occupant roster ────────────────────────── */}
        {isCorporate && (
          <>
            <CorporateLeasePartyCard
              companyName={tenancy.companyName}
              companyRegistrationNo={tenancy.companyRegistrationNo}
              signatoryName={tenancy.authorizedSignatoryName ?? tenancy.authorizedSignatoryUser?.name ?? 'Authorized signatory'}
              signatoryRole={signerLabel}
              signatoryIc={tenancy.authorizedSignatoryIC}
              signatoryEmail={tenancy.authorizedSignatoryUser?.email}
              maskIc={isLinkedCorporateOccupantOnly}
              lang={lang}
            />
            <CorporateOccupantRosterManager
              tenancyId={tenancy.id}
              initialOccupants={tenancy.corporateOccupants}
              canManage={isCurrentUserAuthorizedSignatory && !ended}
              maskOtherIcs={isLinkedCorporateOccupantOnly}
              currentUserId={session.user.id}
            />
          </>
        )}

        {/* ── Stamp duty estimator ──────────────────────────────────────────── */}
        <StampDutyCalculator
          defaultMonthlyRent={Number(tenancy.monthlyRent)}
          defaultDurationMonths={calculateDurationMonths(tenancy.startDate, tenancy.endDate)}
          compact
        />

        {/* ── Deposit payment section — shown for PENDING and ACTIVE tenancies ── */}
        {!isLinkedCorporateOccupantOnly && (tenancy.status === 'PENDING' || tenancy.status === 'ACTIVE') && (
          <div className="space-y-4">
            <LandlordPaymentInfoCard
              landlordName={landlord.name}
              bankName={landlord.bankName}
              bankAccountNo={landlord.bankAccountNo}
              bankAccountHolder={landlord.bankAccountHolder}
              qrHref={landlord.duitNowQrUrl ? duitNowQrFileHref(landlord.id) : null}
            />
            <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
              <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-4">
                Security Deposit
              </h2>
              <DepositProofUploader
                tenancyId={tenancy.id}
                depositStatus={tenancy.depositStatus}
                depositRejectionReason={tenancy.depositRejectionReason}
                existingProofs={depositProofsWithProxy}
                depositAmount={formatRM(tenancy.depositAmount)}
                depositAmountNumber={depositAmountNumber}
              />
            </div>
          </div>
        )}

        {/* ── Case 2: INVITED — waiting for tenant to accept or decline ──────── */}
        {tenancy.status === 'INVITED' && (
          <div className="space-y-4">
            {isCorporate && (
              <CorporateSignatoryInvitationCard
                companyName={tenancy.companyName ?? 'Corporate lease party'}
                authorizedSignatoryName={
                  tenancy.authorizedSignatoryName ?? 'Authorized signatory'
                }
                isCurrentUserAuthorizedSignatory={
                  isCurrentUserAuthorizedSignatory
                }
              />
            )}
            {isCurrentUserAuthorizedSignatory ? (
              <TenantInvitationActions tenancyId={tenancy.id} />
            ) : (
              <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                Waiting for the authorized signatory ({signerLabel}) to respond to this corporate invitation.
              </div>
            )}
          </div>
        )}

        {/* ── Agreement section wrapper (anchor works across all statuses) ───── */}
        <div id="agreement-section" className="space-y-5 scroll-mt-6">
          {/* ── Case 3: No agreement generated yet ────────────────────────────── */}
          {tenancy.status === 'PENDING' && !tenancy.agreement && (
            <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
              <div className="text-center py-6">
                <svg className="w-10 h-10 text-white/20 mb-3 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-white/70 font-semibold">
                  Agreement not ready yet
                </p>
                <p className="text-white/40 text-sm mt-1 max-w-sm mx-auto">
                  Your landlord is preparing the tenancy agreement. It will appear
                  here once they have finalised it.
                </p>
              </div>
              {canWithdraw && (
                <div className="border-t border-[rgba(196,154,60,0.12)] pt-4 flex justify-end">
                  <TenantWithdrawButton tenancyId={tenancy.id} />
                </div>
              )}
            </div>
          )}

          {/* ── Case 4: DRAFT ──────────────────────────────────────────────────── */}
          {tenancy.agreement?.status === 'DRAFT' && (
            <div className="bg-[rgba(251,191,36,0.08)] border border-[rgba(251,191,36,0.25)] rounded-xl px-5 py-4">
              <p className="text-[#facc15] font-semibold text-sm">
                Agreement under review
              </p>
              <p className="text-[#facc15]/70 text-xs mt-0.5">
                Your landlord is reviewing the AI-generated agreement. It will
                appear here once they finalise it.
              </p>
              {canWithdraw && (
                <div className="mt-3 pt-3 border-t border-[rgba(251,191,36,0.2)] flex justify-end">
                  <TenantWithdrawButton tenancyId={tenancy.id} />
                </div>
              )}
            </div>
          )}

          {/* ── Case 4: NEGOTIATING ────────────────────────────────────────────── */}
          {tenancy.agreement?.status === 'NEGOTIATING' && (
            isLinkedCorporateOccupantOnly ? (
              <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                {t('corp_readonly_agreement_pending', lang)}
              </div>
            ) : (
              <>
                <div className="bg-[rgba(196,154,60,0.08)] border border-[rgba(196,154,60,0.2)] rounded-xl px-5 py-4">
                  <p className="text-[#E8B84B] font-semibold text-sm">
                    Change request sent
                  </p>
                  <p className="text-[#C49A3C] text-xs mt-1">
                    Your landlord has been notified. They will revise the agreement
                    and send you a new version to review.
                  </p>
                  {tenancy.agreement.negotiationNotes && (
                    <div className="mt-3 bg-[#1C2740] rounded-lg border border-[rgba(196,154,60,0.15)] px-4 py-3">
                      <p className="text-xs text-white/40 mb-1">Your request:</p>
                      <p className="text-sm text-white/70">
                        {tenancy.agreement.negotiationNotes}
                      </p>
                    </div>
                  )}
                </div>
                <AgreementViewer
                  agreementId={tenancy.agreement.id}
                  status={tenancy.agreement.status}
                  rawContent={tenancy.agreement.rawContent}
                  plainLanguageSummary={tenancy.agreement.plainLanguageSummary}
                  plainLanguageSummaryMs={tenancy.agreement.plainLanguageSummaryMs}
                  redFlags={redFlags}
                  redFlagsMs={redFlagsMs}
                  tenantName={tenantDisplayName}
                  propertyAddress={fullAddress}
                  readOnly
                  events={tenancy.agreement.events}
                  revisions={tenancy.agreement.revisions}
                  changeRequests={tenancy.agreement.changeRequests}
                />
                {canWithdraw && (
                  <div className="flex justify-end">
                    <TenantWithdrawButton tenancyId={tenancy.id} />
                  </div>
                )}
              </>
            )
          )}

          {/* ── Case 5: PENDING_SIGNATURE_PROOF ────────────────────────────────── */}
          {tenancy.agreement?.status === 'PENDING_SIGNATURE_PROOF' && (
            isLinkedCorporateOccupantOnly ? (
              <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                {t('corp_readonly_agreement_pending', lang)}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="bg-[rgba(196,154,60,0.08)] border border-[rgba(196,154,60,0.2)] rounded-xl px-5 py-4">
                  <p className="text-[#E8B84B] font-semibold text-sm">
                    Digital signature recorded
                  </p>
                  <p className="text-[#C49A3C] text-xs mt-0.5">
                    Your digital signature has been stored, but the tenancy will
                    only start after the signed hard-copy agreement is uploaded and
                    approved by the landlord.
                  </p>
                </div>
                <AgreementViewer
                  agreementId={tenancy.agreement.id}
                  status={tenancy.agreement.status}
                  rawContent={tenancy.agreement.rawContent}
                  plainLanguageSummary={tenancy.agreement.plainLanguageSummary}
                  plainLanguageSummaryMs={tenancy.agreement.plainLanguageSummaryMs}
                  redFlags={redFlags}
                  redFlagsMs={redFlagsMs}
                  tenantName={tenantDisplayName}
                  propertyAddress={fullAddress}
                  readOnly
                  events={tenancy.agreement.events}
                  revisions={tenancy.agreement.revisions}
                  changeRequests={tenancy.agreement.changeRequests}
                />
                {isCurrentUserAuthorizedSignatory ? (
                  <TenantAgreementSignatureProofUploader
                    agreementId={tenancy.agreement.id}
                    status="PENDING_SIGNATURE_PROOF"
                    isCorporate={isCorporate}
                    signerLabel={signerLabel}
                    proofs={tenancy.agreement.signatureProofs.map((proof) => ({
                      id: proof.id,
                      originalName: proof.originalName,
                      mimeType: proof.mimeType,
                      fileSize: proof.fileSize,
                      status: proof.status,
                      rejectionReason: proof.rejectionReason,
                      createdAt: proof.createdAt,
                      reviewedAt: proof.reviewedAt,
                    }))}
                  />
                ) : (
                  <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                    Only the authorized signatory ({signerLabel}) can upload signed hard-copy proof for this corporate agreement.
                  </div>
                )}
              </div>
            )
          )}

          {tenancy.agreement?.status === 'SIGNED' && (
            <>
              <div className="bg-[rgba(74,222,128,0.12)] border border-[rgba(74,222,128,0.3)] rounded-xl px-5 py-4">
                <p className="text-[#4ade80] font-semibold text-sm">
                  {tenancy.status === 'ACTIVE'
                    ? 'Agreement fully approved — Tenancy is active'
                    : tenancy.status === 'PENDING'
                      ? 'Agreement fully approved — Waiting for security deposit'
                      : 'Agreement fully approved'}
                </p>
                <p className="text-[#4ade80]/70 text-xs mt-0.5">
                  {tenancy.status === 'ACTIVE'
                    ? 'Your digital signature and hard-copy proof have both been approved. Your tenancy is now live and your payment schedule has been generated.'
                    : tenancy.status === 'PENDING'
                      ? 'Your digital signature and hard-copy proof are complete. Upload and get your security deposit approved to activate this tenancy.'
                      : 'This signed agreement remains archived as your tenancy record.'}
                </p>
              </div>
              <AgreementViewer
                agreementId={tenancy.agreement.id}
                status={tenancy.agreement.status}
                rawContent={tenancy.agreement.rawContent}
                plainLanguageSummary={tenancy.agreement.plainLanguageSummary}
                plainLanguageSummaryMs={tenancy.agreement.plainLanguageSummaryMs}
                redFlags={redFlags}
                redFlagsMs={redFlagsMs}
                tenantName={tenantDisplayName}
                propertyAddress={fullAddress}
                readOnly
                contentHash={tenancy.agreement.contentHash}
                signedAt={tenancy.agreement.signedAt}
                signedByIp={tenancy.agreement.signedByIp}
                txHash={tenancy.agreement.txHash}
                events={tenancy.agreement.events}
                revisions={isLinkedCorporateOccupantOnly ? [] : tenancy.agreement.revisions}
                changeRequests={isLinkedCorporateOccupantOnly ? [] : tenancy.agreement.changeRequests}
              />
            </>
          )}

          {/* ── Case 6: FINALIZED ─────────────────────────────────────────────── */}
          {tenancy.agreement?.status === 'FINALIZED' && (
            isLinkedCorporateOccupantOnly ? (
              <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                {t('corp_readonly_agreement_pending', lang)}
              </div>
            ) : (
              <div className="space-y-5">
                <AgreementViewer
                  agreementId={tenancy.agreement.id}
                  status={tenancy.agreement.status}
                  rawContent={tenancy.agreement.rawContent}
                  plainLanguageSummary={tenancy.agreement.plainLanguageSummary}
                  plainLanguageSummaryMs={tenancy.agreement.plainLanguageSummaryMs}
                  redFlags={redFlags}
                  redFlagsMs={redFlagsMs}
                  tenantName={tenantDisplayName}
                  propertyAddress={fullAddress}
                  readOnly
                  events={tenancy.agreement.events}
                  revisions={tenancy.agreement.revisions}
                  changeRequests={tenancy.agreement.changeRequests}
                />
                {isCurrentUserAuthorizedSignatory ? (
                  <TenantAgreementActions
                    agreementId={tenancy.agreement.id}
                    currentVersion={tenancy.agreement.revisions[0]?.versionNumber ?? 1}
                    isCorporate={isCorporate}
                    signerLabel={signerLabel}
                  />
                ) : (
                  <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4 text-xs text-[#C49A3C]">
                    Only the authorized signatory ({signerLabel}) can sign or request changes to this corporate agreement.
                  </div>
                )}
                {canWithdraw && (
                  <div className="flex justify-end">
                    <TenantWithdrawButton tenancyId={tenancy.id} />
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Deposit settlement — shown when landlord has initiated the process */}
        {tenancy.depositRefund && (
          <TenantDepositReview
            readOnly={isLinkedCorporateOccupantOnly}
            refund={{
              id: tenancy.depositRefund.id,
              status: tenancy.depositRefund.status,
              originalAmount: Number(tenancy.depositRefund.originalAmount),
              refundAmount: Number(tenancy.depositRefund.refundAmount),
              paidAt: tenancy.depositRefund.paidAt?.toISOString() ?? null,
              paidProofUrl: tenancy.depositRefund.paidProofUrl
                ? refundProofFileHref(tenancy.depositRefund.id)
                : null,
              paidProofIsPdf: isPdfAssetUrl(tenancy.depositRefund.paidProofUrl),
              deductions: attachEvidencePhotosToDeductions(
                tenancy.depositRefund.deductions.map((d) => ({
                  id: d.id,
                  reason: d.reason,
                  amount: Number(d.amount),
                  status: d.status,
                  tenantDisputeNote: d.tenantDisputeNote,
                  photoIds: d.photoIds,
                })),
                deductionEvidencePhotos,
              ),
            }}
          />
        )}

        {/* End-of-tenancy status card */}
        {ended && !tenancy.depositRefund && depositAmountNumber > 0 && (
          <div className="bg-[#0f172a] border border-[rgba(196,154,60,0.15)] rounded-xl px-5 py-4">
            <p className="font-semibold text-white/70 text-sm">
              {tenancy.status === 'TERMINATED' ? 'Tenancy Terminated' : 'Tenancy Expired'}
            </p>
            <p className="text-white/40 text-xs mt-1">
              Your landlord will initiate the deposit settlement process. You will be notified when it is ready for your review.
            </p>
          </div>
        )}

        {/* Stage 1: On-Chain Proofs & Dispute Evidence Bundle */}
        {tenancy.status !== 'INVITED' && (
          <TenancyBlockchainPanel
            tenancyId={tenancy.id}
            initialAnchors={buildTenancyAnchorItems(tenancy.blockchainAnchors, tenancy.agreement)}
            readOnly={isLinkedCorporateOccupantOnly}
          />
        )}

        {tenancy.agreement?.signedAt && (
          <LhdnStampCertificateCard
            agreementId={tenancy.agreement.id}
            signedAtIso={tenancy.agreement.signedAt.toISOString()}
            monthlyRent={Number(tenancy.monthlyRent)}
            durationMonths={calculateDurationMonths(tenancy.startDate, tenancy.endDate)}
            canRemove={tenancy.agreement.stampUploadedById === session.user.id}
            readOnly={isLinkedCorporateOccupantOnly}
            initialCertificateUrl={
              tenancy.agreement.stampCertificateUrl
                ? stampCertificateFileHref(tenancy.agreement.id)
                : null
            }
            initialSha256={tenancy.agreement.stampCertificateSha256}
            initialReference={tenancy.agreement.stampCertificateReference}
            initialDutyPaidAmount={
              tenancy.agreement.stampDutyPaidAmount !== null
                ? Number(tenancy.agreement.stampDutyPaidAmount)
                : null
            }
            initialStampedAtIso={tenancy.agreement.stampedAt?.toISOString() ?? null}
          />
        )}
      </div>
    </div>
  );
}
