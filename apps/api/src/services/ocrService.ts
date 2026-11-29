import {
  SAMPLE_DISCHARGE_OCR_TEXT,
  type ExtractedPage,
  type ExtractionMethod,
  type SourceImageEvidence,
} from '@chitthi/shared';
import { safeLogger } from '../utils/logger.js';
import { matchesFileSignature, normalizeMimeType } from '../utils/fileValidation.js';
import { extractPdfText } from './pdfTextService.js';
import { GeminiOcrProvider } from './providers/geminiOcrProvider.js';
import { GoogleVisionOcrProvider } from './providers/googleVisionOcrProvider.js';
import {
  OcrError,
  splitPagesFromText,
  type OcrProvider,
} from './providers/ocrProvider.js';

export { OcrError, type OcrProvider } from './providers/ocrProvider.js';

export interface OcrResult {
  rawText: string;
  pages: ExtractedPage[];
  pageCount: number;
  extractionMethod: ExtractionMethod;
  ocrProvider: string;
  demoMode: boolean;
  sourceImages?: SourceImageEvidence[];
}

const defaultProviders: OcrProvider[] = [
  new GeminiOcrProvider(),
  new GoogleVisionOcrProvider(),
];

let registeredProviders: OcrProvider[] = [...defaultProviders];

export function registerOcrProvider(provider: OcrProvider): void {
  registeredProviders = [
    provider,
    ...registeredProviders.filter((p) => p.name !== provider.name),
  ];
}

export function resetOcrProviders(): void {
  registeredProviders = [...defaultProviders];
}

export function getConfiguredOcrProviders(): OcrProvider[] {
  return registeredProviders.filter((provider) => provider.isConfigured());
}

export function resolveOcrProvider(preferredName?: string): OcrProvider | null {
  const requested = (preferredName ?? process.env.OCR_PROVIDER ?? 'auto').trim().toLowerCase();
  const configured = getConfiguredOcrProviders();

  if (requested === '' || requested === 'auto') {
    return configured[0] ?? null;
  }

  return configured.find((p) => p.name.toLowerCase() === requested) ?? null;
}

export function getOcrCapabilities() {
  const configured = getConfiguredOcrProviders();
  const active = resolveOcrProvider();
  return {
    activeProvider: active?.name ?? null,
    availableProviders: configured.map((p) => p.name),
    pdfTextExtraction: true,
    demoFallbackAvailable: true,
  };
}

/**
 * Extracts text from PDF, JPG, or PNG using pdfjs-dist for text-based PDFs
 * and the active configured OCR provider (Gemini / Google Vision) for scanned PDFs and images.
 */
export async function extractDocumentText(params: {
  filename: string;
  mimeType: string;
  buffer?: Buffer;
  demoMode: boolean;
}): Promise<OcrResult> {
  const { filename, mimeType, buffer, demoMode } = params;

  if (demoMode) {
    const pages = splitPagesFromText(SAMPLE_DISCHARGE_OCR_TEXT, 1);
    return {
      rawText: SAMPLE_DISCHARGE_OCR_TEXT.trim(),
      pages,
      pageCount: pages.length || 1,
      extractionMethod: 'demo',
      ocrProvider: 'demo-sample',
      demoMode: true,
    };
  }

  if (!buffer || buffer.length === 0) {
    throw new OcrError(
      'OCR_UNAVAILABLE',
      'Uploaded file content is missing or empty. Please upload the document again.',
      400
    );
  }

  const normalizedMime = normalizeMimeType(mimeType);
  if (!normalizedMime || !matchesFileSignature(buffer, normalizedMime)) {
    throw new OcrError(
      'INVALID_FILE_SIGNATURE',
      'The uploaded file does not match a valid PDF, JPG, or PNG document.',
      400
    );
  }

  const maxPages = Math.max(1, Number(process.env.MAX_PDF_PAGES || 5));
  const provider = resolveOcrProvider();

  if (normalizedMime === 'application/pdf') {
    const pdfResult = await extractPdfText(buffer, maxPages);
    if (pdfResult.hasReadableText) {
      safeLogger.info('Extracted embedded text from PDF locally', {
        pageCount: pdfResult.pageCount,
        charCount: pdfResult.rawText.length,
      });
      return {
        rawText: pdfResult.rawText,
        pages: pdfResult.pages,
        pageCount: pdfResult.pageCount,
        extractionMethod: 'pdf-text',
        ocrProvider: 'pdfjs-dist',
        demoMode: false,
      };
    }

    if (!provider) {
      throw new OcrError(
        'OCR_UNAVAILABLE',
        'This appears to be a scanned PDF and no OCR provider credentials are configured on the server.',
        503
      );
    }

    const ocr = await provider.extractText({
      filename,
      mimeType: normalizedMime,
      buffer,
      maxPages,
    });

    return {
      rawText: ocr.rawText,
      pages: ocr.pages,
      pageCount: pdfResult.pageCount || ocr.pageCount,
      extractionMethod: 'ocr',
      ocrProvider: ocr.providerName,
      demoMode: false,
      sourceImages: ocr.sourceImages,
    };
  }

  // Image document (JPG or PNG): use configured OCR provider (Gemini / Google Vision)
  if (!provider) {
    throw new OcrError(
      'OCR_UNAVAILABLE',
      'No OCR provider credentials are configured on the server for scanned images.',
      503
    );
  }

  const ocr = await provider.extractText({
    filename,
    mimeType: normalizedMime,
    buffer,
    maxPages,
  });

  const fallbackImageEvidence: SourceImageEvidence[] =
    ocr.sourceImages && ocr.sourceImages.length > 0
      ? ocr.sourceImages
      : [
        {
          pageNumber: 1,
          mimeType: normalizedMime,
          dataUrl: `data:${normalizedMime};base64,${buffer.toString('base64')}`,
        },
      ];

  return {
    rawText: ocr.rawText,
    pages: ocr.pages,
    pageCount: ocr.pageCount,
    extractionMethod: 'ocr',
    ocrProvider: ocr.providerName,
    demoMode: false,
    sourceImages: fallbackImageEvidence,
  };
}
