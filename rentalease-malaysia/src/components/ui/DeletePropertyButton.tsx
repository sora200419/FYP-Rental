'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  propertyId: string;
  propertyAddress: string;
}

export default function DeletePropertyButton({ propertyId, propertyAddress }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/properties/${propertyId}`, { method: 'DELETE' });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to delete property.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setConfirmOpen(false);
      toast.success('Property deleted.');
      router.push('/dashboard/landlord/properties');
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
        className="text-sm text-[#f87171] hover:text-[#fca5a5] font-medium disabled:opacity-40 transition-colors"
      >
        {isDeleting ? 'Deleting…' : 'Delete Property'}
      </button>
      {error && <p className="text-[#f87171] text-xs mt-1">{error}</p>}
      <ConfirmModal
        open={confirmOpen}
        title="Delete property?"
        description={`Delete "${propertyAddress}"? This action cannot be undone.`}
        confirmLabel="Delete Property"
        tone="danger"
        busy={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
