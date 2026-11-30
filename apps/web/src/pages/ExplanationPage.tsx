import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import type {
  DocumentSummary,
  ExplanationResponse,
  SupportedLanguage,
} from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { ChitthiRobot } from '../components/ChitthiRobot';
import { RobotSpeechBubble } from '../components/RobotSpeechBubble';
import { VoiceVisualizer } from '../components/VoiceVisualizer';
import { LanguageSelector } from '../components/LanguageSelector';

interface ExplanationPageProps {
  document: DocumentSummary;
  language: SupportedLanguage;
  explanation: ExplanationResponse;
  explanationError?: string | null;
  explanationLoading?: boolean;
  strings: UIStrings;
  isSpeaking: boolean;
  audioLevel?: number;
  audioBands?: number[];
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onRetryExplanation?: () => void;
  onSpeak: (text: string, rate?: number) => void;
  onStopSpeaking: () => void;
  onGoToAssistant: () => void;
  onGoToTeachBack: () => void;
}

export function ExplanationPage({
  document,
  language,
  explanation,
  explanationError = null,
  explanationLoading = false,
  strings,
  isSpeaking,
  audioLevel = 0,
  audioBands,
  onChangeLanguage,
  onRetryExplanation,
  onSpeak,
  onStopSpeaking,
  onGoToAssistant,
  onGoToTeachBack,
}: ExplanationPageProps) {
  const [activeCardIdx, setActiveCardIdx] = useState<number | null>(null);
  const robotState = explanationError ? 'warning' : isSpeaking ? 'speaking' : 'idle';
  const allInstructionsSpeech = [
    explanation.summary,
    ...explanation.sections.map((sec) => `${sec.title}. ${sec.text}`),
  ]
    .filter(Boolean)
    .join(' ');

  useEffect(() => {
    if (!isSpeaking) {
      setActiveCardIdx(null);
    }
  }, [isSpeaking]);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-stroke bg-white p-4 shadow-soft">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            {strings.nav.documents}
          </p>
          <h1 className="truncate text-base font-extrabold text-ink sm:text-lg">
            {document.filename}
          </h1>
        </div>
        <LanguageSelector
          language={language}
          onChange={onChangeLanguage}
          variant="header"
          disabled={isSpeaking || explanationLoading}
        />
      </div>

      {explanationError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/30 bg-red-50 p-4 text-sm text-danger"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{explanationError}</span>
          </div>
          {onRetryExplanation && (
            <button
              type="button"
              onClick={onRetryExplanation}
              className="min-h-[40px] rounded-full bg-danger px-4 text-xs font-semibold text-white"
            >
              {strings.retry}
            </button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left/Main: Your Instructions Explained */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold text-ink sm:text-2xl">
              {strings.yourInstructionsExplainedTitle}
            </h2>
            {explanationLoading && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{strings.processingSteps[2]}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {!isSpeaking ? (
              <button
                type="button"
                onClick={() => {
                  setActiveCardIdx(null);
                  onSpeak(allInstructionsSpeech, 1.0);
                }}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-white shadow-glow"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{strings.playAll}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onStopSpeaking();
                  setActiveCardIdx(null);
                }}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-ink px-5 text-sm font-bold text-white"
              >
                <Pause className="h-4 w-4" aria-hidden="true" />
                <span>{strings.pause}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveCardIdx(null);
                onSpeak(allInstructionsSpeech, 1.0);
              }}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-stroke bg-white px-4 text-sm font-semibold text-ink"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{strings.replay}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveCardIdx(null);
                onSpeak(allInstructionsSpeech, 0.8);
              }}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-stroke bg-white px-4 text-sm font-semibold text-ink"
            >
              <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{strings.slower}</span>
            </button>
          </div>

          {explanation.sections.map((sec, idx) => {
            const playingThis = isSpeaking && activeCardIdx === idx;
            const originalText = sec.originalInstruction || sec.sourceQuotes[0];

            return (
              <div
                key={idx}
                className={`min-w-0 max-w-full rounded-card border p-4 shadow-soft transition-all sm:p-5 ${
                  playingThis
                    ? 'border-primary bg-primary/[0.03] ring-2 ring-primary/20'
                    : 'border-stroke bg-white'
                }`}
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2.5">
                  <h3 className="min-w-0 flex-1 wrap-anywhere text-lg font-bold text-ink">
                    {sec.title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (playingThis) {
                        onStopSpeaking();
                        setActiveCardIdx(null);
                      } else {
                        setActiveCardIdx(idx);
                        onSpeak(sec.text, 1.0);
                      }
                    }}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                      playingThis
                        ? 'border-ink bg-ink text-white'
                        : 'border-stroke bg-canvas text-primary hover:border-primary/40'
                    }`}
                  >
                    {playingThis ? (
                      <>
                        <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{strings.pause}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{strings.listen}</span>
                      </>
                    )}
                  </button>
                </div>

                {originalText && (
                  <div className="mt-3 min-w-0 max-w-full rounded-xl border border-stroke bg-canvas px-3.5 py-2.5 text-xs text-muted wrap-anywhere">
                    <span className="font-bold uppercase tracking-wide text-ink/70">
                      {strings.originalInstructionLabel}:{' '}
                    </span>
                    <span className="wrap-anywhere">{originalText}</span>
                  </div>
                )}

                <div className="mt-3 min-w-0 max-w-full">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    {strings.simplifiedExplanationLabel}
                  </p>
                  <p className="mt-1 min-w-0 max-w-full wrap-anywhere text-base leading-relaxed text-ink/95">
                    {sec.text}
                  </p>
                </div>

                {sec.unclearNotes && sec.unclearNotes.length > 0 && (
                  <div className="mt-3 min-w-0 max-w-full space-y-1 rounded-xl border border-warning/35 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                    {sec.unclearNotes.map((note, noteIdx) => (
                      <p key={noteIdx} className="flex min-w-0 items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                        <span className="min-w-0 flex-1 wrap-anywhere">{note}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {explanation.warnings.length > 0 && (
            <div className="min-w-0 max-w-full rounded-card border border-warning/35 bg-amber-50 p-4 text-sm text-amber-900">
              {explanation.warnings.map((w, i) => (
                <p key={i} className="flex min-w-0 items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="min-w-0 flex-1 wrap-anywhere">{w}</span>
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Right Side: AI Robot Explainer + Actions */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-card border border-stroke bg-white p-5 text-center shadow-soft sm:p-6 lg:sticky lg:top-24">
            <ChitthiRobot
              state={robotState}
              size="lg"
              audioLevel={audioLevel}
              audioBands={audioBands}
              statusLabel={strings.robotStatusLabels[robotState]}
            />
            <div className="mt-2">
              <VoiceVisualizer
                active={isSpeaking}
                mode="speaking"
                audioLevel={audioLevel}
                audioBands={audioBands}
              />
            </div>

            <div className="mt-3">
              <RobotSpeechBubble
                message={strings.voiceHeader}
                submessage={strings.reviewSubheader}
              />
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={onGoToAssistant}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-white shadow-glow"
              >
                <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{strings.askByVoiceBtn}</span>
              </button>

              <button
                type="button"
                onClick={onGoToTeachBack}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-stroke bg-canvas px-5 text-sm font-bold text-ink hover:border-primary/40"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>{strings.goToTeachBack}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
