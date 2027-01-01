import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import LandlordMessagesClient from '@/components/ui/LandlordMessagesClient';
import { t, toLanguage } from '@/lib/i18n';

export default async function LandlordMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ tenancyId?: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { tenancyId } = await searchParams;

  // Fetch all tenancies with message metadata.
  // The unread count per tenancy tells which conversations have
  // new activity so that can show badges in the sidebar.
  const tenancies = await prisma.tenancy.findMany({
    where: {
      room: { property: { landlordId: session.user.id } },
      status: { in: ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'] },
    },
    include: {
      room: {
        include: {
          property: { select: { address: true, city: true } },
        },
      },
      tenant: { select: { name: true } },
      _count: {
        select: {
          messages: {
            where: { receiverId: session.user.id, read: false },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Shape the data for the client component.
  const tenancyList = tenancies.map((ten) => ({
    id: ten.id,
    propertyAddress: ten.room.property.address,
    propertyCity: ten.room.property.city,
    tenantName: ten.tenant.name,
    unreadCount: ten._count.messages,
    status: ten.status,
  }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">{t('messages_title', lang)}</h1>
        <p className="text-white/50 mt-1 text-sm">
          {t('msg_landlord_desc', lang)}
        </p>
      </div>

      {tenancyList.length === 0 ? (
        <div className="text-center py-20 bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)]">
          <svg className="w-12 h-12 text-white/20 mb-4 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
          <p className="text-white/70 font-semibold text-lg">
            {t('msg_no_tenancies_title', lang)}
          </p>
          <p className="text-white/40 text-sm mt-1">
            {t('msg_no_tenancies_desc', lang)}
          </p>
        </div>
      ) : (
        <LandlordMessagesClient
          tenancies={tenancyList}
          currentUserId={session.user.id}
          initialSelectedId={tenancyId}
        />
      )}
    </div>
  );
}
