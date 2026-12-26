export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-white/[0.06] ${className}`}
    />
  );
}

export function DashboardPageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="space-y-2">
        <SkeletonBlock className="h-3 w-28" />
        <SkeletonBlock className="h-8 w-64" />
        <SkeletonBlock className="h-4 w-96 max-w-full" />
      </div>
      <div className="rounded-2xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-6">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
          <div className="space-y-3">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-7 w-72 max-w-full" />
            <SkeletonBlock className="h-4 w-full max-w-md" />
            <SkeletonBlock className="h-10 w-36" />
          </div>
          <div className="space-y-2.5">
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5 space-y-3"
          >
            <SkeletonBlock className="h-3 w-20" />
            <SkeletonBlock className="h-7 w-28" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5 space-y-3">
        <SkeletonBlock className="h-5 w-48" />
        {[0, 1, 2].map((i) => (
          <SkeletonBlock key={i} className="h-14 w-full" />
        ))}
      </div>
    </div>
  );
}

export function ListPageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading list">
      <div className="space-y-2">
        <SkeletonBlock className="h-3 w-24" />
        <SkeletonBlock className="h-8 w-52" />
        <SkeletonBlock className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-4 space-y-2"
          >
            <SkeletonBlock className="h-6 w-12 mx-auto" />
            <SkeletonBlock className="h-3 w-16 mx-auto" />
          </div>
        ))}
      </div>
      <div className="space-y-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-4">
              <SkeletonBlock className="h-5 w-56 max-w-[65%]" />
              <SkeletonBlock className="h-6 w-20 rounded-full" />
            </div>
            <SkeletonBlock className="h-4 w-72 max-w-full" />
            <SkeletonBlock className="h-16 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="max-w-4xl space-y-6" aria-busy="true" aria-label="Loading details">
      <SkeletonBlock className="h-4 w-48" />
      <div className="space-y-2">
        <SkeletonBlock className="h-8 w-72 max-w-full" />
        <SkeletonBlock className="h-4 w-64 max-w-full" />
      </div>
      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-6 space-y-4">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-5/6" />
        <SkeletonBlock className="h-24 w-full" />
      </div>
    </div>
  );
}
