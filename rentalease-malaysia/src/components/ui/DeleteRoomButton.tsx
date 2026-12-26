'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  roomId: string;
  roomLabel: string;
}

export default function DeleteRoomButton({ roomId, roomLabel }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${roomId}`, { method: 'DELETE' });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to delete room.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setConfirmOpen(false);
      toast.success(`"${roomLabel}" deleted.`);
      router.refresh();
    } catch {
      const msg = 'Network error. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={isDeleting}
        className="text-xs text-[#f87171] hover:text-[#fca5a5] font-medium disabled:opacity-40 transition-colors"
      >
        {isDeleting ? 'Deleting…' : 'Delete Room'}
      </button>
      {error && <p className="text-[#f87171] text-xs mt-1">{error}</p>}
      <ConfirmModal
        open={confirmOpen}
        title="Delete room?"
        description={`Delete "${roomLabel}"? This action cannot be undone.`}
        confirmLabel="Delete Room"
        tone="danger"
        busy={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
