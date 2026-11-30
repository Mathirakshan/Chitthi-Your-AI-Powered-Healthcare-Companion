import type { SpeakResponse, SupportedLanguage, TranscribeResponse } from '@chitthi/shared';
import { safeLogger } from '../utils/logger.js';

const SARVAM_LANG_MAP: Record<SupportedLanguage, string> = {
  'en-IN': 'en-IN',
  'ta-IN': 'ta-IN',
  'hi-IN': 'hi-IN',
};

const SARVAM_SPEAKER_MAP: Record<SupportedLanguage, string> = {
  'en-IN': 'priya',
  'ta-IN': 'kavitha',
  'hi-IN': 'ritu',
};

export class TranscriptionError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 503
  ) {
    super(message);
    this.name = 'TranscriptionError';
  }
}

const SARVAM_STT_MODEL = 'saaras:v4';
const MAX_SYNC_WAV_CHUNK_BYTES = 25 * 16000 * 2; // 25s of 16kHz 16-bit mono PCM (~800KB)

function isPcmWavBuffer(buf: Buffer): boolean {
  return (
    buf.length > 44 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WAVE'
  );
}

/**
 * Splits a 16-bit PCM WAV buffer into <=25s WAV chunks so longer recordings
 * stay safely within Sarvam's synchronous STT duration limit without losing words.
 */
function splitWavIntoChunks(wavBuffer: Buffer): Buffer[] {
  if (!isPcmWavBuffer(wavBuffer)) return [wavBuffer];

  // Locate 'data' chunk offset
  let offset = 12;
  let dataStart = -1;
  let dataSize = 0;
  let sampleRate = 16000;
  let numChannels = 1;
  let bitsPerSample = 16;

  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ' && offset + 24 <= wavBuffer.length) {
      numChannels = wavBuffer.readUInt16LE(offset + 10);
      sampleRate = wavBuffer.readUInt32LE(offset + 12);
      bitsPerSample = wavBuffer.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataStart = offset + 8;
      dataSize = Math.min(chunkSize, wavBuffer.length - dataStart);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataStart < 0 || dataSize <= MAX_SYNC_WAV_CHUNK_BYTES) {
    return [wavBuffer];
  }

  const bytesPerSampleFrame = Math.max(1, numChannels * (bitsPerSample / 8));
  const maxChunkDataBytes =
    Math.floor((25 * sampleRate * bytesPerSampleFrame) / bytesPerSampleFrame) *
    bytesPerSampleFrame;

  const chunks: Buffer[] = [];
  for (let pos = 0; pos < dataSize; pos += maxChunkDataBytes) {
    const sliceLen = Math.min(maxChunkDataBytes, dataSize - pos);
    const pcmSlice = wavBuffer.subarray(dataStart + pos, dataStart + pos + sliceLen);
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + sliceLen, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * bytesPerSampleFrame, 28);
    header.writeUInt16LE(bytesPerSampleFrame, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36);
    header.writeUInt32LE(sliceLen, 40);
    chunks.push(Buffer.concat([header, pcmSlice]));
  }
  return chunks;
}

export async function transcribeAudio(params: {
  audioBuffer?: Buffer;
  mimeType?: string;
  language: SupportedLanguage;
  mode?: 'transcribe' | 'codemix';
}): Promise<TranscribeResponse> {
  const { audioBuffer, mimeType, language, mode = 'transcribe' } = params;
  const sarvamApiKey = process.env.SARVAM_API_KEY;

  if (!audioBuffer || audioBuffer.length === 0) {
    throw new TranscriptionError(
      'EMPTY_AUDIO',
      'No audio was captured. Please check your microphone and speak clearly.',
      400
    );
  }

  if (!sarvamApiKey) {
    throw new TranscriptionError(
      'STT_NOT_CONFIGURED',
      'Server speech-to-text is not configured. Please type your question.',
      503
    );
  }

  const resolvedMime = mimeType || (isPcmWavBuffer(audioBuffer) ? 'audio/wav' : 'audio/webm');
  const ext = resolvedMime.includes('wav')
    ? 'wav'
    : resolvedMime.includes('mp4')
    ? 'mp4'
    : resolvedMime.includes('ogg')
    ? 'ogg'
    : 'webm';
  const sttMode = mode === 'codemix' ? 'codemix' : 'transcribe';
  const audioChunks = splitWavIntoChunks(audioBuffer);
  const transcripts: string[] = [];
  let detectedLanguage: string = language;

  try {
    for (const chunk of audioChunks) {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(chunk)], { type: resolvedMime });
      formData.append('file', blob, `recording.${ext}`);
      formData.append('language_code', SARVAM_LANG_MAP[language]);
      formData.append('model', SARVAM_STT_MODEL);
      formData.append('mode', sttMode);

      const response = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        signal: AbortSignal.timeout(25000),
        headers: {
          'api-subscription-key': sarvamApiKey,
        },
        body: formData,
      });

      if (!response.ok) {
        safeLogger.warn('Sarvam STT returned non-OK status', { status: response.status, language });
        throw new TranscriptionError(
          'TRANSCRIPTION_FAILED',
          "I couldn't understand clearly. Please speak again.",
          502
        );
      }

      const data = (await response.json()) as {
        transcript?: string;
        language_code?: string;
      };
      if (data.language_code) {
        detectedLanguage = data.language_code;
      }
      const part = data.transcript?.trim();
      if (part) {
        transcripts.push(part);
      }
    }

    const transcript = transcripts.join(' ').trim();
    if (!transcript) {
      throw new TranscriptionError(
        'NO_SPEECH_DETECTED',
        "I couldn't understand clearly. Please speak again.",
        422
      );
    }

    return {
      transcript,
      detectedLanguage,
      needsConfirmation: true,
      demoMode: false,
    };
  } catch (err) {
    if (err instanceof TranscriptionError) {
      throw err;
    }
    safeLogger.warn('Sarvam STT request error', { language });
    throw new TranscriptionError(
      'STT_UNAVAILABLE',
      'Speech transcription service is currently unavailable. Please try again or type your question.',
      503
    );
  }
}

export async function synthesizeSpeech(params: {
  text: string;
  language: SupportedLanguage;
}): Promise<SpeakResponse> {
  const { text, language } = params;
  const sarvamApiKey = process.env.SARVAM_API_KEY;

  if (sarvamApiKey && text.trim().length > 0) {
    try {
      const response = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamApiKey,
        },
        body: JSON.stringify({
          inputs: [text.slice(0, 500)],
          target_language_code: SARVAM_LANG_MAP[language],
          speaker: SARVAM_SPEAKER_MAP[language],
          model: 'bulbul:v3',
          speech_sample_rate: 16000,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as { audios?: string[] };
        if (data.audios && data.audios[0]) {
          return {
            audioBase64: data.audios[0],
            mimeType: 'audio/wav',
            useBrowserFallback: false,
            demoMode: false,
          };
        }
      } else {
        safeLogger.warn('Sarvam TTS returned non-OK status', { status: response.status, language });
      }
    } catch {
      safeLogger.warn('Sarvam TTS unavailable, using browser fallback');
    }
  }

  return {
    useBrowserFallback: true,
    demoMode: true,
  };
}
