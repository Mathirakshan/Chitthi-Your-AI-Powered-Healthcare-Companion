import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { documentStore } from '../src/storage/documentStore.js';

interface PdfTextLine {
  y: number;
  cells: Array<{ x: number; text: string }>;
}

/**
 * Builds a valid multi-line / tabular PDF buffer using explicit (x, y) coordinates.
 */
function buildPositionedPdfBuffer(lines: PdfTextLine[]): Buffer {
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const ops: string[] = ['BT', '/F1 11 Tf'];
  for (const line of lines) {
    for (const cell of line.cells) {
      ops.push(`1 0 0 1 ${cell.x} ${line.y} Tm`);
      ops.push(`(${esc(cell.text)}) Tj`);
    }
  }
  ops.push('ET');
  const stream = ops.join('\n') + '\n';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream\nendobj\n`,
  ];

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

async function uploadAndProcessPdf(baseUrl: string, pdfBuffer: Buffer, filename: string) {
  const form = new FormData();
  form.append('language', 'en-IN');
  form.append('demoMode', 'false');
  form.append('file', new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }), filename);

  const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
  expect(upRes.status).toBe(201);
  const upJson = (await upRes.json()) as { data: { documentId: string } };

  const procRes = await fetch(`${baseUrl}/documents/${upJson.data.documentId}/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'en-IN' }),
  });
  expect(procRes.status).toBe(200);
  const procJson = (await procRes.json()) as {
    data: {
      extractedText: string;
      demoMode: boolean;
      instructions: Array<{
        id: string;
        type: string;
        medicineName: { value: string | null; status: string };
        strength?: { value: string | null; status: string };
        dosage: { value: string | null; status: string };
        frequency: { value: string | null; status: string };
        timing: { value: string | null; status: string };
        duration: { value: string | null; status: string };
        precautions: { value: string | null; status: string };
        followUp: { value: string | null; status: string };
        issues: string[];
      }>;
      documentWarnings: string[];
    };
  };
  return procJson.data;
}

describe('Medicine Extraction Pipeline across 3 Sample Prescription PDFs', () => {
  const savedGeminiKey = process.env.GEMINI_API_KEY;
  const savedLocalOcrEnabled = process.env.LOCAL_OCR_ENABLED;
  let server: import('node:http').Server;
  let baseUrl: string;

  beforeEach(async () => {
    documentStore.clearAll();
    delete process.env.GEMINI_API_KEY;
    process.env.LOCAL_OCR_ENABLED = 'false';
    const app = createApp();
    server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (savedGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedGeminiKey;
    if (savedLocalOcrEnabled === undefined) delete process.env.LOCAL_OCR_ENABLED;
    else process.env.LOCAL_OCR_ENABLED = savedLocalOcrEnabled;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('Sample PDF 1 (Plain-text multi-medicine prescription): extracts all medicines and follow-up', async () => {
    const pdf1 = buildPositionedPdfBuffer([
      { y: 740, cells: [{ x: 40, text: 'CITY CLINIC PRESCRIPTION' }] },
      { y: 710, cells: [{ x: 40, text: '1. Tab. Paracetamol 500 mg - Take 1 tablet twice daily after food for 5 days.' }] },
      { y: 690, cells: [{ x: 40, text: '2. Syrup Ambroxol 15 mg/5 ml - Take 5 ml three times a day after food for 5 days.' }] },
      { y: 670, cells: [{ x: 40, text: 'Review in General Medicine OPD after 5 days.' }] },
    ]);

    const result = await uploadAndProcessPdf(baseUrl, pdf1, 'sample-1-plain.pdf');
    expect(result.demoMode).toBe(false);
    expect(result.extractedText).toContain('Tab. Paracetamol 500 mg');
    expect(result.extractedText).toContain('Syrup Ambroxol 15 mg/5 ml');

    const meds = result.instructions.filter((i) => i.type === 'medicine');
    expect(meds).toHaveLength(2);
    expect(meds[0].medicineName.value).toContain('Paracetamol');
    expect(meds[0].strength?.value).toBe('500 mg');
    expect(meds[0].dosage.value).toBe('1 tablet');
    expect(meds[0].timing.value).toBe('after food');
    expect(meds[0].duration.value).toBe('5 days');

    expect(meds[1].medicineName.value).toContain('Ambroxol');
    expect(meds[1].dosage.value).toBe('5 ml');
    expect(meds[1].duration.value).toBe('5 days');

    const followUp = result.instructions.find((i) => i.type === 'follow_up');
    expect(followUp?.followUp.value).toContain('Review in General Medicine OPD');
  });

  it('Sample PDF 2 (Tabular multi-column prescription): reconstructs columns and extracts via Gemini structured JSON', async () => {
    const pdf2 = buildPositionedPdfBuffer([
      {
        y: 740,
        cells: [
          { x: 40, text: 'Medicine Name' },
          { x: 180, text: 'Strength' },
          { x: 260, text: 'Dosage' },
          { x: 340, text: 'Timing' },
          { x: 450, text: 'Duration' },
        ],
      },
      {
        y: 715,
        cells: [
          { x: 40, text: 'Tab. Metformin' },
          { x: 180, text: '500 mg' },
          { x: 260, text: '1 tablet' },
          { x: 340, text: 'After breakfast' },
          { x: 450, text: '30 days' },
        ],
      },
      {
        y: 695,
        cells: [
          { x: 40, text: 'Tab. Amlodipine' },
          { x: 180, text: '5 mg' },
          { x: 260, text: '1 tablet' },
          { x: 340, text: 'In the morning' },
          { x: 450, text: '30 days' },
        ],
      },
      {
        y: 675,
        cells: [
          { x: 40, text: 'Cap. Omeprazole' },
          { x: 180, text: '20 mg' },
          { x: 260, text: '1 capsule' },
          { x: 340, text: 'Before breakfast' },
          { x: 450, text: '14 days' },
        ],
      },
    ]);

    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const realFetch = globalThis.fetch.bind(globalThis);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1:')) return realFetch(input, init);

      return Promise.resolve(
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
                            id: 'med_1',
                            type: 'medicine',
                            medicineName: { value: 'Tab. Metformin', sourceQuote: 'Tab. Metformin', page: 1 },
                            strength: { value: '500 mg', sourceQuote: '500 mg', page: 1 },
                            dosage: { value: '1 tablet', sourceQuote: '1 tablet', page: 1 },
                            frequency: { value: null, sourceQuote: null, page: 1 },
                            timing: { value: 'After breakfast', sourceQuote: 'After breakfast', page: 1 },
                            duration: { value: '30 days', sourceQuote: '30 days', page: 1 },
                            instructions: { value: null, sourceQuote: null, page: 1 },
                            followUp: { value: null, sourceQuote: null, page: 1 },
                            issues: [],
                          },
                          {
                            id: 'med_2',
                            type: 'medicine',
                            medicineName: { value: 'Tab. Amlodipine', sourceQuote: 'Tab. Amlodipine', page: 1 },
                            strength: { value: '5 mg', sourceQuote: '5 mg', page: 1 },
                            dosage: { value: '1 tablet', sourceQuote: '1 tablet', page: 1 },
                            frequency: { value: null, sourceQuote: null, page: 1 },
                            timing: { value: 'In the morning', sourceQuote: 'In the morning', page: 1 },
                            duration: { value: '30 days', sourceQuote: '30 days', page: 1 },
                            instructions: { value: null, sourceQuote: null, page: 1 },
                            followUp: { value: null, sourceQuote: null, page: 1 },
                            issues: [],
                          },
                          {
                            id: 'med_3',
                            type: 'medicine',
                            medicineName: { value: 'Cap. Omeprazole', sourceQuote: 'Cap. Omeprazole', page: 1 },
                            strength: { value: '20 mg', sourceQuote: '20 mg', page: 1 },
                            dosage: { value: '1 capsule', sourceQuote: '1 capsule', page: 1 },
                            frequency: { value: null, sourceQuote: null, page: 1 },
                            timing: { value: 'Before breakfast', sourceQuote: 'Before breakfast', page: 1 },
                            duration: { value: '14 days', sourceQuote: '14 days', page: 1 },
                            instructions: { value: null, sourceQuote: null, page: 1 },
                            followUp: { value: null, sourceQuote: null, page: 1 },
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
        )
      );
    });

    const result = await uploadAndProcessPdf(baseUrl, pdf2, 'sample-2-table.pdf');
    expect(result.extractedText).toContain('Tab. Metformin | 500 mg | 1 tablet | After breakfast | 30 days');
    expect(result.instructions).toHaveLength(3);
    expect(result.instructions[0].medicineName.value).toBe('Tab. Metformin');
    expect(result.instructions[0].strength?.value).toBe('500 mg');
    expect(result.instructions[1].medicineName.value).toBe('Tab. Amlodipine');
    expect(result.instructions[2].medicineName.value).toBe('Cap. Omeprazole');
    expect(result.instructions[2].timing.value).toBe('Before breakfast');
  });

  it('Sample PDF 3 (Unclear & missing fields + Gemini invalid quote protection): marks missing/unclear as needs_review/unclear and never invents values', async () => {
    const pdf3 = buildPositionedPdfBuffer([
      { y: 740, cells: [{ x: 40, text: '1. Tab. Azithromycin 500 mg - Take 1 tablet once daily for 3 days. (Timing not written clearly)' }] },
      { y: 715, cells: [{ x: 40, text: '2. Tab. Pantoprazole - Before breakfast.' }] },
    ]);

    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const realFetch = globalThis.fetch.bind(globalThis);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1:')) return realFetch(input, init);

      // Simulate Gemini hallucinating a fabricated timing quote for Azithromycin
      return Promise.resolve(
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
                            id: 'med_1',
                            type: 'medicine',
                            medicineName: { value: 'Tab. Azithromycin', sourceQuote: 'Tab. Azithromycin', page: 1 },
                            strength: { value: '500 mg', sourceQuote: '500 mg', page: 1 },
                            dosage: { value: '1 tablet', sourceQuote: '1 tablet', page: 1 },
                            frequency: { value: 'once daily', sourceQuote: 'once daily', page: 1 },
                            timing: { value: 'after dinner', sourceQuote: 'Take after dinner every night', page: 1 },
                            duration: { value: '3 days', sourceQuote: '3 days', page: 1 },
                            instructions: { value: null, sourceQuote: null, page: 1 },
                            followUp: { value: null, sourceQuote: null, page: 1 },
                            issues: [],
                          },
                          {
                            id: 'med_2',
                            type: 'medicine',
                            medicineName: { value: 'Tab. Pantoprazole', sourceQuote: 'Tab. Pantoprazole', page: 1 },
                            strength: { value: null, sourceQuote: null, page: 1 },
                            dosage: { value: null, sourceQuote: null, page: 1 },
                            frequency: { value: null, sourceQuote: null, page: 1 },
                            timing: { value: 'Before breakfast', sourceQuote: 'Before breakfast', page: 1 },
                            duration: { value: null, sourceQuote: null, page: 1 },
                            instructions: { value: null, sourceQuote: null, page: 1 },
                            followUp: { value: null, sourceQuote: null, page: 1 },
                            issues: ['Dosage and duration are missing in the prescription.'],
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
        )
      );
    });

    const result = await uploadAndProcessPdf(baseUrl, pdf3, 'sample-3-unclear.pdf');
    expect(result.instructions).toHaveLength(2);

    // Fabricated timing must be rejected and marked unclear
    expect(result.instructions[0].timing.value).toBeNull();
    expect(result.instructions[0].timing.status).toBe('unclear');
    expect(result.instructions[0].issues.length).toBeGreaterThan(0);

    // Missing core fields on Pantoprazole must be marked needs_review and never invented
    expect(result.instructions[1].medicineName.value).toBe('Tab. Pantoprazole');
    expect(result.instructions[1].dosage.value).toBeNull();
    expect(result.instructions[1].dosage.status).toBe('needs_review');
    expect(result.instructions[1].duration.value).toBeNull();
    expect(result.instructions[1].duration.status).toBe('needs_review');
    expect(result.instructions[1].timing.value).toBe('Before breakfast');
  });

  it('Phase 4 workflow: never auto-confirms, preserves AI vs edited vs confirmed values, and gates explanation/Q&A on confirmed fields', async () => {
    const pdf1 = buildPositionedPdfBuffer([
      { y: 740, cells: [{ x: 40, text: '1. Tab. Paracetamol 500 mg - Take 1 tablet twice daily after food for 5 days.' }] },
      { y: 715, cells: [{ x: 40, text: '2. Tab. Azithromycin 500 mg - Take 1 tablet once daily for 3 days. (Timing not written clearly)' }] },
    ]);

    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'false');
    form.append('file', new Blob([new Uint8Array(pdf1)], { type: 'application/pdf' }), 'phase4-review.pdf');
    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    const { data: upData } = (await upRes.json()) as { data: { documentId: string } };

    const procRes = await fetch(`${baseUrl}/documents/${upData.documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    const procJson = (await procRes.json()) as {
      data: {
        processingStatus: string;
        instructions: Array<{
          id: string;
          confirmedFields: string[];
          medicineName: { value: string | null; status: string };
          strength?: { value: string | null; status: string };
          timing: { value: string | null; status: string };
        }>;
      };
    };

    // 1. Never auto-confirmed after extraction
    expect(procJson.data.processingStatus).toBe('needs_review');
    for (const ins of procJson.data.instructions) {
      expect(ins.confirmedFields).toEqual([]);
      expect(ins.medicineName.status).not.toBe('confirmed');
    }

    // 2. Explanation & Q&A refuse unconfirmed data
    const unconfirmedExp = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    const unconfirmedExpJson = (await unconfirmedExp.json()) as {
      data: { summary: string; sections: unknown[] };
    };
    expect(unconfirmedExpJson.data.sections).toEqual([]);
    expect(unconfirmedExpJson.data.summary).toContain('confirm at least one');

    const unconfirmedQa = await fetch(`${baseUrl}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId: upData.documentId,
        question: 'When should I take Paracetamol?',
        language: 'en-IN',
      }),
    });
    const unconfirmedQaJson = (await unconfirmedQa.json()) as {
      data: { answerStatus: string };
    };
    expect(unconfirmedQaJson.data.answerStatus).toBe('needs_confirmation');

    // 3. Edit & confirm first medicine individually; leave second medicine unconfirmed
    const med1 = procJson.data.instructions[0];
    const patchRes = await fetch(`${baseUrl}/documents/${upData.documentId}/instructions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instructions: [
          {
            id: med1.id,
            strength: '500 mg (verified)',
            timing: 'after food',
            confirmedFields: ['medicineName', 'strength', 'dosage', 'timing', 'duration'],
          },
        ],
      }),
    });
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      data: {
        processingStatus: string;
        instructions: Array<{
          id: string;
          reviewStatus: string;
          strength?: { value: string | null; confirmedValue?: string | null; status: string };
          timing: { value: string | null; status: string };
        }>;
      };
    };

    expect(patchJson.data.processingStatus).toBe('confirmed');
    // AI-extracted value is preserved alongside user-edited confirmedValue
    expect(patchJson.data.instructions[0].strength?.value).toBe('500 mg');
    expect(patchJson.data.instructions[0].strength?.confirmedValue).toBe('500 mg (verified)');
    expect(patchJson.data.instructions[0].strength?.status).toBe('confirmed');
    // Second medicine remains unconfirmed
    expect(patchJson.data.instructions[1].reviewStatus).toBe('needs_review');

    // 4. Explanation & Q&A now use ONLY confirmed medicine 1, not unconfirmed medicine 2
    const confirmedExp = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    const confirmedExpJson = (await confirmedExp.json()) as {
      data: { sections: Array<{ title: string; text: string }> };
    };
    expect(confirmedExpJson.data.sections).toHaveLength(1);
    expect(confirmedExpJson.data.sections[0].title).toContain('Paracetamol');

    const qaMed2 = await fetch(`${baseUrl}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId: upData.documentId,
        question: 'When should I take Azithromycin?',
        language: 'en-IN',
      }),
    });
    const qaMed2Json = (await qaMed2.json()) as {
      data: { answerStatus: string; needsClinician: boolean };
    };
    expect(qaMed2Json.data.answerStatus).toBe('not_in_document');
    expect(qaMed2Json.data.needsClinician).toBe(true);
  });
});
