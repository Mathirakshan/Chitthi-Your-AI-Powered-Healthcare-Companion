import { useCallback, useEffect, useRef, useState } from 'react';

export type MicStatus = 'idle' | 'recording' | 'testing' | 'denied' | 'unsupported';
export type MicErrorReason = 'denied' | 'not-found' | 'unsupported' | 'muted' | 'silent' | 'busy' | null;

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

const BAND_COUNT = 12;
const TARGET_SAMPLE_RATE = 16000;
const MIN_VOICE_PEAK = 0.025;
const ZERO_BANDS = new Array<number>(BAND_COUNT).fill(0);

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function encode16kMonoPcmWav(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function convertBlobTo16kMonoWav(rawBlob: Blob): Promise<Blob> {
  if (
    typeof window === 'undefined' ||
    typeof OfflineAudioContext === 'undefined' ||
    rawBlob.size === 0
  ) {
    return rawBlob;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return rawBlob;

  const tempCtx = new AudioCtx();
  try {
    const arrayBuffer = await rawBlob.arrayBuffer();
    const decoded = await tempCtx.decodeAudioData(arrayBuffer);
    const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);

    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);

    const rendered = await offline.startRendering();
    const monoSamples = rendered.getChannelData(0);
    return encode16kMonoPcmWav(monoSamples, TARGET_SAMPLE_RATE);
  } catch {
    return rawBlob;
  } finally {
    tempCtx.close().catch(() => {});
  }
}

function classifyGetUserMediaError(err: unknown): { status: MicStatus; reason: MicErrorReason } {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { status: 'unsupported', reason: 'not-found' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return { status: 'denied', reason: 'busy' };
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return { status: 'denied', reason: 'denied' };
  }
  return { status: 'denied', reason: 'denied' };
}

export function useAudioRecorder() {
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micErrorReason, setMicErrorReason] = useState<MicErrorReason>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioBands, setAudioBands] = useState<number[]>(ZERO_BANDS);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [micTestDetectedVoice, setMicTestDetectedVoice] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const peakLevelRef = useRef<number>(0);
  const trackMutedRef = useRef<boolean>(false);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label?.trim() || (idx === 0 ? 'Default Microphone' : `Microphone ${idx + 1}`),
        }));
      setDevices(inputs);
      setSelectedDeviceId((prev) => {
        if (prev && inputs.some((d) => d.deviceId === prev)) return prev;
        return inputs[0]?.deviceId ?? '';
      });
    } catch {
      // Ignore enumerateDevices errors if restricted
    }
  }, []);

  useEffect(() => {
    refreshDevices();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', refreshDevices);
    };
  }, [refreshDevices]);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
    setAudioBands(ZERO_BANDS);
  }, []);

  const releaseStream = useCallback(() => {
    stopTimer();
    stopMeter();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, [stopMeter, stopTimer]);

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);

      const tick = () => {
        if (!streamRef.current) return;
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        let rmsSum = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          rmsSum += norm * norm;
        }
        const rms = Math.sqrt(rmsSum / timeData.length);

        let bandSum = 0;
        const bands: number[] = [];
        for (let i = 0; i < BAND_COUNT; i++) {
          const binStart = 1 + i * 2;
          const v1 = freqData[binStart] ?? 0;
          const v2 = freqData[binStart + 1] ?? v1;
          const val = Math.min(1, ((v1 + v2) / 510) * 1.45);
          bandSum += val;
          bands.push(val);
        }

        const level = Math.min(1, Math.max(rms * 3.2, (bandSum / BAND_COUNT) * 1.6));
        if (level > peakLevelRef.current) {
          peakLevelRef.current = level;
        }
        if (level > 0.04) {
          setMicTestDetectedVoice(true);
        }
        setAudioLevel(level);
        setAudioBands(bands);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Live metering unavailable; recording still proceeds
    }
  }, []);

  const openMicStream = useCallback(async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicStatus('unsupported');
      setMicErrorReason('unsupported');
      return null;
    }

    // Release any previous stream to prevent simultaneous mic capture
    releaseStream();

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(selectedDeviceId && selectedDeviceId !== 'default'
        ? { deviceId: { exact: selectedDeviceId } }
        : {}),
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      const tracks = stream.getAudioTracks();
      if (tracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        setMicStatus('unsupported');
        setMicErrorReason('not-found');
        return null;
      }

      const primaryTrack = tracks[0];
      primaryTrack.enabled = true;
      trackMutedRef.current = Boolean(primaryTrack.muted);
      primaryTrack.onmute = () => {
        trackMutedRef.current = true;
      };
      primaryTrack.onunmute = () => {
        trackMutedRef.current = false;
      };

      streamRef.current = stream;
      await refreshDevices();
      return stream;
    } catch (err) {
      const classified = classifyGetUserMediaError(err);
      setMicStatus(classified.status);
      setMicErrorReason(classified.reason);
      return null;
    }
  }, [refreshDevices, releaseStream, selectedDeviceId]);

  const startMicTest = useCallback(async (): Promise<boolean> => {
    setMicErrorReason(null);
    setMicTestDetectedVoice(false);
    peakLevelRef.current = 0;

    const stream = await openMicStream();
    if (!stream) return false;

    startMeter(stream);
    setMicStatus('testing');
    return true;
  }, [openMicStream, startMeter]);

  const stopMicTest = useCallback(() => {
    releaseStream();
    setMicStatus('idle');
  }, [releaseStream]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (typeof MediaRecorder === 'undefined') {
      setMicStatus('unsupported');
      setMicErrorReason('unsupported');
      return false;
    }

    setMicErrorReason(null);
    setMicTestDetectedVoice(false);
    peakLevelRef.current = 0;

    const stream = await openMicStream();
    if (!stream) return false;

    try {
      startMeter(stream);
      const preferredMime = pickRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.start(250);
      recorderRef.current = recorder;
      setRecordingSeconds(0);
      stopTimer();
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
      setMicStatus('recording');
      return true;
    } catch {
      releaseStream();
      setMicStatus('denied');
      setMicErrorReason('busy');
      return false;
    }
  }, [openMicStream, releaseStream, startMeter, stopTimer]);

  const stopRecordingWithMeta = useCallback((): Promise<{
    blob: Blob | null;
    hadVoiceInput: boolean;
    wasMuted: boolean;
  }> => {
    return new Promise((resolve) => {
      stopTimer();
      stopMeter();
      const recorder = recorderRef.current;
      const hadVoiceInput = peakLevelRef.current >= MIN_VOICE_PEAK;
      const wasMuted = trackMutedRef.current;

      if (!recorder || recorder.state === 'inactive') {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setMicStatus('idle');
        resolve({ blob: null, hadVoiceInput, wasMuted });
        return;
      }

      recorder.onstop = async () => {
        const rawBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setMicStatus('idle');
        if (rawBlob.size === 0) {
          resolve({ blob: null, hadVoiceInput, wasMuted });
          return;
        }
        const wavBlob = await convertBlobTo16kMonoWav(rawBlob);
        resolve({ blob: wavBlob, hadVoiceInput, wasMuted });
      };

      try {
        if (recorder.state === 'recording') {
          recorder.requestData();
        }
      } catch {
        // ignore if unsupported
      }
      recorder.stop();
    });
  }, [stopMeter, stopTimer]);

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    const res = await stopRecordingWithMeta();
    return res.blob;
  }, [stopRecordingWithMeta]);

  useEffect(() => {
    return () => {
      releaseStream();
    };
  }, [releaseStream]);

  return {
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
    stopRecording,
    stopRecordingWithMeta,
  };
}
