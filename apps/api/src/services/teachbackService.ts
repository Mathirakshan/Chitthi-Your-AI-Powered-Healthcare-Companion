import crypto from 'node:crypto';
import type {
  EditableFieldKey,
  MedicalInstruction,
  SupportedLanguage,
  TeachBackQuestionResponse,
  TeachBackVerifyResponse,
} from '@chitthi/shared';
import { documentStore } from '../storage/documentStore.js';
import { getConfirmedFacts } from './qaService.js';

const DISTRACTOR_POOLS: Record<SupportedLanguage, Record<'timing' | 'dosage' | 'duration', string[]>> = {
  'en-IN': {
    timing: ['Before breakfast', 'After food', 'At bedtime', 'Only when needed'],
    dosage: ['1 tablet', '2 tablets', 'Half tablet', '5 ml'],
    duration: ['3 days', '5 days', '7 days', '14 days'],
  },
  'ta-IN': {
    timing: ['காலை உணவுக்கு முன்', 'உணவுக்குப் பிறகு', 'இரவு தூங்கும் முன்', 'தேவைப்படும்போது மட்டும்'],
    dosage: ['1 மாத்திரை', '2 மாத்திரைகள்', 'அரை மாத்திரை', '5 மிலி'],
    duration: ['3 நாட்கள்', '5 நாட்கள்', '7 நாட்கள்', '14 நாட்கள்'],
  },
  'hi-IN': {
    timing: ['सुबह खाली पेट', 'खाने के बाद', 'रात को सोते समय', 'केवल आवश्यकता होने पर'],
    dosage: ['1 गोली', '2 गोलियाँ', 'आधी गोली', '5 मिली'],
    duration: ['3 दिन', '5 दिन', '7 दिन', '14 दिन'],
  },
};

function buildMultipleChoiceOptions(
  expectedValue: string,
  field: 'timing' | 'dosage' | 'duration',
  language: SupportedLanguage
): string[] {
  const pool = DISTRACTOR_POOLS[language][field];
  const normalizedExpected = expectedValue.trim().toLowerCase();
  const distractors = pool.filter((opt) => opt.toLowerCase() !== normalizedExpected).slice(0, 2);
  return [expectedValue, ...distractors];
}

export function createTeachBackQuestion(params: {
  documentId: string;
  instructions: MedicalInstruction[];
  language: SupportedLanguage;
  demoMode: boolean;
}): TeachBackQuestionResponse | null {
  const { documentId, instructions, language, demoMode } = params;
  const confirmed = getConfirmedFacts(instructions);

  const candidates: Array<{
    instructionId: string;
    medName: string;
    field: 'timing' | 'dosage' | 'duration';
    expectedValue: string;
  }> = [];

  for (const fact of confirmed) {
    if (fact.type !== 'medicine') continue;
    const medName = fact.fields.medicineName || 'this medicine';
    if (fact.fields.timing) {
      candidates.push({ instructionId: fact.instructionId, medName, field: 'timing', expectedValue: fact.fields.timing });
    }
    if (fact.fields.dosage) {
      candidates.push({ instructionId: fact.instructionId, medName, field: 'dosage', expectedValue: fact.fields.dosage });
    }
    if (fact.fields.duration) {
      candidates.push({ instructionId: fact.instructionId, medName, field: 'duration', expectedValue: fact.fields.duration });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  const completedKeys = documentStore.getCompletedTeachBacks(documentId);
  const chosen =
    candidates.find((c) => !completedKeys.has(`${c.instructionId}:${c.field}`)) ??
    candidates[completedKeys.size % candidates.length];

  const { instructionId, medName, field, expectedValue } = chosen;
  const questionId = `tbq_${crypto.randomBytes(6).toString('hex')}`;

  const questionTemplates: Record<SupportedLanguage, Record<string, string>> = {
    'en-IN': {
      timing: `Just to double-check together: when does your document say to take ${medName}?`,
      dosage: `Just to double-check together: how much ${medName} does your document say to take each time?`,
      duration: `Just to double-check together: for how many days should you take ${medName}?`,
    },
    'ta-IN': {
      timing: `உறுதிப்படுத்திக் கொள்ள: ${medName} மருந்தை எப்போது எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      dosage: `உறுதிப்படுத்திக் கொள்ள: ${medName} ஒரு முறைக்கு எவ்வளவு எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      duration: `உறுதிப்படுத்திக் கொள்ள: ${medName} எத்தனை நாட்களுக்கு எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
    },
    'hi-IN': {
      timing: `आइए साथ में जांच लें: आपके दस्तावेज़ के अनुसार ${medName} कब लेनी है?`,
      dosage: `आइए साथ में जांच लें: दस्तावेज़ के अनुसार एक बार में ${medName} की कितनी मात्रा लेनी है?`,
      duration: `आइए साथ में जांच लें: दस्तावेज़ के अनुसार ${medName} कितने दिनों तक लेनी है?`,
    },
  };

  const questionText = questionTemplates[language][field];
  const options = buildMultipleChoiceOptions(expectedValue, field, language);

  // Expected value stays strictly server-side
  documentStore.saveTeachBackQuestion({
    questionId,
    documentId,
    instructionId,
    field,
    questionText,
    expectedValue,
    language,
    createdAt: Date.now(),
  });

  return {
    questionId,
    instructionId,
    field,
    questionText,
    options,
    completedCount: completedKeys.size,
    totalCount: candidates.length,
    demoMode,
  };
}

function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SYNONYM_GROUPS: string[][] = [
  [
    'after food',
    'after meal',
    'after eating',
    'உணவுக்குப் பிறகு',
    'சாப்பிட்ட பிறகு',
    'unavukku piragu',
    'saapitta piragu',
    'saapadu piragu',
    'खाने के बाद',
    'भोजन के बाद',
    'khane ke baad',
    'bhojan ke baad',
  ],
  [
    'before food',
    'empty stomach',
    'உணவுக்கு முன்',
    'சாப்பிடும் முன்',
    'unavukku mun',
    'saapdum mun',
    'खाने से पहले',
    'khane se pehle',
  ],
  [
    '1 tablet',
    'one tablet',
    '1 pill',
    '1 மாத்திரை',
    'ஒரு மாத்திரை',
    'oru maathirai',
    '1 goli',
    'ek goli',
    '1 गोली',
    'एक गोली',
  ],
  ['5 days', 'five days', '5 நாட்கள்', 'ஐந்து நாட்கள்', '5 naal', '5 दिन', 'पाँच दिन', '5 din'],
  ['3 days', 'three days', '3 நாட்கள்', 'மூன்று நாட்கள்', '3 naal', '3 दिन', 'तीन दिन', '3 din'],
  ['twice daily', 'two times', '2 times', 'இரு முறை', '2 murai', 'दिन में दो बार', 'do baar'],
];

export function verifyTeachBackAnswer(params: {
  questionId: string;
  transcript: string;
  language: SupportedLanguage;
  demoMode: boolean;
}): TeachBackVerifyResponse | null {
  const { questionId, transcript, language, demoMode } = params;
  const stored = documentStore.getTeachBackQuestion(questionId);
  if (!stored) return null;

  const normInput = normalizeAnswer(transcript);
  const normExpected = normalizeAnswer(stored.expectedValue);

  if (!normInput || normInput.length < 2) {
    return {
      result: 'unclear',
      feedback:
        language === 'ta-IN'
          ? 'உங்கள் பதில் தெளிவாகக் கேட்கவில்லை. தயவுசெய்து மீண்டும் முயற்சிக்கவும்.'
          : language === 'hi-IN'
          ? 'आपका उत्तर स्पष्ट नहीं था। कृपया फिर से प्रयास करें।'
          : 'I could not hear that clearly. Please try again at your own pace.',
      demoMode,
    };
  }

  let isMatch = normInput.includes(normExpected) || normExpected.includes(normInput);

  if (!isMatch) {
    for (const group of SYNONYM_GROUPS) {
      const expectedInGroup = group.some((syn) => normExpected.includes(normalizeAnswer(syn)));
      const inputInGroup = group.some((syn) => normInput.includes(normalizeAnswer(syn)));
      if (expectedInGroup && inputInGroup) {
        isMatch = true;
        break;
      }
    }
  }

  if (isMatch) {
    const completedCount = documentStore.markTeachBackCompleted(
      stored.documentId,
      `${stored.instructionId}:${stored.field}`
    );
    return {
      result: 'correct',
      feedback:
        language === 'ta-IN'
          ? `சரியானது! ஆவணத்தில் "${stored.expectedValue}" என்றே குறிப்பிடப்பட்டுள்ளது.`
          : language === 'hi-IN'
          ? `बिल्कुल सही! दस्तावेज़ में "${stored.expectedValue}" ही लिखा है।`
          : `That matches your document (${stored.expectedValue}). Great job checking carefully!`,
      completedCount,
      demoMode,
    };
  }

  return {
    result: 'try_again',
    feedback:
      language === 'ta-IN'
        ? `கவலை வேண்டாம். ஆவணத்தில் "${stored.expectedValue}" எனக் குறிப்பிடப்பட்டுள்ளது. சந்தேகம் இருந்தால் உங்கள் மருத்துவரிடம் கேட்கவும்.`
        : language === 'hi-IN'
        ? `कोई बात नहीं। दस्तावेज़ में "${stored.expectedValue}" लिखा है। यदि कोई संदेह हो तो अपने डॉक्टर से पूछें।`
        : `No worries at all—let's check the document together. It says "${stored.expectedValue}". If anything feels unclear, please ask your doctor.`,
    demoMode,
  };
}
