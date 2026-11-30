import { safeLogger } from '../../utils/logger.js';
import {
  formatPagesWithMarkers,
  OcrError,
  splitPagesFromText,
  type OcrInput,
  type OcrProvider,
  type OcrProviderResult,
} from './ocrProvider.js';

export class GeminiOcrProvider implements OcrProvider {
  readonly name = 'gemini';
  readonly supportedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const;

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  async extractText(input: OcrInput): Promise<OcrProviderResult> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new OcrError(
        'OCR_UNAVAILABLE',
        'Gemini OCR provider is not configured on the server.',
        503
      );
    }

    const primaryModel = process.env.GEMINI_OCR_MODEL?.trim() || 'gemini-3.5-flash-lite';
    const candidateModels = Array.from(
      new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-3.5-flash'])
    );
    const base64Data = input.buffer.toString('base64');

    let response: Response | null = null;
    for (const model of candidateModels) {
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            signal: AbortSignal.timeout(20000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text:
                        'You are a medical prescription OCR and layout-filtering assistant. ' +
                        'Extract ONLY medically relevant prescription information from this document: ' +
                        'medicine names, strengths, dosages, frequencies, administration timings, durations, ' +
                        'medical instructions, precautions, follow-up dates/times, and (only if clearly useful) patient name and prescription date. ' +
                        'IGNORE hospital names, addresses, stamps, logos, doctor signatures, registration numbers, patient IDs, decorative headers/footers, and unrelated printed boilerplate. ' +
                        'Preserve page markers like --- PAGE 1 ---. ' +
                        'Never drop handwritten medical instructions. If any handwritten medicine or instruction is unclear, write [illegible] rather than guessing. ' +
                        'Do not invent missing text.',
                    },
                    {
                      inline_data: {
                        mime_type: input.mimeType,
                        data: base64Data,
                      },
                    },
                  ],
                },
              ],
            }),
          }
        );
      } catch {
        safeLogger.warn('Gemini OCR network request failed', { model });
        continue;
      }

      if (response.ok) {
        break;
      }

      safeLogger.warn('Gemini OCR returned non-OK status', { status: response.status, model });
      if (response.status !== 503 && response.status !== 429) {
        break;
      }
    }

    if (!response) {
      throw new OcrError(
        'OCR_PROVIDER_ERROR',
        'Could not reach the OCR service. Please check your connection and try again.',
        502
      );
    }

    if (!response.ok) {
      throw new OcrError(
        'OCR_PROVIDER_ERROR',
        'The OCR service could not process this document right now. Please try again.',
        502
      );
    }

    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const extracted = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';

    if (!extracted) {
      throw new OcrError(
        'EMPTY_OCR_TEXT',
        'No readable text was detected in this document. Please try a clearer image or PDF.',
        422
      );
    }

    const pages = splitPagesFromText(extracted, 1);
    const normalizedText = formatPagesWithMarkers(pages);

    return {
      rawText: normalizedText,
      pages,
      pageCount: pages.length,
      providerName: this.name,
    };
  }
}
