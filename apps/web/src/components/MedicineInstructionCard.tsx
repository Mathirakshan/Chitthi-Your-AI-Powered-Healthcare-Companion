import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Pill,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type { EditableFieldKey, MedicalInstruction } from '@chitthi/shared';
import type { UIStrings } from '../i18n/translations';
import { ConfirmationBadge } from './ConfirmationBadge';

interface MedicineInstructionCardProps {
  instruction: MedicalInstruction;
  draftValues: Record<EditableFieldKey, string>;
  confirmedFields: Set<EditableFieldKey>;
  editedFields: Set<EditableFieldKey>;
  savingCard?: boolean;
  strings: UIStrings;
  onChangeValue: (key: EditableFieldKey, value: string) => void;
  onResetField: (key: EditableFieldKey) => void;
  onToggleConfirm: (key: EditableFieldKey) => void;
  onConfirmCard: () => void;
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

export function MedicineInstructionCard({
  instruction,
  draftValues,
  confirmedFields,
  editedFields,
  savingCard = false,
  strings,
  onChangeValue,
  onResetField,
  onToggleConfirm,
  onConfirmCard,
}: MedicineInstructionCardProps) {
  const [editingFields, setEditingFields] = useState<Set<EditableFieldKey>>(new Set());

  const keysToShow: EditableFieldKey[] =
    instruction.type === 'medicine'
      ? MEDICINE_FIELDS.filter((key) => {
          if (key === 'frequency') {
            return Boolean(instruction.frequency?.value || draftValues.frequency);
          }
          return true;
        })
      : instruction.type === 'precaution'
      ? ['precautions']
      : ['followUp'];

  const Icon =
    instruction.type === 'medicine'
      ? Pill
      : instruction.type === 'precaution'
      ? ShieldAlert
      : CalendarClock;

  const confirmableKeys = keysToShow.filter((key) => {
    const field = instruction[key];
    const val = (draftValues[key] ?? '').trim();
    if (!val) return false;
    if (field?.status === 'unclear' && !editedFields.has(key)) return false;
    return true;
  });

  const allConfirmableConfirmed =
    confirmableKeys.length > 0 && confirmableKeys.every((k) => confirmedFields.has(k));

  const toggleEditField = (key: EditableFieldKey) => {
    setEditingFields((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`min-w-0 max-w-full rounded-card border p-4 shadow-soft transition-colors sm:p-5 ${
        allConfirmableConfirmed
          ? 'border-success/40 bg-white'
          : 'border-stroke bg-white'
      }`}
    >
      <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-stroke pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 wrap-anywhere font-bold text-ink">
            {instruction.type === 'medicine'
              ? draftValues.medicineName || strings.fieldLabels.medicineName
              : instruction.type === 'precaution'
              ? strings.fieldLabels.precautions
              : strings.fieldLabels.followUp}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {typeof instruction.confidence === 'number' && (
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                instruction.confidence < 0.5
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {Math.round(instruction.confidence * 100)}% match
            </span>
          )}
          <ConfirmationBadge
            status={
              allConfirmableConfirmed
                ? 'confirmed'
                : instruction.issues.length > 0
                ? 'unclear'
                : 'needs_review'
            }
            strings={strings}
          />
        </div>
      </div>

      {instruction.issues.length > 0 && (
        <div className="mb-4 min-w-0 max-w-full rounded-xl border border-warning/35 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          {instruction.issues.map((issue, idx) => (
            <p key={idx} className="flex min-w-0 items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <span className="min-w-0 flex-1 wrap-anywhere">{issue}</span>
            </p>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {keysToShow.map((key) => {
          const field = instruction[key] ?? {
            value: null,
            sourceQuote: null,
            page: 1,
            status: 'needs_review' as const,
          };
          const isConfirmed = confirmedFields.has(key);
          const isEdited = editedFields.has(key);
          const isEditing = editingFields.has(key);
          const val = draftValues[key] ?? '';
          const isUnclearUnedited = field.status === 'unclear' && !isEdited;
          const isMissing = !val.trim();
          const effectiveStatus = isConfirmed
            ? 'confirmed'
            : isUnclearUnedited
            ? 'unclear'
            : 'needs_review';
          const canConfirm = Boolean(val.trim()) && !isUnclearUnedited;

          return (
            <div
              key={key}
              className={`space-y-2 rounded-2xl border p-3.5 transition-all ${
                isConfirmed
                  ? 'border-success/35 bg-emerald-50/40'
                  : isUnclearUnedited
                  ? 'border-warning/45 bg-amber-50/50'
                  : isMissing
                  ? 'border-primary/25 bg-indigo-50/30'
                  : 'border-stroke bg-canvas'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={`${instruction.id}_${key}`} className="text-sm font-semibold text-ink">
                    {strings.fieldLabels[key]}
                  </label>
                  {isEdited ? (
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                      {strings.reviewActions.editedByYouTag}
                    </span>
                  ) : field.value ? (
                    <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {strings.reviewActions.aiExtractedTag}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <ConfirmationBadge status={effectiveStatus} strings={strings} />
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                {isEditing ? (
                  <input
                    id={`${instruction.id}_${key}`}
                    type="text"
                    value={val}
                    autoFocus
                    onChange={(e) => onChangeValue(key, e.target.value)}
                    placeholder={strings.statusNotFound}
                    className="min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-primary bg-white px-3 text-base text-ink placeholder:text-muted/60 sm:w-auto"
                  />
                ) : (
                  <div
                    id={`${instruction.id}_${key}`}
                    className={`flex min-h-[44px] w-full min-w-0 flex-1 items-center rounded-xl border px-3 py-2 text-base wrap-anywhere sm:w-auto ${
                      val.trim()
                        ? 'border-stroke bg-white font-medium text-ink'
                        : 'border-dashed border-warning/50 bg-white/80 text-sm italic text-amber-800'
                    }`}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {val.trim() ||
                        (isUnclearUnedited
                          ? strings.reviewActions.unclearFieldHint
                          : strings.reviewActions.missingFieldHint)}
                    </span>
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleEditField(key)}
                    aria-label={`${isEditing ? strings.reviewActions.doneEditing : strings.reviewActions.edit} ${strings.fieldLabels[key]}`}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                      isEditing
                        ? 'border-primary bg-primary text-white'
                        : 'border-stroke bg-white text-ink hover:border-primary/50'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEditing ? strings.reviewActions.doneEditing : strings.reviewActions.edit}
                    </span>
                  </button>

                  {isEdited && field.value && (
                    <button
                      type="button"
                      onClick={() => onResetField(key)}
                      title={strings.reviewActions.resetToAi}
                      aria-label={`${strings.reviewActions.resetToAi} ${strings.fieldLabels[key]}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stroke bg-white text-muted hover:border-primary/40 hover:text-ink"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleConfirm(key)}
                    disabled={!canConfirm}
                    aria-pressed={isConfirmed}
                    aria-label={`Confirm ${strings.fieldLabels[key]}`}
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border transition-all ${
                      isConfirmed
                        ? 'border-success bg-success text-white shadow-sm'
                        : 'border-stroke bg-white text-muted hover:border-primary disabled:cursor-not-allowed disabled:opacity-40'
                    }`}
                  >
                    <Check className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {field.sourceQuote && (
                <p className="min-w-0 max-w-full wrap-anywhere text-xs text-muted">
                  <span className="font-semibold">{strings.sourceLabel}:</span> “{field.sourceQuote}”
                  {field.page ? ` (${strings.pageLabel} ${field.page})` : ''}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Individual Medicine Confirmation Action */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stroke pt-3.5">
        <span className="text-xs font-medium text-muted">
          {strings.reviewActions.confirmedCountLabel}: {confirmedFields.size}/{keysToShow.length}
        </span>

        <button
          type="button"
          onClick={onConfirmCard}
          disabled={savingCard || confirmableKeys.length === 0}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
            allConfirmableConfirmed
              ? 'border border-success/40 bg-emerald-50 text-emerald-800'
              : 'bg-primary/10 text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-45'
          }`}
        >
          {savingCard ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {allConfirmableConfirmed
              ? strings.reviewActions.medicineConfirmed
              : strings.reviewActions.confirmMedicine}
          </span>
        </button>
      </div>
    </motion.div>
  );
}
