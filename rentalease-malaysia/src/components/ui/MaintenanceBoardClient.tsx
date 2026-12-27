'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_PRIORITY_LABELS,
  MAINTENANCE_STATUSES,
  MAINTENANCE_STATUS_LABELS,
  resolveMaintenanceResponsibility,
  type MaintenanceCategoryValue,
  type MaintenancePreferencesInput,
  type MaintenancePriorityValue,
  type MaintenanceStatusValue,
} from '@/lib/maintenance';

export interface MaintenanceTenancyOption {
  id: string;
  label: string;
  status: string;
  agreementPreferences: MaintenancePreferencesInput | null;
}

export interface MaintenancePhotoItem {
  id: string;
  imageUrl: string;
  caption: string | null;
  isResolution: boolean;
  uploadedById: string;
  createdAt: string;
}

export interface MaintenanceCommentItem {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; role: string };
}

export interface MaintenanceTicketItem {
  id: string;
  tenancyId: string;
  reportedById: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  responsibleParty: string | null;
  slaDueAt: string | null;
  slaBreached: boolean;
  estimatedCost: number | null;
  actualCost: number | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  reportedBy: { id: string; name: string; role: string };
  propertyAddress: string;
  roomLabel: string;
  photos: MaintenancePhotoItem[];
  comments: MaintenanceCommentItem[];
}

interface Props {
  role: 'LANDLORD' | 'TENANT';
  tenancies: MaintenanceTenancyOption[];
  initialTickets: MaintenanceTicketItem[];
  initialTenancyId?: string;
}

const STATUS_BADGE: Record<string, string> = {
  OPEN: 'bg-[rgba(251,191,36,0.12)] text-[#facc15] ring-[rgba(251,191,36,0.3)]',
  IN_PROGRESS: 'bg-[rgba(96,165,250,0.12)] text-[#60a5fa] ring-[rgba(96,165,250,0.3)]',
  RESOLVED: 'bg-[rgba(74,222,128,0.12)] text-[#4ade80] ring-[rgba(74,222,128,0.3)]',
  CLOSED: 'bg-white/8 text-white/60 ring-white/15',
  REJECTED: 'bg-[rgba(248,113,113,0.12)] text-[#f87171] ring-[rgba(248,113,113,0.3)]',
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: 'bg-white/8 text-white/55',
  NORMAL: 'bg-[rgba(196,154,60,0.14)] text-[#E8B84B]',
  URGENT: 'bg-[rgba(248,113,113,0.16)] text-[#f87171]',
};

function formatDateTimeMYT(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kuala_Lumpur',
  });
}

function TicketCard({
  ticket,
  role,
  onUpdated,
}: {
  ticket: MaintenanceTicketItem;
  role: 'LANDLORD' | 'TENANT';
  onUpdated: () => void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [estimatedCost, setEstimatedCost] = useState(
    ticket.estimatedCost !== null ? String(ticket.estimatedCost) : '',
  );
  const [actualCost, setActualCost] = useState(
    ticket.actualCost !== null ? String(ticket.actualCost) : '',
  );
  const [resolutionNote, setResolutionNote] = useState(ticket.resolutionNote ?? '');
  const [commentBody, setCommentBody] = useState('');
  const [comments, setComments] = useState<MaintenanceCommentItem[]>(ticket.comments);
  const [photos, setPhotos] = useState<MaintenancePhotoItem[]>(ticket.photos);

  const patchTicket = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/maintenance/${encodeURIComponent(ticket.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        setFeedback(data?.error ?? 'Could not update ticket.');
        return;
      }
      setFeedback('Updated.');
      onUpdated();
    } catch {
      setFeedback('Network error.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (file: File | null, isResolution: boolean) => {
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (isResolution) fd.append('isResolution', 'true');
      const res = await fetch(`/api/maintenance/${encodeURIComponent(ticket.id)}/photos`, {
        method: 'POST',
        body: fd,
      });
      const data = await safeParseJson<{ photo?: MaintenancePhotoItem; error?: string }>(res);
      if (!res.ok || !data?.photo) {
        setFeedback(data?.error ?? 'Could not upload photo.');
        return;
      }
      setPhotos((prev) => [...prev, data.photo!]);
      setFeedback('Photo uploaded.');
    } catch {
      setFeedback('Network error.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/maintenance/${encodeURIComponent(ticket.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await safeParseJson<{ comment?: MaintenanceCommentItem; error?: string }>(res);
      if (!res.ok || !data?.comment) {
        setFeedback(data?.error ?? 'Failed to post comment.');
        return;
      }
      setComments((prev) => [...prev, data.comment!]);
      setCommentBody('');
    } catch {
      setFeedback('Network error.');
    } finally {
      setBusy(false);
    }
  };

  const catLabel =
    MAINTENANCE_CATEGORY_LABELS[ticket.category as MaintenanceCategoryValue] ?? ticket.category;
  const prioLabel =
    MAINTENANCE_PRIORITY_LABELS[ticket.priority as MaintenancePriorityValue] ?? ticket.priority;
  const statusLabel =
    MAINTENANCE_STATUS_LABELS[ticket.status as MaintenanceStatusValue] ?? ticket.status;

  return (
    <div className="rounded-xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740] p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">{ticket.title}</h3>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                STATUS_BADGE[ticket.status] ?? STATUS_BADGE.OPEN
              }`}
            >
              {statusLabel}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                PRIORITY_BADGE[ticket.priority] ?? PRIORITY_BADGE.NORMAL
              }`}
            >
              {prioLabel}
            </span>
            {ticket.slaBreached && (
              <span className="inline-flex items-center rounded-full bg-[rgba(248,113,113,0.18)] px-2.5 py-0.5 text-[11px] font-semibold text-[#f87171]">
                {t('maint_sla_breached')}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-white/45">
            {ticket.propertyAddress} · {ticket.roomLabel} · {catLabel} · Reported by{' '}
            {ticket.reportedBy.name}
          </p>
        </div>

        <div className="text-xs text-white/50 sm:text-right shrink-0 space-y-0.5">
          {ticket.responsibleParty && (
            <p>
              Clause:{' '}
              <span className="font-semibold text-[#E8B84B]">{ticket.responsibleParty}</span>
            </p>
          )}
          {ticket.slaDueAt && (
            <p className={ticket.slaBreached ? 'text-[#f87171] font-medium' : ''}>
              {t('maint_sla_due')}: {formatDateTimeMYT(ticket.slaDueAt)}
            </p>
          )}
        </div>
      </div>

      <p className="text-sm text-white/80 whitespace-pre-wrap leading-relaxed">
        {ticket.description}
      </p>

      {(ticket.estimatedCost !== null || ticket.actualCost !== null || ticket.resolutionNote) && (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-white/75 space-y-1">
          <div className="flex flex-wrap gap-4">
            {ticket.estimatedCost !== null && (
              <span>
                Estimated: <strong className="text-white">RM {ticket.estimatedCost.toFixed(2)}</strong>
              </span>
            )}
            {ticket.actualCost !== null && (
              <span>
                Actual: <strong className="text-[#4ade80]">RM {ticket.actualCost.toFixed(2)}</strong>
              </span>
            )}
          </div>
          {ticket.resolutionNote && (
            <p className="text-white/70">Resolution note: {ticket.resolutionNote}</p>
          )}
        </div>
      )}

      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {photos.map((photo) => (
            <a
              key={photo.id}
              href={photo.imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block h-20 w-20 overflow-hidden rounded-lg border border-[rgba(196,154,60,0.2)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.imageUrl}
                alt={photo.caption ?? ticket.title}
                className="h-full w-full object-cover"
              />
              {photo.isResolution && (
                <span className="absolute bottom-0 inset-x-0 bg-[#16a34a]/90 px-1 py-0.5 text-center text-[9px] font-bold text-white">
                  After
                </span>
              )}
            </a>
          ))}
        </div>
      )}

      {/* Role-specific controls */}
      {ticket.status !== 'CLOSED' && ticket.status !== 'REJECTED' && (
        <div className="border-t border-white/10 pt-3 space-y-3">
          {role === 'LANDLORD' ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                  placeholder="Est. cost (RM)"
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white placeholder:text-white/30"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={actualCost}
                  onChange={(e) => setActualCost(e.target.value)}
                  placeholder="Actual cost (RM)"
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white placeholder:text-white/30"
                />
                <input
                  type="text"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Resolution note…"
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white placeholder:text-white/30"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ticket.status === 'OPEN' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void patchTicket({ status: 'IN_PROGRESS' })}
                    className="rounded-lg border border-[rgba(96,165,250,0.4)] bg-[rgba(96,165,250,0.12)] px-3 py-1.5 text-xs font-semibold text-[#60a5fa] hover:bg-[rgba(96,165,250,0.2)] disabled:opacity-50"
                  >
                    Mark In Progress
                  </button>
                )}
                {(ticket.status === 'OPEN' || ticket.status === 'IN_PROGRESS') && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patchTicket({
                          status: 'RESOLVED',
                          estimatedCost: estimatedCost ? Number(estimatedCost) : null,
                          actualCost: actualCost ? Number(actualCost) : null,
                          resolutionNote: resolutionNote.trim() || null,
                        })
                      }
                      className="rounded-lg border border-[rgba(74,222,128,0.4)] bg-[rgba(74,222,128,0.12)] px-3 py-1.5 text-xs font-semibold text-[#4ade80] hover:bg-[rgba(74,222,128,0.2)] disabled:opacity-50"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patchTicket({
                          status: 'REJECTED',
                          resolutionNote: resolutionNote.trim() || null,
                        })
                      }
                      className="rounded-lg border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.12)] px-3 py-1.5 text-xs font-semibold text-[#f87171] hover:bg-[rgba(248,113,113,0.2)] disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void patchTicket({
                      estimatedCost: estimatedCost ? Number(estimatedCost) : null,
                      actualCost: actualCost ? Number(actualCost) : null,
                      resolutionNote: resolutionNote.trim() || null,
                    })
                  }
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/75 hover:bg-white/10 disabled:opacity-50"
                >
                  Save Cost / Note
                </button>
                <label className="cursor-pointer rounded-lg border border-[rgba(196,154,60,0.3)] px-3 py-1.5 text-xs font-medium text-[#E8B84B] hover:bg-[rgba(196,154,60,0.1)]">
                  Upload After Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      e.target.value = '';
                      void handlePhotoUpload(f, true);
                    }}
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {ticket.status === 'RESOLVED' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void patchTicket({ status: 'CLOSED' })}
                    className="rounded-lg border border-[rgba(74,222,128,0.4)] bg-[rgba(74,222,128,0.12)] px-3 py-1.5 text-xs font-semibold text-[#4ade80] hover:bg-[rgba(74,222,128,0.2)] disabled:opacity-50"
                  >
                    Confirm Fixed &amp; Close
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void patchTicket({ status: 'OPEN' })}
                    className="rounded-lg border border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.12)] px-3 py-1.5 text-xs font-semibold text-[#facc15] hover:bg-[rgba(251,191,36,0.2)] disabled:opacity-50"
                  >
                    Reopen Issue
                  </button>
                </>
              )}
              {ticket.status === 'OPEN' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void patchTicket({ status: 'CLOSED' })}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/70 hover:bg-white/10 disabled:opacity-50"
                >
                  Close Ticket
                </button>
              )}
              <label className="cursor-pointer rounded-lg border border-[rgba(196,154,60,0.3)] px-3 py-1.5 text-xs font-medium text-[#E8B84B] hover:bg-[rgba(196,154,60,0.1)]">
                Add Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = '';
                    void handlePhotoUpload(f, false);
                  }}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <p className="text-xs text-[#E8B84B]">{feedback}</p>
      )}

      {/* Comments */}
      <div className="border-t border-white/10 pt-3 space-y-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
          Updates &amp; Comments ({comments.length})
        </p>
        {comments.map((c) => (
          <div key={c.id} className="rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
            <div className="flex items-center justify-between text-white/45 mb-0.5">
              <span className="font-semibold text-white/75">{c.author.name}</span>
              <span>{formatDateTimeMYT(c.createdAt)}</span>
            </div>
            <p className="text-white/80 whitespace-pre-wrap">{c.body}</p>
          </div>
        ))}
        <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
          <input
            type="text"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            maxLength={1500}
            placeholder="Write a comment or scheduling note…"
            className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white placeholder:text-white/30"
          />
          <button
            type="submit"
            disabled={busy || !commentBody.trim()}
            className="rounded-lg border border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.1)] px-3 py-1.5 text-xs font-semibold text-[#E8B84B] hover:bg-[rgba(196,154,60,0.2)] disabled:opacity-40"
          >
            Post
          </button>
        </form>
      </div>
    </div>
  );
}

export default function MaintenanceBoardClient({
  role,
  tenancies,
  initialTickets,
  initialTenancyId,
}: Props) {
  const router = useRouter();
  const { t } = useT();
  const [statusFilter, setStatusFilter] = useState<'ALL' | MaintenanceStatusValue>('ALL');
  const [showForm, setShowForm] = useState(false);

  const eligibleTenancies = tenancies.filter((tn) => tn.status !== 'INVITED');
  const defaultTenancyId =
    initialTenancyId && eligibleTenancies.some((tn) => tn.id === initialTenancyId)
      ? initialTenancyId
      : (eligibleTenancies[0]?.id ?? '');

  const [tenancyId, setTenancyId] = useState(defaultTenancyId);
  const [category, setCategory] = useState<MaintenanceCategoryValue>('PLUMBING');
  const [priority, setPriority] = useState<MaintenancePriorityValue>('NORMAL');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedTenancy = eligibleTenancies.find((tn) => tn.id === tenancyId) ?? null;
  const previewResponsibility = useMemo(
    () => resolveMaintenanceResponsibility(category, selectedTenancy?.agreementPreferences),
    [category, selectedTenancy],
  );

  const filteredTickets =
    statusFilter === 'ALL'
      ? initialTickets
      : initialTickets.filter((tk) => tk.status === statusFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append('tenancyId', tenancyId);
      fd.append('category', category);
      fd.append('priority', priority);
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      for (const f of files) fd.append('files', f);

      const res = await fetch('/api/maintenance', { method: 'POST', body: fd });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        setFormError(data?.error ?? 'Could not create ticket.');
        return;
      }
      setTitle('');
      setDescription('');
      setFiles([]);
      setShowForm(false);
      router.refresh();
    } catch {
      setFormError('Network error.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['ALL', ...MAINTENANCE_STATUSES] as const).map((st) => {
            const count =
              st === 'ALL'
                ? initialTickets.length
                : initialTickets.filter((tk) => tk.status === st).length;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.16)] text-[#E8B84B]'
                    : 'border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/10'
                }`}
              >
                {st === 'ALL' ? 'All' : MAINTENANCE_STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>

        {eligibleTenancies.length > 0 && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2 text-xs font-bold text-[#1C2740] hover:opacity-90 transition-opacity"
          >
            {showForm ? t('common_cancel') : `+ ${t('maint_new_btn')}`}
          </button>
        )}
      </div>

      {/* Create form */}
      {showForm && eligibleTenancies.length > 0 && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border border-[rgba(196,154,60,0.3)] bg-[#1C2740] p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-white/60">Tenancy</label>
              <select
                value={tenancyId}
                onChange={(e) => setTenancyId(e.target.value)}
                required
                className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3 py-2 text-sm text-white"
              >
                {eligibleTenancies.map((tn) => (
                  <option key={tn.id} value={tn.id}>
                    {tn.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-white/60">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MaintenanceCategoryValue)}
                className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3 py-2 text-sm text-white"
              >
                {MAINTENANCE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {MAINTENANCE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-white/60">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as MaintenancePriorityValue)}
                className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3 py-2 text-sm text-white"
              >
                {MAINTENANCE_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {MAINTENANCE_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-4 py-2.5 text-xs text-[#E8B84B]">
            <strong>Agreement Clause Preview:</strong> {previewResponsibility.label}
            {previewResponsibility.thresholdNote ? ` · ${previewResponsibility.thresholdNote}` : ''}
            {priority === 'URGENT' && selectedTenancy?.agreementPreferences?.urgentResponseTime
              ? ` · Urgent SLA: ${selectedTenancy.agreementPreferences.urgentResponseTime}`
              : ''}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-white/60">Issue Title</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Kitchen sink pipe leaking under cabinet"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/25"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-white/60">Description</label>
            <textarea
              required
              minLength={5}
              maxLength={3000}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the location, when it started, and any temporary steps taken…"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/25"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-white/60">
              Photos (optional, up to 4 — JPG, PNG, WebP, HEIC)
            </label>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/heic"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 4))}
              className="text-xs text-white/70 file:mr-3 file:rounded-md file:border-0 file:bg-[rgba(196,154,60,0.2)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#E8B84B]"
            />
            {files.length > 0 && (
              <p className="mt-1 text-xs text-white/50">{files.length} photo(s) selected</p>
            )}
          </div>

          {formError && (
            <p className="rounded-lg border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] px-3 py-2 text-xs text-[#f87171]">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-5 py-2 text-sm font-bold text-[#1C2740] hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit Ticket'}
          </button>
        </form>
      )}

      {/* Tickets list */}
      {filteredTickets.length === 0 ? (
        <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-12 text-center">
          <p className="text-sm font-semibold text-white/70">{t('maint_empty')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map((ticket) => (
            <TicketCard
              key={ticket.id}
              ticket={ticket}
              role={role}
              onUpdated={() => router.refresh()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
