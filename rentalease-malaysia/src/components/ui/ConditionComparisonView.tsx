// src/components/ui/ConditionComparisonView.tsx
'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  getMoveInBaselineWarning,
  type ComparisonResult,
  type RoomGroup,
  type ComparisonPhoto,
} from '@/lib/compareConditionReports'
import { computeMeterUsageDelta, formatMeterValue } from '@/lib/meterReadings'
import { useT } from '@/components/providers/LanguageProvider'
import { localeFor } from '@/lib/i18n'
import { formatDateMY } from '@/lib/format'

type ReportSummary = {
  createdAt: string
  createdByName: string
  status: string
  photoCount: number
  electricityMeterKwh?: number | null
  waterMeterM3?: number | null
  meterNotes?: string | null
}

type LightboxPhoto = {
  imageUrl: string
  caption: string | null
  roomLabel: string
  side: 'MOVE_IN' | 'MOVE_OUT'
  capturedAt?: string | null
  cameraModel?: string | null
}

type Props = {
  moveInReport: ReportSummary
  moveOutReport: ReportSummary
  comparison: ComparisonResult
  backHref: string
  propertyLabel: string
  tenantName: string
}

const STATUS_BADGE_CLASS: Record<string, string> = {
  DRAFT: 'bg-white/5 text-white/60',
  SUBMITTED: 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C]',
  PENDING_REVIEW: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]',
  CORRECTION_REQUESTED: 'bg-[rgba(251,146,60,0.14)] text-[#fdba74]',
  COUNTER_EVIDENCE_ADDED: 'bg-[rgba(196,154,60,0.14)] text-[#E8B84B]',
  ACCEPTED: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
  DISPUTED: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]',
  LOCKED: 'bg-white/10 text-white/70',
}

function translateRoom(room: string, t: ReturnType<typeof useT>['t']): string {
  const key = `cond_room_${room.replace(/\s+/g, '_')}`
  const translated = t(key as Parameters<typeof t>[0])
  return translated === key ? room : translated
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useT()
  const className = STATUS_BADGE_CLASS[status] ?? 'bg-white/5 text-white/60'
  const key = `cond_status_${status}`
  const text = t(key as Parameters<typeof t>[0])
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${className}`}>
      {text === key ? status : text}
    </span>
  )
}

function PhotoGrid({
  photos,
  roomLabel,
  side,
  onSelect,
}: {
  photos: ComparisonPhoto[]
  roomLabel: string
  side: 'MOVE_IN' | 'MOVE_OUT'
  onSelect: (photo: LightboxPhoto) => void
}) {
  const { t } = useT()
  const displayRoom = translateRoom(roomLabel, t)
  if (photos.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 rounded-lg bg-white/[0.03] border border-dashed border-[rgba(196,154,60,0.15)]">
        <p className="text-xs text-white/40">{t('cond_cmp_not_documented')}</p>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-3 gap-2">
      {photos.map((photo) => (
        <div key={photo.id}>
          <button
            type="button"
            onClick={() =>
              onSelect({
                imageUrl: photo.imageUrl,
                caption: photo.caption,
                roomLabel,
                side,
                capturedAt: photo.capturedAt,
                cameraModel: photo.cameraModel,
              })
            }
            className="relative block w-full aspect-square rounded-lg overflow-hidden bg-white/5 border border-transparent hover:border-[#C49A3C] transition-colors focus:outline-none focus:ring-2 focus:ring-[#C49A3C]"
            title={photo.caption ?? displayRoom}
          >
            <Image
              src={photo.imageUrl}
              alt={photo.caption ?? displayRoom}
              fill
              unoptimized
              className="object-cover"
              sizes="120px"
            />
          </button>
          {photo.caption && (
            <p className="text-[10px] text-white/40 mt-1 text-center truncate">
              {photo.caption}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

function RoomCard({
  group,
  onSelect,
}: {
  group: RoomGroup
  onSelect: (photo: LightboxPhoto) => void
}) {
  const { t } = useT()
  return (
    <div className="bg-[#1C2740] border border-[rgba(196,154,60,0.15)] rounded-xl overflow-hidden">
      <div className="bg-white/[0.03] border-b border-[rgba(196,154,60,0.15)] px-4 py-2.5 flex items-center gap-2">
        <span className="text-sm font-semibold text-white/70">
          {translateRoom(group.roomLabel, t)}
        </span>
        <span className="text-xs text-white/40">
          {t('cond_cmp_room_counts', {
            moveIn: group.moveInPhotos.length,
            moveOut: group.moveOutPhotos.length,
          })}
        </span>
      </div>
      <div className="grid grid-cols-2 divide-x divide-[rgba(255,255,255,0.06)]">
        <div className="p-4">
          <PhotoGrid
            photos={group.moveInPhotos}
            roomLabel={group.roomLabel}
            side="MOVE_IN"
            onSelect={onSelect}
          />
        </div>
        <div className="p-4">
          <PhotoGrid
            photos={group.moveOutPhotos}
            roomLabel={group.roomLabel}
            side="MOVE_OUT"
            onSelect={onSelect}
          />
        </div>
      </div>
    </div>
  )
}

export default function ConditionComparisonView({
  moveInReport,
  moveOutReport,
  comparison,
  backHref,
  propertyLabel,
  tenantName,
}: Props) {
  const { lang, t } = useT()
  const locale = localeFor(lang)
  const [selectedPhoto, setSelectedPhoto] = useState<LightboxPhoto | null>(null)
  const { matched, moveInOnly, moveOutOnly } = comparison
  const isEmpty = matched.length === 0 && moveInOnly.length === 0 && moveOutOnly.length === 0
  const baselineWarning = getMoveInBaselineWarning(moveInReport.status, lang)

  const photoCountText = (count: number) =>
    count === 1
      ? t('cond_photo_count_one', { count })
      : t('cond_photo_count_other', { count })

  const hasMeterData =
    moveInReport.electricityMeterKwh != null ||
    moveOutReport.electricityMeterKwh != null ||
    moveInReport.waterMeterM3 != null ||
    moveOutReport.waterMeterM3 != null ||
    Boolean(moveInReport.meterNotes) ||
    Boolean(moveOutReport.meterNotes)

  const elecDelta = computeMeterUsageDelta(
    moveInReport.electricityMeterKwh,
    moveOutReport.electricityMeterKwh,
  )
  const waterDelta = computeMeterUsageDelta(
    moveInReport.waterMeterM3,
    moveOutReport.waterMeterM3,
  )

  useEffect(() => {
    if (!selectedPhoto) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedPhoto(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedPhoto])

  const formatDelta = (delta: number | null, unit: string) => {
    if (delta === null) return '—'
    const prefix = delta > 0 ? '+' : ''
    return `${prefix}${delta.toLocaleString('en-MY', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })} ${unit}`
  }

  return (
    <div className="max-w-4xl">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-[#C49A3C] mb-6 transition-colors"
      >
        {t('cond_cmp_back')}
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">{t('cond_cmp_title')}</h1>
        <p className="text-white/50 text-sm mt-1">
          {t('cond_cmp_subtitle', { property: propertyLabel, tenant: tenantName })}
        </p>
      </div>

      {/* Summary bar */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-[#1C2740] border border-[rgba(196,154,60,0.15)] rounded-xl px-5 py-4 border-l-4 border-l-blue-500">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-500 mb-1">
            {t('cond_type_MOVE_IN')}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-white">
              {formatDateMY(moveInReport.createdAt, lang, {
                day: 'numeric', month: 'short', year: 'numeric',
              })}
            </span>
            <StatusBadge status={moveInReport.status} />
          </div>
          <p className="text-xs text-white/50 mt-1">
            {t('cond_cmp_by_meta', {
              name: moveInReport.createdByName,
              photos: photoCountText(moveInReport.photoCount),
            })}
          </p>
        </div>

        <div className="bg-[#1C2740] border border-[rgba(196,154,60,0.15)] rounded-xl px-5 py-4 border-l-4 border-l-amber-400">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-500 mb-1">
            {t('cond_type_MOVE_OUT')}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-white">
              {formatDateMY(moveOutReport.createdAt, lang, {
                day: 'numeric', month: 'short', year: 'numeric',
              })}
            </span>
            <StatusBadge status={moveOutReport.status} />
          </div>
          <p className="text-xs text-white/50 mt-1">
            {t('cond_cmp_by_meta', {
              name: moveOutReport.createdByName,
              photos: photoCountText(moveOutReport.photoCount),
            })}
          </p>
        </div>
      </div>

      {/* Utility Meter Readings Comparison */}
      {hasMeterData && (
        <div className="mb-6 rounded-xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#C49A3C] mb-3">
            {t('meter_comparison_title')}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-white/10 text-xs text-white/45">
                  <th className="py-2 pr-4 font-medium">{t('cond_cmp_utility_col')}</th>
                  <th className="py-2 px-4 font-medium">{t('meter_move_in')}</th>
                  <th className="py-2 px-4 font-medium">{t('meter_move_out')}</th>
                  <th className="py-2 pl-4 font-medium text-right">{t('meter_usage_delta')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-white/85">
                <tr>
                  <td className="py-2.5 pr-4 text-xs text-white/60">{t('meter_electric_label')}</td>
                  <td className="py-2.5 px-4 tabular-nums">{formatMeterValue(moveInReport.electricityMeterKwh, 'kWh')}</td>
                  <td className="py-2.5 px-4 tabular-nums">{formatMeterValue(moveOutReport.electricityMeterKwh, 'kWh')}</td>
                  <td className="py-2.5 pl-4 text-right font-semibold tabular-nums text-[#E8B84B]">
                    {formatDelta(elecDelta, 'kWh')}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-xs text-white/60">{t('meter_water_label')}</td>
                  <td className="py-2.5 px-4 tabular-nums">{formatMeterValue(moveInReport.waterMeterM3, 'm³')}</td>
                  <td className="py-2.5 px-4 tabular-nums">{formatMeterValue(moveOutReport.waterMeterM3, 'm³')}</td>
                  <td className="py-2.5 pl-4 text-right font-semibold tabular-nums text-[#E8B84B]">
                    {formatDelta(waterDelta, 'm³')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {(moveInReport.meterNotes || moveOutReport.meterNotes) && (
            <div className="mt-3 pt-3 border-t border-white/10 grid gap-2 sm:grid-cols-2 text-xs text-white/55">
              {moveInReport.meterNotes && (
                <p>
                  <span className="font-semibold text-white/70">{t('meter_move_in')}: </span>
                  {moveInReport.meterNotes}
                </p>
              )}
              {moveOutReport.meterNotes && (
                <p>
                  <span className="font-semibold text-white/70">{t('meter_move_out')}: </span>
                  {moveOutReport.meterNotes}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {baselineWarning && (
        <div className="mb-6 rounded-xl border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-5 py-4">
          <p className="text-sm font-semibold text-[#f87171]">
            {baselineWarning.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#f87171]">
            {baselineWarning.message}
          </p>
        </div>
      )}

      {isEmpty ? (
        <div className="text-center py-20 bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)]">
          <p className="text-white/70 font-semibold text-lg">{t('cond_cmp_empty_title')}</p>
          <p className="text-white/40 text-sm mt-1">
            {t('cond_cmp_empty_desc')}
          </p>
        </div>
      ) : (
        <>
          {/* Column headers */}
          <div className="grid grid-cols-2 gap-4 px-1 mb-2">
            <p className="text-xs font-bold uppercase tracking-wide text-blue-500">{t('cond_cmp_move_in_col')}</p>
            <p className="text-xs font-bold uppercase tracking-wide text-amber-500">{t('cond_cmp_move_out_col')}</p>
          </div>

          {/* Matched rooms */}
          {matched.length > 0 && (
            <div className="space-y-3 mb-6">
              {matched.map((group) => (
                <RoomCard key={group.roomLabel} group={group} onSelect={setSelectedPhoto} />
              ))}
            </div>
          )}

          {/* Move-in only */}
          {moveInOnly.length > 0 && (
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">
                {t('cond_cmp_move_in_only')}
              </p>
              <div className="space-y-3">
                {moveInOnly.map((group) => (
                  <RoomCard key={group.roomLabel} group={group} onSelect={setSelectedPhoto} />
                ))}
              </div>
            </div>
          )}

          {/* Move-out only */}
          {moveOutOnly.length > 0 && (
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/40 mb-2">
                {t('cond_cmp_move_out_only')}
              </p>
              <div className="space-y-3">
                {moveOutOnly.map((group) => (
                  <RoomCard key={group.roomLabel} group={group} onSelect={setSelectedPhoto} />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {selectedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${translateRoom(selectedPhoto.roomLabel, t)} · ${selectedPhoto.side === 'MOVE_IN' ? t('cond_type_MOVE_IN') : t('cond_type_MOVE_OUT')}`}
          onClick={() => setSelectedPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-xl border border-[rgba(196,154,60,0.25)] bg-[#0f172a] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {translateRoom(selectedPhoto.roomLabel, t)} ·{' '}
                  {selectedPhoto.side === 'MOVE_IN' ? t('cond_type_MOVE_IN') : t('cond_type_MOVE_OUT')}
                </p>
                {selectedPhoto.caption && (
                  <p className="text-xs text-white/55 truncate mt-0.5">{selectedPhoto.caption}</p>
                )}
                {(selectedPhoto.capturedAt || selectedPhoto.cameraModel) && (
                  <p className="text-[11px] text-[#E8B84B]/80 truncate mt-0.5">
                    {selectedPhoto.capturedAt
                      ? `${t('exif_captured')}: ${new Date(selectedPhoto.capturedAt).toLocaleString(locale, { timeZone: 'Asia/Kuala_Lumpur' })}`
                      : ''}
                    {selectedPhoto.capturedAt && selectedPhoto.cameraModel ? ' · ' : ''}
                    {selectedPhoto.cameraModel ? `${t('exif_camera')}: ${selectedPhoto.cameraModel}` : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0 ml-4">
                <a
                  href={selectedPhoto.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#C49A3C] hover:text-[#E8B84B]"
                >
                  {t('cond_cmp_open_original')}
                </a>
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  className="rounded-lg border border-white/15 px-2.5 py-1 text-xs font-medium text-white/70 hover:bg-white/10"
                >
                  {t('common_close')}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-black p-4 max-h-[75vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedPhoto.imageUrl}
                alt={selectedPhoto.caption ?? translateRoom(selectedPhoto.roomLabel, t)}
                className="max-h-[70vh] max-w-full object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
