'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import ConditionEvidenceProgress from '@/components/ui/ConditionEvidenceProgress';
import ConditionReviewActions from '@/components/ui/ConditionReviewActions';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { useToast } from '@/components/ui/ToastProvider';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';
import { formatMeterValue } from '@/lib/meterReadings';
import {
  canDeleteConditionPhoto,
  canReviewConditionReport,
  isConditionReportLocked,
} from '@/lib/conditionReportWorkflow';

interface Photo {
  id: string;
  room: string;
  imageUrl: string;
  caption: string | null;
  uploadedById: string;
  capturedAt?: string | null;
  cameraModel?: string | null;
}

interface ChecklistItem {
  area: string;
  completionReason: string;
}

interface Props {
  reportId: string;
  type: 'MOVE_IN' | 'MOVE_OUT' | 'INSPECTION';
  status: string;
  notes: string | null;
  correctionNote: string | null;
  counterNote: string | null;
  electricityMeterKwh?: number | null;
  waterMeterM3?: number | null;
  meterNotes?: string | null;
  createdAt: string;
  createdByName: string;
  createdByRole: string;
  createdById: string;
  reviewedAt: string | null;
  reviewedById: string | null;
  reviewedByName: string | null;
  photos: Photo[];
  checklistItems: ChecklistItem[];
  currentUserId: string;
}

const TYPE_LABELS: Record<string, string> = {
  MOVE_IN: 'Move-In',
  MOVE_OUT: 'Move-Out',
  INSPECTION: 'Inspection',
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'bg-white/5 text-white/60' },
  SUBMITTED: { label: 'Submitted', className: 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C]' },
  PENDING_REVIEW: { label: 'Pending Review', className: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]' },
  CORRECTION_REQUESTED: { label: 'Correction Requested', className: 'bg-[rgba(251,146,60,0.14)] text-[#fdba74]' },
  COUNTER_EVIDENCE_ADDED: { label: 'Counter Evidence', className: 'bg-[rgba(196,154,60,0.14)] text-[#E8B84B]' },
  ACCEPTED: { label: 'Accepted', className: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]' },
  DISPUTED: { label: 'Disputed', className: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]' },
  LOCKED: { label: 'Locked', className: 'bg-white/10 text-white/70' },
};

function DeletePhotoButton({
  reportId,
  photoId,
  onError,
}: {
  reportId: string;
  photoId: string;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    onError(null);
    try {
      const res = await fetch(`/api/condition-reports/${reportId}/photos/${photoId}`, { method: 'DELETE' });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to delete photo.';
        onError(msg);
        toast.error(msg);
        return;
      }
      setConfirmOpen(false);
      toast.success('Photo deleted.');
      router.refresh();
    } catch {
      const msg = 'Network error while deleting photo.';
      onError(msg);
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setConfirmOpen(true);
        }}
        disabled={isDeleting}
        aria-label="Delete photo"
        className="absolute top-1 left-1 bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs w-6 h-6 sm:w-5 sm:h-5 rounded-full flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10"
        title="Delete photo"
      >
        {isDeleting ? '...' : '×'}
      </button>
      <ConfirmModal
        open={confirmOpen}
        title="Delete photo?"
        description="Delete this condition photo? This cannot be undone."
        confirmLabel="Delete Photo"
        tone="danger"
        busy={isDeleting}
        onConfirm={() => { void handleConfirmDelete(); }}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}

function SubmitForReviewButton({ reportId }: { reportId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/condition-reports/${reportId}/submit`, { method: 'PATCH' });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to submit.';
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success('Report submitted for review.');
      router.refresh();
    } catch {
      const msg = 'Network error. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => { void handleSubmit(); }}
        disabled={loading}
        className="bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors"
      >
        {loading ? 'Submitting...' : 'Submit for Review'}
      </button>
      {error && <p className="text-[#f87171] text-xs mt-1">{error}</p>}
    </div>
  );
}

function MeterReadingsSection({
  reportId,
  initialElectric,
  initialWater,
  initialNotes,
  editable,
}: {
  reportId: string;
  initialElectric: number | null;
  initialWater: number | null;
  initialNotes: string | null;
  editable: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  const [electric, setElectric] = useState(initialElectric !== null ? String(initialElectric) : '');
  const [water, setWater] = useState(initialWater !== null ? String(initialWater) : '');
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [saving, setSaving] = useState(false);

  const hasAnyValue = initialElectric !== null || initialWater !== null || Boolean(initialNotes);
  if (!hasAnyValue && !editable) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/condition-reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          electricityMeterKwh: electric.trim() === '' ? null : electric.trim(),
          waterMeterM3: water.trim() === '' ? null : water.trim(),
          meterNotes: notes.trim() === '' ? null : notes.trim(),
        }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        toast.error(data?.error ?? 'Failed to save meter readings.');
        return;
      }
      toast.success(t('meter_saved'));
      setEditing(false);
      router.refresh();
    } catch {
      toast.error('Network error while saving meter readings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="px-6 py-3.5 bg-[#0f172a]/50 border-b border-[rgba(196,154,60,0.1)]">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C49A3C]">
          {t('meter_section_title')}
        </p>
        {editable && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-medium text-[#E8B84B] hover:underline"
          >
            {hasAnyValue ? 'Edit' : '+ Add readings'}
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={(e) => { void handleSave(e); }} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-white/50 mb-1">
                {t('meter_electric_label')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={electric}
                onChange={(e) => setElectric(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-3 py-1.5 text-xs text-white tabular-nums focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-white/50 mb-1">
                {t('meter_water_label')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={water}
                onChange={(e) => setWater(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-3 py-1.5 text-xs text-white tabular-nums focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-white/50 mb-1">
              {t('meter_notes_label')}
            </label>
            <input
              type="text"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('meter_notes_placeholder')}
              className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-3 py-1.5 text-xs text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3.5 py-1.5 text-xs font-semibold text-[#1C2740] disabled:opacity-50"
            >
              {saving ? 'Saving…' : t('meter_save_btn')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setElectric(initialElectric !== null ? String(initialElectric) : '');
                setWater(initialWater !== null ? String(initialWater) : '');
                setNotes(initialNotes ?? '');
                setEditing(false);
              }}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/65 hover:bg-white/5"
            >
              {t('common_cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <p className="text-white/40">{t('meter_electric_label')}</p>
            <p className="text-white font-semibold tabular-nums mt-0.5">
              {formatMeterValue(initialElectric, 'kWh')}
            </p>
          </div>
          <div>
            <p className="text-white/40">{t('meter_water_label')}</p>
            <p className="text-white font-semibold tabular-nums mt-0.5">
              {formatMeterValue(initialWater, 'm³')}
            </p>
          </div>
          {initialNotes && (
            <div className="sm:col-span-2">
              <p className="text-white/40">{t('meter_notes_label')}</p>
              <p className="text-white/75 mt-0.5">{initialNotes}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatExifTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kuala_Lumpur',
  });
}

export default function ConditionReportCard({
  reportId, type, status, notes, correctionNote, counterNote,
  electricityMeterKwh = null, waterMeterM3 = null, meterNotes = null,
  createdAt, createdByName, createdByRole, createdById,
  reviewedAt, reviewedById, reviewedByName, photos, checklistItems, currentUserId,
}: Props) {
  const { t } = useT();
  const [photoError, setPhotoError] = useState<string | null>(null);

  const isLocked = isConditionReportLocked(status);
  const isCreator = createdById === currentUserId;
  const canReview = canReviewConditionReport({
    status,
    createdById,
    reviewedById,
    currentUserId,
  });
  const canSubmit = isCreator && ['DRAFT', 'CORRECTION_REQUESTED'].includes(status);
  const isCounterEvidenceReview = status === 'COUNTER_EVIDENCE_ADDED';

  const badge = STATUS_BADGE[status] ?? { label: status, className: 'bg-white/5 text-white/60' };
  const typeLabel = TYPE_LABELS[type] ?? type;

  const photosByRoom = photos.reduce<Record<string, Photo[]>>((acc, p) => {
    if (!acc[p.room]) acc[p.room] = [];
    acc[p.room].push(p);
    return acc;
  }, {});

  const creatorPhotos = photos.filter((p) => p.uploadedById === createdById);
  const counterPhotos = photos.filter((p) => p.uploadedById !== createdById);
  const showCounterEvidenceSection =
    ['COUNTER_EVIDENCE_ADDED', 'DISPUTED'].includes(status) &&
    (Boolean(counterNote) || counterPhotos.length > 0);

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString('en-MY', {
      day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });

  const renderPhotoMeta = (photo: Photo) => {
    const taken = formatExifTime(photo.capturedAt);
    if (!photo.caption && !taken && !photo.cameraModel) return null;
    return (
      <div className="mt-1 max-w-[112px] space-y-0.5">
        {photo.caption && (
          <p className="text-xs text-white/60 truncate" title={photo.caption}>
            {photo.caption}
          </p>
        )}
        {taken && (
          <p className="text-[10px] text-white/40 truncate" title={`${t('exif_captured')}: ${taken}`}>
            {taken}
          </p>
        )}
        {photo.cameraModel && (
          <p className="text-[10px] text-white/35 truncate" title={`${t('exif_camera')}: ${photo.cameraModel}`}>
            {photo.cameraModel}
          </p>
        )}
      </div>
    );
  };

  const renderPhotoGrid = (photoList: Photo[], allowDelete: boolean) => {
    const byRoom = photoList.reduce<Record<string, Photo[]>>((acc, p) => {
      if (!acc[p.room]) acc[p.room] = [];
      acc[p.room].push(p);
      return acc;
    }, {});

    return Object.keys(byRoom).sort().map((room) => (
      <div key={room}>
        <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2">{room}</p>
        <div className="flex flex-wrap gap-3">
          {byRoom[room].map((photo) => {
            const canDelete =
              allowDelete &&
              canDeleteConditionPhoto({
                status,
                createdById,
                uploadedById: photo.uploadedById,
                currentUserId,
              });
            return (
              <div key={photo.id} className="group relative">
                <a href={photo.imageUrl} target="_blank" rel="noopener noreferrer"
                  className="relative block w-28 h-28 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.15)] hover:opacity-90 transition-opacity"
                  title={photo.caption ?? `${room} photo`}>
                  <Image src={photo.imageUrl} alt={photo.caption ?? `${room} condition`}
                    fill unoptimized className="object-cover" sizes="112px" />
                </a>
                {canDelete && (
                  <DeletePhotoButton reportId={reportId} photoId={photo.id} onError={setPhotoError} />
                )}
                {renderPhotoMeta(photo)}
              </div>
            );
          })}
        </div>
      </div>
    ));
  };

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[rgba(196,154,60,0.1)] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-semibold text-white text-sm">{typeLabel} Report</p>
            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${badge.className}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-xs text-white/40 mt-0.5">
            Created by {createdByName} ({createdByRole.toLowerCase()}) - {formatDate(createdAt)}
          </p>
        </div>
        <p className="text-xs text-white/40">{photos.length} {photos.length === 1 ? 'photo' : 'photos'}</p>
      </div>

      {/* Notes */}
      {notes && (
        <div className="px-6 py-3 bg-white/[0.03] border-b border-[rgba(196,154,60,0.1)]">
          <p className="text-xs text-white/40 mb-1">Notes</p>
          <p className="text-sm text-white/70">{notes}</p>
        </div>
      )}

      {/* Utility Meter Readings */}
      <MeterReadingsSection
        reportId={reportId}
        initialElectric={electricityMeterKwh}
        initialWater={waterMeterM3}
        initialNotes={meterNotes}
        editable={canSubmit}
      />

      {/* Correction note */}
      {correctionNote && (
        <div className="px-6 py-3 bg-[rgba(251,146,60,0.08)] border-b border-[rgba(251,146,60,0.25)]">
          <p className="text-xs font-semibold text-[#fdba74] mb-1">Correction Requested</p>
          <p className="text-sm text-white/80">{correctionNote}</p>
        </div>
      )}

      {/* Evidence progress — shown when creator can still edit */}
      {canSubmit && (
        <div className="px-6 border-b border-[rgba(196,154,60,0.1)]">
          <ConditionEvidenceProgress
            reportType={type}
            photoCount={creatorPhotos.length}
            checklistCount={checklistItems.length}
          />
        </div>
      )}

      {/* Photos - split view if counter evidence exists */}
      <div className="px-6 py-4 space-y-5">
        {photoError && (
          <p className="text-xs text-[#f87171] bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.2)] rounded-lg px-3 py-2">
            {photoError}
          </p>
        )}

        {showCounterEvidenceSection ? (
          <>
            <div>
              <p className="text-xs font-bold text-white/50 uppercase tracking-wider mb-3">
                Original Evidence ({creatorPhotos.length} photos)
              </p>
              <div className="space-y-4">
                {creatorPhotos.length > 0 ? (
                  renderPhotoGrid(creatorPhotos, false)
                ) : (
                  <p className="text-xs text-white/40">No original photos.</p>
                )}
              </div>
            </div>
            <div className="border-t border-[rgba(248,113,113,0.25)] pt-4">
              <p className="text-xs font-bold text-[#f87171] uppercase tracking-wider mb-3">
                Counter Evidence ({counterPhotos.length} photos)
              </p>
              {counterNote && (
                <div className="bg-[rgba(248,113,113,0.08)] rounded-lg px-4 py-3 mb-3">
                  <p className="text-xs text-[#f87171] font-medium mb-1">Counter note</p>
                  <p className="text-sm text-[#f87171]">{counterNote}</p>
                </div>
              )}
              {counterPhotos.length > 0 && (
                <div className="space-y-4">
                  {renderPhotoGrid(counterPhotos, false)}
                </div>
              )}
            </div>
          </>
        ) : photos.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-white/50 text-sm">No photos uploaded yet</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.keys(photosByRoom).sort().map((room) => (
              <div key={room}>
                <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2">{room}</p>
                <div className="flex flex-wrap gap-3">
                  {photosByRoom[room].map((photo) => {
                    const canDelete =
                      !isLocked &&
                      canDeleteConditionPhoto({
                        status,
                        createdById,
                        uploadedById: photo.uploadedById,
                        currentUserId,
                      });
                    return (
                      <div key={photo.id} className="group relative">
                        <a href={photo.imageUrl} target="_blank" rel="noopener noreferrer"
                          className="relative block w-28 h-28 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.15)] hover:opacity-90 transition-opacity"
                          title={photo.caption ?? `${room} photo`}>
                          <Image src={photo.imageUrl} alt={photo.caption ?? `${room} condition`}
                            fill unoptimized className="object-cover" sizes="112px" />
                          {photo.uploadedById !== createdById && (
                            <div className="absolute top-1 right-1 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] text-[#1C2740] text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                              Other party
                            </div>
                          )}
                        </a>
                        {canDelete && (
                          <DeletePhotoButton reportId={reportId} photoId={photo.id} onError={setPhotoError} />
                        )}
                        {renderPhotoMeta(photo)}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer actions */}
      <div className="px-6 py-4 border-t border-[rgba(196,154,60,0.1)] bg-white/[0.03]">
        {status === 'ACCEPTED' && reviewedAt && (
          <div className="flex items-center gap-2 text-[#4ade80] text-sm">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Accepted by {reviewedByName} on {formatDate(reviewedAt)}</span>
          </div>
        )}

        {status === 'DISPUTED' && reviewedAt && (
          <div className="flex items-center gap-2 text-[#f87171] text-sm">
            <span>Disputed - counter evidence submitted by {reviewedByName} on {formatDate(reviewedAt)}</span>
          </div>
        )}

        {status === 'COUNTER_EVIDENCE_ADDED' && reviewedAt && (
          <div className="mb-3 text-sm text-[#E8B84B]">
            Counter evidence submitted by {reviewedByName} on {formatDate(reviewedAt)}.
          </div>
        )}

        {canSubmit && <SubmitForReviewButton reportId={reportId} />}

        {isCreator && ['SUBMITTED', 'PENDING_REVIEW'].includes(status) && (
          <p className="text-xs text-white/40">Waiting for the other party to review.</p>
        )}

        {canReview && (
          <ConditionReviewActions
            reportId={reportId}
            mode={isCounterEvidenceReview ? 'counter-review' : 'initial-review'}
          />
        )}
      </div>
    </div>
  );
}
