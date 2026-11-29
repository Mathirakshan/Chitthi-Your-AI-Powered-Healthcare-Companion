import { safeLogger } from '../../utils/logger.js';
import {
  formatPagesWithMarkers,
  OcrError,
  splitPagesFromText,
  type OcrInput,
  type OcrProvider,
  type OcrProviderResult,
} from './ocrProvider.js';

export class GoogleVisionOcrProvider implements OcrProvider {
  readonly name = 'google_vision';
  readonly supportedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const;

  private getApiKey(): string | undefined {
    return (
      process.env.GOOGLE_VISION_API_KEY?.trim() ||
      process.env.GOOGLE_CLOUD_VISION_API_KEY?.trim() ||
      undefined
    );
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  async extractText(input: OcrInput): Promise<OcrProviderResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new OcrError(
        'OCR_UNAVAILABLE',
        'Google Vision OCR provider is not configured on the server.',
        503
      );
    }

    const base64Content = input.buffer.toString('base64');

    if (input.mimeType === 'application/pdf') {
      return this.annotatePdf(apiKey, base64Content, input.maxPages);
    }
    return this.annotateImage(apiKey, base64Content);
  }

  private async annotateImage(apiKey: string, base64Content: string): Promise<OcrProviderResult> {
    let response: Response;
    try {
      response = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                image: { content: base64Content },
                features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
              },
            ],
          }),
        }
      );
    } catch {
      safeLogger.warn('Google Vision image OCR network request failed');
      throw new OcrError(
        'OCR_PROVIDER_ERROR',
        'Could not reach the Google Vision OCR service.',
        502
      );
    }

    if (!response.ok) {
      safeLogger.warn('Google Vision image OCR non-OK status', { status: response.status });
      throw new OcrError(
        'OCR_PROVIDER_ERROR',
        'Google Vision OCR could not read this image.',
        502
      );
    }

    const json = (await response.json()) as {
      responses?: Array<{
        fullTextAnnotation?: { text?: string };
        error?: { message?: string };
      }>;
    };

    const first = json.responses?.[0];
    if (first?.error?.message) {
      throw new OcrError('OCR_PROVIDER_ERROR', 'Google Vision OCR failed to read the image.', 502);
    }

    const text = first?.fullTextAnnotation?.text?.trim() ?? '';
    if (!text) {
      throw new OcrError(
        'EMPTY_OCR_TEXT',
        'No readable text was detected in this image. Please try a clearer photo.',
        422
      );
    }

    const pages = splitPagesFromText(text, 1);
    return {
      rawText: formatPagesWithMarkers(pages),
      pages,
      pageCount: pages.length,
      providerName: this.name,
    };
  }

  private async annotatePdf(
    apiKey: string,
    base64Content: string,
    maxPages: number
  ): Promise<OcrProviderResult> {
    const pagesToRequest = Array.from({ length: Math.min(maxPages, 5) }, (_, i) => i + 1);

    let response: Response;
    try {
      response = await fetch(
        `https://vision.googleapis.com/v1/files:annotate?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                inputConfig: {
                  content: base64Content,
                  mimeType: 'application/pdf',
                },
                features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
                pages: pagesToRequest,
              },
            ],
          }),
        }
      );
    } catch {
      safeLogger.warn('Google Vision PDF OCR network request failed');
      throw new OcrError(
        'OCR_PROVIDER_ERROR',
        'Could not reach the Google Vision OCR service.',
        502
      );
    }

    if (!response.ok) {
      safeLogger.warn('Google Vision PDF OCR non-OK status', { status: response.status });
      throw new OcrError('OCR_PROVIDER_ERROR', 'Google Vision OCR could not read this PDF.', 502);
    }

    const json = (await response.json()) as {
      responses?: Array<{
        responses?: Array<{
          fullTextAnnotation?: { text?: string };
        }>;
      }>;
    };

    const pageResponses = json.responses?.[0]?.responses ?? [];
    const pages = pageResponses
      .map((pageRes, idx) => ({
        pageNumber: idx + 1,
        text: pageRes.fullTextAnnotation?.text?.trim() ?? '',
      }))
      .filter((p) => p.text.length > 0);

    if (pages.length === 0) {
      throw new OcrError(
        'EMPTY_OCR_TEXT',
        'No readable text was detected in this scanned PDF.',
        422
      );
    }

    return {
      rawText: formatPagesWithMarkers(pages),
      pages,
      pageCount: pages.length,
      providerName: this.name,
    };
  }
}
