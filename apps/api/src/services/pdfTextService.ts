import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ExtractedPage } from '@chitthi/shared';
import { formatPagesWithMarkers, OcrError } from './providers/ocrProvider.js';
import { safeLogger } from '../utils/logger.js';

export interface PdfTextExtractionResult {
  rawText: string;
  pages: ExtractedPage[];
  pageCount: number;
  hasReadableText: boolean;
}

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

function reconstructPageText(items: TextItemLike[]): string {
  // Group text fragments by visual row (y-coordinate) and sort left-to-right (x-coordinate)
  // so both plain-text prescriptions and multi-column tables preserve logical reading order.
  const positioned: Array<{ str: string; x: number; y: number; hasEOL: boolean }> = [];
  let fallbackY = 0;

  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const str = item.str;
    if (str.trim().length === 0 && !item.hasEOL) continue;
    const x = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[4] : 0;
    const y = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : fallbackY;
    if (item.hasEOL) fallbackY -= 12;
    positioned.push({ str, x, y, hasEOL: Boolean(item.hasEOL) });
  }

  if (positioned.length === 0) return '';

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right (lower X first)
  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: string[] = [];
  let currentLine = '';
  let currentY: number | null = null;
  let lastX: number | null = null;

  for (const token of positioned) {
    if (currentY !== null && Math.abs(token.y - currentY) > 4) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine.trim());
      }
      currentLine = '';
      lastX = null;
    }

    if (token.str.trim().length > 0) {
      if (currentLine.length > 0) {
        const gap = lastX !== null && token.x - lastX > 36 ? ' | ' : ' ';
        currentLine += gap + token.str.trim();
      } else {
        currentLine = token.str.trim();
      }
      lastX = token.x + token.str.length * 4;
    }

    currentY = token.y;
    if (token.hasEOL && currentLine.trim().length > 0) {
      lines.push(currentLine.trim());
      currentLine = '';
      currentY = null;
      lastX = null;
    }
  }

  if (currentLine.trim().length > 0) {
    lines.push(currentLine.trim());
  }

  return lines.join('\n').trim();
}

/**
 * Extracts embedded text page-by-page from a PDF buffer using pdfjs-dist.
 */
export async function extractPdfText(
  buffer: Buffer,
  maxPages = 5
): Promise<PdfTextExtractionResult> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
    disableFontFace: true,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfDoc = await loadingTask.promise;
  } catch {
    safeLogger.warn('Failed to parse uploaded PDF document');
    throw new OcrError(
      'INVALID_FILE_SIGNATURE',
      'Could not open this PDF file. Please verify it is a valid, unencrypted PDF.',
      400
    );
  }

  try {
    const pageCount = pdfDoc.numPages;
    if (pageCount > maxPages) {
      throw new OcrError(
        'PDF_PAGE_LIMIT_EXCEEDED',
        `PDF has ${pageCount} pages, which exceeds the ${maxPages}-page limit.`,
        400
      );
    }

    const pages: ExtractedPage[] = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const text = reconstructPageText(textContent.items as TextItemLike[]);
      pages.push({ pageNumber: pageNum, text });
    }

    const nonEmptyPages = pages.filter((p) => p.text.length > 0);
    const totalNonWhitespace = nonEmptyPages
      .map((p) => p.text.replace(/\s+/g, ''))
      .join('').length;
    const hasReadableText = totalNonWhitespace >= 20;

    return {
      rawText: hasReadableText ? formatPagesWithMarkers(nonEmptyPages) : '',
      pages: nonEmptyPages,
      pageCount,
      hasReadableText,
    };
  } finally {
    await pdfDoc.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}
