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

type TeachBackField = 'timing' | 'dosage' | 'frequency' | 'duration' | 'precautions';

const DISTRACTOR_POOLS: Record<SupportedLanguage, Record<TeachBackField, string[]>> = {
  'en-IN': {
    timing: ['Before breakfast', 'After food', 'At bedtime', 'Only when needed'],
    dosage: ['1 tablet', '2 tablets', 'Half tablet', '5 ml'],
    frequency: ['Once daily', 'Twice daily', 'Three times daily', 'Every 12 hours'],
    duration: ['3 days', '5 days', '7 days', '14 days'],
    precautions: ['Drink plenty of water', 'Avoid driving if drowsy', 'Complete the full course'],
  },
  'ta-IN': {
    timing: ['காலை உணவுக்கு முன்', 'உணவுக்குப் பிறகு', 'இரவு தூங்கும் முன்', 'தேவைப்படும்போது மட்டும்'],
    dosage: ['1 மாத்திரை', '2 மாத்திரைகள்', 'அரை மாத்திரை', '5 மிலி'],
    frequency: ['நாளொன்றுக்கு 1 முறை', 'நாளொன்றுக்கு 2 முறை', 'நாளொன்றுக்கு 3 முறை'],
    duration: ['3 நாட்கள்', '5 நாட்கள்', '7 நாட்கள்', '14 நாட்கள்'],
    precautions: ['நிறைய தண்ணீர் குடிக்கவும்', 'முழு மருந்தையும் தவறாமல் எடுத்துக்கொள்ளவும்'],
  },
  'hi-IN': {
    timing: ['सुबह खाली पेट', 'खाने के बाद', 'रात को सोते समय', 'केवल आवश्यकता होने पर'],
    dosage: ['1 गोली', '2 गोलियाँ', 'आधी गोली', '5 मिली'],
    frequency: ['दिन में एक बार', 'दिन में दो बार', 'दिन में तीन बार'],
    duration: ['3 दिन', '5 दिन', '7 दिन', '14 दिन'],
    precautions: ['खूब पानी पिएं', 'पूरा कोर्स समय पर पूरा करें'],
  },
};

function buildMultipleChoiceOptions(
  expectedValue: string,
  field: TeachBackField,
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
    field: TeachBackField;
    expectedValue: string;
  }> = [];

  for (const fact of confirmed) {
    if (fact.type === 'medicine') {
      const medName = fact.fields.medicineName || 'this medicine';
      if (fact.fields.timing) {
        candidates.push({ instructionId: fact.instructionId, medName, field: 'timing', expectedValue: fact.fields.timing });
      }
      if (fact.fields.dosage) {
        candidates.push({ instructionId: fact.instructionId, medName, field: 'dosage', expectedValue: fact.fields.dosage });
      }
      if (fact.fields.frequency) {
        candidates.push({ instructionId: fact.instructionId, medName, field: 'frequency', expectedValue: fact.fields.frequency });
      }
      if (fact.fields.duration) {
        candidates.push({ instructionId: fact.instructionId, medName, field: 'duration', expectedValue: fact.fields.duration });
      }
      if (fact.fields.precautions) {
        candidates.push({ instructionId: fact.instructionId, medName, field: 'precautions', expectedValue: fact.fields.precautions });
      }
    } else if (fact.fields.precautions) {
      candidates.push({
        instructionId: fact.instructionId,
        medName: language === 'ta-IN' ? 'உங்கள் சிகிச்சை' : language === 'hi-IN' ? 'आपके उपचार' : 'your care',
        field: 'precautions',
        expectedValue: fact.fields.precautions,
      });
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

  const questionTemplates: Record<SupportedLanguage, Record<TeachBackField, string>> = {
    'en-IN': {
      timing: `Just to double-check together: when does your document say to take ${medName}?`,
      dosage: `Just to double-check together: how much ${medName} does your document say to take each time?`,
      frequency: `Just to double-check together: how many times should you take ${medName}?`,
      duration: `Just to double-check together: for how many days should you take ${medName}?`,
      precautions: `Just to double-check together: what special precaution is written for ${medName}?`,
    },
    'ta-IN': {
      timing: `உறுதிப்படுத்திக் கொள்ள: ${medName} மருந்தை எப்போது எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      dosage: `உறுதிப்படுத்திக் கொள்ள: ${medName} ஒரு முறைக்கு எவ்வளவு எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      frequency: `உறுதிப்படுத்திக் கொள்ள: ${medName} ஒரு நாளைக்கு எத்தனை முறை எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      duration: `உறுதிப்படுத்திக் கொள்ள: ${medName} எத்தனை நாட்களுக்கு எடுக்க வேண்டும் என ஆவணத்தில் உள்ளது?`,
      precautions: `உறுதிப்படுத்திக் கொள்ள: ${medName} குறித்து ஆவணத்தில் என்ன முக்கிய எச்சரிக்கை உள்ளது?`,
    },
    'hi-IN': {
      timing: `आइए साथ में जांच लें: आपके दस्तावेज़ के अनुसार ${medName} कब लेनी है?`,
      dosage: `आइए साथ में जांच लें: दस्तावेज़ के अनुसार एक बार में ${medName} की कितनी मात्रा लेनी है?`,
      frequency: `आइए साथ में जांच लें: दस्तावेज़ के अनुसार ${medName} दिन में कितनी बार लेनी है?`,
      duration: `आइए साथ में जांच लें: दस्तावेज़ के अनुसार ${medName} कितने दिनों तक लेनी है?`,
      precautions: `आइए साथ में जांच लें: ${medName} के बारे में दस्तावेज़ में क्या सावधानी लिखी है?`,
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

export async function verifyTeachBackAnswerAsync(params: {
  questionId: string;
  transcript: string;
  language: SupportedLanguage;
  demoMode: boolean;
}): Promise<TeachBackVerifyResponse | null> {
  const syncResult = verifyTeachBackAnswer(params);
  if (!syncResult || syncResult.result !== 'try_again') {
    return syncResult;
  }

  const stored = documentStore.getTeachBackQuestion(params.questionId);
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  if (!stored || !geminiApiKey) {
    return syncResult;
  }

  const langName =
    params.language === 'ta-IN' ? 'Tamil' : params.language === 'hi-IN' ? 'Hindi' : 'English';
  const model =
    process.env.GEMINI_EXPLANATION_MODEL?.trim() ||
    process.env.GEMINI_OCR_MODEL?.trim() ||
    'gemini-3.5-flash-lite';

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${geminiApiKey}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text:
                  `You evaluate a patient's teach-back answer strictly against the confirmed prescription value. ` +
                  `Never mark an incorrect dosage, timing, frequency, duration, or precaution as "correct". ` +
                  `Use status "correct" if fully accurate, "partially_correct" if part of the answer is right but a key detail is missing/imprecise, or "incorrect" if wrong. ` +
                  `Understand Tamil, Hindi, English, Tanglish, and Hinglish. ` +
                  `Write gentle, clear feedback in natural ${langName} explaining the confirmed instruction simply. ` +
                  `Return strict JSON: {"status": "correct" | "partially_correct" | "incorrect", "feedback": "string"}.`,
              },
            ],
          },
          contents: [
            {
              parts: [
                {
                  text: `Question: ${stored.questionText}\nConfirmed Expected Value: "${stored.expectedValue}"\nPatient Answer: "${params.transcript}"`,
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (response.ok) {
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) {
        const parsed = JSON.parse(raw) as {
          status?: 'correct' | 'partially_correct' | 'incorrect';
          correct?: boolean;
          feedback?: string;
        };
        if (parsed.status === 'correct' || parsed.correct === true) {
          const completedCount = documentStore.markTeachBackCompleted(
            stored.documentId,
            `${stored.instructionId}:${stored.field}`
          );
          return {
            result: 'correct',
            feedback: parsed.feedback || syncResult.feedback,
            completedCount,
            demoMode: false,
          };
        }
        if (parsed.status === 'partially_correct') {
          return {
            result: 'partially_correct',
            feedback: parsed.feedback || syncResult.feedback,
            demoMode: false,
          };
        }
        if (parsed.feedback) {
          return {
            result: 'try_again',
            feedback: parsed.feedback,
            demoMode: false,
          };
        }
      }
    }
  } catch {
    // Fall back safely to deterministic feedback
  }

  return syncResult;
}
