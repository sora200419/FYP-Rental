import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import PropertyCover from '@/components/ui/PropertyCover';
import { EmptyState, PageHeader, StatCard } from '@/components/ui/RedesignPrimitives';
import PaginationNav from '@/components/ui/PaginationNav';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { getOccupancySummary, getPropertyCover } from '@/lib/uiRedesign';
import { t, tc, toLanguage } from '@/lib/i18n';

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const params = await searchParams;
  const requestedPage = parsePageParam(params.page);
  const pageSize = 12;

  const [totalProperties, pendingVerification, totalRooms, occupiedRooms, landlord] =
    await Promise.all([
      prisma.property.count({ where: { landlordId: session.user.id } }),
      prisma.property.count({
        where: { landlordId: session.user.id, isVerified: false },
      }),
      prisma.room.count({
        where: { property: { landlordId: session.user.id } },
      }),
      prisma.room.count({
        where: {
          property: { landlordId: session.user.id },
          tenancies: { some: { status: { in: ['INVITED', 'PENDING', 'ACTIVE'] } } },
        },
      }),
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { isVerified: true, icNumber: true },
      }),
    ]);

  const pagination = buildPaginationMeta({
    total: totalProperties,
    page: requestedPage,
    pageSize,
  });

  const properties = await prisma.property.findMany({
    where: { landlordId: session.user.id },
    include: {
      photos: {
        select: { imageUrl: true, caption: true, order: true, createdAt: true },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        take: 1,
      },
      rooms: {
        include: {
          tenancies: {
            where: { status: { in: ['INVITED', 'PENDING', 'ACTIVE'] } },
            select: { id: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    skip: pagination.skip,
    take: pagination.pageSize,
  });

  const isVerified = landlord?.isVerified ?? false;
  const hasIc = !!landlord?.icNumber;

  return (
    <div>
      {!isVerified && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] px-4 py-3 text-sm text-[#facc15]">
          <svg className="mt-0.5 h-4 w-4 shrink-0 text-[#facc15]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div>
            <p className="font-semibold">{t('prop_unverified_title', lang)}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#facc15]">
              {hasIc
                ? <>{t('prop_unverified_has_ic_prefix', lang)}<Link href="/dashboard/kyc" className="font-medium underline">{t('prop_unverified_kyc_link', lang)}</Link>{t('prop_unverified_has_ic_suffix', lang)}</>
                : <>{t('prop_unverified_no_ic_prefix', lang)}<Link href="/dashboard/profile" className="font-medium underline">{t('prop_unverified_profile_link', lang)}</Link>{t('prop_unverified_no_ic_suffix', lang)}</>
              }
            </p>
          </div>
        </div>
      )}

      <PageHeader
        eyebrow={t('prop_eyebrow', lang)}
        title={t('prop_title', lang)}
        description={tc('prop_portfolio_count', totalProperties, lang)}
        action={
          isVerified && (
            <Link
              href="/dashboard/landlord/properties/new"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90"
            >
              {t('prop_add_btn', lang)}
            </Link>
          )
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={t('prop_stat_properties', lang)} value={totalProperties} tone="blue" />
        <StatCard label={t('prop_stat_rooms', lang)} value={totalRooms} />
        <StatCard label={t('prop_stat_occupied', lang)} value={occupiedRooms} detail={t('occ_available_detail', lang, { count: totalRooms - occupiedRooms })} tone="green" />
        <StatCard
          label={t('prop_stat_pending_verif', lang)}
          value={pendingVerification}
          tone={pendingVerification > 0 ? 'amber' : 'default'}
        />
      </div>

      {properties.length === 0 ? (
        <EmptyState
          title={t('prop_empty_title', lang)}
          description={
            isVerified
              ? t('prop_empty_desc_verified', lang)
              : t('prop_empty_desc_unverified', lang)
          }
          action={
            isVerified && (
              <Link
                href="/dashboard/landlord/properties/new"
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90"
              >
                {t('prop_add_btn', lang)}
              </Link>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {properties.map((property) => {
            const cover = getPropertyCover(property.photos);
            const propertyTotalRooms = property.rooms.length;
            const propertyOccupiedRooms = property.rooms.filter((r) => r.tenancies.length > 0).length;
            const noRooms = propertyTotalRooms === 0;
            const occupancy = getOccupancySummary(
              { totalRooms: propertyTotalRooms, occupiedRooms: propertyOccupiedRooms },
              lang,
            );

            const occupancyPill =
              occupancy.tone === 'success'
                ? 'bg-[rgba(74,222,128,0.12)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.3)] ring-inset'
                : occupancy.tone === 'muted'
                  ? 'bg-white/8 text-white/40 ring-1 ring-[rgba(196,154,60,0.15)] ring-inset'
                  : occupancy.tone === 'warning'
                    ? 'bg-[rgba(251,191,36,0.08)] text-[#facc15] ring-1 ring-[rgba(251,191,36,0.25)] ring-inset'
                    : 'bg-white/8 text-white/50 ring-1 ring-[rgba(196,154,60,0.15)] ring-inset';

            return (
              <article key={property.id} className="overflow-hidden rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] transition-colors hover:border-[rgba(196,154,60,0.3)]">
                <div className="relative">
                  <PropertyCover
                    address={property.address}
                    imageUrl={cover?.imageUrl}
                    caption={cover?.caption}
                    className="rounded-t-xl"
                    heightClassName="h-44"
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-2">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${occupancyPill}`}>
                      {occupancy.label}
                    </span>
                    {property.rejectedReason ? (
                      <span className="inline-flex items-center rounded-full bg-[rgba(248,113,113,0.12)] px-2.5 py-1 text-xs font-semibold text-[#f87171] ring-1 ring-[rgba(248,113,113,0.3)] ring-inset">
                        {t('prop_badge_not_approved', lang)}
                      </span>
                    ) : (
                      !property.isVerified && (
                        <span className="inline-flex items-center rounded-full bg-[rgba(251,191,36,0.08)] px-2.5 py-1 text-xs font-semibold text-[#facc15] ring-1 ring-[rgba(251,191,36,0.25)] ring-inset">
                          {t('prop_badge_pending_verif', lang)}
                        </span>
                      )
                    )}
                  </div>
                </div>

                <div className="p-5">
                  {property.rejectedReason ? (
                    <div className="mb-3 rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-3 py-2">
                      <p className="text-xs font-medium text-[#f87171]">{t('prop_alert_not_approved', lang)}</p>
                    </div>
                  ) : (
                    !property.isVerified && (
                      <div className="mb-3 rounded-lg border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] px-3 py-2">
                        <p className="text-xs font-medium text-[#facc15]">{t('prop_alert_pending_admin', lang)}</p>
                      </div>
                    )
                  )}

                  <p className="text-sm font-semibold leading-snug text-white">{property.address}</p>
                  <p className="mt-0.5 text-xs text-white/40">
                    {property.city}, {property.state} {property.postcode}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs text-white/50">
                    <span className="capitalize">{property.type}</span>
                    <span>{tc('prop_room_count', propertyTotalRooms, lang)}</span>
                  </div>

                  <div className="mt-4 border-t border-[rgba(196,154,60,0.12)] pt-4">
                    <Link
                      href={`/dashboard/landlord/properties/${property.id}`}
                      className="block rounded-lg py-1.5 text-center text-sm font-medium text-[#C49A3C] transition-colors hover:bg-[rgba(196,154,60,0.1)] hover:text-[#E8B84B]"
                    >
                      {noRooms ? t('prop_action_add_rooms', lang) : t('prop_action_manage', lang)}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <PaginationNav
        basePath="/dashboard/landlord/properties"
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        itemLabel={t('prop_items_label', lang)}
        lang={lang}
      />
    </div>
  );
}
