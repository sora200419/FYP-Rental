// src/app/(dashboard)/dashboard/landlord/tenancies/[id]/conditions/compare/page.tsx
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { getDeletedTenancyRedirectUrl } from '@/lib/landlordTenancyRedirect'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import ConditionComparisonView from '@/components/ui/ConditionComparisonView'
import { groupPhotosForComparison } from '@/lib/compareConditionReports'
import { conditionPhotoFileHref } from '@/lib/privateFiles'
import { t, toLanguage } from '@/lib/i18n'

export default async function LandlordCompareConditionsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'LANDLORD') redirect('/login')
  const lang = toLanguage(session.user.language)

  const { id: tenancyId } = await params

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      room: { property: { landlordId: session.user.id } },
    },
    include: {
      room: {
        include: {
          property: { select: { address: true, city: true } },
        },
      },
      tenant: { select: { name: true } },
    },
  })

  if (!tenancy) redirect(await getDeletedTenancyRedirectUrl(tenancyId, session.user.id))

  const [moveInReport, moveOutReport] = await Promise.all([
    prisma.conditionReport.findFirst({
      where: {
        tenancyId,
        type: 'MOVE_IN',
        OR: [{ status: { not: 'DRAFT' } }, { createdById: session.user.id }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { name: true } },
        photos: {
          select: {
            id: true,
            room: true,
            imageUrl: true,
            caption: true,
            capturedAt: true,
            cameraModel: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    prisma.conditionReport.findFirst({
      where: {
        tenancyId,
        type: 'MOVE_OUT',
        OR: [{ status: { not: 'DRAFT' } }, { createdById: session.user.id }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { name: true } },
        photos: {
          select: {
            id: true,
            room: true,
            imageUrl: true,
            caption: true,
            capturedAt: true,
            cameraModel: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
  ])

  if (!moveInReport || !moveOutReport) {
    redirect(`/dashboard/landlord/tenancies/${tenancyId}/conditions`)
  }

  const comparison = groupPhotosForComparison(
    moveInReport.photos.map((p) => ({
      ...p,
      imageUrl: conditionPhotoFileHref(p.id),
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
    })),
    moveOutReport.photos.map((p) => ({
      ...p,
      imageUrl: conditionPhotoFileHref(p.id),
      capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
    })),
  )
  const backHref = `/dashboard/landlord/tenancies/${tenancyId}/conditions`
  const propertyLabel = `${tenancy.room.property.address}, ${tenancy.room.property.city}`
  const tenantDisplayName =
    tenancy.leasePartyType === 'CORPORATE' && tenancy.companyName
      ? tenancy.companyName
      : (tenancy.tenant.name ?? t('cond_fallback_tenant', lang))

  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-white/40 mb-6">
        <Link href="/dashboard/landlord/tenancies" className="hover:text-[#C49A3C] transition-colors">
          {t('nav_tenancies', lang)}
        </Link>
        <span>/</span>
        <Link href={`/dashboard/landlord/tenancies/${tenancyId}`} className="hover:text-[#C49A3C] transition-colors">
          {tenancy.room.property.address}
        </Link>
        <span>/</span>
        <Link href={backHref} className="hover:text-[#C49A3C] transition-colors">
          {t('cond_breadcrumb_reports', lang)}
        </Link>
        <span>/</span>
        <span className="text-white/70 font-medium">{t('cond_breadcrumb_compare', lang)}</span>
      </div>

      <ConditionComparisonView
        moveInReport={{
          createdAt: moveInReport.createdAt.toISOString(),
          createdByName: moveInReport.createdBy.name ?? t('cond_unknown', lang),
          status: moveInReport.status,
          photoCount: moveInReport.photos.length,
          electricityMeterKwh: moveInReport.electricityMeterKwh !== null ? Number(moveInReport.electricityMeterKwh) : null,
          waterMeterM3: moveInReport.waterMeterM3 !== null ? Number(moveInReport.waterMeterM3) : null,
          meterNotes: moveInReport.meterNotes,
        }}
        moveOutReport={{
          createdAt: moveOutReport.createdAt.toISOString(),
          createdByName: moveOutReport.createdBy.name ?? t('cond_unknown', lang),
          status: moveOutReport.status,
          photoCount: moveOutReport.photos.length,
          electricityMeterKwh: moveOutReport.electricityMeterKwh !== null ? Number(moveOutReport.electricityMeterKwh) : null,
          waterMeterM3: moveOutReport.waterMeterM3 !== null ? Number(moveOutReport.waterMeterM3) : null,
          meterNotes: moveOutReport.meterNotes,
        }}
        comparison={comparison}
        backHref={backHref}
        propertyLabel={propertyLabel}
        tenantName={tenantDisplayName}
      />
    </div>
  )
}
