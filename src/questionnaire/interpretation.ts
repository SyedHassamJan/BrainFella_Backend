import { QuestionnaireType } from 'src/types/enums';
import { HCL32_CUTOFF, MDQ_POSITIVE_EVENTS, OCIR_CUTOFF, ocirSeverity } from './scoring';

/**
 * What a score means, in one place, so the app, the pathway summary and the
 * therapist website always say the same thing. Computed from the stored score on
 * every read, so results saved before this existed are explained too.
 *
 * Only PUBLISHED ratings are used:
 *  - OCI-R: severity bands of Abramovitch et al. (2020), J Obsessive Compuls
 *    Relat Disord 27:100557, and the cut-off of 21 of Foa et al. (2002).
 *  - MDQ: no severity bands exist. The form's own question 3 (how much of a
 *    problem) is shown as the rating, next to the published screening rule.
 *  - HCL-32: no severity bands exist, only the cut-off of 14 (Angst et al. 2005).
 */
export interface Interpretation {
  score: number;
  maxScore: number;
  /** What the number counts, e.g. "of 72 points". */
  unit: string;
  /** The headline rating, e.g. "Moderate". */
  rating: string;
  /** What kind of rating it is. NONE: the instrument publishes no severity levels. */
  ratingKind: 'SEVERITY' | 'IMPACT' | 'NONE';
  /** 0 = lowest. For colour only; null when there is no scale of severity. */
  ratingLevel: 0 | 1 | 2 | 3 | null;
  bands: { label: string; from: number; to: number }[];
  cutoff: number;
  /** Whether the instrument's published screening rule is met. */
  screenPositive: boolean;
  screenText: string;
  parts: { label: string; score: number; max: number }[];
  facts: { label: string; value: string }[];
  meaning: string;
  source: string;
}

const OCIR_BANDS = [
  { label: 'Mild', from: 0, to: 15 },
  { label: 'Moderate', from: 16, to: 27 },
  { label: 'Severe', from: 28, to: 72 },
];
const OCIR_PARTS: [string, string][] = [
  ['checking', 'Checking'],
  ['washing', 'Washing'],
  ['ordering', 'Ordering'],
  ['obsessing', 'Obsessing'],
  ['hoarding', 'Hoarding'],
  ['neutralizing', 'Neutralizing (counting, numbers)'],
];
const PROBLEM = ['No problem', 'Minor problem', 'Moderate problem', 'Serious problem'];
const SEE_PROFESSIONAL = 'Talking to a qualified mental health professional is recommended.';

export function interpret(type: QuestionnaireType, score: number, subscores: unknown): Interpretation | null {
  const sub = (subscores && typeof subscores === 'object' ? subscores : {}) as Record<string, unknown>;

  if (type === 'OCIR') {
    const rating = ocirSeverity(score);
    const positive = score >= OCIR_CUTOFF;
    return {
      score,
      maxScore: 72,
      unit: 'of 72 points',
      rating,
      ratingKind: 'SEVERITY',
      ratingLevel: OCIR_BANDS.findIndex((b) => b.label === rating) as 0 | 1 | 2,
      bands: OCIR_BANDS,
      cutoff: OCIR_CUTOFF,
      screenPositive: positive,
      screenText: positive ? `At or above the screening cut-off of ${OCIR_CUTOFF}` : `Below the screening cut-off of ${OCIR_CUTOFF}`,
      parts: OCIR_PARTS.filter(([k]) => typeof sub[k] === 'number').map(([k, label]) => ({ label, score: sub[k] as number, max: 12 })),
      facts: [],
      meaning: positive
        ? `Your score is in the ${rating.toLowerCase()} range and reaches the level where an OCD assessment is usually advised. ${SEE_PROFESSIONAL}`
        : score >= 16
          ? `Your score is in the moderate range but below the cut-off of ${OCIR_CUTOFF}. If these thoughts or habits bother you, a professional can help you look into them.`
          : `Your score is in the lowest range and below the cut-off of ${OCIR_CUTOFF}. If you are still worried, you can talk to a professional at any time.`,
      source: 'Severity ranges: Abramovitch et al. (2020). Cut-off: Foa et al. (2002).',
    };
  }

  if (type === 'MDQ') {
    const positive = sub.screenPositive === true;
    const problem = PROBLEM.indexOf(String(sub.problemLevel));
    return {
      score,
      maxScore: 13,
      unit: 'of 13 experiences',
      rating: problem >= 0 ? PROBLEM[problem] : 'Not rated',
      ratingKind: 'IMPACT',
      ratingLevel: problem >= 0 ? (problem as 0 | 1 | 2 | 3) : null,
      bands: [],
      cutoff: MDQ_POSITIVE_EVENTS,
      screenPositive: positive,
      screenText: positive ? 'Positive screen' : 'Negative screen',
      parts: [],
      facts: [
        { label: `${MDQ_POSITIVE_EVENTS} or more experiences`, value: score >= MDQ_POSITIVE_EVENTS ? 'Yes' : 'No' },
        { label: 'Several at the same time', value: sub.severalAtSameTime === true ? 'Yes' : 'No' },
        { label: 'Moderate or serious problem', value: problem >= 2 ? 'Yes' : 'No' },
      ],
      meaning: positive
        ? `All three parts of the screening rule are met, so a bipolar assessment is advised. ${SEE_PROFESSIONAL}`
        : 'A positive screen needs all three parts of the screening rule. Yours did not meet all of them. If big changes in mood or energy worry you, a professional can still help.',
      source: 'Screening rule: Hirschfeld et al. (2000). The MDQ has no severity score; the rating is your own answer about how much of a problem this caused.',
    };
  }

  if (type === 'HCL32') {
    const positive = score >= HCL32_CUTOFF;
    return {
      score,
      maxScore: 32,
      unit: 'of 32 statements',
      rating: positive ? 'Above cut-off' : 'Below cut-off',
      ratingKind: 'NONE',
      ratingLevel: null,
      bands: [
        { label: 'Below cut-off', from: 0, to: HCL32_CUTOFF - 1 },
        { label: 'At or above cut-off', from: HCL32_CUTOFF, to: 32 },
      ],
      cutoff: HCL32_CUTOFF,
      screenPositive: positive,
      screenText: positive ? `At or above the screening cut-off of ${HCL32_CUTOFF}` : `Below the screening cut-off of ${HCL32_CUTOFF}`,
      parts: [],
      facts: [],
      meaning: positive
        ? `You recognized many signs of past "high" periods. A bipolar assessment may help explain them. ${SEE_PROFESSIONAL}`
        : 'You recognized fewer signs of past "high" periods than the screening cut-off. If mood changes worry you, a professional can still help.',
      source: 'Cut-off: Angst et al. (2005). The HCL-32 has no published severity levels.',
    };
  }

  return null; // retired instruments (see common/scope.ts)
}
