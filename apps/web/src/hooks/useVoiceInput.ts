import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedLanguage } from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { useAudioRecorder, type MicErrorReason } from './useAudioRecorder';
import { api } from '../services/api';

export interface UseVoiceInputOptions {
  language: SupportedLanguage;
  strings: UIStrings;
  onLiveTranscript?: (text: string) => void;
}

function formatMicError(reason: MicErrorReason, strings: UIStrings): string {
  if (reason === 'unsupported') return strings.transcriptionErrors.micUnsupported;
  if (reason === 'not-found') {
    return 'No microphone was found. Connect a built-in, USB, or headset microphone and check Windows Sound settings.';
  }
  if (reason === 'busy') {
    return 'Microphone is currently in use by another app or blocked by Windows 11 privacy settings (Settings → Privacy & security → Microphone).';
  }
  if (reason === 'muted' || reason === 'silent') {
    return 'No sound was detected from your microphone. Check that your mic is not muted and Windows microphone input volume is turned up.';
  }
  return strings.transcriptionErrors.micDenied;
}

export function useVoiceInput({ language, strings }: UseVoiceInputOptions) {
  const {
    micStatus,
    micErrorReason,
    audioLevel,
    audioBands,
    recordingSeconds,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    refreshDevices,
    micTestDetectedVoice,
    startMicTest,
    stopMicTest,
    startRecording,
    stopRecordingWithMeta,
  } = useAudioRecorder();
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const languageRef = useRef<SupportedLanguage>(language);
  const stringsRef = useRef<UIStrings>(strings);
  const isStoppingRef = useRef<boolean>(false);

  stringsRef.current = strings;

  useEffect(() => {
    languageRef.current = language;
    setError(null);
  }, [language]);

  const clearError = useCallback(() => setError(null), []);

  const startListening = useCallback(async () => {
    if (isTranscribing || isStoppingRef.current) return false;
    setError(null);
    const started = await startRecording();
    if (!started) {
      setError(formatMicError(micErrorReason ?? 'denied', stringsRef.current));
      return false;
    }
    return true;
  }, [isTranscribing, micErrorReason, startRecording]);

  const toggleMicTest = useCallback(async () => {
    setError(null);
    if (micStatus === 'testing') {
      stopMicTest();
      return;
    }
    const ok = await startMicTest();
    if (!ok) {
      setError(formatMicError(micErrorReason ?? 'denied', stringsRef.current));
    }
  }, [micErrorReason, micStatus, startMicTest, stopMicTest]);

  const stopListening = useCallback(async (): Promise<string | null> => {
    if (isStoppingRef.current) return null;
    isStoppingRef.current = true;
    const activeStrings = stringsRef.current;
    const activeLang = languageRef.current;

    try {
      const { blob, hadVoiceInput, wasMuted } = await stopRecordingWithMeta();
      if (!blob || blob.size === 0) {
        setError(activeStrings.transcriptionErrors.emptyAudio);
        return null;
      }

      if (wasMuted) {
        setError(formatMicError('muted', activeStrings));
        return null;
      }

      if (!hadVoiceInput && blob.size < 8000) {
        setError(formatMicError('silent', activeStrings));
        return null;
      }

      setIsTranscribing(true);
      try {
        const res = await api.transcribeAudio(blob, activeLang);
        if (res.transcript && res.transcript.trim()) {
          return res.transcript.trim();
        }
        setError(activeStrings.transcriptionErrors.noSpeech);
        return null;
      } catch (err) {
        if (err instanceof Error && err.message) {
          setError(err.message);
        } else {
          setError(activeStrings.transcriptionErrors.serverUnavailable);
        }
        return null;
      } finally {
        setIsTranscribing(false);
      }
    } finally {
      isStoppingRef.current = false;
    }
  }, [stopRecordingWithMeta]);

  return {
    isListening: micStatus === 'recording',
    isTestingMic: micStatus === 'testing',
    isTranscribing,
    micStatus,
    recordingSeconds,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    refreshDevices,
    micTestDetectedVoice,
    toggleMicTest,
    stopMicTest,
    audioLevel,
    audioBands,
    error,
    clearError,
    startListening,
    stopListening,
  };
}
