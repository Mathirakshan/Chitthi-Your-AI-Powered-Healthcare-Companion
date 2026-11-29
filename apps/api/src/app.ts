import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { apiRouter } from './routes/apiRoutes.js';
import { UnsupportedFileError } from './utils/fileValidation.js';
import { createRequestId, sendError } from './utils/response.js';

export function createApp() {
  const app = express();

  const rawOrigin = process.env.WEB_ORIGIN || 'http://localhost:5173';
  const allowedOrigins = rawOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length <= 1 ? allowedOrigins[0] || 'http://localhost:5173' : allowedOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    })
  );

  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as Request & { requestId?: string }).requestId = createRequestId();
    next();
  });

  app.get('/', (_req: Request, res: Response) => {
    res.json({
      success: true,
      service: 'chitthi-api',
      health: '/api/v1/health',
    });
  });

  app.use('/api/v1', apiRouter);

  // Safe error handler (handles Multer upload errors & unexpected errors without leaking stack traces)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req as Request & { requestId?: string }).requestId || createRequestId();
    if (err instanceof UnsupportedFileError) {
      return sendError(res, 'UNSUPPORTED_FILE', err.message, requestId, 400);
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.max(1, Number(process.env.MAX_UPLOAD_MB || 10));
        return sendError(res, 'FILE_TOO_LARGE', `File exceeds the ${maxMb} MB limit.`, requestId, 400);
      }
      return sendError(res, 'UPLOAD_ERROR', 'Invalid file upload request.', requestId, 400);
    }
    return sendError(res, 'INTERNAL_ERROR', 'Something went wrong. Please try again.', requestId, 500);
  });

  return app;
}
