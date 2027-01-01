import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import NewTenancyForm from './NewTenancyForm';
import Link from 'next/link';
import { formatRM } from '@/lib/money';
import { t, toLanguage } from '@/lib/i18n';

export default async function NewTenancyPage({
  searchParams,
}: {
  searchParams: Promise<{ roomId?: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { roomId } = await searchParams;

  if (!roomId) {
    return (
      <div className="max-w-2xl">
        <div className="bg-[rgba(251,191,36,0.08)] border border-[rgba(251,191,36,0.25)] rounded-xl p-6">
          <p className="font-semibold text-[#E8B84B]">{t('ten_new_no_room_title', lang)}</p>
          <p className="text-sm text-[#E8B84B] mt-1">
            {t('ten_new_no_room_desc', lang)}
          </p>
          <Link
            href="/dashboard/landlord/properties"
            className="inline-block mt-4 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors"
          >
            {t('ten_list_go_properties', lang)}
          </Link>
        </div>
      </div>
    );
  }

  const room = await prisma.room.findFirst({
    where: {
      id: roomId,
      property: { landlordId: session.user.id },
    },
    include: {
      property: {
        select: {
          id: true,
          address: true,
          city: true,
          state: true,
          type: true,
        },
      },
    },
  });

  if (!room) {
    return (
      <div className="max-w-2xl">
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-xl p-6">
          <p className="font-semibold text-[#f87171]">{t('ten_new_not_found_title', lang)}</p>
          <p className="text-sm text-[#f87171] mt-1">
            {t('ten_new_not_found_desc', lang)}
          </p>
          <Link
            href="/dashboard/landlord/properties"
            className="inline-block mt-4 text-sm text-[#f87171] hover:underline"
          >
            {t('ten_new_back_properties', lang)}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-2 text-sm text-white/40 mb-6">
        <Link
          href="/dashboard/landlord/tenancies"
          className="hover:text-[#C49A3C] transition-colors"
        >
          {t('ten_list_title', lang)}
        </Link>
        <span>/</span>
        <span className="text-white/70 font-medium">{t('ten_new_breadcrumb', lang)}</span>
      </div>

      <div className="bg-[rgba(196,154,60,0.06)] border border-[rgba(196,154,60,0.2)] rounded-xl px-5 py-4 mb-5">
        <p className="text-xs text-[#C49A3C] uppercase tracking-wider font-semibold mb-1">
          {t('ten_new_creating_for', lang)}
        </p>
        <p className="font-semibold text-[#C49A3C]">{room.label}</p>
        <p className="text-sm text-[#C49A3C] mt-0.5">
          {room.property.address}, {room.property.city} — {room.property.type}
        </p>
        <p className="text-xs text-[#C49A3C] mt-1">
          {t('ten_new_default_rent', lang, { amount: formatRM(room.rentAmount) })}
        </p>
        <Link
          href={`/dashboard/landlord/properties/${room.property.id}`}
          className="text-xs text-[#C49A3C] hover:underline mt-2 inline-block"
        >
          {t('ten_new_change_room', lang)}
        </Link>
      </div>

      <NewTenancyForm
        roomId={roomId}
        defaultRent={Number(room.rentAmount)}
        propertyAddress={`${room.property.address}, ${room.property.city}`}
      />
    </div>
  );
}
