import { getCachedSession } from '@/lib/serverSession';
import { redirect, notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import AddRoomForm from '@/components/ui/AddRoomForm';
import PropertyPhotoUploader from '@/components/ui/PropertyPhotoUploader';
import PropertyPhotoGallery from '@/components/ui/PropertyPhotoGallery';
import DeletePropertyButton from '@/components/ui/DeletePropertyButton';
import DeleteRoomButton from '@/components/ui/DeleteRoomButton';
import PropertyCover from '@/components/ui/PropertyCover';
import { PageHeader, SectionCard, StatCard } from '@/components/ui/RedesignPrimitives';
import { getOccupancySummary, getPropertyCover } from '@/lib/uiRedesign';
import { formatRM } from '@/lib/money';
import { statusLabel, t, tc, toLanguage } from '@/lib/i18n';

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { id } = await params;

  const property = await prisma.property.findFirst({
    where: { id, landlordId: session.user.id },
    include: {
      photos: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
      rooms: {
        include: {
          tenancies: {
            where: { status: { in: ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'] } },
            include: {
              tenant: { select: { name: true, email: true } },
              agreement: { select: { status: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!property) notFound();

  const ACTIVE_STATUSES = ['INVITED', 'PENDING', 'ACTIVE'] as const;
  const totalRooms = property.rooms.length;
  const occupiedRooms = property.rooms.filter((r) => {
    const ten = r.tenancies[0] ?? null;
    return ten !== null && (ACTIVE_STATUSES as readonly string[]).includes(ten.status);
  }).length;

  const cover = getPropertyCover(property.photos);
  const occupancy = getOccupancySummary({ totalRooms, occupiedRooms }, lang);

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow={t('prop_detail_eyebrow', lang)}
        title={property.address}
        description={`${property.city}, ${property.state} ${property.postcode}`}
        action={
          <div className="flex items-center gap-2">
            <Link
              href={`/dashboard/landlord/properties/${property.id}/edit`}
              className="rounded-lg border border-[rgba(196,154,60,0.3)] px-4 py-2 text-sm font-semibold text-[#C49A3C] transition-colors hover:bg-[rgba(196,154,60,0.08)]"
            >
              {t('prop_detail_edit', lang)}
            </Link>
            <DeletePropertyButton propertyId={property.id} propertyAddress={property.address} />
          </div>
        }
      />

      {property.rejectedReason ? (
        <div className="mb-6 rounded-xl border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-5 py-4 text-sm text-[#f87171]">
          <p className="font-semibold">{t('prop_detail_rejected_title', lang)}</p>
          <p className="mt-1 text-xs">{t('prop_detail_rejected_feedback', lang, { reason: property.rejectedReason })}</p>
          <Link
            href={`/dashboard/landlord/properties/${property.id}/edit`}
            className="mt-2 inline-block text-xs font-semibold underline"
          >
            {t('prop_detail_rejected_cta', lang)}
          </Link>
        </div>
      ) : (
        !property.isVerified && (
          <div className="mb-6 rounded-xl border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] px-5 py-3 text-xs font-medium text-[#facc15]">
            {t('prop_detail_pending_notice', lang)}
          </div>
        )
      )}

      <div className="mb-6 overflow-hidden rounded-2xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740]">
        <PropertyCover
          address={property.address}
          imageUrl={cover?.imageUrl}
          caption={cover?.caption}
          className="rounded-none border-0"
          heightClassName="h-64"
        />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <StatCard label={t('prop_detail_stat_type', lang)} value={property.type} />
          <StatCard
            label={t('prop_detail_stat_occupancy', lang)}
            value={occupancy.label}
            tone={occupancy.tone === 'success' ? 'green' : occupancy.tone === 'warning' ? 'amber' : 'default'}
          />
          <StatCard label={t('prop_stat_rooms', lang)} value={totalRooms} />
        </div>
      </div>

      <div className="space-y-5">
        <SectionCard title={t('prop_detail_photos_title', lang)}>
          <PropertyPhotoGallery propertyId={property.id} photos={property.photos} />
          <div className="mt-4 border-t border-[rgba(196,154,60,0.1)] pt-4">
            <p className="mb-3 text-xs font-medium text-white/50">{t('prop_detail_add_photo', lang)}</p>
            <PropertyPhotoUploader propertyId={property.id} />
          </div>
        </SectionCard>

        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
          <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-4">
            {t('prop_detail_info_title', lang)}
          </h2>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-white/40">{t('prop_detail_type', lang)}</p>
              <p className="font-medium text-white mt-0.5">
                {property.type}
              </p>
            </div>
            {property.description && (
              <div className="col-span-2">
                <p className="text-white/40">{t('prop_detail_description', lang)}</p>
                <p className="font-medium text-white mt-0.5">
                  {property.description}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider">
              {t('prop_detail_rooms_heading', lang, { count: totalRooms })}
            </h2>
            {totalRooms === 0 && (
              <p className="text-xs text-[#E8B84B] font-medium">
                {t('prop_detail_rooms_hint', lang)}
              </p>
            )}
          </div>

          {totalRooms === 0 && (
            <div className="text-center py-6 mb-5">
              <svg className="w-8 h-8 text-white/30 mb-2 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
              </svg>
              <p className="text-white/60 font-medium text-sm">
                {t('prop_detail_no_rooms_title', lang)}
              </p>
              <p className="text-white/40 text-xs mt-1">
                {t('prop_detail_no_rooms_desc', lang)}
              </p>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2 mb-5">
            {property.rooms.map((room) => {
              const currentTenancy = room.tenancies[0] ?? null;
              const isOccupied = currentTenancy !== null && (ACTIVE_STATUSES as readonly string[]).includes(currentTenancy.status);

              return (
                <div
                  key={room.id}
                  className={`border rounded-xl p-5 ${isOccupied ? 'border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)]' : 'border-[rgba(196,154,60,0.15)] bg-[#1C2740]'}`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="font-semibold text-white">
                        {room.label}
                      </p>
                      <p className="text-xs text-white/40 mt-0.5">
                        {tc('prop_detail_bathroom', room.bathrooms, lang)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#C49A3C] font-bold">
                        {formatRM(room.rentAmount)}
                      </p>
                      <p className="text-xs text-white/40">{t('prop_detail_per_month', lang)}</p>
                    </div>
                  </div>

                  {isOccupied && currentTenancy ? (
                    <div className="bg-[#1C2740] rounded-lg border border-[rgba(74,222,128,0.25)] p-3 mb-3">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-6 h-6 rounded-full bg-[rgba(196,154,60,0.1)] flex items-center justify-center text-xs font-bold text-[#C49A3C]">
                          {currentTenancy.tenant.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-white">
                            {currentTenancy.tenant.name}
                          </p>
                          <p className="text-xs text-white/40">
                            {currentTenancy.tenant.email}
                          </p>
                        </div>
                        <span
                          className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full ${
                            currentTenancy.status === 'ACTIVE'
                              ? 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]'
                              : currentTenancy.status === 'INVITED'
                                ? 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C]'
                                : 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]'
                          }`}
                        >
                          {statusLabel('tenancy', currentTenancy.status, lang)}
                        </span>
                      </div>
                      <Link
                        href={`/dashboard/landlord/tenancies/${currentTenancy.id}`}
                        className="text-xs text-[#C49A3C] hover:underline font-medium"
                      >
                        {t('prop_detail_view_tenancy', lang)}
                      </Link>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-white/40 font-medium">
                          {t('prop_detail_vacant', lang)}
                        </span>
                        {currentTenancy && (
                          <Link
                            href={`/dashboard/landlord/tenancies/${currentTenancy.id}`}
                            className="text-xs text-white/40 hover:text-[#C49A3C] transition-colors"
                          >
                            {t('prop_detail_view_last_tenancy', lang)}
                          </Link>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <DeleteRoomButton roomId={room.id} roomLabel={room.label} />
                        <Link
                          href={`/dashboard/landlord/tenancies/new?roomId=${room.id}`}
                          className="bg-[rgba(74,222,128,0.1)] border border-[rgba(74,222,128,0.25)] hover:opacity-90 text-[#4ade80] text-xs font-semibold px-4 py-2 rounded-lg transition-colors"
                        >
                          {t('prop_detail_create_tenancy', lang)}
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <AddRoomForm propertyId={property.id} />
        </div>
      </div>
    </div>
  );
}
