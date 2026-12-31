import { getTenancyStepLabels } from '@/lib/uiRedesign';
import type { Language } from '@/lib/i18n';

export function TenancyStepTimeline({
  activeStep,
  lang,
}: {
  activeStep: number;
  lang: Language;
}) {
  return (
    <div className="mb-6 grid gap-2 sm:grid-cols-5">
      {getTenancyStepLabels(lang).map((step, index) => (
        <div
          key={step}
          className={`rounded-lg border px-3 py-2 text-center text-xs font-semibold ${
            index < activeStep
              ? 'border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.1)] text-[#C49A3C]'
              : index === activeStep
                ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.18)] text-[#E8B84B] ring-1 ring-[rgba(196,154,60,0.35)] ring-inset'
                : 'border-[rgba(196,154,60,0.12)] bg-white/[0.03] text-white/40'
          }`}
        >
          {step}
        </div>
      ))}
    </div>
  );
}
