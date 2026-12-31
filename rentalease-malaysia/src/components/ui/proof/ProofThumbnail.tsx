'use client';

export interface ProofItemLike {
  id: string;
  imageUrl: string;
  isPdf?: boolean;
}

export function ProofThumbnail({
  proof,
  alt,
  borderClass = 'border-[rgba(196,154,60,0.15)]',
  sizeClass = 'w-16 h-16',
}: {
  proof: ProofItemLike;
  alt: string;
  borderClass?: string;
  sizeClass?: string;
}) {
  return (
    <a
      href={proof.imageUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={alt}
      className={`relative block ${sizeClass} rounded-lg overflow-hidden border ${borderClass} hover:opacity-80 transition-opacity shrink-0`}
    >
      {proof.isPdf ? (
        <span className="flex h-full w-full items-center justify-center bg-white/[0.04] text-[10px] font-semibold text-[#C49A3C]">
          PDF
        </span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={proof.imageUrl} alt={alt} className="h-full w-full object-cover" />
      )}
    </a>
  );
}

export function ProofGrid({
  proofs,
  altPrefix,
  pdfLabel,
}: {
  proofs: ProofItemLike[];
  altPrefix: string;
  pdfLabel: string;
}) {
  if (proofs.length === 0) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2 mb-3">
      {proofs.map((proof, index) => (
        <a
          key={proof.id}
          href={proof.imageUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${altPrefix} ${index + 1}`}
          className={`block overflow-hidden rounded-lg border border-[rgba(196,154,60,0.15)] hover:opacity-85 transition-opacity ${
            index === 0 ? 'sm:col-span-2' : ''
          }`}
        >
          {proof.isPdf ? (
            <div
              className={`flex w-full items-center justify-center bg-white/[0.04] text-sm font-semibold text-[#C49A3C] hover:bg-white/[0.06] ${
                index === 0 ? 'h-24' : 'h-20'
              }`}
            >
              {pdfLabel}
            </div>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={proof.imageUrl}
              alt={`${altPrefix} ${index + 1}`}
              className={`w-full object-cover ${index === 0 ? 'h-56' : 'h-32'}`}
            />
          )}
        </a>
      ))}
    </div>
  );
}
