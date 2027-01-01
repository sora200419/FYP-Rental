'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { safeParseJson } from '@/lib/safeJson';
import { useT } from '@/components/providers/LanguageProvider';

interface MessageAttachment {
  url: string;
  name: string;
  mimeType: string;
  size: number;
  isPdf: boolean;
}

interface Message {
  id: string;
  content: string;
  createdAt: string;
  read: boolean;
  attachment?: MessageAttachment | null;
  sender: {
    id: string;
    name: string;
    role: string;
  };
}

interface MessagesResponse {
  messages?: Message[];
  hasMore?: boolean;
  nextBefore?: string | null;
  error?: string;
}

interface Props {
  tenancyId: string;
  currentUserId: string;
  // The other party's name shown in the thread header
  otherPartyName: string;
  contextLabel?: string;
  onMessagesRead?: (tenancyId: string) => void;
}

function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const msg of existing) byId.set(msg.id, msg);
  for (const msg of incoming) byId.set(msg.id, msg);
  return Array.from(byId.values()).sort((a, b) => {
    const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MessageThread({
  tenancyId,
  currentUserId,
  otherPartyName,
  contextLabel,
  onMessagesRead,
}: Props) {
  const { t } = useT();
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const markingReadRef = useRef(false);
  const hasLoadedRef = useRef(false);

  const markReadIfNeeded = useCallback(
    async (list: Message[]) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (markingReadRef.current) return;
      const hasUnreadIncoming = list.some(
        (m) => m.sender.id !== currentUserId && !m.read,
      );
      if (!hasUnreadIncoming) return;

      markingReadRef.current = true;
      try {
        const res = await fetch('/api/messages', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenancyId }),
        });
        if (!res.ok) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.sender.id !== currentUserId && !m.read ? { ...m, read: true } : m,
          ),
        );
        window.dispatchEvent(new Event('rentalease:unread-changed'));
        onMessagesRead?.(tenancyId);
      } catch {
        // Retry on next poll when visible
      } finally {
        markingReadRef.current = false;
      }
    },
    [currentUserId, onMessagesRead, tenancyId],
  );

  const fetchMessages = useCallback(
    async (isInitial = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch(
          `/api/messages?tenancyId=${encodeURIComponent(tenancyId)}&limit=100`,
          { cache: 'no-store', signal: controller.signal },
        );
        if (!response.ok) {
          if (!hasLoadedRef.current || isInitial) {
            const data = await safeParseJson<MessagesResponse>(response);
            setLoadError(data?.error ?? 'Failed to load messages.');
          }
          return;
        }
        const data = await safeParseJson<MessagesResponse>(response);
        if (!data || controller.signal.aborted) return;
        const incoming = data.messages ?? [];
        setLoadError(null);
        if (!hasLoadedRef.current) {
          setHasMore(Boolean(data.hasMore));
          setNextBefore(data.nextBefore ?? null);
          setMessages(incoming);
          hasLoadedRef.current = true;
        } else {
          setMessages((prev) => mergeMessages(prev, incoming));
        }
        void markReadIfNeeded(incoming);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!hasLoadedRef.current || isInitial) {
          setLoadError('Failed to load messages. Please try again.');
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [tenancyId, markReadIfNeeded],
  );

  const loadEarlier = async () => {
    if (!nextBefore || isLoadingEarlier) return;
    setIsLoadingEarlier(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/messages?tenancyId=${encodeURIComponent(tenancyId)}&limit=100&before=${encodeURIComponent(nextBefore)}`,
        { cache: 'no-store' },
      );
      if (!response.ok) {
        const data = await safeParseJson<MessagesResponse>(response);
        setError(data?.error ?? 'Failed to load earlier messages.');
        return;
      }
      const data = await safeParseJson<MessagesResponse>(response);
      if (!data) return;
      const older = data.messages ?? [];
      setMessages((prev) => mergeMessages(older, prev));
      setHasMore(Boolean(data.hasMore));
      setNextBefore(data.nextBefore ?? null);
    } catch {
      setError('Failed to load earlier messages.');
    } finally {
      setIsLoadingEarlier(false);
    }
  };

  useEffect(() => {
    hasLoadedRef.current = false;
    setIsLoading(true);
    void fetchMessages(true);

    const interval = setInterval(() => {
      if (!document.hidden) void fetchMessages(false);
    }, 10_000);

    const onVisibilityChange = () => {
      if (!document.hidden) void fetchMessages(false);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      abortRef.current?.abort();
    };
  }, [fetchMessages]);

  const lastMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;
  useEffect(() => {
    if (lastMessageId) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lastMessageId]);

  const handleSend = async () => {
    const content = newMessage.trim();
    if ((!content && !selectedFile) || isSending) return;

    setIsSending(true);
    setError(null);

    try {
      let response: Response;
      if (selectedFile) {
        const fd = new FormData();
        fd.append('tenancyId', tenancyId);
        if (content) fd.append('content', content);
        fd.append('file', selectedFile);
        response = await fetch('/api/messages', {
          method: 'POST',
          body: fd,
        });
      } else {
        response = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenancyId, content }),
        });
      }

      const result = await safeParseJson<{ message?: Message; error?: string }>(response);

      if (!response.ok) {
        setError(result?.error ?? 'Failed to send message');
        return;
      }

      setNewMessage('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (result?.message) {
        setMessages((prev) => mergeMessages(prev, [result.message!]));
        hasLoadedRef.current = true;
      } else {
        await fetchMessages(false);
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const formatTime = (dateStr: string) =>
    new Date(dateStr).toLocaleString('en-MY', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kuala_Lumpur',
    });

  return (
    <div className="flex flex-col bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] overflow-hidden h-full min-h-[480px]">
      {/* Thread header */}
      <div className="border-b border-[rgba(196,154,60,0.1)] bg-white/[0.03] px-5 py-4">
        <p className="text-sm font-semibold text-white">{otherPartyName}</p>
        <p className="mt-0.5 truncate text-xs text-white/40">{contextLabel ?? 'Messages are scoped to this tenancy'}</p>
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {isLoading && (
          <div className="flex justify-center py-8">
            <div className="w-6 h-6 border-2 border-[#C49A3C] border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!isLoading && loadError && messages.length === 0 && (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-[#f87171]">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setIsLoading(true);
                void fetchMessages(true);
              }}
              className="rounded-lg border border-[rgba(196,154,60,0.3)] px-3 py-1.5 text-xs font-semibold text-[#C49A3C] hover:bg-[rgba(196,154,60,0.1)]"
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !loadError && messages.length === 0 && (
          <div className="text-center py-12">
            <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-3">
              <svg className="w-5 h-5 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
            <p className="text-sm text-white/50">No messages yet</p>
            <p className="text-xs text-white/40 mt-0.5">Start the conversation below</p>
          </div>
        )}

        {!isLoading && hasMore && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => void loadEarlier()}
              disabled={isLoadingEarlier}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-white/60 hover:bg-white/10 disabled:opacity-50"
            >
              {isLoadingEarlier ? 'Loading…' : 'Load earlier messages'}
            </button>
          </div>
        )}

        {messages.map((msg) => {
          const isOwn = msg.sender.id === currentUserId;

          return (
            <div
              key={msg.id}
              className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[75%] ${isOwn ? 'items-end' : 'items-start'} flex flex-col gap-1`}
              >
                {!isOwn && (
                  <p className="text-xs text-white/40 px-1">
                    {msg.sender.name}
                  </p>
                )}

                <div
                  className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words space-y-2 ${
                    isOwn
                      ? 'bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] text-[#1C2740] rounded-br-sm'
                      : 'bg-[#1C2740] border border-[rgba(196,154,60,0.15)] text-white rounded-bl-sm shadow-sm'
                  }`}
                >
                  {msg.attachment && (
                    <div>
                      {msg.attachment.isPdf ? (
                        <a
                          href={msg.attachment.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-85 ${
                            isOwn
                              ? 'border-[#1C2740]/20 bg-[#1C2740]/10 text-[#1C2740]'
                              : 'border-[rgba(196,154,60,0.3)] bg-white/5 text-[#E8B84B]'
                          }`}
                        >
                          <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          <span className="max-w-[180px] truncate">{msg.attachment.name}</span>
                          {msg.attachment.size > 0 && (
                            <span className="opacity-70">({formatFileSize(msg.attachment.size)})</span>
                          )}
                        </a>
                      ) : (
                        <a
                          href={msg.attachment.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block overflow-hidden rounded-lg border border-black/15"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={msg.attachment.url}
                            alt={msg.attachment.name}
                            className="max-h-56 max-w-full rounded-lg object-cover"
                          />
                        </a>
                      )}
                    </div>
                  )}
                  {msg.content && <p>{msg.content}</p>}
                </div>

                <p className="text-xs text-white/40 px-1">
                  {formatTime(msg.createdAt)}
                </p>
              </div>
            </div>
          );
        })}

        <div ref={bottomRef} />
      </div>

      {/* Message input area */}
      <div className="border-t border-[rgba(196,154,60,0.1)] bg-[#1C2740] px-4 py-3">
        {error && <p className="mb-2 text-xs text-[#f87171]">{error}</p>}
        {selectedFile && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-[rgba(196,154,60,0.25)] bg-[rgba(196,154,60,0.08)] px-3 py-1.5 text-xs text-[#E8B84B]">
            <span className="truncate max-w-[260px] font-medium">{selectedFile.name}</span>
            <span className="text-white/50">({formatFileSize(selectedFile.size)})</span>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="ml-auto text-white/60 hover:text-white"
              aria-label={t('msg_remove_attachment')}
            >
              ×
            </button>
          </div>
        )}
        <div className="flex items-end gap-2 rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] p-2 focus-within:ring-2 focus-within:ring-[rgba(196,154,60,0.5)]">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (file && file.size > 10 * 1024 * 1024) {
                setError(t('msg_attachment_too_large'));
                e.target.value = '';
                return;
              }
              setError(null);
              setSelectedFile(file);
            }}
          />
          <button
            type="button"
            disabled={isSending}
            onClick={() => fileInputRef.current?.click()}
            title={t('msg_attach_hint')}
            aria-label={t('msg_attach_file')}
            className="shrink-0 rounded-lg border border-white/10 bg-white/5 p-2.5 text-white/65 hover:bg-white/10 hover:text-[#E8B84B] disabled:opacity-40 transition-colors"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
            </svg>
          </button>
          <textarea
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={2}
            maxLength={2000}
            placeholder={t('msg_input_placeholder')}
            disabled={isSending}
            className="flex-1 resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-white/20"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending || (!newMessage.trim() && !selectedFile)}
            className="shrink-0 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] transition-colors hover:opacity-90 disabled:opacity-40"
          >
            {isSending ? t('msg_sending') : t('msg_send')}
          </button>
        </div>
      </div>
    </div>
  );
}
