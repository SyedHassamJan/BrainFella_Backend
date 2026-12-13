/**
 * Which CBT exercises to suggest, from what the patient has told us. Transparent
 * fixed rules (no AI, no learned weights) so a clinician can check every one:
 * each rule has an id, a plain description and the exercises it suggests, and
 * every suggestion carries the rule ids and the records that triggered it.
 *
 * Status: DRAFT. The thresholds are the instruments' published bands/cut-offs;
 * the rule → exercise mapping is a design choice awaiting clinician review
 * (Clinician_Review_Pack.md, and per patient on the therapist web dashboard).
 * Suggestions are self-help, never treatment instructions. Two things are
 * never suggested automatically: the coping-with-voices worksheet (only with
 * a clinician) and any exposure exercise (ERP plans are therapist-written).
 */

/** Latest questionnaire of one type (inside RECOMMENDATION_WINDOW_DAYS). */
export interface RecQuestionnaire {
  id: string;
  type: string;
  score: number;
  severityLabel: string;
  subscores: unknown;
  answers: unknown;
  createdAt: Date;
}

/** Latest guided-questions submission of one pathway (inside the window). */
export interface RecPathway {
  id: string;
  pathway: 'OCD' | 'BIPOLAR' | 'PSYCHOSIS';
  answers: { questionId: string; choice?: string | null }[];
  nextStep: string;
  createdAt: Date;
}

export interface RecInputs {
  questionnaires: RecQuestionnaire[];
  pathways: RecPathway[];
  /** Mood check-ins with under 5 h sleep in the last 14 days. */
  shortSleepNights: number;
}

export interface Evidence {
  kind: 'QUESTIONNAIRE' | 'PATHWAY' | 'MOOD';
  id: string | null;
  label: string;
}

export interface Rule {
  id: string;
  /** Plain-language condition, for clinicians. */
  when: string;
  /** Exercise slugs, most relevant first. */
  suggests: string[];
  /** Returns the evidence and the sentence the patient sees, or null if the rule does not fire. */
  test(i: RecInputs): { evidence: Evidence; reason: string } | null;
}

export interface Suggestion {
  slug: string;
  ruleIds: string[];
  reasons: string[];
  basedOn: Evidence[];
}

export const RECOMMENDATION_WINDOW_DAYS = 30;
export const MAX_SUGGESTIONS = 6;
const SHORT_SLEEP_NIGHTS = 3;

const NAMES: Record<string, string> = {
  PHQ9: 'PHQ-9', GAD7: 'GAD-7', DASS21: 'DASS-21', OCIR: 'OCI-R', MDQ: 'MDQ', PQ16: 'PQ-16', HCL32: 'HCL-32',
};
const day = (d: Date) => d.toISOString().slice(0, 10);

const q = (i: RecInputs, type: string) => i.questionnaires.find((x) => x.type === type);
const p = (i: RecInputs, pathway: RecPathway['pathway']) => i.pathways.find((x) => x.pathway === pathway);
const choice = (pw: RecPathway | undefined, questionId: string) => pw?.answers.find((a) => a.questionId === questionId)?.choice ?? null;
const sub = (r: RecQuestionnaire | undefined, path: string[]): unknown =>
  path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), r?.subscores);
const answer = (r: RecQuestionnaire | undefined, index: number): number | null => {
  const a = Array.isArray(r?.answers) ? (r!.answers as unknown[])[index] : null;
  return typeof a === 'number' ? a : null;
};

/** A questionnaire rule: fires when `ok` holds for the latest result of `type`. */
function qRule(id: string, type: string, when: string, suggests: string[], ok: (r: RecQuestionnaire) => boolean, detail?: (r: RecQuestionnaire) => string): Rule {
  return {
    id,
    when,
    suggests,
    test(i) {
      const r = q(i, type);
      if (!r || !ok(r)) return null;
      const label = `${NAMES[type] ?? type} on ${day(r.createdAt)}: ${detail ? detail(r) : r.severityLabel}`;
      return { evidence: { kind: 'QUESTIONNAIRE', id: r.id, label }, reason: `Your ${label}.` };
    },
  };
}

/** A pathway rule: fires when `ok` holds for the latest answers of `pathway`. */
function pRule(id: string, pathway: RecPathway['pathway'], when: string, suggests: string[], ok: (pw: RecPathway) => boolean, says: string): Rule {
  return {
    id,
    when,
    suggests,
    test(i) {
      const pw = p(i, pathway);
      if (!pw || !ok(pw)) return null;
      return {
        evidence: { kind: 'PATHWAY', id: pw.id, label: `${pathway} guided questions on ${day(pw.createdAt)}` },
        reason: `In your guided questions on ${day(pw.createdAt)} you said ${says}.`,
      };
    },
  };
}

const dassNotNormal = (scale: string) => (r: RecQuestionnaire) => {
  const s = sub(r, [scale, 'severity']);
  return typeof s === 'string' && s !== 'Normal';
};
const atLeast = (value: string | null, scale: string[], min: string) => value !== null && scale.indexOf(value) >= scale.indexOf(min);
const IMPACT = ['Not at all', 'A little', 'Quite a lot', 'Severely'];
const TIME = ['Less than 1 hour', '1 to 3 hours', '3 to 8 hours', 'More than 8 hours'];

/** Order matters only for ties: earlier rules rank their exercises higher. */
export const RULES: Rule[] = [
  // ---- Questionnaires (published bands / cut-offs)
  qRule('phq9-moderate', 'PHQ9', 'PHQ-9 total 10 or more (moderate or above)', ['gen-thought-record', 'gen-activity-scheduling'], (r) => r.score >= 10),
  qRule('phq9-mild', 'PHQ9', 'PHQ-9 total 5 to 9 (mild)', ['gen-activity-scheduling', 'gen-three-good-things'], (r) => r.score >= 5 && r.score < 10),
  qRule('phq9-sleep', 'PHQ9', 'PHQ-9 item 3 (sleep) "More than half the days" or more', ['gen-sleep-diary'], (r) => (answer(r, 2) ?? 0) >= 2, () => 'trouble sleeping on more than half the days'),
  qRule('gad7-moderate', 'GAD7', 'GAD-7 total 10 or more (moderate or above)', ['gen-worry-time', 'gen-thought-record', 'gen-relaxed-breathing'], (r) => r.score >= 10),
  qRule('gad7-mild', 'GAD7', 'GAD-7 total 5 to 9 (mild)', ['gen-worry-time', 'gen-relaxed-breathing'], (r) => r.score >= 5 && r.score < 10),
  qRule('dass-depression', 'DASS21', 'DASS-21 depression subscale above Normal', ['gen-activity-scheduling'], dassNotNormal('depression'), (r) => `depression ${String(sub(r, ['depression', 'severity']))}`),
  qRule('dass-anxiety', 'DASS21', 'DASS-21 anxiety subscale above Normal', ['gen-relaxed-breathing'], dassNotNormal('anxiety'), (r) => `anxiety ${String(sub(r, ['anxiety', 'severity']))}`),
  qRule('dass-stress', 'DASS21', 'DASS-21 stress subscale above Normal', ['gen-relaxed-breathing', 'gen-worry-time'], dassNotNormal('stress'), (r) => `stress ${String(sub(r, ['stress', 'severity']))}`),
  qRule('ocir-clinical', 'OCIR', 'OCI-R total 21 or more (clinical cut-off)', ['ocd-cycle-map', 'ocd-uncertainty-record'], (r) => r.score >= 21),
  qRule('ocir-checking', 'OCIR', 'OCI-R checking subscale 6 or more (of 12)', ['ocd-reassurance-tracker'], (r) => Number(sub(r, ['checking'])) >= 6, (r) => `checking subscale ${String(sub(r, ['checking']))}`),
  qRule('ocir-obsessing', 'OCIR', 'OCI-R obsessing subscale 6 or more (of 12)', ['ocd-uncertainty-record'], (r) => Number(sub(r, ['obsessing'])) >= 6, (r) => `obsessing subscale ${String(sub(r, ['obsessing']))}`),
  qRule('mdq-positive', 'MDQ', 'MDQ screen positive (published rule)', ['bp-warning-signs', 'bp-routine-planner'], (r) => sub(r, ['screenPositive']) === true),
  qRule('hcl32-positive', 'HCL32', 'HCL-32 14 or more (published cut-off)', ['bp-warning-signs', 'bp-routine-planner'], (r) => sub(r, ['screenPositive']) === true),
  qRule('pq16-positive', 'PQ16', 'PQ-16 6 or more items true (published cut-off)', ['psy-grounding', 'psy-distress-log'], (r) => sub(r, ['screenPositive']) === true),

  // ---- Guided questions (pathways)
  pRule('ocd-intrusive', 'OCD', 'OCD: unwanted repeated thoughts "Yes"', ['ocd-uncertainty-record'], (pw) => choice(pw, 'ocd-intrusive') === 'Yes', 'you have unwanted repeated thoughts'),
  pRule('ocd-rituals', 'OCD', 'OCD: repeated actions or mental routines "Yes"', ['ocd-cycle-map', 'ocd-reassurance-tracker'], (pw) => choice(pw, 'ocd-rituals') === 'Yes', 'you feel driven to repeat actions or routines'),
  pRule('ocd-burden', 'OCD', 'OCD: 1+ hours a day, or impact "Quite a lot" or more', ['ocd-activity-planner'], (pw) => atLeast(choice(pw, 'ocd-time'), TIME, '1 to 3 hours') || atLeast(choice(pw, 'ocd-impact'), IMPACT, 'Quite a lot'), 'this takes a lot of your time or gets in the way of daily life'),
  pRule('bp-periods', 'BIPOLAR', 'Bipolar: periods of very different mood or energy "Yes"', ['bp-warning-signs'], (pw) => choice(pw, 'bp-periods') === 'Yes', 'you have had periods of very different mood or energy'),
  pRule('bp-sleep', 'BIPOLAR', 'Bipolar: much less sleep but still energetic "Yes"', ['bp-routine-planner'], (pw) => choice(pw, 'bp-sleep') === 'Yes', 'you needed much less sleep during those periods'),
  pRule('bp-risk', 'BIPOLAR', 'Bipolar: more risks / spending / unusual decisions "Yes"', ['bp-problem-solving'], (pw) => choice(pw, 'bp-risk') === 'Yes', 'you took more risks or made unusual decisions'),
  pRule('bp-has-professional', 'BIPOLAR', 'Bipolar: has had a professional assessment', ['bp-relapse-plan'], (pw) => choice(pw, 'bp-professional') === 'Yes', 'you have had a professional assessment (this plan is made with your care team)'),
  pRule('psy-experiences', 'PSYCHOSIS', 'Psychosis: unusual perceptions or strong beliefs "Yes"', ['psy-grounding', 'psy-distress-log'], (pw) => choice(pw, 'psy-perception') === 'Yes' || choice(pw, 'psy-beliefs') === 'Yes', 'you have had unusual experiences or strong beliefs'),
  pRule('psy-no-support', 'PSYCHOSIS', 'Psychosis: feels safe but has no one to turn to', ['psy-support-plan'], (pw) => choice(pw, 'psy-safe-support') === 'I feel safe but have no one to turn to', 'you have no one to turn to'),
  pRule('psy-impact', 'PSYCHOSIS', 'Psychosis: impact "Quite a lot" or more', ['psy-routine-planner'], (pw) => atLeast(choice(pw, 'psy-impact'), IMPACT, 'Quite a lot'), 'these experiences affect daily life quite a lot'),

  // ---- Mood check-ins
  {
    id: 'short-sleep',
    when: `${SHORT_SLEEP_NIGHTS}+ check-ins with under 5 h sleep in 14 days`,
    suggests: ['gen-sleep-diary'],
    test(i) {
      if (i.shortSleepNights < SHORT_SLEEP_NIGHTS) return null;
      const label = `${i.shortSleepNights} check-ins with under 5 hours of sleep in the last 14 days`;
      return { evidence: { kind: 'MOOD', id: null, label }, reason: `You logged ${label}.` };
    },
  },
];

/** Never suggested automatically, whatever the rules say. */
export const NEVER_AUTO = new Set(['psy-voices-coping']);

/**
 * Runs every rule and merges the results per exercise. Ranked by how many rules
 * point to an exercise, then by rule order; at most MAX_SUGGESTIONS.
 */
export function suggestExercises(inputs: RecInputs, rules: Rule[] = RULES): Suggestion[] {
  const bySlug = new Map<string, Suggestion & { rank: number }>();
  rules.forEach((rule, ruleIndex) => {
    const hit = rule.test(inputs);
    if (!hit) return;
    rule.suggests.forEach((slug, pos) => {
      if (NEVER_AUTO.has(slug)) return;
      const s = bySlug.get(slug) ?? { slug, ruleIds: [], reasons: [], basedOn: [], rank: ruleIndex * 10 + pos };
      if (!s.ruleIds.includes(rule.id)) s.ruleIds.push(rule.id);
      if (!s.reasons.includes(hit.reason)) s.reasons.push(hit.reason);
      if (!s.basedOn.some((e) => e.kind === hit.evidence.kind && e.id === hit.evidence.id && e.label === hit.evidence.label)) s.basedOn.push(hit.evidence);
      bySlug.set(slug, s);
    });
  });
  return [...bySlug.values()]
    .sort((a, b) => b.ruleIds.length - a.ruleIds.length || a.rank - b.rank)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ rank: _rank, ...s }) => s);
}

/** Changes when the rules that fired or the records behind them change (a new review is then needed). */
export function basisKey(s: Suggestion): string {
  return [...s.ruleIds].sort().join(',') + '|' + s.basedOn.map((e) => `${e.kind}:${e.id ?? '-'}`).sort().join(',');
}
