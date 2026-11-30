import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, History, Mic, MicOff, Send, Square, Volume2 } from 'lucide-react';
import type { ConversationTurn, QuestionResponse, SupportedLanguage } from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { api } from '../services/api';
import { ChitthiRobot, type RobotState } from './ChitthiRobot';
import { VoiceVisualizer } from './VoiceVisualizer';

interface VoiceAssistantProps {
  documentId: string;
  language: SupportedLanguage;
  strings: UIStrings;
  isSpeaking: boolean;
  speechAudioLevel?: number;
  speechAudioBands?: number[];
  onSpeak: (text: string) => void;
  onStopSpeaking: () => void;
  onBusyChange?: (busy: boolean) => void;
}

export function VoiceAssistant({
  documentId,
  language,
  strings,
  isSpeaking,
  speechAudioLevel = 0,
  speechAudioBands,
  onSpeak,
  onStopSpeaking,
  onBusyChange,
}: VoiceAssistantProps) {
  const [questionText, setQuestionText] = useState('');
  const [recognizedSpeech, setRecognizedSpeech] = useState('');
  const [asking, setAsking] = useState(false);
  const [latestResponse, setLatestResponse] = useState<QuestionResponse | null>(null);
  const [history, setHistory] = useState<ConversationTurn[]>([]);
  const [qaError, setQaError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [questionText]);

  useEffect(() => {
    let active = true;
    api
      .getQuestionHistory(documentId)
      .then((data) => {
        if (active) setHistory(data.history ?? []);
      })
      .catch(() => {
        // ignore history load errors
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  const {
    isListening,
    isTestingMic,
    isTranscribing,
    micStatus,
    recordingSeconds,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    micTestDetectedVoice,
    toggleMicTest,
    stopMicTest,
    audioLevel: micAudioLevel,
    audioBands: micAudioBands,
    error: transcriptionError,
    clearError: clearTranscriptionError,
    startListening,
    stopListening,
  } = useVoiceInput({
    language,
    strings,
  });

  useEffect(() => {
    onBusyChange?.(isListening || isTestingMic || isTranscribing || asking || isSpeaking);
  }, [asking, isListening, isSpeaking, isTestingMic, isTranscribing, onBusyChange]);

  const combinedError = qaError || transcriptionError;

  const robotState: RobotState = isListening || isTestingMic
    ? 'listening'
    : asking || isTranscribing
    ? 'thinking'
    : isSpeaking
    ? 'speaking'
    : combinedError || latestResponse?.needsClinician
    ? 'warning'
    : latestResponse
    ? 'success'
    : 'idle';

  const activeAudioLevel =
    isListening || isTestingMic ? micAudioLevel : isSpeaking ? speechAudioLevel : 0;
  const activeAudioBands =
    isListening || isTestingMic ? micAudioBands : isSpeaking ? speechAudioBands : undefined;

  const formattedDuration = `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, '0')}`;

  const handleMicToggle = async () => {
    if (isTranscribing || asking) return;
    setQaError(null);
    clearTranscriptionError();

    if (isListening) {
      const transcript = await stopListening();
      if (transcript) {
        // Insert recognized text into the typing input box without auto-sending
        setRecognizedSpeech(transcript);
        setQuestionText(transcript);
        inputRef.current?.focus();
      }
    } else {
      if (isTestingMic) stopMicTest();
      onStopSpeaking();
      await startListening();
    }
  };

  const handleAsk = async (textToAsk?: string) => {
    const q = (textToAsk ?? questionText).trim();
    if (!q || asking) return;
    setQaError(null);
    clearTranscriptionError();
    setAsking(true);
    setRecognizedSpeech(q);
    try {
      const res = await api.askQuestion(documentId, q, language);
      setLatestResponse(res);
      if (res.history) {
        setHistory(res.history);
      }
      setQuestionText('');
      onSpeak(res.answerText);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : strings.transcriptionErrors.generic);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-6">
      {/* Centerpiece Voice-First Robot Stage */}
      <div className="relative min-w-0 max-w-full overflow-hidden rounded-card border border-stroke bg-white p-4 text-center shadow-soft sm:p-8">
        <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -right-16 h-48 w-48 rounded-full bg-cyan/20 blur-3xl" />

        <div className="relative flex flex-col items-center">
          <ChitthiRobot
            state={robotState}
            size="lg"
            audioLevel={activeAudioLevel}
            audioBands={activeAudioBands}
            statusLabel={strings.robotStatusLabels[robotState]}
            onClick={
              isSpeaking
                ? onStopSpeaking
                : latestResponse
                ? () => onSpeak(latestResponse.answerText)
                : undefined
            }
          />

          <div className="mt-2 max-w-full overflow-hidden">
            <VoiceVisualizer
              active={isListening || isTestingMic || isSpeaking}
              mode={isListening || isTestingMic ? 'listening' : 'speaking'}
              audioLevel={activeAudioLevel}
              audioBands={activeAudioBands}
            />
          </div>

          <h2 className="mt-2 w-full max-w-full wrap-anywhere text-xl font-bold text-ink sm:text-2xl">
            {strings.talkToChitthiTitle}
          </h2>
          <p className="mt-1 w-full max-w-md wrap-anywhere text-sm text-muted">
            {strings.talkToChitthiSubtitle}
          </p>

          {(isListening || isTestingMic || isTranscribing || asking) && (
            <div className="mt-3 inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-primary/25 bg-primary/5 px-3.5 py-1.5 text-xs font-semibold text-primary wrap-anywhere">
              {isListening ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-danger animate-ping" />
                  <span>
                    {strings.recording} ({formattedDuration})
                  </span>
                </>
              ) : isTestingMic ? (
                <>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      micTestDetectedVoice ? 'bg-success' : 'bg-amber-500 animate-pulse'
                    }`}
                  />
                  <span>
                    {micTestDetectedVoice
                      ? 'Voice detected! Microphone is working.'
                      : 'Speak now to test your microphone...'}
                  </span>
                </>
              ) : (
                <span>{isTranscribing ? strings.transcribingLabel : strings.robotStatusLabels.thinking}</span>
              )}
            </div>
          )}

          {/* Microphone Device Selector & Live Test */}
          <div className="mt-4 flex w-full max-w-xl min-w-0 flex-col gap-2 rounded-2xl border border-stroke bg-canvas/70 p-2.5 sm:flex-row sm:items-center">
            <select
              aria-label="Select microphone"
              value={selectedDeviceId}
              disabled={isListening || isTranscribing || isTestingMic}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="min-h-[44px] w-full min-w-0 flex-1 truncate rounded-xl border border-stroke bg-white px-3 text-xs font-medium text-ink disabled:opacity-60 sm:w-auto sm:text-sm"
            >
              {devices.length === 0 ? (
                <option value="">Default Microphone</option>
              ) : (
                devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={toggleMicTest}
              disabled={isListening || isTranscribing || asking}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border px-3.5 text-xs font-semibold transition disabled:opacity-50 ${
                isTestingMic
                  ? 'border-danger/40 bg-red-50 text-danger'
                  : 'border-stroke bg-white text-ink hover:border-primary/40'
              }`}
            >
              {isTestingMic ? 'Stop Mic Test' : 'Test Mic'}
            </button>
          </div>

          {micStatus === 'denied' && !transcriptionError && (
            <p className="mt-2 max-w-full wrap-anywhere text-xs font-medium text-warning">
              {strings.micDeniedMsg}
            </p>
          )}
        </div>

        {/* Recognized Speech & Auto-Expanding Text Input with Google Voice Typing Mic */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          className="relative mt-6 flex min-w-0 max-w-full flex-col gap-2 sm:flex-row sm:items-end"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!asking && !isListening && !isTranscribing && questionText.trim()) {
                  handleAsk();
                }
              }
            }}
            placeholder={strings.typeQuestionPlaceholder}
            className="min-h-[48px] max-h-36 w-full min-w-0 flex-1 resize-none overflow-y-auto rounded-3xl border border-stroke bg-canvas px-4 py-3 text-base leading-relaxed text-ink wrap-anywhere"
          />
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleMicToggle}
              disabled={isTranscribing || asking}
              aria-label={isListening ? strings.recording : strings.holdToSpeak}
              aria-pressed={isListening}
              className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full text-white shadow-sm transition disabled:opacity-50 ${
                isListening ? 'bg-danger animate-pulse' : 'bg-primary hover:bg-primary/90'
              }`}
            >
              {isListening ? (
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : micStatus === 'denied' ? (
                <MicOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Mic className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="submit"
              disabled={asking || isListening || isTranscribing || !questionText.trim()}
              className="inline-flex min-h-[48px] min-w-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white disabled:opacity-40 sm:flex-initial"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{strings.send}</span>
            </button>
          </div>
        </form>

        {/* Example Questions */}
        <div className="mt-5 min-w-0 max-w-full text-left">
          <p className="wrap-anywhere text-xs font-semibold uppercase tracking-wide text-muted">
            {strings.suggestedQuestionsTitle}
          </p>
          <div className="mt-2 flex min-w-0 flex-wrap gap-2">
            {strings.suggestedQuestions.map((sq) => (
              <button
                key={sq}
                type="button"
                disabled={asking}
                onClick={() => handleAsk(sq)}
                className="min-h-[44px] max-w-full rounded-2xl border border-stroke bg-canvas px-4 py-2 text-left text-xs font-medium text-ink wrap-anywhere hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50 sm:rounded-full sm:text-sm"
              >
                {sq}
              </button>
            ))}
          </div>
        </div>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="flex min-w-0 max-w-full items-start gap-2.5 rounded-2xl border border-danger/30 bg-red-50 p-4 text-sm text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 wrap-anywhere">{combinedError}</span>
        </div>
      )}

      {/* Grounded Answer Card */}
      {latestResponse && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className={`min-w-0 max-w-full rounded-card border p-4 shadow-soft sm:p-5 ${
            latestResponse.needsClinician
              ? 'border-warning/35 bg-amber-50/70'
              : 'border-success/35 bg-emerald-50/60'
          }`}
        >
          {recognizedSpeech && (
            <p className="mb-2 min-w-0 max-w-full wrap-anywhere text-xs font-medium text-muted">
              {strings.youAskedLabel}: “{recognizedSpeech}”
            </p>
          )}

          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold">
              {latestResponse.needsClinician ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              )}
              <span className="min-w-0 wrap-anywhere">
                {latestResponse.answerStatus === 'answered'
                  ? strings.groundedStatus
                  : strings.needsClinicianStatus}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onSpeak(latestResponse.answerText)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-stroke bg-white px-4 text-xs font-semibold text-primary shadow-sm"
            >
              <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{strings.listen}</span>
            </button>
          </div>

          <p className="mt-2.5 min-w-0 max-w-full wrap-anywhere text-base font-medium leading-relaxed text-ink">
            {latestResponse.answerText}
          </p>

          {latestResponse.sourceSnippets.length > 0 && (
            <p className="mt-2.5 min-w-0 max-w-full wrap-anywhere text-xs text-muted">
              <span className="font-semibold">{strings.sourceLabel}:</span> “
              {latestResponse.sourceSnippets[0]}”
            </p>
          )}
        </motion.div>
      )}

      {history.length > 1 && (
        <div className="min-w-0 max-w-full rounded-card border border-stroke bg-white p-4 shadow-soft sm:p-5">
          <div className="mb-3 flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
            <History className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">
              Session Conversation History ({history.length})
            </span>
          </div>
          <div className="min-w-0 space-y-3">
            {history
              .slice(0, -1)
              .reverse()
              .map((turn) => (
                <div
                  key={turn.id}
                  className="min-w-0 max-w-full rounded-2xl border border-stroke bg-canvas p-3.5 text-sm"
                >
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 sm:flex-nowrap">
                    <p className="min-w-0 flex-1 wrap-anywhere font-semibold text-ink">
                      Q: {turn.question}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSpeak(turn.answerText)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-stroke bg-white px-3 text-xs font-semibold text-primary"
                    >
                      <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{strings.listen}</span>
                    </button>
                  </div>
                  <p className="mt-1.5 min-w-0 max-w-full wrap-anywhere text-muted">
                    {turn.answerText}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
