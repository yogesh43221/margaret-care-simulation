import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Info,
  Printer,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { formatFeedbackSummary } from '../domain/feedbackEvaluator.ts';
import type { FeedbackBand, FeedbackReport } from '../types/feedback.ts';

export interface FeedbackReportProps {
  report: FeedbackReport;
  onResetSession: () => void;
}

const BAND_STYLES: Record<
  FeedbackBand,
  {
    textClass: string;
    surfaceClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  Strong: {
    textClass: 'text-[#1e6b52]',
    surfaceClass: 'bg-[#edf5f1]',
    Icon: CheckCircle2,
  },
  Developing: {
    textClass: 'text-[#2a5b84]',
    surfaceClass: 'bg-[#eef4f9]',
    Icon: Compass,
  },
  'Needs Attention': {
    textClass: 'text-[#8c5310]',
    surfaceClass: 'bg-[#faf2e6]',
    Icon: AlertCircle,
  },
  'Concern Flagged': {
    textClass: 'text-[#8f2a2a]',
    surfaceClass: 'bg-[#faeded]',
    Icon: ShieldAlert,
  },
  'Insufficient Evidence': {
    textClass: 'text-[#465462]',
    surfaceClass: 'bg-[#eff2f4]',
    Icon: Info,
  },
};

const POLARITY_LABELS = {
  positive: { label: 'Positive', className: 'text-[#1e6b52]' },
  mixed: { label: 'Mixed', className: 'text-[#8c5310]' },
  concern: { label: 'Concern', className: 'text-[#8f2a2a]' },
} as const;

export function FeedbackReportView({
  report,
  onResetSession,
}: FeedbackReportProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );

  const strengths = report.domains.filter((d) => d.band === 'Strong');
  const growthAreas = report.domains.filter(
    (d) =>
      d.band === 'Developing' ||
      d.band === 'Needs Attention' ||
      d.band === 'Concern Flagged',
  );

  const handlePrint = () => {
    window.print();
  };

  const handleCopySummary = async () => {
    const summary = formatFeedbackSummary(report);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(summary);
      } else {
        const helper = document.createElement('textarea');
        helper.value = summary;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2800);
    } catch {
      setCopyStatus('failed');
      window.setTimeout(() => setCopyStatus('idle'), 3500);
    }
  };

  return (
    <main className="mx-auto max-w-[1040px] px-5 sm:px-8 py-8 sm:py-12">
      {/* Report header */}
      <header className="print-avoid-break pb-7 border-b border-[#dde2e6]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[65ch]">
            <p className="text-xs font-medium text-[#0f5e63]">
              Formative communication review · Qualitative guidance
            </p>
            <h1 className="mt-2 font-display text-[clamp(1.85rem,3.2vw,2.5rem)] font-medium leading-[1.15] text-[#18222b] text-balance">
              Session feedback report
            </h1>
            <p className="mt-2 text-xs text-[#606f7d] tabular-nums">
              {report.studentTurnCount}{' '}
              {report.studentTurnCount === 1 ? 'student turn' : 'student turns'}{' '}
              · {report.refusalCount}{' '}
              {report.refusalCount === 1 ? 'refusal recorded' : 'refusals recorded'}{' '}
              · {new Date(report.generatedAt).toLocaleString()}
            </p>
          </div>

          <div className="print-hidden flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#18222b] hover:bg-[#eff2f4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#465462]" aria-hidden="true" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#18222b] hover:bg-[#eff2f4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copyStatus === 'copied' ? (
                <Check className="w-3.5 h-3.5 text-[#1e6b52]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#465462]" aria-hidden="true" />
              )}
              <span>
                {copyStatus === 'copied'
                  ? 'Copied'
                  : copyStatus === 'failed'
                    ? 'Copy unavailable'
                    : 'Copy Summary'}
              </span>
            </button>

            <button
              type="button"
              onClick={onResetSession}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#0f5e63] text-white text-xs font-semibold hover:bg-[#0b4a4e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Start New Session</span>
            </button>
          </div>
        </div>

        {/* Person-centred overall note */}
        <div
          className={`mt-6 p-4 sm:p-5 rounded-xl border ${
            report.coercionFlagged
              ? 'bg-[#faeded] border-[#e7c4c4] text-[#6d2020]'
              : 'bg-white border-[#dde2e6] text-[#18222b]'
          }`}
        >
          <p className="text-sm font-medium leading-[1.65]">
            {report.overallNote}
          </p>
          <p className="mt-2 text-xs leading-[1.6] text-[#465462]">
            {report.decisionRespectedSummary} Respecting Margaret’s refusal and
            offering comfortable alternatives can represent a strong,
            person-centred outcome—persuading her to shower is never rewarded.
          </p>
        </div>
      </header>

      {/* Strengths & areas for improvement overview */}
      {report.sufficientEvidence && (
        <section
          aria-label="Strengths and areas for improvement"
          className="print-avoid-break py-7 border-b border-[#dde2e6] grid grid-cols-1 md:grid-cols-2 gap-8"
        >
          <div>
            <h2 className="text-base font-semibold text-[#18222b]">Strengths</h2>
            {strengths.length > 0 ? (
              <ul className="mt-3 space-y-2 text-sm text-[#465462]">
                {strengths.map((item) => (
                  <li key={item.key} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 text-[#1e6b52] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold text-[#18222b]">
                        {item.label}:
                      </strong>{' '}
                      {item.summary}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-[#606f7d]">
                No domains reached the Strong band in this session. Review the
                evidence and recommendations below for practical steps.
              </p>
            )}
          </div>

          <div>
            <h2 className="text-base font-semibold text-[#18222b]">
              Areas for improvement
            </h2>
            {growthAreas.length > 0 ? (
              <ul className="mt-3 space-y-2 text-sm text-[#465462]">
                {growthAreas.map((item) => {
                  const style = BAND_STYLES[item.band];
                  const Icon = style.Icon;
                  return (
                    <li key={item.key} className="flex items-start gap-2.5">
                      <Icon
                        className={`w-4 h-4 ${style.textClass} mt-0.5 shrink-0`}
                        aria-hidden="true"
                      />
                      <span>
                        <strong className="font-semibold text-[#18222b]">
                          {item.label} ({item.band}):
                        </strong>{' '}
                        {item.recommendation}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-[#465462]">
                Every assessed domain met the Strong band in this session. Use
                the reflection prompts below to consider how to carry this
                approach into busy care settings.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Seven qualitative assessment domains */}
      <section aria-labelledby="domains-heading" className="py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="domains-heading" className="text-xl font-medium text-[#18222b]">
            Assessment by domain
          </h2>
          <span className="text-xs text-[#606f7d]">
            Qualitative bands only — not a clinically validated score
          </span>
        </div>

        <div className="mt-6 space-y-4">
          {report.domains.map((domain) => {
            const style = BAND_STYLES[domain.band];
            const Icon = style.Icon;
            return (
              <article
                key={domain.key}
                className="print-surface print-avoid-break bg-white border border-[#dde2e6] rounded-xl p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-[#18222b]">
                    {domain.label}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md ${style.surfaceClass} ${style.textClass}`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{domain.band}</span>
                  </span>
                </div>

                <p className="mt-2.5 text-sm leading-[1.65] text-[#465462]">
                  {domain.summary}
                </p>

                {domain.evidence.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-[#dde2e6]/80 space-y-2.5">
                    <h4 className="text-xs font-semibold text-[#18222b]">
                      Transcript evidence
                    </h4>
                    <ul className="space-y-2">
                      {domain.evidence.map((ref, idx) => {
                        const pol = POLARITY_LABELS[ref.polarity];
                        return (
                          <li
                            key={`${domain.key}-${ref.turnIndex}-${idx}`}
                            className="text-xs leading-[1.6] text-[#465462]"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="tabular-nums font-semibold text-[#18222b]">
                                Turn {String(ref.turnIndex).padStart(2, '0')}
                              </span>
                              <span aria-hidden="true" className="text-[#9aa5b1]">
                                ·
                              </span>
                              <span className={`font-semibold ${pol.className}`}>
                                {pol.label}
                              </span>
                              <span aria-hidden="true" className="text-[#9aa5b1]">
                                ·
                              </span>
                              <span className="text-[#606f7d]">{ref.note}</span>
                            </div>
                            <p className="mt-0.5 text-[#2b3945]">
                              “{ref.quote}”
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-[#dde2e6]/80 text-xs leading-[1.6] text-[#465462]">
                  <span className="font-semibold text-[#18222b]">
                    Recommendation:{' '}
                  </span>
                  {domain.recommendation}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Reflection prompts */}
      <section
        aria-labelledby="reflection-heading"
        className="print-avoid-break py-7 border-t border-[#dde2e6]"
      >
        <h2
          id="reflection-heading"
          className="text-lg font-medium text-[#18222b]"
        >
          Reflection prompts for trainer debrief
        </h2>
        <ol className="mt-4 space-y-2.5 text-sm leading-[1.65] text-[#465462]">
          {report.reflectionPrompts.map((prompt, idx) => (
            <li key={prompt} className="flex items-baseline gap-3">
              <span className="tabular-nums text-xs font-semibold text-[#0f5e63] shrink-0">
                0{idx + 1}.
              </span>
              <span>{prompt}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Transparent non-clinical rule-based disclaimer */}
      <footer className="print-avoid-break pt-6 border-t border-[#dde2e6] flex items-start gap-3">
        <Info
          className="w-4 h-4 text-[#0f5e63] mt-0.5 shrink-0"
          aria-hidden="true"
        />
        <p className="text-xs leading-[1.65] text-[#606f7d]">
          {report.disclaimer}
        </p>
      </footer>
    </main>
  );
}
