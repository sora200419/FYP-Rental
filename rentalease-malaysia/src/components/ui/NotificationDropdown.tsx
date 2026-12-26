// src/components/ui/NotificationDropdown.tsx
'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { localeFor, t, type Language } from '@/lib/i18n';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NotificationType } from '@prisma/client';
import { safeParseJson } from '@/lib/safeJson';

interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  items?: Notification[];
  nextCursor?: string | null;
}

interface NotificationDropdownProps {
  open: boolean;
  onClose: () => void;
  onCountChanged: () => void;
  unreadCount?: number;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

function NotificationIcon() {
  return (
    <svg className="w-4 h-4 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  );
}

function formatRelativeTime(iso: string, lang: Language): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('time_just_now', lang);
  if (mins < 60) return t('time_minutes_ago', lang, { n: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('time_hours_ago', lang, { n: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t('time_days_ago', lang, { n: days });
  return new Date(iso).toLocaleDateString(localeFor(lang), { timeZone: 'Asia/Kuala_Lumpur' });
}

export function NotificationDropdown({
  open,
  onClose,
  onCountChanged,
  unreadCount,
  triggerRef,
}: NotificationDropdownProps) {
  const { lang } = useT();
  const [items, setItems] = useState<Notification[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const r = await fetch('/api/notifications?limit=20', { cache: 'no-store' });
        if (!r.ok) return;
        const data = await safeParseJson<NotificationsResponse>(r);
        if (!cancelled && data) {
          setItems(data.items ?? []);
          setNextCursor(data.nextCursor ?? null);
        }
      } catch (err) {
        console.error('Failed to load notifications:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef?.current?.contains(target)) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        onClose();
      }
    };
    const timeout = setTimeout(
      () => document.addEventListener('mousedown', handler),
      0,
    );
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('mousedown', handler);
    };
  }, [open, onClose, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetch(
        `/api/notifications?limit=20&cursor=${encodeURIComponent(nextCursor)}`,
        { cache: 'no-store' },
      );
      if (!r.ok) return;
      const data = await safeParseJson<NotificationsResponse>(r);
      if (!data) return;
      const more = data.items ?? [];
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...more.filter((x) => !seen.has(x.id))];
      });
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      console.error('Failed to load more notifications:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleItemClick = (n: Notification) => {
    if (!n.readAt) {
      const readAt = new Date().toISOString();
      setItems((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, readAt } : x)),
      );
      fetch(`/api/notifications/${encodeURIComponent(n.id)}/read`, {
        method: 'PATCH',
      })
        .then((r) => {
          if (!r.ok) {
            setItems((prev) =>
              prev.map((x) => (x.id === n.id ? { ...x, readAt: null } : x)),
            );
            return;
          }
          onCountChanged();
        })
        .catch((err) => {
          console.error('Failed to mark read:', err);
          setItems((prev) =>
            prev.map((x) => (x.id === n.id ? { ...x, readAt: null } : x)),
          );
        });
    }

    if (n.link) {
      onClose();
      router.push(n.link);
    }
  };

  const handleMarkAllRead = async () => {
    const previousItems = items;
    const readAt = new Date().toISOString();
    setItems((prev) => prev.map((x) => ({ ...x, readAt: x.readAt ?? readAt })));
    try {
      const r = await fetch('/api/notifications/read-all', { method: 'PATCH' });
      if (!r.ok) {
        setItems(previousItems);
        return;
      }
      onCountChanged();
    } catch (err) {
      console.error('Failed to mark all read:', err);
      setItems(previousItems);
    }
  };

  if (!open) return null;

  const hasUnread = items.some((x) => !x.readAt) || (unreadCount ?? 0) > 0;

  return (
    <>
      <div
        className="sm:hidden fixed inset-0 bg-black/30 z-40"
        onClick={onClose}
      />

      <div
        ref={containerRef}
        className="
          fixed sm:absolute
          inset-x-0 bottom-0 sm:inset-auto sm:right-0 sm:top-full sm:mt-2
          sm:w-96
          max-h-[70vh] sm:max-h-[80vh]
          bg-[#1C2740] rounded-t-xl sm:rounded-xl
          shadow-xl border border-[rgba(196,154,60,0.15)]
          flex flex-col
          z-50
        "
      >
        {/* Header with title and actions */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(196,154,60,0.1)] flex-shrink-0">
          <h3 className="font-semibold text-white">{t('notifications_title', lang)}</h3>
          <div className="flex items-center gap-3">
            {hasUnread && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="text-xs text-[#C49A3C] hover:opacity-90 font-medium"
              >
                {t('notifications_mark_all', lang)}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden text-white/40 hover:text-white/60 text-lg leading-none"
              aria-label={t('notifications_close', lang)}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable list body */}
        <div className="flex-1 overflow-y-auto">
          {loading && items.length === 0 && (
            <div className="p-8 text-center text-sm text-white/40">
              {t('notifications_loading', lang)}
            </div>
          )}

          {!loading && items.length === 0 && (
            <div className="p-8 text-center text-sm text-white/40">
              {t('notifications_empty', lang)}
              <br />
              <span className="text-xs">{t('notifications_empty_desc', lang)}</span>
            </div>
          )}

          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleItemClick(n)}
              className={`
                w-full text-left px-4 py-3 border-b border-[rgba(255,255,255,0.06)] last:border-b-0
                hover:bg-white/5 transition-colors
                ${!n.readAt ? 'bg-[rgba(196,154,60,0.06)]' : ''}
              `}
            >
              <div className="flex gap-3">
                <div className="flex-shrink-0 mt-0.5">
                  <NotificationIcon />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-sm ${
                        !n.readAt
                          ? 'font-semibold text-white'
                          : 'text-white/70'
                      }`}
                    >
                      {n.title}
                    </p>
                    {!n.readAt && (
                      <span className="flex-shrink-0 w-2 h-2 bg-[#C49A3C] rounded-full mt-1.5" />
                    )}
                  </div>
                  <p className="text-xs text-white/50 mt-0.5 line-clamp-2">
                    {n.body}
                  </p>
                  <p className="text-[11px] text-white/40 mt-1">
                    {formatRelativeTime(n.createdAt, lang)}
                  </p>
                </div>
              </div>
            </button>
          ))}

          {nextCursor && (
            <div className="p-3 border-t border-[rgba(255,255,255,0.06)] text-center">
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                className="text-xs font-medium text-[#C49A3C] hover:opacity-90 disabled:opacity-50"
              >
                {loadingMore ? t('notifications_loading', lang) : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
