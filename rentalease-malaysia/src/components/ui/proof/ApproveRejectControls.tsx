'use client';

import { useState } from 'react';

interface ApproveRejectControlsProps {
  isLoading: boolean;
  approveLabel: string;
  processingLabel: string;
  rejectLabel: string;
  cancelLabel: string;
  sendRejectLabel: string;
  sendingLabel: string;
  rejectPlaceholder: string;
  minReasonLength?: number;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onCancelReject?: () => void;
}

export function ApproveRejectControls({
  isLoading,
  approveLabel,
  processingLabel,
  rejectLabel,
  cancelLabel,
  sendRejectLabel,
  sendingLabel,
  rejectPlaceholder,
  minReasonLength = 10,
  onApprove,
  onReject,
  onCancelReject,
}: ApproveRejectControlsProps) {
  const [mode, setMode] = useState<'idle' | 'rejecting'>('idle');
  const [reason, setReason] = useState('');

  if (mode === 'idle') {
    return (
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onApprove}
          disabled={isLoading}
          className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-lg transition-colors"
        >
          {isLoading ? processingLabel : approveLabel}
        </button>
        <button
          type="button"
          onClick={() => setMode('rejecting')}
          disabled={isLoading}
          className="flex-1 border border-[rgba(248,113,113,0.25)] text-[#f87171] hover:bg-[rgba(248,113,113,0.08)] disabled:opacity-50 text-sm font-semibold py-2 rounded-lg transition-colors"
        >
          {rejectLabel}
        </button>
      </div>
    );
  }

  return (
    <div>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        placeholder={rejectPlaceholder}
        className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(248,113,113,0.5)] focus:outline-none focus:ring-0 transition-colors resize-none mb-3"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('idle');
            setReason('');
            onCancelReject?.();
          }}
          disabled={isLoading}
          className="flex-1 border border-white/10 text-white/60 hover:bg-white/5 text-sm font-semibold py-2 rounded-lg transition-colors"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => onReject(reason)}
          disabled={isLoading || reason.trim().length < minReasonLength}
          className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-lg transition-colors"
        >
          {isLoading ? sendingLabel : sendRejectLabel}
        </button>
      </div>
    </div>
  );
}
