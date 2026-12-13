import { ALL_ACTIVITIES } from './activity-catalog';
import { MAX_SUGGESTIONS, RULES, RecInputs, basisKey, suggestExercises } from './recommendation-rules';

const at = new Date('2026-12-10T10:00:00Z');
const none: RecInputs = { questionnaires: [], pathways: [], shortSleepNights: 0 };
const qn = (type: string, score: number, extra: Partial<{ subscores: unknown; answers: unknown; severityLabel: string }> = {}) => ({
  id: `${type}-1`,
  type,
  score,
  severityLabel: extra.severityLabel ?? 'x',
  subscores: extra.subscores ?? null,
  answers: extra.answers ?? [],
  createdAt: at,
});
const slugs = (i: RecInputs) => suggestExercises(i).map((s) => s.slug);

describe('exercise recommendation rules', () => {
  it('only points to exercises that exist, and never auto-suggests the voices worksheet', () => {
    const known = new Set(ALL_ACTIVITIES.map((a) => a.slug));
    for (const r of RULES) for (const s of r.suggests) expect(known.has(s)).toBe(true);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    expect(RULES.flatMap((r) => r.suggests)).not.toContain('psy-voices-coping');
  });

  it('suggests nothing without any answers', () => {
    expect(suggestExercises(none)).toEqual([]);
  });

  it('uses published bands: PHQ-9 mild vs moderate', () => {
    expect(slugs({ ...none, questionnaires: [qn('PHQ9', 4)] })).toEqual([]);
    expect(slugs({ ...none, questionnaires: [qn('PHQ9', 6)] })).toEqual(['gen-activity-scheduling', 'gen-three-good-things']);
    expect(slugs({ ...none, questionnaires: [qn('PHQ9', 12)] })).toEqual(['gen-thought-record', 'gen-activity-scheduling']);
  });

  it('adds the sleep diary from PHQ-9 item 3 and from short-sleep check-ins', () => {
    const phq = qn('PHQ9', 3, { answers: [0, 0, 3, 0, 0, 0, 0, 0, 0] });
    expect(slugs({ ...none, questionnaires: [phq] })).toEqual(['gen-sleep-diary']);
    const both = suggestExercises({ ...none, questionnaires: [phq], shortSleepNights: 3 });
    expect(both[0]).toMatchObject({ slug: 'gen-sleep-diary', ruleIds: ['phq9-sleep', 'short-sleep'] });
    expect(both[0].reasons).toHaveLength(2);
  });

  it('ranks an exercise higher when several rules point to it', () => {
    const r = slugs({ ...none, questionnaires: [qn('GAD7', 7), qn('DASS21', 30, { subscores: { stress: { severity: 'Moderate' } } })] });
    expect(r.slice(0, 2).sort()).toEqual(['gen-relaxed-breathing', 'gen-worry-time']);
  });

  it('reads OCI-R subscales, MDQ / HCL-32 / PQ-16 screen results', () => {
    expect(slugs({ ...none, questionnaires: [qn('OCIR', 10, { subscores: { checking: 7, obsessing: 2 } })] })).toEqual(['ocd-reassurance-tracker']);
    expect(slugs({ ...none, questionnaires: [qn('HCL32', 15, { subscores: { screenPositive: true } })] })).toEqual(['bp-warning-signs', 'bp-routine-planner']);
    expect(slugs({ ...none, questionnaires: [qn('PQ16', 7, { subscores: { screenPositive: true } })] })).toEqual(['psy-grounding', 'psy-distress-log']);
    expect(slugs({ ...none, questionnaires: [qn('PQ16', 3, { subscores: { screenPositive: false } })] })).toEqual([]);
  });

  it('uses pathway answers, with the reason in plain words', () => {
    const s = suggestExercises({
      ...none,
      pathways: [{ id: 'p1', pathway: 'PSYCHOSIS', nextStep: 'prompt_assessment', createdAt: at, answers: [
        { questionId: 'psy-perception', choice: 'Yes' },
        { questionId: 'psy-safe-support', choice: 'I feel safe but have no one to turn to' },
      ] }],
    });
    expect(s.map((x) => x.slug)).toEqual(['psy-grounding', 'psy-distress-log', 'psy-support-plan']);
    expect(s[2].reasons[0]).toMatch(/no one to turn to/);
    expect(s[0].basedOn[0]).toMatchObject({ kind: 'PATHWAY', id: 'p1' });
  });

  it('caps the list', () => {
    const many: RecInputs = {
      questionnaires: [qn('PHQ9', 20, { answers: [0, 0, 3] }), qn('GAD7', 15), qn('OCIR', 30, { subscores: { checking: 9, obsessing: 9 } }), qn('MDQ', 9, { subscores: { screenPositive: true } })],
      pathways: [],
      shortSleepNights: 4,
    };
    expect(suggestExercises(many)).toHaveLength(MAX_SUGGESTIONS);
  });

  it('basis key changes with new evidence, not with a new count of the same kind', () => {
    const a = suggestExercises({ ...none, questionnaires: [qn('PHQ9', 12)] })[0];
    const b = suggestExercises({ ...none, questionnaires: [{ ...qn('PHQ9', 12), id: 'PHQ9-2' }] })[0];
    expect(basisKey(a)).not.toBe(basisKey(b));
    const s3 = suggestExercises({ ...none, shortSleepNights: 3 })[0];
    const s5 = suggestExercises({ ...none, shortSleepNights: 5 })[0];
    expect(basisKey(s3)).toBe(basisKey(s5));
  });
});
