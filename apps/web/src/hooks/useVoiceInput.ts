import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedLanguage } from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { useAudioRecorder } from './useAudioRecorder';
import { api } from '../services/api';

export interface UseVoiceInputOptions {
  language: SupportedLanguage;
  strings: UIStrings;
  onLiveTranscript?: (text: string) => void;
}

export function useVoiceInput({ language, strings }: UseVoiceInputOptions) {
  const { micStatus, audioLevel, audioBands, recordingSeconds, startRecording, stopRecording } =
    useAudioRecorder();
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
      const errMsgs = stringsRef.current.transcriptionErrors;
      setError(
        !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia
          ? errMsgs.micUnsupported
          : errMsgs.micDenied
      );
      return false;
    }
    return true;
  }, [isTranscribing, startRecording]);

  const stopListening = useCallback(async (): Promise<string | null> => {
    if (isStoppingRef.current) return null;
    isStoppingRef.current = true;
    const activeStrings = stringsRef.current;
    const activeLang = languageRef.current;

    try {
      const blob = await stopRecording();
      if (!blob || blob.size === 0) {
        setError(activeStrings.transcriptionErrors.emptyAudio);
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
  }, [stopRecording]);

  return {
    isListening: micStatus === 'recording',
    isTranscribing,
    micStatus,
    recordingSeconds,
    audioLevel,
    audioBands,
    error,
    clearError,
    startListening,
    stopListening,
  };
}
