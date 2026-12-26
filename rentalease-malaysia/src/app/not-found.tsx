import Link from 'next/link';

/*
 * Custom 404 page shown whenever a user navigates to a URL that does not
 * match any route in the app. Next.js automatically uses this file by
 * looking for `src/app/not-found.tsx` at the root of the app directory.
 *
 * Kept as a server component because there is no interactive state here,
 * just static content and a link back to the dashboard. That gives us the
 * smallest possible JavaScript bundle for an error page that should be
 * rare in normal usage.
 */
export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#0f172a] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-[#1C2740] border border-[rgba(196,154,60,0.2)] rounded-2xl shadow-2xl p-10">
        <p className="font-serif text-6xl font-bold tracking-tight text-[#C49A3C] mb-2">404</p>
        <h1 className="font-serif text-2xl font-bold text-white mb-2">
          Page not found
        </h1>
        <p className="text-sm text-white/55 mb-7 leading-relaxed">
          The page you&apos;re looking for doesn&apos;t exist or may have been
          moved. Check the URL or head back to your dashboard.
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Link
            href="/dashboard"
            className="flex-1 inline-flex items-center justify-center bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-bold px-5 py-3 rounded-lg transition-opacity"
          >
            Go to Dashboard
          </Link>
          <Link
            href="/"
            className="flex-1 inline-flex items-center justify-center border border-white/15 text-white/75 hover:bg-white/5 text-sm font-semibold px-5 py-3 rounded-lg transition-colors"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
