import type { ExtractedPage, SourceImageEvidence } from '@chitthi/shared';

export type OcrErrorCode =
  | 'OCR_UNAVAILABLE'
  | 'OCR_PROVIDER_ERROR'
  | 'PDF_PAGE_LIMIT_EXCEEDED'
  | 'EMPTY_OCR_TEXT'
  | 'INVALID_FILE_SIGNATURE';

export class OcrError extends Error {
  constructor(
    public readonly code: OcrErrorCode,
    message: string,
    public readonly status: number = 503
  ) {
    super(message);
    this.name = 'OcrError';
  }
}

export interface OcrInput {
  filename: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  buffer: Buffer;
  maxPages: number;
}

export interface OcrProviderResult {
  rawText: string;
  pages: ExtractedPage[];
  pageCount: number;
  providerName: string;
  sourceImages?: SourceImageEvidence[];
}

export interface OcrProvider {
  readonly name: string;
  readonly supportedMimeTypes: readonly string[];
  isConfigured(): boolean;
  extractText(input: OcrInput): Promise<OcrProviderResult>;
}

/**
 * Splits OCR text with `--- PAGE N ---` markers into structured page entries.
 */
export function splitPagesFromText(rawText: string, fallbackPageCount = 1): ExtractedPage[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const pageMarkerRegex = /(?:^|\n)---\s*PAGE\s+(\d+)\s*---\s*\n?/gi;
  const matches = Array.from(trimmed.matchAll(pageMarkerRegex));

  if (matches.length === 0) {
    return [{ pageNumber: 1, text: trimmed }];
  }

  const pages: ExtractedPage[] = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const pageNumber = Number(match[1]) || i + 1;
    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length;
    const pageText = trimmed.slice(startIdx, endIdx).trim();
    if (pageText.length > 0) {
      pages.push({ pageNumber, text: pageText });
    }
  }

  if (pages.length === 0) {
    return [{ pageNumber: Math.max(1, fallbackPageCount), text: trimmed }];
  }

  return pages;
}

/**
 * Ensures OCR text includes normalized page markers so downstream quote checks and UI match consistently.
 */
export function formatPagesWithMarkers(pages: ExtractedPage[]): string {
  return pages
    .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text.trim()}`)
    .join('\n\n')
    .trim();
}
