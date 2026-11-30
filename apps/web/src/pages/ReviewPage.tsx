import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Loader2,
  Save,
} from 'lucide-react';
import type {
  DocumentSummary,
  EditableFieldKey,
  InstructionUpdateInput,
} from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { MedicineInstructionCard } from '../components/MedicineInstructionCard';
import { ChitthiRobot } from '../components/ChitthiRobot';
import { RobotSpeechBubble } from '../components/RobotSpeechBubble';
import { VoiceVisualizer } from '../components/VoiceVisualizer';

interface ReviewPageProps {
  document: DocumentSummary;
  strings: UIStrings;
  isSpeaking?: boolean;
  audioLevel?: number;
  audioBands?: number[];
  onSpeak?: (text: string) => void;
  onStopSpeaking?: () => void;
  onSaveProgress?: (updates: InstructionUpdateInput[]) => Promise<void>;
  onSaveAndContinue: (updates: InstructionUpdateInput[]) => Promise<void>;
}

const MEDICINE_FIELDS: EditableFieldKey[] = [
  'medicineName',
  'strength',
  'dosage',
  'frequency',
  'timing',
  'duration',
  'precautions',
];

function formatFileSize(bytes: number): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ReviewPage({
  document,
  strings,
  isSpeaking = false,
  audioLevel = 0,
  audioBands,
  onSpeak,
  onStopSpeaking,
  onSaveProgress,
  onSaveAndContinue,
}: ReviewPageProps) {
  const [drafts, setDrafts] = useState<Record<string, Record<EditableFieldKey, string>>>(() => {
    const init: Record<string, Record<EditableFieldKey, string>> = {};
    for (const ins of document.instructions) {
      init[ins.id] = {
        medicineName: ins.medicineName.confirmedValue ?? ins.medicineName.value ?? '',
        strength: ins.strength?.confirmedValue ?? ins.strength?.value ?? '',
        dosage: ins.dosage.confirmedValue ?? ins.dosage.value ?? '',
        frequency: ins.frequency.confirmedValue ?? ins.frequency.value ?? '',
        timing: ins.timing.confirmedValue ?? ins.timing.value ?? '',
        duration: ins.duration.confirmedValue ?? ins.duration.value ?? '',
        precautions: ins.precautions.confirmedValue ?? ins.precautions.value ?? '',
        followUp: ins.followUp.confirmedValue ?? ins.followUp.value ?? '',
      };
    }
    return init;
  });

  // Never auto-confirm AI-extracted fields: start strictly from user-confirmed fields.
  const [confirmedMap, setConfirmedMap] = useState<Record<string, Set<EditableFieldKey>>>(() => {
    const init: Record<string, Set<EditableFieldKey>> = {};
    for (const ins of document.instructions) {
      init[ins.id] = new Set<EditableFieldKey>(ins.confirmedFields ?? []);
    }
    return init;
  });

  const [editedMap, setEditedMap] = useState<Record<string, Set<EditableFieldKey>>>(() => {
    const init: Record<string, Set<EditableFieldKey>> = {};
    for (const ins of document.instructions) {
      const edited = new Set<EditableFieldKey>();
      const keys: EditableFieldKey[] = [
        'medicineName',
        'strength',
        'dosage',
        'frequency',
        'timing',
        'duration',
        'precautions',
        'followUp',
      ];
      for (const k of keys) {
        const f = ins[k];
        if (f && f.confirmedValue !== undefined && f.confirmedValue !== f.value) {
          edited.add(k);
        }
      }
      init[ins.id] = edited;
    }
    return init;
  });

  const [submitting, setSubmitting] = useState(false);
  const [savingCardId, setSavingCardId] = useState<string | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [textExpanded, setTextExpanded] = useState(document.instructions.length === 0);
  const [copiedText, setCopiedText] = useState(false);

  const hasUnclear = document.instructions.some(
    (ins) => ins.timing.status === 'unclear' || ins.issues.length > 0
  );

  const totalConfirmedCount = Object.values(confirmedMap).reduce(
    (sum, set) => sum + set.size,
    0
  );

  const extractedText = document.extractedText || '';
  const metadata = document.metadata;
  const formattedSize = formatFileSize(metadata?.fileSizeBytes ?? document.fileSizeBytes ?? 0);
  const methodLabel =
    metadata?.extractionMethod === 'pdf-text'
      ? strings.metadataLabels.methodPdfText
      : metadata?.extractionMethod === 'ocr'
      ? strings.metadataLabels.methodOcr
      : strings.metadataLabels.methodDemo;

  const buildUpdates = (
    overrideConfirmed?: Record<string, Set<EditableFieldKey>>
  ): InstructionUpdateInput[] => {
    const map = overrideConfirmed ?? confirmedMap;
    return document.instructions.map((ins) => {
      const d = drafts[ins.id];
      const confirmed = Array.from(map[ins.id] ?? []).filter(
        (k) => (d[k] ?? '').trim() !== ''
      );
      return {
        id: ins.id,
        medicineName: d.medicineName || null,
        strength: d.strength || null,
        dosage: d.dosage || null,
        frequency: d.frequency || null,
        timing: d.timing || null,
        duration: d.duration || null,
        precautions: d.precautions || null,
        followUp: d.followUp || null,
        confirmedFields: confirmed,
      };
    });
  };

  const toggleFieldConfirm = (insId: string, key: EditableFieldKey) => {
    setSaveSuccessMsg(null);
    setConfirmedMap((prev) => {
      const next = new Set(prev[insId] ?? []);
      if (next.has(key)) next.delete(key);
      else if ((drafts[insId]?.[key] ?? '').trim() !== '') next.add(key);
      return { ...prev, [insId]: next };
    });
  };

  const updateFieldValue = (insId: string, key: EditableFieldKey, val: string) => {
    setSaveSuccessMsg(null);
    const ins = document.instructions.find((i) => i.id === insId);
    const originalAiVal = ins?.[key]?.value ?? '';

    setDrafts((prev) => ({
      ...prev,
      [insId]: { ...prev[insId], [key]: val },
    }));

    setEditedMap((prev) => {
      const next = new Set(prev[insId] ?? []);
      if (val !== originalAiVal) next.add(key);
      else next.delete(key);
      return { ...prev, [insId]: next };
    });

    // Editing a field invalidates prior confirmation until user re-confirms
    setConfirmedMap((prev) => {
      if (!prev[insId]?.has(key)) return prev;
      const next = new Set(prev[insId]);
      next.delete(key);
      return { ...prev, [insId]: next };
    });
  };

  const resetFieldValue = (insId: string, key: EditableFieldKey) => {
    const ins = document.instructions.find((i) => i.id === insId);
    const originalAiVal = ins?.[key]?.value ?? '';
    updateFieldValue(insId, key, originalAiVal);
  };

  const handleConfirmCard = async (insId: string) => {
    const ins = document.instructions.find((i) => i.id === insId);
    if (!ins) return;

    const keysToCheck: EditableFieldKey[] =
      ins.type === 'medicine'
        ? MEDICINE_FIELDS
        : ins.type === 'precaution'
        ? ['precautions']
        : ['followUp'];

    const nextSet = new Set(confirmedMap[insId] ?? []);
    const edited = editedMap[insId] ?? new Set<EditableFieldKey>();
    const d = drafts[insId];

    for (const key of keysToCheck) {
      const val = (d[key] ?? '').trim();
      const field = ins[key];
      if (!val) continue;
      // Do not allow unclear fields to be confirmed unless user explicitly edited/reviewed them
      if (field?.status === 'unclear' && !edited.has(key)) continue;
      nextSet.add(key);
    }

    const nextConfirmedMap = { ...confirmedMap, [insId]: nextSet };
    setConfirmedMap(nextConfirmedMap);
    setSubmitError(null);
    setSaveSuccessMsg(null);

    if (onSaveProgress) {
      setSavingCardId(insId);
      try {
        await onSaveProgress(buildUpdates(nextConfirmedMap));
        setSaveSuccessMsg(strings.reviewActions.savedSuccess);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : strings.retry);
      } finally {
        setSavingCardId(null);
      }
    }
  };

  const handleSaveProgressOnly = async () => {
    if (!onSaveProgress) return;
    setSubmitting(true);
    setSubmitError(null);
    setSaveSuccessMsg(null);
    try {
      await onSaveProgress(buildUpdates());
      setSaveSuccessMsg(strings.reviewActions.savedSuccess);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : strings.retry);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (totalConfirmedCount === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    setSaveSuccessMsg(null);
    try {
      await onSaveAndContinue(buildUpdates());
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : strings.retry);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyExtractedText = async () => {
    if (!extractedText) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{strings.reviewHeader}</h1>
        <p className="mt-1 text-base text-muted">{strings.reviewSubheader}</p>
      </div>

      {document.documentWarnings.length > 0 && (
        <div className="rounded-card border border-warning/35 bg-amber-50 p-4 text-sm text-amber-900">
          {document.documentWarnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {/* Extracted Document Text & Metadata Card */}
          <section
            aria-label={strings.extractedTextTitle}
            className="min-w-0 max-w-full rounded-card border border-stroke bg-white p-4 shadow-soft sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stroke pb-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-ink">{strings.extractedTextTitle}</h2>
                  <p className="truncate text-xs text-muted">{document.filename}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {extractedText && (
                  <button
                    type="button"
                    onClick={handleCopyExtractedText}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-stroke bg-canvas px-3.5 text-xs font-semibold text-ink hover:border-primary/40"
                  >
                    <Copy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>{copiedText ? strings.copied : strings.copyText}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTextExpanded((v) => !v)}
                  aria-expanded={textExpanded}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-stroke bg-canvas px-3.5 text-xs font-semibold text-ink hover:border-primary/40"
                >
                  {textExpanded ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{strings.hideFullText}</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{strings.showFullText}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Metadata Pills */}
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
              <span className="rounded-full border border-stroke bg-canvas px-3 py-1 font-medium">
                {strings.metadataLabels.pages}: {document.pageCount}
              </span>
              <span className="rounded-full border border-stroke bg-canvas px-3 py-1 font-medium">
                {strings.metadataLabels.method}: {methodLabel}
              </span>
              {metadata?.ocrProvider && (
                <span className="rounded-full border border-stroke bg-canvas px-3 py-1 font-medium">
                  {strings.metadataLabels.provider}: {metadata.ocrProvider}
                </span>
              )}
              {formattedSize && (
                <span className="rounded-full border border-stroke bg-canvas px-3 py-1 font-medium">
                  {formattedSize}
                </span>
              )}
              <span className="rounded-full border border-stroke bg-canvas px-3 py-1 font-medium">
                {strings.metadataLabels.characters}: {extractedText.length}
              </span>
            </div>

            <div
              className={`mt-3 min-w-0 max-w-full overflow-y-auto rounded-2xl border border-stroke bg-canvas p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere] ${
                textExpanded ? 'max-h-[32rem]' : 'max-h-36'
              }`}
            >
              {extractedText ? (
                extractedText
              ) : (
                <span className="text-muted">{strings.extractedTextEmpty}</span>
              )}
            </div>

            {document.doctorDetails &&
              (document.doctorDetails.doctorName ||
                document.doctorDetails.clinicName ||
                document.doctorDetails.date ||
                document.doctorDetails.diagnosis) && (
                <div className="mt-3 flex flex-wrap gap-2 rounded-2xl border border-stroke bg-canvas p-3 text-xs text-ink">
                  {document.doctorDetails.doctorName && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-sm">
                      Doctor: {document.doctorDetails.doctorName}
                    </span>
                  )}
                  {document.doctorDetails.clinicName && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-sm">
                      Clinic: {document.doctorDetails.clinicName}
                    </span>
                  )}
                  {document.doctorDetails.date && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-sm">
                      Date: {document.doctorDetails.date}
                    </span>
                  )}
                  {document.doctorDetails.diagnosis && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-sm">
                      Diagnosis: {document.doctorDetails.diagnosis}
                    </span>
                  )}
                </div>
              )}

            {document.sourceImages && document.sourceImages.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Original Prescription Image
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {document.sourceImages.map((img) => (
                    <div
                      key={img.pageNumber}
                      className="overflow-hidden rounded-2xl border border-stroke bg-canvas p-2"
                    >
                      <img
                        src={img.dataUrl}
                        alt={`Original prescription page ${img.pageNumber}`}
                        className="max-h-72 w-full rounded-xl object-contain bg-white"
                      />
                      <p className="mt-1 text-center text-[11px] font-medium text-muted">
                        {strings.pageLabel} {img.pageNumber}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {document.instructions.length > 0 ? (
            document.instructions.map((ins) => (
              <MedicineInstructionCard
                key={ins.id}
                instruction={ins}
                draftValues={drafts[ins.id]}
                confirmedFields={confirmedMap[ins.id] ?? new Set()}
                editedFields={editedMap[ins.id] ?? new Set()}
                savingCard={savingCardId === ins.id}
                strings={strings}
                onChangeValue={(key, val) => updateFieldValue(ins.id, key, val)}
                onResetField={(key) => resetFieldValue(ins.id, key)}
                onToggleConfirm={(key) => toggleFieldConfirm(ins.id, key)}
                onConfirmCard={() => handleConfirmCard(ins.id)}
              />
            ))
          ) : (
            <div className="rounded-card border border-stroke bg-white p-5 text-sm leading-relaxed text-muted shadow-soft">
              {strings.noStructuredInstructionsNotice}
            </div>
          )}
        </div>

        {/* Right-side Robot Assistant Panel */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-card border border-stroke bg-white p-5 text-center shadow-soft sm:p-6 lg:sticky lg:top-24">
            <ChitthiRobot
              state={isSpeaking ? 'speaking' : hasUnclear ? 'warning' : 'idle'}
              size="md"
              audioLevel={audioLevel}
              audioBands={audioBands}
              statusLabel={
                strings.robotStatusLabels[
                  isSpeaking ? 'speaking' : hasUnclear ? 'warning' : 'idle'
                ]
              }
              onClick={
                onSpeak
                  ? () => {
                      if (isSpeaking) {
                        onStopSpeaking?.();
                      } else {
                        onSpeak(
                          `${strings.reviewRobotMessage} ${
                            hasUnclear
                              ? strings.reviewRobotSubmessageUnclear
                              : strings.reviewRobotSubmessageConfirmed
                          }`
                        );
                      }
                    }
                  : undefined
              }
            />
            <div className="mt-1">
              <VoiceVisualizer
                active={isSpeaking}
                mode="speaking"
                audioLevel={audioLevel}
                audioBands={audioBands}
              />
            </div>
            <div className="mt-3">
              <RobotSpeechBubble
                variant={hasUnclear ? 'warning' : 'default'}
                message={strings.reviewRobotMessage}
                submessage={
                  hasUnclear
                    ? strings.reviewRobotSubmessageUnclear
                    : strings.reviewRobotSubmessageConfirmed
                }
                listenLabel={isSpeaking ? strings.pause : strings.listen}
                onListen={
                  onSpeak
                    ? () => {
                        if (isSpeaking) {
                          onStopSpeaking?.();
                        } else {
                          onSpeak(
                            `${strings.reviewRobotMessage} ${
                              hasUnclear
                                ? strings.reviewRobotSubmessageUnclear
                                : strings.reviewRobotSubmessageConfirmed
                            }`
                          );
                        }
                      }
                    : undefined
                }
              />
            </div>

            <div className="mt-4 rounded-xl border border-stroke bg-canvas px-3 py-2 text-xs font-semibold text-ink">
              {strings.reviewActions.confirmedCountLabel}: {totalConfirmedCount}
            </div>

            {saveSuccessMsg && (
              <div
                role="status"
                className="mt-3 flex items-center gap-2 rounded-xl border border-success/30 bg-emerald-50 p-3 text-left text-xs font-semibold text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-danger/30 bg-red-50 p-3 text-left text-xs font-medium text-danger"
              >
                {submitError}
              </div>
            )}

            {totalConfirmedCount === 0 && document.instructions.length > 0 && (
              <p className="mt-3 text-xs text-muted">
                {strings.reviewActions.confirmAtLeastOneHint}
              </p>
            )}

            <div className="mt-4 space-y-2.5">
              {onSaveProgress && document.instructions.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveProgressOnly}
                  disabled={submitting || savingCardId !== null}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-stroke bg-canvas px-5 text-sm font-semibold text-ink hover:border-primary/40 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4 text-primary" aria-hidden="true" />
                  )}
                  <span>
                    {submitting ? strings.reviewActions.saving : strings.reviewActions.saveProgress}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={submitting || savingCardId !== null || totalConfirmedCount === 0}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-white shadow-glow hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {submitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-5 w-5" aria-hidden="true" />
                )}
                <span>
                  {submitting ? strings.reviewActions.saving : strings.confirmAllAndContinue}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
