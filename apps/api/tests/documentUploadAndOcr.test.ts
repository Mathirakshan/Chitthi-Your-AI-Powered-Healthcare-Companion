import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import {
  registerOcrProvider,
  resetOcrProviders,
  type OcrProvider,
} from '../src/services/ocrService.js';
import { documentStore } from '../src/storage/documentStore.js';

/**
 * Generates a valid, spec-compliant PDF buffer containing one or more pages of text.
 */
function buildTestPdfBuffer(pagesText: string[]): Buffer {
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  // Object 1: Catalog, Object 2: Pages, Object 3: Font
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(''); // placeholder for Pages object 2
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );

  let nextId = 4;
  for (const pageText of pagesText) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageObjectIds.push(pageId);

    const escaped = pageText
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
    const stream = `BT\n/F1 12 Tf\n50 750 Td\n(${escaped}) Tj\nET\n`;

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream\nendobj\n`
    );
  }

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

function buildMinimalPngBuffer(): Buffer {
  // Valid PNG signature + IHDR chunk bytes (1x1 px)
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde,
  ]);
}

function buildMinimalJpegBuffer(): Buffer {
  // Valid JPEG SOI + APP0 header + EOI
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
}

describe('Phase 2: Document Upload, PDF Text Extraction, Modular OCR & Validation', () => {
  const savedEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_VISION_API_KEY: process.env.GOOGLE_VISION_API_KEY,
    OCR_PROVIDER: process.env.OCR_PROVIDER,
    LOCAL_OCR_ENABLED: process.env.LOCAL_OCR_ENABLED,
    USE_DEMO_MODE: process.env.USE_DEMO_MODE,
    MAX_PDF_PAGES: process.env.MAX_PDF_PAGES,
  };

  let server: import('node:http').Server;
  let baseUrl: string;

  beforeEach(async () => {
    documentStore.clearAll();
    resetOcrProviders();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_VISION_API_KEY;
    delete process.env.OCR_PROVIDER;
    process.env.LOCAL_OCR_ENABLED = 'false';
    delete process.env.USE_DEMO_MODE;
    delete process.env.MAX_PDF_PAGES;

    const app = createApp();
    server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    resetOcrProviders();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('exposes GET /api/v1/health with OCR capabilities and upload limits', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: {
        status: string;
        service: string;
        ocr: { pdfTextExtraction: boolean; activeProvider: string | null };
        limits: { maxUploadBytes: number; maxPdfPages: number };
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.status).toBe('ok');
    expect(json.data.service).toBe('chitthi-api');
    expect(json.data.ocr.pdfTextExtraction).toBe(true);
    expect(json.data.limits.maxUploadBytes).toBeGreaterThan(0);
    expect(json.data.limits.maxPdfPages).toBe(5);
  });

  it('validates file presence, MIME types, magic bytes, and language using Multer and Zod', async () => {
    // Missing file when demoMode=false
    const missingForm = new FormData();
    missingForm.append('language', 'en-IN');
    missingForm.append('demoMode', 'false');
    const missingRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: missingForm });
    expect(missingRes.status).toBe(400);
    const missingJson = (await missingRes.json()) as { error: { code: string } };
    expect(missingJson.error.code).toBe('MISSING_FILE');

    // Unsupported MIME type rejected by Multer fileFilter
    const txtForm = new FormData();
    txtForm.append('language', 'en-IN');
    txtForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
    const txtRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: txtForm });
    expect(txtRes.status).toBe(400);
    const txtJson = (await txtRes.json()) as { error: { code: string } };
    expect(txtJson.error.code).toBe('UNSUPPORTED_FILE');

    // Spoofed PDF MIME type with invalid magic bytes
    const spoofForm = new FormData();
    spoofForm.append('language', 'en-IN');
    spoofForm.append('file', new Blob(['not-really-a-pdf'], { type: 'application/pdf' }), 'fake.pdf');
    const spoofRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: spoofForm });
    expect(spoofRes.status).toBe(400);
    const spoofJson = (await spoofRes.json()) as { error: { code: string } };
    expect(spoofJson.error.code).toBe('UNSUPPORTED_FILE');

    // Invalid language rejected by Zod
    const badLangForm = new FormData();
    badLangForm.append('language', 'fr-FR');
    badLangForm.append('demoMode', 'true');
    const badLangRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: badLangForm });
    expect(badLangRes.status).toBe(400);
    const badLangJson = (await badLangRes.json()) as { error: { code: string } };
    expect(badLangJson.error.code).toBe('UNSUPPORTED_LANGUAGE');
  });

  it('extracts real embedded text and metadata from uploaded PDF without fake OCR or AI keys', async () => {
    process.env.USE_DEMO_MODE = 'true'; // Must NOT override a real uploaded file!
    const pdfBuffer = buildTestPdfBuffer([
      'Tab. Metformin 500 mg — Take 1 tablet once daily after breakfast.',
    ]);

    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'false');
    form.append('file', new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }), 'rx.pdf');

    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as {
      data: { documentId: string; demoMode: boolean; fileSizeBytes: number; mimeType: string };
    };
    expect(upJson.data.demoMode).toBe(false);
    expect(upJson.data.mimeType).toBe('application/pdf');
    expect(upJson.data.fileSizeBytes).toBe(pdfBuffer.length);

    const procRes = await fetch(`${baseUrl}/documents/${upJson.data.documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(procRes.status).toBe(200);
    const procJson = (await procRes.json()) as {
      data: {
        extractedText: string;
        pages: Array<{ pageNumber: number; text: string }>;
        metadata: {
          extractionMethod: string;
          ocrProvider: string;
          pageCount: number;
          characterCount: number;
        };
        instructions: unknown[];
        documentWarnings: string[];
        demoMode: boolean;
      };
    };

    expect(procJson.data.demoMode).toBe(false);
    expect(procJson.data.extractedText).toContain('Tab. Metformin 500 mg');
    expect(procJson.data.pages).toHaveLength(1);
    expect(procJson.data.metadata.extractionMethod).toBe('pdf-text');
    expect(procJson.data.metadata.ocrProvider).toBe('pdfjs-dist');
    expect(procJson.data.metadata.pageCount).toBe(1);
    expect(procJson.data.metadata.characterCount).toBeGreaterThan(20);
    // Must extract the real medicine from the PDF and never inject fake Paracetamol/Azithromycin demo instructions
    const parsedIns = procJson.data.instructions as Array<{ medicineName: { value: string | null } }>;
    expect(parsedIns.length).toBe(1);
    expect(parsedIns[0].medicineName.value).toContain('Metformin');
    expect(procJson.data.documentWarnings.length).toBeGreaterThan(0);

    // Raw file buffer must be cleared from memory after processing
    const stored = documentStore.getDocument(upJson.data.documentId);
    expect(stored?.fileBuffer).toBeUndefined();
  });

  it('enforces MAX_PDF_PAGES limit on uploaded PDFs', async () => {
    process.env.MAX_PDF_PAGES = '1';
    const twoPagePdf = buildTestPdfBuffer([
      'Page one discharge note with enough characters.',
      'Page two discharge note with enough characters.',
    ]);

    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'false');
    form.append(
      'file',
      new Blob([new Uint8Array(twoPagePdf)], { type: 'application/pdf' }),
      'two-pages.pdf'
    );

    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    expect(upRes.status).toBe(201);
    const { data } = (await upRes.json()) as { data: { documentId: string } };

    const procRes = await fetch(`${baseUrl}/documents/${data.documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(procRes.status).toBe(400);
    const procJson = (await procRes.json()) as { error: { code: string } };
    expect(procJson.error.code).toBe('PDF_PAGE_LIMIT_EXCEEDED');
  });

  it('returns explicit OCR_UNAVAILABLE (never fake OCR) when image OCR credentials are missing', async () => {
    const pngBuf = buildMinimalPngBuffer();
    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'false');
    form.append('file', new Blob([new Uint8Array(pngBuf)], { type: 'image/png' }), 'scan.png');

    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    expect(upRes.status).toBe(201);
    const { data } = (await upRes.json()) as { data: { documentId: string } };

    const procRes = await fetch(`${baseUrl}/documents/${data.documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(procRes.status).toBe(503);
    const procJson = (await procRes.json()) as { error: { code: string; message: string } };
    expect(procJson.error.code).toBe('OCR_UNAVAILABLE');
    expect(documentStore.getDocument(data.documentId)?.fileBuffer).toBeUndefined();
  });

  it('processes PNG and JPG uploads through modular OCR providers (Local Medical OCR, Gemini, Google Vision, and custom)', async () => {
    // 1. Gemini provider when explicitly selected via OCR_PROVIDER=gemini
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.OCR_PROVIDER = 'gemini';
    const realFetch = globalThis.fetch.bind(globalThis);
    const geminiResponses = [
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '--- PAGE 1 ---\nTab. Atorvastatin 10 mg — Take 1 tablet at night.',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      instructions: [
                        {
                          id: 'ins_1',
                          type: 'medicine',
                          medicineName: {
                            value: 'Tab. Atorvastatin 10 mg',
                            sourceQuote: 'Tab. Atorvastatin 10 mg',
                            page: 1,
                          },
                          dosage: {
                            value: '1 tablet',
                            sourceQuote: 'Take 1 tablet at night.',
                            page: 1,
                          },
                          timing: {
                            value: 'at night',
                            sourceQuote: 'Take 1 tablet at night.',
                            page: 1,
                          },
                          issues: [],
                        },
                      ],
                      documentWarnings: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1:')) {
        return realFetch(input, init);
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        const next = geminiResponses.shift();
        if (next) return Promise.resolve(next);
      }
      if (url.includes('vision.googleapis.com')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              responses: [
                {
                  fullTextAnnotation: {
                    text: 'Rx: Cap. Omeprazole 20 mg once daily before breakfast',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return realFetch(input, init);
    });

    const pngForm = new FormData();
    pngForm.append('language', 'en-IN');
    pngForm.append('demoMode', 'false');
    pngForm.append(
      'file',
      new Blob([new Uint8Array(buildMinimalPngBuffer())], { type: 'image/png' }),
      'prescription.png'
    );

    const pngUp = await fetch(`${baseUrl}/documents`, { method: 'POST', body: pngForm });
    expect(pngUp.status).toBe(201);
    const pngId = ((await pngUp.json()) as { data: { documentId: string } }).data.documentId;

    const pngProc = await fetch(`${baseUrl}/documents/${pngId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(pngProc.status).toBe(200);
    const pngJson = (await pngProc.json()) as {
      data: {
        extractedText: string;
        metadata: { ocrProvider: string; extractionMethod: string };
        instructions: Array<{ medicineName: { value: string | null } }>;
      };
    };
    expect(pngJson.data.metadata.ocrProvider).toBe('gemini');
    expect(pngJson.data.metadata.extractionMethod).toBe('ocr');
    expect(pngJson.data.extractedText).toContain('Tab. Atorvastatin 10 mg');
    expect(pngJson.data.instructions[0].medicineName.value).toBe('Tab. Atorvastatin 10 mg');

    // 2. Switch OCR provider to Google Vision for JPG without changing routes
    delete process.env.GEMINI_API_KEY;
    process.env.GOOGLE_VISION_API_KEY = 'test-vision-key';
    process.env.OCR_PROVIDER = 'google_vision';
    expect(fetchSpy).toHaveBeenCalled();

    const jpgForm = new FormData();
    jpgForm.append('language', 'en-IN');
    jpgForm.append('demoMode', 'false');
    jpgForm.append(
      'file',
      new Blob([new Uint8Array(buildMinimalJpegBuffer())], { type: 'image/jpeg' }),
      'prescription.jpg'
    );

    const jpgUp = await fetch(`${baseUrl}/documents`, { method: 'POST', body: jpgForm });
    expect(jpgUp.status).toBe(201);
    const jpgId = ((await jpgUp.json()) as { data: { documentId: string } }).data.documentId;

    const jpgProc = await fetch(`${baseUrl}/documents/${jpgId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(jpgProc.status).toBe(200);
    const jpgJson = (await jpgProc.json()) as {
      data: {
        extractedText: string;
        metadata: { ocrProvider: string; extractionMethod: string };
      };
    };
    expect(jpgJson.data.metadata.ocrProvider).toBe('google_vision');
    expect(jpgJson.data.metadata.extractionMethod).toBe('ocr');
    expect(jpgJson.data.extractedText).toContain('Cap. Omeprazole 20 mg');

    // 3. Custom registered provider via modular registry
    const customProvider: OcrProvider = {
      name: 'custom_test_ocr',
      supportedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
      isConfigured: () => true,
      async extractText() {
        return {
          rawText: '--- PAGE 1 ---\nCustom OCR provider output',
          pages: [{ pageNumber: 1, text: 'Custom OCR provider output' }],
          pageCount: 1,
          providerName: 'custom_test_ocr',
        };
      },
    };
    registerOcrProvider(customProvider);
    process.env.OCR_PROVIDER = 'custom_test_ocr';

    const customForm = new FormData();
    customForm.append('language', 'en-IN');
    customForm.append('demoMode', 'false');
    customForm.append(
      'file',
      new Blob([new Uint8Array(buildMinimalJpegBuffer())], { type: 'image/jpg' }),
      'photo.jpg'
    );
    const customUp = await fetch(`${baseUrl}/documents`, { method: 'POST', body: customForm });
    expect(customUp.status).toBe(201);
    const customId = ((await customUp.json()) as { data: { documentId: string } }).data.documentId;

    const customProc = await fetch(`${baseUrl}/documents/${customId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    expect(customProc.status).toBe(200);
    const customJson = (await customProc.json()) as {
      data: { extractedText: string; metadata: { ocrProvider: string } };
    };
    expect(customJson.data.metadata.ocrProvider).toBe('custom_test_ocr');
    expect(customJson.data.extractedText).toContain('Custom OCR provider output');
  });

  it('purges expired documents automatically so medical data is not retained permanently', async () => {
    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'true');
    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    const { data } = (await upRes.json()) as { data: { documentId: string } };

    const doc = documentStore.getDocument(data.documentId)!;
    doc.expiresAt = new Date(Date.now() - 1000).toISOString();
    documentStore.saveDocument(doc);

    expect(documentStore.purgeExpired()).toBe(1);

    const getRes = await fetch(`${baseUrl}/documents/${data.documentId}`);
    expect(getRes.status).toBe(404);
  });
});
