import type {
  ConversationTurn,
  DocumentSummary,
  EditableFieldKey,
  SupportedLanguage,
} from '@chitthi/shared';

export interface StoredDocument extends DocumentSummary {
  rawOcrText: string;
  fileBuffer?: Buffer;
}

export interface StoredTeachBackQuestion {
  questionId: string;
  documentId: string;
  instructionId: string;
  field: EditableFieldKey;
  questionText: string;
  expectedValue: string;
  language: SupportedLanguage;
  createdAt: number;
}

export interface StoredConsent {
  documentId: string;
  caregiverSummaryGranted: boolean;
  grantedAt?: string;
}

class InMemoryDocumentStore {
  private documents = new Map<string, StoredDocument>();
  private teachBackQuestions = new Map<string, StoredTeachBackQuestion>();
  private consents = new Map<string, StoredConsent>();
  private qaHistory = new Map<string, ConversationTurn[]>();
  private completedTeachBacks = new Map<string, Set<string>>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.startCleanupInterval();
  }

  private startCleanupInterval(): void {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setInterval(() => {
      this.purgeExpired();
    }, 5 * 60 * 1000);
    // Allow process / test runner to exit without waiting for timer
    this.cleanupTimer.unref?.();
  }

  purgeExpired(): number {
    const now = Date.now();
    let purged = 0;
    for (const [id, doc] of this.documents.entries()) {
      if (new Date(doc.expiresAt).getTime() < now) {
        this.deleteDocument(id);
        purged++;
      }
    }
    return purged;
  }

  saveDocument(doc: StoredDocument): void {
    this.documents.set(doc.id, doc);
  }

  getDocument(id: string): StoredDocument | undefined {
    const doc = this.documents.get(id);
    if (!doc) return undefined;
    if (new Date(doc.expiresAt).getTime() < Date.now()) {
      this.deleteDocument(id);
      return undefined;
    }
    return doc;
  }

  deleteDocument(id: string): boolean {
    const existing = this.documents.get(id);
    if (existing) {
      existing.fileBuffer = undefined;
    }
    this.consents.delete(id);
    this.qaHistory.delete(id);
    this.completedTeachBacks.delete(id);
    for (const [qId, q] of this.teachBackQuestions.entries()) {
      if (q.documentId === id) {
        this.teachBackQuestions.delete(qId);
      }
    }
    return this.documents.delete(id);
  }

  addConversationTurn(documentId: string, turn: ConversationTurn): ConversationTurn[] {
    const existing = this.qaHistory.get(documentId) ?? [];
    const updated = [...existing, turn];
    this.qaHistory.set(documentId, updated);
    return updated;
  }

  getConversationHistory(documentId: string): ConversationTurn[] {
    return this.qaHistory.get(documentId) ?? [];
  }

  markTeachBackCompleted(documentId: string, key: string): number {
    const set = this.completedTeachBacks.get(documentId) ?? new Set<string>();
    set.add(key);
    this.completedTeachBacks.set(documentId, set);
    return set.size;
  }

  getCompletedTeachBacks(documentId: string): Set<string> {
    return this.completedTeachBacks.get(documentId) ?? new Set<string>();
  }

  saveTeachBackQuestion(question: StoredTeachBackQuestion): void {
    this.teachBackQuestions.set(question.questionId, question);
  }

  getTeachBackQuestion(questionId: string): StoredTeachBackQuestion | undefined {
    return this.teachBackQuestions.get(questionId);
  }

  saveConsent(consent: StoredConsent): void {
    this.consents.set(consent.documentId, consent);
  }

  getConsent(documentId: string): StoredConsent | undefined {
    return this.consents.get(documentId);
  }

  clearAll(): void {
    for (const doc of this.documents.values()) {
      doc.fileBuffer = undefined;
    }
    this.documents.clear();
    this.teachBackQuestions.clear();
    this.consents.clear();
    this.qaHistory.clear();
    this.completedTeachBacks.clear();
  }
}

export const documentStore = new InMemoryDocumentStore();
