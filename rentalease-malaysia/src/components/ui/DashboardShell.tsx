'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Sidebar, { MobileSidebarDrawer, MenuToggleButton } from './Sidebar';
import { NotificationBell } from './NotificationBell';
import { NotificationDropdown } from './NotificationDropdown';
import Link from 'next/link';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const { t } = useT();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState({ messageCount: 0, notificationCount: 0 });
  const bellTriggerRef = useRef<HTMLDivElement>(null);

  const userId = session?.user?.id;
  const role = session?.user?.role;

  const fetchUnreadCounts = useCallback(async () => {
    if (!userId) return;
    try {
      const r = await fetch('/api/unread-counts', { cache: 'no-store' });
      if (!r.ok) return;
      const data = await safeParseJson<{ messageCount?: number; notificationCount?: number }>(r);
      if (!data) return;
      setUnreadCounts({
        messageCount: data.messageCount || 0,
        notificationCount: data.notificationCount || 0,
      });
    } catch {
      // Ignore transient polling failures
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const controller = new AbortController();

    async function loadInitial() {
      try {
        const r = await fetch('/api/unread-counts', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!r.ok || cancelled) return;
        const data = await safeParseJson<{ messageCount?: number; notificationCount?: number }>(r);
        if (!data || cancelled) return;
        setUnreadCounts({
          messageCount: data.messageCount || 0,
          notificationCount: data.notificationCount || 0,
        });
      } catch {
        // Ignore transient polling failures or aborts
      }
    }

    void loadInitial();

    const interval = setInterval(() => {
      if (!document.hidden) void fetchUnreadCounts();
    }, 30_000);

    const onVisibilityChange = () => {
      if (!document.hidden) void fetchUnreadCounts();
    };
    const onUnreadChanged = () => {
      void fetchUnreadCounts();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('rentalease:unread-changed', onUnreadChanged);

    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('rentalease:unread-changed', onUnreadChanged);
    };
  }, [userId, fetchUnreadCounts]);

  const messagesHref =
    role === 'LANDLORD' ? '/dashboard/landlord/messages' : '/dashboard/tenant/messages';

  return (
    <div className="flex h-screen overflow-hidden bg-[#0f172a]">
      {/* Desktop sidebar */}
      <Sidebar />

      {/* Mobile drawer */}
      <MobileSidebarDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Top header bar */}
        <header className="h-14 bg-[#1C2740] border-b border-[rgba(196,154,60,0.15)] flex items-center px-4 sm:px-6 gap-3 shrink-0 sticky top-0 z-20">
          <MenuToggleButton onClick={() => setMobileOpen(true)} />

          {/* Spacer */}
          <div className="flex-1" />

          {/* Messages link — not for ADMIN */}
          {role !== 'ADMIN' && (
            <Link
              href={messagesHref}
              className="relative p-2 rounded-full bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80 transition-colors"
              aria-label={
                unreadCounts.messageCount > 0
                  ? t('shell_messages_unread', { count: unreadCounts.messageCount })
                  : t('shell_messages')
              }
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              {unreadCounts.messageCount > 0 && (
                <span className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-[16px] h-[16px] px-0.5 text-[9px] font-bold text-[#1C2740] bg-[#C49A3C] rounded-full border border-[#1C2740]">
                  {unreadCounts.messageCount > 9 ? '9+' : unreadCounts.messageCount}
                </span>
              )}
            </Link>
          )}

          {/* Notification bell */}
          <div className="relative">
            <div ref={bellTriggerRef}>
              <NotificationBell
                count={unreadCounts.notificationCount}
                onClick={() => setNotificationOpen((v) => !v)}
              />
            </div>
            <NotificationDropdown
              open={notificationOpen}
              onClose={() => setNotificationOpen(false)}
              onCountChanged={() => void fetchUnreadCounts()}
              unreadCount={unreadCounts.notificationCount}
              triggerRef={bellTriggerRef}
            />
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
