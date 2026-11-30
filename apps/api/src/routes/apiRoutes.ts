import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  MAX_UPLOAD_BYTES,
  type DocumentSummary,
  type EditableFieldKey,
  type HealthResponse,
  type SupportedLanguage,
  type UploadDocumentResponse,
} from '@chitthi/shared';
import { documentStore, type StoredDocument } from '../storage/documentStore.js';
import { extractDocumentText, getOcrCapabilities, OcrError } from '../services/ocrService.js';
import { extractStructuredInstructions } from '../services/extractionService.js';
import { answerGroundedQuestion, generateExplanation } from '../services/qaService.js';
import { synthesizeSpeech, transcribeAudio, TranscriptionError } from '../services/voiceService.js';
import { createTeachBackQuestion, verifyTeachBackAnswerAsync } from '../services/teachbackService.js';
import { buildCaregiverSummary } from '../services/consentService.js';
import {
  matchesFileSignature,
  normalizeMimeType,
  UnsupportedFileError,
} from '../utils/fileValidation.js';
import { createRequestId, sendError, sendSuccess } from '../utils/response.js';
import { safeLogger } from '../utils/logger.js';

function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB);
  if (Number.isFinite(mb) && mb > 0) {
    return Math.round(mb * 1024 * 1024);
  }
  return MAX_UPLOAD_BYTES;
}

function getMaxPdfPages(): number {
  const pages = Number(process.env.MAX_PDF_PAGES);
  return Number.isFinite(pages) && pages > 0 ? Math.floor(pages) : 5;
}

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes(), files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!normalizeMimeType(file.mimetype)) {
      cb(new UnsupportedFileError('Please upload a PDF, JPG or PNG file.'));
      return;
    }
    cb(null, true);
  },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes(), files: 1 },
});

const LanguageSchema = z.enum(['en-IN', 'ta-IN', 'hi-IN']).default('en-IN');
const DocumentIdParamSchema = z.object({
  documentId: z.string().trim().min(1).max(64),
});
const UploadDocumentBodySchema = z.object({
  language: LanguageSchema.optional().default('en-IN'),
  demoMode: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

function getReqId(req: Request): string {
  return (req as Request & { requestId?: string }).requestId || createRequestId();
}

function toPublicSummary(doc: StoredDocument): DocumentSummary {
  const { rawOcrText, fileBuffer: _buf, ...rest } = doc;
  return {
    ...rest,
    extractedText: doc.extractedText || rawOcrText,
  };
}

export const apiRouter = Router();

apiRouter.get('/health', (req: Request, res: Response) => {
  const health: HealthResponse = {
    status: 'ok',
    service: 'chitthi-api',
    timestamp: new Date().toISOString(),
    ocr: getOcrCapabilities(),
    limits: {
      maxUploadBytes: getMaxUploadBytes(),
      maxPdfPages: getMaxPdfPages(),
    },
  };
  sendSuccess(res, health, getReqId(req));
});

apiRouter.post(
  '/documents',
  documentUpload.single('file'),
  (req: Request, res: Response) => {
    const requestId = getReqId(req);

    const parsedBody = UploadDocumentBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return sendError(
        res,
        'UNSUPPORTED_LANGUAGE',
        'Language must be en-IN, ta-IN, or hi-IN.',
        requestId,
        400
      );
    }

    const explicitDemo = parsedBody.data.demoMode === true;
    const demoFallback = !req.file && process.env.USE_DEMO_MODE === 'true';
    const demoMode = req.file ? explicitDemo : explicitDemo || demoFallback;

    if (!req.file && !demoMode) {
      return sendError(res, 'MISSING_FILE', 'Please upload a PDF, JPG or PNG file.', requestId, 400);
    }

    let normalizedMime: 'application/pdf' | 'image/jpeg' | 'image/png' = 'application/pdf';
    if (req.file) {
      const checkedMime = normalizeMimeType(req.file.mimetype);
      if (!checkedMime || !matchesFileSignature(req.file.buffer, checkedMime)) {
        return sendError(
          res,
          'UNSUPPORTED_FILE',
          'Please upload a valid PDF, JPG, or PNG file.',
          requestId,
          400
        );
      }
      normalizedMime = checkedMime;
    }

    const docId = `doc_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date();
    const ttlMinutes = Math.max(1, Number(process.env.DOCUMENT_TTL_MINUTES || 60));
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);
    const filename = req.file?.originalname || 'sample-discharge-summary.pdf';
    const fileSizeBytes = req.file?.size ?? 0;

    const storedDoc: StoredDocument = {
      id: docId,
      filename,
      mimeType: normalizedMime,
      fileSizeBytes,
      pageCount: 1,
      language: parsedBody.data.language,
      demoMode,
      processingStatus: 'uploaded',
      rawOcrText: '',
      extractedText: '',
      pages: [],
      metadata: {
        filename,
        mimeType: normalizedMime,
        fileSizeBytes,
        pageCount: 1,
        extractionMethod: demoMode ? 'demo' : normalizedMime === 'application/pdf' ? 'pdf-text' : 'ocr',
        ocrProvider: demoMode ? 'demo-sample' : 'pending',
        characterCount: 0,
      },
      fileBuffer: req.file?.buffer,
      instructions: [],
      documentWarnings: [],
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    documentStore.saveDocument(storedDoc);
    safeLogger.info('Document registered', {
      documentId: docId,
      mimeType: storedDoc.mimeType,
      fileSizeBytes: storedDoc.fileSizeBytes,
      demoMode: storedDoc.demoMode,
    });

    const responseData: UploadDocumentResponse = {
      documentId: storedDoc.id,
      filename: storedDoc.filename,
      mimeType: storedDoc.mimeType,
      fileSizeBytes: storedDoc.fileSizeBytes,
      status: storedDoc.processingStatus,
      pageCount: storedDoc.pageCount,
      demoMode: storedDoc.demoMode,
      createdAt: storedDoc.createdAt,
      expiresAt: storedDoc.expiresAt,
    };

    return sendSuccess(res, responseData, requestId, 201);
  }
);

apiRouter.get('/documents/:documentId', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsedParams = DocumentIdParamSchema.safeParse(req.params);
  if (!parsedParams.success) {
    return sendError(res, 'INVALID_REQUEST', 'Invalid document ID.', requestId, 400);
  }
  const doc = documentStore.getDocument(parsedParams.data.documentId);
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }
  return sendSuccess(res, toPublicSummary(doc), requestId);
});

apiRouter.post('/documents/:documentId/process', async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsedParams = DocumentIdParamSchema.safeParse(req.params);
  if (!parsedParams.success) {
    return sendError(res, 'INVALID_REQUEST', 'Invalid document ID.', requestId, 400);
  }

  const doc = documentStore.getDocument(parsedParams.data.documentId);
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const bodySchema = z.object({ language: LanguageSchema.optional() });
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 'INVALID_REQUEST', 'Invalid language parameter.', requestId, 400);
  }

  const language: SupportedLanguage = parsed.data.language ?? doc.language;
  doc.language = language;
  doc.processingStatus = 'processing';

  try {
    const ocrResult = await extractDocumentText({
      filename: doc.filename,
      mimeType: doc.mimeType,
      buffer: doc.fileBuffer,
      demoMode: doc.demoMode,
    });

    const extraction = await extractStructuredInstructions({
      rawOcrText: ocrResult.rawText,
      demoMode: ocrResult.demoMode,
      language: parsed.data.language ?? doc.language,
    });

    doc.rawOcrText = ocrResult.rawText;
    doc.extractedText = ocrResult.rawText;
    doc.pages = ocrResult.pages;
    doc.pageCount = ocrResult.pageCount;
    doc.doctorDetails = extraction.doctorDetails;
    doc.sourceImages = ocrResult.sourceImages;
    doc.metadata = {
      filename: doc.filename,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      pageCount: ocrResult.pageCount,
      extractionMethod: ocrResult.extractionMethod,
      ocrProvider: ocrResult.ocrProvider,
      characterCount: ocrResult.rawText.length,
      processedAt: new Date().toISOString(),
    };
    doc.instructions = extraction.instructions;
    doc.documentWarnings = extraction.warnings;
    doc.demoMode = extraction.demoMode;
    doc.processingStatus = 'needs_review';

    documentStore.saveDocument(doc);
    safeLogger.info('Document processed', {
      documentId: doc.id,
      extractionMethod: ocrResult.extractionMethod,
      ocrProvider: ocrResult.ocrProvider,
      pageCount: doc.pageCount,
      count: doc.instructions.length,
    });

    return sendSuccess(res, toPublicSummary(doc), requestId);
  } catch (err) {
    doc.processingStatus = 'failed';
    documentStore.saveDocument(doc);
    if (err instanceof OcrError) {
      return sendError(res, err.code, err.message, requestId, err.status);
    }
    return sendError(
      res,
      'PROCESSING_FAILED',
      'Could not read the document clearly. Please try a clearer photo or use the sample document.',
      requestId,
      503
    );
  } finally {
    // Always discard raw uploaded bytes after processing to avoid retaining medical files
    doc.fileBuffer = undefined;
  }
});

const PatchInstructionsSchema = z.object({
  instructions: z.array(
    z.object({
      id: z.string(),
      medicineName: z.string().nullable().optional(),
      strength: z.string().nullable().optional(),
      dosage: z.string().nullable().optional(),
      frequency: z.string().nullable().optional(),
      timing: z.string().nullable().optional(),
      duration: z.string().nullable().optional(),
      precautions: z.string().nullable().optional(),
      followUp: z.string().nullable().optional(),
      confirmedFields: z.array(
        z.enum([
          'medicineName',
          'strength',
          'dosage',
          'frequency',
          'timing',
          'duration',
          'precautions',
          'followUp',
        ])
      ),
    })
  ),
});

apiRouter.patch('/documents/:documentId/instructions', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const doc = documentStore.getDocument(String(req.params.documentId));

  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const parsed = PatchInstructionsSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'Invalid instruction update payload.', requestId, 400);
  }

  const editableKeys: EditableFieldKey[] = [
    'medicineName',
    'strength',
    'dosage',
    'frequency',
    'timing',
    'duration',
    'precautions',
    'followUp',
  ];

  for (const update of parsed.data.instructions) {
    const target = doc.instructions.find((ins) => ins.id === update.id);
    if (!target) continue;

    target.confirmedFields = update.confirmedFields;

    for (const key of editableKeys) {
      const incomingVal = update[key];
      if (key === 'strength' && !target.strength && incomingVal !== undefined) {
        target.strength = {
          value: null,
          sourceQuote: null,
          page: 1,
          status: 'needs_review',
        };
      }
      const targetField = target[key];
      if (!targetField) continue;
      if (incomingVal !== undefined) {
        targetField.confirmedValue = incomingVal;
      }
      if (update.confirmedFields.includes(key)) {
        const effectiveVal = targetField.confirmedValue ?? targetField.value;
        if (effectiveVal && effectiveVal.trim() !== '') {
          targetField.status = 'confirmed';
        }
      } else if (targetField.status === 'confirmed') {
        targetField.status = targetField.value ? 'needs_review' : 'missing';
      }
    }

    target.reviewStatus = update.confirmedFields.length > 0 ? 'confirmed' : 'needs_review';
  }

  const anyConfirmed = doc.instructions.some((ins) => ins.reviewStatus === 'confirmed');
  doc.processingStatus = anyConfirmed ? 'confirmed' : 'needs_review';

  documentStore.saveDocument(doc);
  safeLogger.info('Document instructions updated', {
    documentId: doc.id,
    processingStatus: doc.processingStatus,
    confirmedCards: doc.instructions.filter((i) => i.reviewStatus === 'confirmed').length,
  });
  return sendSuccess(res, toPublicSummary(doc), requestId);
});

apiRouter.post('/documents/:documentId/explanation', async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const doc = documentStore.getDocument(String(req.params.documentId));

  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const parsed = z.object({ language: LanguageSchema.optional() }).safeParse(req.body ?? {});
  const language: SupportedLanguage = parsed.success && parsed.data.language ? parsed.data.language : doc.language;

  const explanation = await generateExplanation({
    instructions: doc.instructions,
    language,
    demoMode: doc.demoMode,
  });

  return sendSuccess(res, explanation, requestId);
});

apiRouter.post('/voice/transcribe', audioUpload.single('audio'), async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsedLang = LanguageSchema.safeParse(req.body?.language || 'en-IN');
  if (!parsedLang.success) {
    return sendError(res, 'UNSUPPORTED_LANGUAGE', 'Unsupported language.', requestId, 400);
  }

  const mode = req.body?.mode === 'codemix' ? 'codemix' : 'transcribe';
  try {
    const result = await transcribeAudio({
      audioBuffer: req.file?.buffer,
      mimeType: req.file?.mimetype,
      language: parsedLang.data,
      mode,
    });
    return sendSuccess(res, result, requestId);
  } catch (err) {
    if (err instanceof TranscriptionError) {
      return sendError(res, err.code, err.message, requestId, err.status);
    }
    return sendError(
      res,
      'TRANSCRIPTION_FAILED',
      'Unable to transcribe audio. Please try again or type your question.',
      requestId,
      500
    );
  }
});

apiRouter.post('/voice/speak', async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsed = z
    .object({
      text: z.string().min(1).max(1000),
      language: LanguageSchema,
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'Text and valid language are required.', requestId, 400);
  }

  const result = await synthesizeSpeech(parsed.data);
  return sendSuccess(res, result, requestId);
});

apiRouter.post('/questions', async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsed = z
    .object({
      documentId: z.string().min(1),
      question: z.string().min(1).max(500),
      language: LanguageSchema,
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'documentId, question, and language are required.', requestId, 400);
  }

  const doc = documentStore.getDocument(parsed.data.documentId);
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const result = await answerGroundedQuestion({
    instructions: doc.instructions,
    question: parsed.data.question,
    language: parsed.data.language,
    demoMode: doc.demoMode,
    history: documentStore.getConversationHistory(doc.id),
  });

  const history = documentStore.addConversationTurn(doc.id, {
    id: `turn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    question: parsed.data.question,
    answerText: result.answerText,
    answerStatus: result.answerStatus,
    sourceSnippets: result.sourceSnippets,
    needsClinician: result.needsClinician,
    language: parsed.data.language,
    createdAt: new Date().toISOString(),
  });

  return sendSuccess(res, { ...result, history }, requestId);
});

apiRouter.get('/documents/:documentId/questions', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const doc = documentStore.getDocument(String(req.params.documentId));
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }
  return sendSuccess(res, { history: documentStore.getConversationHistory(doc.id) }, requestId);
});

apiRouter.post('/teachback/questions', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsed = z
    .object({
      documentId: z.string().min(1),
      language: LanguageSchema,
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'documentId and language are required.', requestId, 400);
  }

  const doc = documentStore.getDocument(parsed.data.documentId);
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const question = createTeachBackQuestion({
    documentId: doc.id,
    instructions: doc.instructions,
    language: parsed.data.language,
    demoMode: doc.demoMode,
  });

  if (!question) {
    return sendError(
      res,
      'NO_CONFIRMED_FIELDS',
      'Please confirm at least one medicine instruction before starting teach-back.',
      requestId,
      400
    );
  }

  return sendSuccess(res, question, requestId);
});

apiRouter.post('/teachback/verify', async (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsed = z
    .object({
      questionId: z.string().min(1),
      transcript: z.string(),
      language: LanguageSchema,
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'questionId, transcript, and language are required.', requestId, 400);
  }

  const verification = await verifyTeachBackAnswerAsync({
    questionId: parsed.data.questionId,
    transcript: parsed.data.transcript,
    language: parsed.data.language,
    demoMode: process.env.USE_DEMO_MODE !== 'false',
  });

  if (!verification) {
    return sendError(res, 'QUESTION_NOT_FOUND', 'Teach-back question not found or expired.', requestId, 404);
  }

  return sendSuccess(res, verification, requestId);
});

apiRouter.post('/caregiver-summary', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const parsed = z
    .object({
      documentId: z.string().min(1),
      patientConsent: z.boolean(),
      language: LanguageSchema,
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return sendError(res, 'INVALID_PAYLOAD', 'Invalid caregiver summary request.', requestId, 400);
  }

  if (parsed.data.patientConsent !== true) {
    return sendError(
      res,
      'CONSENT_REQUIRED',
      'Explicit patient consent is required before generating a caregiver summary.',
      requestId,
      403
    );
  }

  const doc = documentStore.getDocument(parsed.data.documentId);
  if (!doc) {
    return sendError(res, 'DOCUMENT_NOT_FOUND', 'Document session not found or expired.', requestId, 404);
  }

  const summary = buildCaregiverSummary({
    documentId: doc.id,
    instructions: doc.instructions,
    patientConsent: parsed.data.patientConsent,
    language: parsed.data.language,
    demoMode: doc.demoMode,
  });

  if ('error' in summary) {
    return sendError(res, 'CONSENT_REQUIRED', 'Explicit patient consent is required.', requestId, 403);
  }

  return sendSuccess(res, summary, requestId);
});

apiRouter.delete('/documents/:documentId', (req: Request, res: Response) => {
  const requestId = getReqId(req);
  const deleted = documentStore.deleteDocument(String(req.params.documentId));
  return sendSuccess(res, { deleted }, requestId);
});
