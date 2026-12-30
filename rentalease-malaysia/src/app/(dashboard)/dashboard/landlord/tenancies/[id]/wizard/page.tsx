import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getDeletedTenancyRedirectUrl } from '@/lib/landlordTenancyRedirect';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { WizardContainer } from '@/components/wizard/WizardContainer';
import { t, toLanguage } from '@/lib/i18n';

export default async function WizardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { id } = await params;

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      room: { property: { landlordId: session.user.id } },
    },
    include: {
      room: {
        include: { property: { select: { address: true, city: true } } },
      },
      tenant: { select: { name: true } },
      agreementPreferences: true,
      agreement: { select: { status: true } },
    },
  });

  if (!tenancy) redirect(await getDeletedTenancyRedirectUrl(id, session.user.id));

  // Guard: wizard only accessible for PENDING status (tenant accepted)
  if (tenancy.status === 'INVITED') {
    redirect(`/dashboard/landlord/tenancies/${id}`);
  }
  if (tenancy.status === 'EXPIRED' || tenancy.status === 'TERMINATED') {
    redirect(`/dashboard/landlord/tenancies/${id}`);
  }
  // Once signed, "Complete & Generate" would overwrite the signed agreement.
  if (
    tenancy.agreement?.status === 'SIGNED' ||
    tenancy.agreement?.status === 'PENDING_SIGNATURE_PROOF'
  ) {
    redirect(`/dashboard/landlord/tenancies/${id}`);
  }

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-white/40 mb-6">
        <Link href="/dashboard/landlord/tenancies" className="hover:text-[#C49A3C] transition-colors">
          {t('nav_tenancies', lang)}
        </Link>
        <span>/</span>
        <Link
          href={`/dashboard/landlord/tenancies/${id}`}
          className="hover:text-[#C49A3C] transition-colors"
        >
          {tenancy.room.property.address} — {tenancy.room.label}
        </Link>
        <span>/</span>
        <span className="text-white/70 font-medium">{t('wiz_title', lang)}</span>
      </div>

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">{t('wiz_title', lang)}</h1>
        <p className="text-white/50 text-sm mt-1">
          <span className="font-medium">{t('wiz_tenant_named', lang, { name: tenancy.tenant.name })}</span>
          {' · '}
          {tenancy.room.property.address}, {tenancy.room.property.city}
        </p>
        {tenancy.agreementPreferences && !tenancy.agreementPreferences.isComplete && (
          <div className="mt-3 bg-[rgba(251,191,36,0.08)] border border-[rgba(251,191,36,0.25)] rounded-lg px-4 py-3 text-sm text-[#E8B84B]">
            {t('wiz_draft_banner', lang)}
          </div>
        )}
      </div>

      <WizardContainer
        tenancyId={id}
        roomMeta={{
          wifiIncluded: tenancy.room.wifiIncluded,
          waterIncluded: tenancy.room.waterIncluded,
          electricIncluded: tenancy.room.electricIncluded,
        }}
        existingPreferences={
          tenancy.agreementPreferences
            ? {
                ...tenancy.agreementPreferences,
                // Prisma Decimal cannot cross the server→client boundary — convert to number
                petsDeposit: tenancy.agreementPreferences.petsDeposit !== null
                  ? Number(tenancy.agreementPreferences.petsDeposit)
                  : null,
                latePenaltyAmount: tenancy.agreementPreferences.latePenaltyAmount !== null
                  ? Number(tenancy.agreementPreferences.latePenaltyAmount)
                  : null,
                rentIncreasePercent: tenancy.agreementPreferences.rentIncreasePercent !== null
                  ? Number(tenancy.agreementPreferences.rentIncreasePercent)
                  : null,
                minorRepairThreshold: Number(tenancy.agreementPreferences.minorRepairThreshold),
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              } as any
            : null
        }
      />
    </div>
  );
}
