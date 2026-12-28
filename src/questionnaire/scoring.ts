import { QuestionnaireType } from 'src/types/enums';
import { INSTRUMENTS, MDQ_Q1_ITEMS, optionsFor } from './instruments';

/**
 * Deterministic scoring of standardized screening instruments — fixed
 * published formulas, no AI and no learned parameters. Output is a screening
 * result, never a diagnosis.
 */
export interface ScoringResult {
  score: number;
  severityLabel: string;
  subscores?: Record<string, unknown>;
  /** True when an item that signals possible risk of self-harm was endorsed. */
  crisisFlag: boolean;
}

/** Returns an error message if the answers don't fit the instrument, else null. */
export function validateAnswers(
  type: QuestionnaireType,
  answers: number[],
): string | null {
  const def = INSTRUMENTS[type];
  if (answers.length !== def.items.length) {
    return `${def.name} requires exactly ${def.items.length} answers`;
  }
  for (let i = 0; i < answers.length; i++) {
    const allowed = optionsFor(def, i).map((o) => o.value);
    if (!Number.isInteger(answers[i]) || !allowed.includes(answers[i])) {
      return `${def.name} answer ${i + 1} must be one of ${allowed.join(', ')}`;
    }
  }
  return null;
}

const sum = (answers: number[], oneBasedItems: number[]) =>
  oneBasedItems.reduce((total, n) => total + answers[n - 1], 0);

/** Label of the first band whose upper bound covers the score, else `top`. */
function band(score: number, bands: [number, string][], top: string): string {
  for (const [upper, label] of bands) if (score <= upper) return label;
  return top;
}

// PHQ-9 — Kroenke et al. (2001): total 0–27.
function scorePhq9(answers: number[]): ScoringResult {
  const score = answers.reduce((a, b) => a + b, 0);
  const severityLabel = band(
    score,
    [
      [4, 'Minimal'],
      [9, 'Mild'],
      [14, 'Moderate'],
      [19, 'Moderately severe'],
    ],
    'Severe',
  );
  // Item 9 (thoughts of being better off dead / self-harm): any non-zero
  // answer is treated as a crisis signal regardless of the total score.
  return { score, severityLabel, crisisFlag: answers[8] > 0 };
}

// GAD-7 — Spitzer et al. (2006): total 0–21.
function scoreGad7(answers: number[]): ScoringResult {
  const score = answers.reduce((a, b) => a + b, 0);
  const severityLabel = band(
    score,
    [
      [4, 'Minimal'],
      [9, 'Mild'],
      [14, 'Moderate'],
    ],
    'Severe',
  );
  return { score, severityLabel, crisisFlag: false };
}

// OCI-R — Foa et al. (2002): 18 items scored 0–4, total 0–72; a total of 21
// or more is the published clinical cutoff. Six 3-item subscales. The severity
// label follows the published benchmarks of Abramovitch et al. (2020): 0-15 mild,
// 16-27 moderate, 28-72 severe. (The label changed on 2026-12-17; the score did
// not, so the scoring version stays the same and old results stay comparable.)
const OCIR_SUBSCALES: Record<string, number[]> = {
  washing: [5, 11, 17],
  obsessing: [6, 12, 18],
  hoarding: [1, 7, 13],
  ordering: [3, 9, 15],
  checking: [2, 8, 14],
  neutralizing: [4, 10, 16],
};
export const OCIR_CUTOFF = 21;

export const ocirSeverity = (score: number) =>
  band(
    score,
    [
      [15, 'Mild'],
      [27, 'Moderate'],
    ],
    'Severe',
  ) as 'Mild' | 'Moderate' | 'Severe';

function scoreOcir(answers: number[]): ScoringResult {
  const score = answers.reduce((a, b) => a + b, 0);
  const subscores = Object.fromEntries(
    Object.entries(OCIR_SUBSCALES).map(([name, items]) => [
      name,
      sum(answers, items),
    ]),
  );
  return {
    score,
    severityLabel: ocirSeverity(score),
    subscores,
    crisisFlag: false,
  };
}

// DASS-21 — Lovibond & Lovibond (1995): each 7-item subscale is summed and
// multiplied by 2 (to be comparable with the full DASS-42). Severity bands
// differ per subscale.
const DASS_SUBSCALES: Record<
  string,
  { items: number[]; bands: [number, string][] }
> = {
  depression: {
    items: [3, 5, 10, 13, 16, 17, 21],
    bands: [
      [9, 'Normal'],
      [13, 'Mild'],
      [20, 'Moderate'],
      [27, 'Severe'],
    ],
  },
  anxiety: {
    items: [2, 4, 7, 9, 15, 19, 20],
    bands: [
      [7, 'Normal'],
      [9, 'Mild'],
      [14, 'Moderate'],
      [19, 'Severe'],
    ],
  },
  stress: {
    items: [1, 6, 8, 11, 12, 14, 18],
    bands: [
      [14, 'Normal'],
      [18, 'Mild'],
      [25, 'Moderate'],
      [33, 'Severe'],
    ],
  },
};
const DASS_ORDER = ['Normal', 'Mild', 'Moderate', 'Severe', 'Extremely severe'];

function scoreDass21(answers: number[]): ScoringResult {
  const subscores: Record<string, { score: number; severity: string }> = {};
  let worst = 0;
  let score = 0;
  for (const [name, { items, bands }] of Object.entries(DASS_SUBSCALES)) {
    const subscale = sum(answers, items) * 2;
    const severity = band(subscale, bands, 'Extremely severe');
    subscores[name] = { score: subscale, severity };
    score += subscale;
    worst = Math.max(worst, DASS_ORDER.indexOf(severity));
  }
  // Overall label is the most severe subscale band; `score` is the sum of the
  // three ×2 subscale scores (0–126). Per-subscale detail is in `subscores`.
  return {
    score,
    severityLabel: DASS_ORDER[worst],
    subscores,
    crisisFlag: false,
  };
}

// MDQ — Hirschfeld et al. (2000). Scoring as printed on the form ("How to
// Score"): further medical assessment for bipolar disorder is warranted if the
// person answers Yes to 7 or more of the 13 events in question 1, AND Yes to
// question 2 (several at the same time), AND "Moderate problem" or "Serious
// problem" to question 3. Questions 4 and 5 are recorded but not scored.
// `score` is the number of question-1 events answered Yes (0-13).
// A positive screen is NOT a diagnosis; NICE CG185 advises against using
// questionnaires alone to identify bipolar disorder, so the label only ever
// says that a professional assessment is suggested.
export const MDQ_POSITIVE_EVENTS = 7;
const MDQ_PROBLEM = ['No problem', 'Minor problem', 'Moderate problem', 'Serious problem'];

function scoreMdq(answers: number[]): ScoringResult {
  const score = answers.slice(0, MDQ_Q1_ITEMS).reduce((a, b) => a + b, 0);
  const sameTime = answers[13] === 1;
  const problem = answers[14];
  const screenPositive = score >= MDQ_POSITIVE_EVENTS && sameTime && problem >= 2;
  return {
    score,
    severityLabel: screenPositive
      ? 'Further professional assessment suggested'
      : 'Screening criteria not met',
    subscores: {
      eventsYes: score,
      severalAtSameTime: sameTime,
      problemLevel: MDQ_PROBLEM[problem],
      familyHistory: answers[15] === 1,
      previouslyToldByProfessional: answers[16] === 1,
      screenPositive,
    },
    crisisFlag: false,
  };
}

// PQ-16 — Ising et al. (2012). Score = number of items answered "true" (0-16);
// 6 or more is the published screening cut-off for referral to a specialist
// assessment. Distress (0-3 per true item, 0-48) is reported alongside.
export const PQ16_CUTOFF = 6;

function scorePq16(answers: number[]): ScoringResult {
  const trueItems = answers.filter((a) => a > 0).length;
  const distress = answers.reduce((t, a) => t + (a > 0 ? a - 1 : 0), 0);
  const screenPositive = trueItems >= PQ16_CUTOFF;
  return {
    score: trueItems,
    severityLabel: screenPositive ? 'Further professional assessment suggested' : 'Below screening cut-off',
    subscores: { trueItems, distress, screenPositive },
    crisisFlag: false,
  };
}

// HCL-32 — Angst et al. (2005). Score = number of "yes" answers (0-32);
// 14 or more is the cut-off reported in the original validation.
export const HCL32_CUTOFF = 14;

function scoreHcl32(answers: number[]): ScoringResult {
  const score = answers.reduce((a, b) => a + b, 0);
  const screenPositive = score >= HCL32_CUTOFF;
  return {
    score,
    severityLabel: screenPositive ? 'Further professional assessment suggested' : 'Below screening cut-off',
    subscores: { screenPositive },
    crisisFlag: false,
  };
}

const SCORERS: Record<QuestionnaireType, (a: number[]) => ScoringResult> = {
  PHQ9: scorePhq9,
  GAD7: scoreGad7,
  OCIR: scoreOcir,
  DASS21: scoreDass21,
  MDQ: scoreMdq,
  PQ16: scorePq16,
  HCL32: scoreHcl32,
};

/** Caller must have run validateAnswers first. */
export function scoreQuestionnaire(
  type: QuestionnaireType,
  answers: number[],
): ScoringResult {
  return SCORERS[type](answers);
}
