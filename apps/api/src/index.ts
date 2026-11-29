import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { safeLogger } from './utils/logger.js';

// Load .env from apps/api/.env first, then fall back to monorepo root .env
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

app.listen(PORT, () => {
  safeLogger.info(`Chitthi API listening on port ${PORT}`, {
    demoMode: process.env.USE_DEMO_MODE === 'true',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    googleVisionConfigured: Boolean(
      process.env.GOOGLE_VISION_API_KEY?.trim() || process.env.GOOGLE_CLOUD_VISION_API_KEY?.trim()
    ),
  });
});
