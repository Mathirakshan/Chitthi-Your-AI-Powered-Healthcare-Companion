export type SupportedLanguage = 'en-IN' | 'ta-IN' | 'hi-IN';

export type FieldStatus = 'needs_review' | 'confirmed' | 'missing' | 'unclear';

export type InstructionType = 'medicine' | 'follow_up' | 'precaution' | 'other';

export interface ExtractedField {
  value: string | null;
  confirmedValue?: string | null;
  sourceQuote: string | null;
  page: number | null;
  status: FieldStatus;
}

export type EditableFieldKey =
  | 'medicineName'
  | 'strength'
  | 'dosage'
  | 'frequency'
  | 'timing'
  | 'duration'
  | 'precautions'
  | 'followUp';

export interface SourceImageEvidence {
  pageNumber: number;
  mimeType: string;
  width?: number;
  height?: number;
  dataUrl: string;
}

export interface DoctorDetails {
  doctorName?: string;
  clinicName?: string;
  patientName?: string;
  patientAge?: string;
  date?: string;
  diagnosis?: string;
}

export interface MedicalInstruction {
  id: string;
  type: InstructionType;
  medicineName: ExtractedField;
  strength?: ExtractedField;
  dosage: ExtractedField;
  frequency: ExtractedField;
  timing: ExtractedField;
  duration: ExtractedField;
  precautions: ExtractedField;
  followUp: ExtractedField;
  confidence?: number;
  issues: string[];
  reviewStatus: 'needs_review' | 'confirmed' | 'rejected';
  confirmedFields: EditableFieldKey[];
}

export type ProcessingStatus =
  | 'uploaded'
  | 'processing'
  | 'needs_review'
  | 'confirmed'
  | 'failed';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export type ExtractionMethod = 'pdf-text' | 'ocr' | 'demo';

export interface DocumentMetadata {
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  pageCount: number;
  extractionMethod: ExtractionMethod;
  ocrProvider: string;
  characterCount: number;
  processedAt?: string;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  pageCount: number;
  language: SupportedLanguage;
  demoMode: boolean;
  processingStatus: ProcessingStatus;
  extractedText: string;
  pages: ExtractedPage[];
  metadata: DocumentMetadata;
  doctorDetails?: DoctorDetails;
  sourceImages?: SourceImageEvidence[];
  instructions: MedicalInstruction[];
  documentWarnings: string[];
  createdAt: string;
  expiresAt: string;
}

export interface UploadDocumentResponse {
  documentId: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  status: ProcessingStatus;
  pageCount: number;
  demoMode: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  ocr: {
    activeProvider: string | null;
    availableProviders: string[];
    pdfTextExtraction: boolean;
    demoFallbackAvailable: boolean;
  };
  limits: {
    maxUploadBytes: number;
    maxPdfPages: number;
  };
}

export interface ApiError {
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: ApiError | null;
  requestId: string;
}

export interface InstructionUpdateInput {
  id: string;
  medicineName?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  timing?: string | null;
  duration?: string | null;
  precautions?: string | null;
  followUp?: string | null;
  confirmedFields: EditableFieldKey[];
}

export interface ExplanationSection {
  title: string;
  text: string;
  originalInstruction?: string;
  unclearNotes?: string[];
  instructionIds: string[];
  sourceQuotes: string[];
}

export interface ExplanationResponse {
  summary: string;
  sections: ExplanationSection[];
  warnings: string[];
  demoMode: boolean;
}

export type AnswerStatus =
  | 'answered'
  | 'not_in_document'
  | 'needs_confirmation'
  | 'needs_clinician';

export interface ConversationTurn {
  id: string;
  question: string;
  answerText: string;
  answerStatus: AnswerStatus;
  sourceSnippets: string[];
  needsClinician: boolean;
  language: SupportedLanguage;
  createdAt: string;
}

export interface QuestionResponse {
  answerText: string;
  answerStatus: AnswerStatus;
  usedInstructionIds: string[];
  sourceSnippets: string[];
  needsClinician: boolean;
  demoMode: boolean;
  history?: ConversationTurn[];
}

export interface TranscribeResponse {
  transcript: string;
  detectedLanguage?: string;
  needsConfirmation: boolean;
  demoMode: boolean;
}

export interface SpeakResponse {
  audioBase64?: string;
  mimeType?: string;
  useBrowserFallback: boolean;
  demoMode: boolean;
}

export interface TeachBackQuestionResponse {
  questionId: string;
  instructionId: string;
  field: EditableFieldKey;
  questionText: string;
  options?: string[];
  completedCount?: number;
  totalCount?: number;
  demoMode: boolean;
}

export type TeachBackResult =
  | 'correct'
  | 'partially_correct'
  | 'try_again'
  | 'unclear'
  | 'source_uncertain';

export interface TeachBackVerifyResponse {
  result: TeachBackResult;
  feedback: string;
  completedCount?: number;
  totalCount?: number;
  demoMode: boolean;
}

export interface CaregiverSummaryResponse {
  previewText: string;
  confirmedCount: number;
  unresolvedCount: number;
  generatedAt: string;
  demoMode: boolean;
}
