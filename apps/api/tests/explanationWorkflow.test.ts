import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { documentStore } from '../src/storage/documentStore.js';

function buildPdf(lines: string[]): Buffer {
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const ops = ['BT', '/F1 11 Tf'];
  let y = 740;
  for (const line of lines) {
    ops.push(`1 0 0 1 40 ${y} Tm`);
    ops.push(`(${esc(line)}) Tj`);
    y -= 22;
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
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

describe('AI Medical Explanation & TTS Workflow (3 Sample PDFs + 3 Languages + Failure Cases)', () => {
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

  it('handles Outpatient Prescription, Discharge Summary, and OCR Edge-Case PDFs across en-IN, ta-IN, hi-IN and TTS', async () => {
    const samplePdfs = [
      {
        name: 'outpatient-prescription.pdf',
        buf: buildPdf([
          'OUTPATIENT PRESCRIPTION',
          '1. Tab. Metformin 500 mg - Take 1 tablet twice daily after food for 30 days.',
          '2. Tab. Amlodipine 5 mg - Take 1 tablet once daily in the morning for 30 days.',
        ]),
      },
      {
        name: 'discharge-summary.pdf',
        buf: buildPdf([
          'DISCHARGE SUMMARY',
          '1. Tab. Paracetamol 500 mg - Take 1 tablet twice daily after food for 5 days.',
          '2. Drink plenty of warm fluids and take adequate rest.',
          '3. Review in General Medicine OPD after 5 days.',
        ]),
      },
      {
        name: 'ocr-edge-case.pdf',
        buf: buildPdf([
          '1. Tab. Azithromycin 500 mg - Take 1 tablet once daily for 3 days. (Timing not written clearly)',
          '2. Tab. Pantoprazole - Before breakfast.',
        ]),
      },
    ];

    for (const sample of samplePdfs) {
      const form = new FormData();
      form.append('language', 'en-IN');
      form.append('demoMode', 'false');
      form.append('file', new Blob([new Uint8Array(sample.buf)], { type: 'application/pdf' }), sample.name);

      const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
      expect(upRes.status).toBe(201);
      const { data: upData } = (await upRes.json()) as { data: { documentId: string } };

      const procRes = await fetch(`${baseUrl}/documents/${upData.documentId}/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'en-IN' }),
      });
      expect(procRes.status).toBe(200);
      const procJson = (await procRes.json()) as {
        data: {
          instructions: Array<{
            id: string;
            type: string;
            medicineName: { value: string | null };
            strength?: { value: string | null };
            dosage: { value: string | null };
            timing: { value: string | null };
            duration: { value: string | null };
            precautions: { value: string | null };
            followUp: { value: string | null };
          }>;
        };
      };

      expect(procJson.data.instructions.length).toBeGreaterThan(0);

      // Confirm only non-null extracted fields
      const updates = procJson.data.instructions.map((ins) => {
        const confirmedFields: string[] = [];
        if (ins.medicineName.value) confirmedFields.push('medicineName');
        if (ins.strength?.value) confirmedFields.push('strength');
        if (ins.dosage.value) confirmedFields.push('dosage');
        if (ins.timing.value) confirmedFields.push('timing');
        if (ins.duration.value) confirmedFields.push('duration');
        if (ins.precautions.value) confirmedFields.push('precautions');
        if (ins.followUp.value) confirmedFields.push('followUp');
        return { id: ins.id, confirmedFields };
      });

      const patchRes = await fetch(`${baseUrl}/documents/${upData.documentId}/instructions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instructions: updates }),
      });
      expect(patchRes.status).toBe(200);

      for (const lang of ['en-IN', 'ta-IN', 'hi-IN'] as const) {
        const expRes = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: lang }),
        });
        expect(expRes.status).toBe(200);
        const expJson = (await expRes.json()) as {
          data: {
            summary: string;
            sections: Array<{
              title: string;
              text: string;
              originalInstruction?: string;
              unclearNotes?: string[];
            }>;
          };
        };
        expect(expJson.data.summary.length).toBeGreaterThan(15);
        expect(expJson.data.sections.length).toBe(procJson.data.instructions.length);
        expect(expJson.data.sections[0].originalInstruction).toBeTruthy();

        if (sample.name === 'ocr-edge-case.pdf') {
          expect(expJson.data.sections[0].unclearNotes?.length).toBeGreaterThan(0);
        }

        // Verify TTS endpoint accepts the generated text in the same selected language
        const speakRes = await fetch(`${baseUrl}/voice/speak`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: expJson.data.sections[0].text, language: lang }),
        });
        expect(speakRes.status).toBe(200);
      }
    }
  });

  it('uses Gemini structured JSON for explanations and safely falls back on HTTP 500 or invalid JSON', async () => {
    const pdf = buildPdf([
      '1. Tab. Metformin 500 mg - Take 1 tablet twice daily after food for 30 days.',
    ]);

    const form = new FormData();
    form.append('language', 'en-IN');
    form.append('demoMode', 'false');
    form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'rx.pdf');
    const upRes = await fetch(`${baseUrl}/documents`, { method: 'POST', body: form });
    const { data: upData } = (await upRes.json()) as { data: { documentId: string } };

    const procRes = await fetch(`${baseUrl}/documents/${upData.documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    const procJson = (await procRes.json()) as { data: { instructions: Array<{ id: string }> } };

    await fetch(`${baseUrl}/documents/${upData.documentId}/instructions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instructions: [
          {
            id: procJson.data.instructions[0].id,
            confirmedFields: ['medicineName', 'strength', 'dosage', 'timing', 'duration'],
          },
        ],
      }),
    });

    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const realFetch = globalThis.fetch.bind(globalThis);
    let mode: 'ok' | 'http500' | 'badJson' = 'ok';

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1:')) return realFetch(input, init);
      if (mode === 'http500') return Promise.resolve(new Response('Server Error', { status: 500 }));
      if (mode === 'badJson') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: '{not-valid-json' }] } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        summary: 'Take Tab. Metformin 500 mg twice daily after food for 30 days.',
                        sections: [
                          {
                            instructionId: procJson.data.instructions[0].id,
                            title: 'Tab. Metformin 500 mg',
                            text: 'Take 1 tablet twice a day after eating for 30 days.',
                            unclearNotes: [],
                          },
                        ],
                        warnings: [],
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

    // 1. Gemini valid structured explanation
    const okRes = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en-IN' }),
    });
    const okJson = (await okRes.json()) as { data: { demoMode: boolean; sections: Array<{ text: string }> } };
    expect(okJson.data.demoMode).toBe(false);
    expect(okJson.data.sections[0].text).toContain('Take 1 tablet twice a day after eating');

    // 2. Gemini HTTP 500 -> graceful grounded fallback
    mode = 'http500';
    const errRes = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'ta-IN' }),
    });
    expect(errRes.status).toBe(200);
    const errJson = (await errRes.json()) as { data: { summary: string; sections: Array<{ text: string }> } };
    expect(errJson.data.sections[0].text).toContain('Metformin');

    // 3. Gemini malformed JSON -> graceful grounded fallback
    mode = 'badJson';
    const badRes = await fetch(`${baseUrl}/documents/${upData.documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'hi-IN' }),
    });
    expect(badRes.status).toBe(200);
    const badJson = (await badRes.json()) as { data: { summary: string; sections: Array<{ text: string }> } };
    expect(badJson.data.sections[0].text).toContain('Metformin');
  });
});
