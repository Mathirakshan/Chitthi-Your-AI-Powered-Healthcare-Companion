import type {
  ApiResponse,
  CaregiverSummaryResponse,
  ConversationTurn,
  DocumentSummary,
  ExplanationResponse,
  HealthResponse,
  InstructionUpdateInput,
  QuestionResponse,
  SpeakResponse,
  SupportedLanguage,
  TeachBackQuestionResponse,
  TeachBackVerifyResponse,
  TranscribeResponse,
  UploadDocumentResponse,
} from '@chitthi/shared';

const rawBase = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
  ?.VITE_API_BASE_URL;
const BASE = rawBase ? `${rawBase.replace(/\/$/, '')}/api/v1` : '/api/v1';

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function unwrap<T>(res: Response): Promise<T> {
  let json: ApiResponse<T> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(
      'Unable to reach the Chitthi server. Please make sure the backend is running.',
      'NETWORK_OR_PROXY_ERROR',
      res.status
    );
  }
  if (!res.ok || !json.success || json.data === null) {
    throw new ApiClientError(
      json.error?.message || 'Request failed. Please try again.',
      json.error?.code,
      res.status
    );
  }
  return json.data;
}

export const api = {
  async getHealth(): Promise<HealthResponse> {
    const res = await fetch(`${BASE}/health`);
    return unwrap(res);
  },

  uploadDocument(params: {
    file?: File;
    language: SupportedLanguage;
    demoMode: boolean;
    onProgress?: (percent: number) => void;
  }): Promise<UploadDocumentResponse> {
    const form = new FormData();
    form.append('language', params.language);
    form.append('demoMode', String(params.demoMode));
    if (params.file) {
      form.append('file', params.file);
    }

    return new Promise<UploadDocumentResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${BASE}/documents`);

      xhr.upload.onprogress = (event) => {
        if (!params.onProgress) return;
        if (event.lengthComputable && event.total > 0) {
          params.onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText) as ApiResponse<UploadDocumentResponse>;
          if (xhr.status >= 200 && xhr.status < 300 && json.success && json.data !== null) {
            params.onProgress?.(100);
            resolve(json.data);
            return;
          }
          reject(
            new ApiClientError(
              json.error?.message || 'Upload failed. Please check the file and try again.',
              json.error?.code,
              xhr.status
            )
          );
        } catch {
          reject(
            new ApiClientError(
              'Unable to reach the Chitthi server. Please make sure the backend is running.',
              'NETWORK_OR_PROXY_ERROR',
              xhr.status
            )
          );
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiClientError(
            'Network error while uploading the document. Please check your connection.',
            'NETWORK_ERROR',
            0
          )
        );
      };

      xhr.send(form);
    });
  },

  async processDocument(documentId: string, language: SupportedLanguage): Promise<DocumentSummary> {
    const res = await fetch(`${BASE}/documents/${documentId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language }),
    });
    return unwrap(res);
  },

  async updateInstructions(
    documentId: string,
    instructions: InstructionUpdateInput[]
  ): Promise<DocumentSummary> {
    const res = await fetch(`${BASE}/documents/${documentId}/instructions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instructions }),
    });
    return unwrap(res);
  },

  async getExplanation(
    documentId: string,
    language: SupportedLanguage
  ): Promise<ExplanationResponse> {
    const res = await fetch(`${BASE}/documents/${documentId}/explanation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language }),
    });
    return unwrap(res);
  },

  async transcribeAudio(
    audioBlob: Blob | null,
    language: SupportedLanguage
  ): Promise<TranscribeResponse> {
    const form = new FormData();
    form.append('language', language);
    form.append('mode', 'transcribe');
    if (audioBlob) {
      const ext = audioBlob.type.includes('wav')
        ? 'wav'
        : audioBlob.type.includes('mp4')
        ? 'mp4'
        : audioBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
      form.append('audio', audioBlob, `recording.${ext}`);
    }
    const res = await fetch(`${BASE}/voice/transcribe`, { method: 'POST', body: form });
    return unwrap(res);
  },

  async askQuestion(
    documentId: string,
    question: string,
    language: SupportedLanguage
  ): Promise<QuestionResponse> {
    const res = await fetch(`${BASE}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId, question, language }),
    });
    return unwrap(res);
  },

  async getQuestionHistory(documentId: string): Promise<{ history: ConversationTurn[] }> {
    const res = await fetch(`${BASE}/documents/${documentId}/questions`);
    return unwrap(res);
  },

  async speakText(text: string, language: SupportedLanguage): Promise<SpeakResponse> {
    const res = await fetch(`${BASE}/voice/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language }),
    });
    return unwrap(res);
  },

  async createTeachBackQuestion(
    documentId: string,
    language: SupportedLanguage
  ): Promise<TeachBackQuestionResponse> {
    const res = await fetch(`${BASE}/teachback/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId, language }),
    });
    return unwrap(res);
  },

  async verifyTeachBack(
    questionId: string,
    transcript: string,
    language: SupportedLanguage
  ): Promise<TeachBackVerifyResponse> {
    const res = await fetch(`${BASE}/teachback/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, transcript, language }),
    });
    return unwrap(res);
  },

  async createCaregiverSummary(
    documentId: string,
    patientConsent: boolean,
    language: SupportedLanguage
  ): Promise<CaregiverSummaryResponse> {
    const res = await fetch(`${BASE}/caregiver-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId, patientConsent, language }),
    });
    return unwrap(res);
  },

  async deleteDocument(documentId: string): Promise<{ deleted: boolean }> {
    const res = await fetch(`${BASE}/documents/${documentId}`, { method: 'DELETE' });
    return unwrap(res);
  },
};
