import { BANDS, FUSION } from './fusion.config';
import { FusionService, levelOf, normalizeByBands, QuestionnaireInput, SignalInput } from './fusion.service';

const NOW = new Date('2026-09-27T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const H = 60 * 60 * 1000;
const D = 24 * H;

const q = (type: any, score: number, age = 0, extra: Partial<QuestionnaireInput> = {}): QuestionnaireInput => ({
  type,
  score,
  answers: Array(type === 'PHQ9' ? 9 : 7).fill(0),
  subscores: null,
  createdAt: ago(age),
  ...extra,
});
const dass = (dep: number, anx: number, str: number, age = 0): QuestionnaireInput => ({
  type: 'DASS21',
  score: dep + anx + str,
  answers: [],
  subscores: {
    depression: { score: dep, severity: '' },
    anxiety: { score: anx, severity: '' },
    stress: { score: str, severity: '' },
  },
  createdAt: ago(age),
});
const text = (scores: { dep?: number; anx?: number; str?: number }, extra: any = {}, age = 0): SignalInput => ({
  modality: 'TEXT',
  createdAt: ago(age),
  payload: {
    source: 'typed',
    depressionLanguageScore: scores.dep ?? null,
    anxietyLanguageScore: scores.anx ?? null,
    stressLanguageScore: scores.str ?? null,
    crisisFlag: false,
    ...extra,
  },
});
const face = (scores: Record<string, number>, extra: any = {}, age = 0): SignalInput => ({
  modality: 'FACIAL',
  createdAt: ago(age),
  payload: { emotion: 'x', emotionScores: scores, eyeContact: true, headPose: { yaw: 1, pitch: 2, roll: 3 }, ...extra },
});
const voice = (extra: any = {}, age = 0): SignalInput => ({
  modality: 'VOICE',
  createdAt: ago(age),
  payload: { duration: 10, language: 'en', speakingRate: 120, pauseCount: 1, ...extra },
});

describe('FusionService', () => {
  const svc = new FusionService();
  const run = (questionnaires: QuestionnaireInput[] = [], signals: SignalInput[] = []) =>
    svc.computeRiskIndicator({ questionnaires, signals }, NOW);

  describe('normalizeByBands (piecewise linear over published bands)', () => {
    it.each([
      [0, 0], [4, 20], [5, 20], [12, 50], [14, 60], [15, 60], [27, 100],
    ])('PHQ-9 total %i -> %f', (total, expected) => {
      expect(normalizeByBands(total, BANDS.PHQ9)).toBeCloseTo(expected, 5);
    });
    it('GAD-7 total 8 -> 43.75', () => {
      expect(normalizeByBands(8, BANDS.GAD7)).toBeCloseTo(43.75, 5);
    });
    it('OCI-R lands on the same words as its published severity', () => {
      expect([0, 15].map((n) => normalizeByBands(n, BANDS.OCIR))).toEqual([0, 49]);
      expect([16, 27].map((n) => normalizeByBands(n, BANDS.OCIR))).toEqual([50, 74]);
      expect(normalizeByBands(28, BANDS.OCIR)).toBe(75);
      expect(normalizeByBands(72, BANDS.OCIR)).toBe(100);
    });
    it('clamps out-of-range values', () => {
      expect(normalizeByBands(-5, BANDS.PHQ9)).toBe(0);
      expect(normalizeByBands(99, BANDS.PHQ9)).toBe(100);
    });
  });

  it('levels: <25 Low, <50 Mild, <75 Moderate, else High', () => {
    expect([24, 25, 49, 50, 74, 75].map(levelOf)).toEqual(['Low', 'Mild', 'Mild', 'Moderate', 'Moderate', 'High']);
  });

  const extra = (payload: object): SignalInput => ({ modality: 'TEXT', payload, createdAt: new Date(NOW.getTime() - H) });

  describe('weighted combination (hand-computed)', () => {
    it('questionnaire alone: PHQ-9 total 12 -> depression 50, high confidence', () => {
      const r = run([q('PHQ9', 12)]);
      expect(r.depressionRisk).toBe(50);
      expect(r.anxietyRisk).toBeNull();
      expect(r.confidence).toBe('high');
      expect(r.breakdown.conditions.depression!.sources).toEqual([
        expect.objectContaining({ source: 'questionnaire', weight: 1, score: 50 }),
      ]);
    });

    it('questionnaire + text: no photo, so 0.8*50 + 0.2*60 = 52', () => {
      expect(run([q('PHQ9', 12)], [text({ dep: 0.6 })]).depressionRisk).toBe(52);
    });

    it('questionnaire + text + face: 0.7*50 + 0.2*60 + 0.1*10 = 48', () => {
      const r = run([q('PHQ9', 12)], [text({ dep: 0.6 }), face({ sad: 0.1 })]);
      expect(r.depressionRisk).toBe(48);
      expect(r.inputsUsed).toEqual(['questionnaire', 'text', 'facial']);
    });

    it('anxiety uses GAD-7, text anxiety score and facial fear', () => {
      // GAD-7 8 -> 43.75; text 0.4 -> 40; fear 0.2 -> 20  => 30.625 + 8 + 2 = 40.625 -> 41
      expect(run([q('GAD7', 8)], [text({ anx: 0.4 }), face({ fear: 0.2 })]).anxietyRisk).toBe(41);
    });

    it('a missing input never lowers a score: an agreeing extra source leaves it unchanged', () => {
      expect(run([q('PHQ9', 12)], [text({ dep: 0.5 })]).depressionRisk).toBe(run([q('PHQ9', 12)]).depressionRisk);
    });

    it('PHQ-9 and DASS-21 depression are averaged into the questionnaire source: (50 + 60) / 2 = 55', () => {
      // DASS-21 depression 20 is the top of its moderate band -> 60
      const r = run([q('PHQ9', 12), dass(20, 0, 0)]);
      expect(r.depressionRisk).toBe(55);
    });

    it('DASS-21 alone yields depression, anxiety and stress from its subscales', () => {
      const r = run([dass(28, 14, 26)]);
      expect(r.depressionRisk).toBe(80); // extremely severe starts at 80
      expect(r.anxietyRisk).toBe(60); // top of moderate
      expect(r.stressRisk).toBe(60); // bottom of severe
    });

    it('OCD: 0.7*OCI-R + 0.2*text + 0.1*face distress', () => {
      // OCI-R 28 -> 75; text 0.5 -> 50; sad 0.2 + fear 0.3 -> 50 => 52.5 + 10 + 5 = 67.5 -> 68
      const r = run([q('OCIR', 28)], [extra({ ocdLanguageScore: 0.5 }), face({ sad: 0.2, fear: 0.3 })]);
      expect(r.ocdRisk).toBe(68);
      expect(r.breakdown.conditions.ocd!.sources.map((s) => s.weight)).toEqual([0.7, 0.2, 0.1]);
      expect(r.breakdown.weights).toEqual({ questionnaire: 0.7, text: 0.2, facial: 0.1 });
    });

    it('OCD without a photo is 80/20: 0.8*75 + 0.2*50 = 70', () => {
      const r = run([q('OCIR', 28)], [extra({ ocdLanguageScore: 0.5 })]);
      expect(r.ocdRisk).toBe(70);
      expect(r.breakdown.conditions.ocd!.sources.map((s) => s.weight)).toEqual([0.8, 0.2]);
      expect(r.breakdown.weights).toEqual({ questionnaire: 0.8, text: 0.2, facial: 0 });
    });

    it('a photo alone gives no OCD or bipolar result', () => {
      const r = run([], [face({ sad: 0.9, fear: 0.1 })]);
      expect(r.breakdown.conditions.ocd).toBeUndefined();
      expect(r.breakdown.conditions.bipolar).toBeUndefined();
    });

    it('depression language alone does not count towards OCD', () => {
      expect(run([], [text({ dep: 1 })]).ocdRisk).toBeNull();
    });

    it('bipolar averages MDQ and HCL-32, and a high MDQ count without the full rule stays below the middle', () => {
      const mdq = (positive: boolean) => ({ ...q('MDQ', 13), subscores: { screenPositive: positive } });
      expect(run([mdq(true)]).breakdown.conditions.bipolar!.risk).toBe(100);
      expect(run([mdq(false)]).breakdown.conditions.bipolar!.risk).toBe(49);
      expect(run([mdq(true), q('HCL32', 14)]).breakdown.conditions.bipolar!.risk).toBe(75);
    });

    it('calm words and a calm face never hide a high questionnaire: a therapist is still suggested', () => {
      const r = run([q('OCIR', 16)], [extra({ ocdLanguageScore: 0 }), face({ sad: 0, fear: 0 })]);
      expect(r.ocdRisk).toBe(35);
      expect(r.breakdown.recommendations.map((x) => x.id)).toContain('book_therapist');
    });

    it('reports only the conditions asked for', () => {
      const r = svc.computeRiskIndicator({ questionnaires: [q('PHQ9', 12), q('OCIR', 16)], signals: [], conditions: ['ocd', 'bipolar'] }, NOW);
      expect(Object.keys(r.breakdown.conditions)).toEqual(['ocd']);
      expect(r.depressionRisk).toBeNull();
    });

    it('stress comes from DASS-21 and text only (no facial contribution)', () => {
      const r = run([], [face({ sad: 1, fear: 1, angry: 1 })]);
      expect(r.stressRisk).toBeNull();
      const withText = run([dass(0, 0, 26)], [text({ str: 0.5 }), face({ angry: 1 })]);
      // stress: no facial source, so DASS 26 -> 60 * 0.8 + text 50 * 0.2 = 58
      expect(withText.stressRisk).toBe(58);
      expect(withText.breakdown.conditions.stress!.sources.map((s) => s.source)).toEqual(['questionnaire', 'text']);
    });
  });

  describe('no validated questionnaire => capped and low-confidence', () => {
    it('text alone at 100 is capped to 60', () => {
      const r = run([], [text({ dep: 1 })]);
      expect(r.depressionRisk).toBe(FUSION.noQuestionnaireCap);
      expect(r.breakdown.conditions.depression).toMatchObject({ capped: true, confidence: 'low' });
      expect(r.confidence).toBe('low');
    });
    it('face alone cannot reach top of scale either', () => {
      expect(run([], [face({ fear: 0.95 })]).anxietyRisk).toBe(60);
    });
    it('a score below the cap is left alone but still low-confidence', () => {
      const r = run([], [text({ dep: 0.3 })]);
      expect(r.depressionRisk).toBe(30);
      expect(r.breakdown.conditions.depression).toMatchObject({ capped: false, confidence: 'low' });
    });
    it('overall confidence is low if ANY reported condition lacks a questionnaire', () => {
      const r = run([q('PHQ9', 12)], [text({ anx: 0.4 })]); // depression has a questionnaire, anxiety does not
      expect(r.breakdown.conditions.depression!.confidence).toBe('high');
      expect(r.breakdown.conditions.anxiety!.confidence).toBe('low');
      expect(r.confidence).toBe('low');
    });
    it('a questionnaire lifts the cap: 100 questionnaire-backed risk is not capped', () => {
      expect(run([q('PHQ9', 27)], [text({ dep: 1 })]).depressionRisk).toBe(100);
    });
  });

  describe('recency windows', () => {
    it('PHQ-9 counts for 14 days, not 15', () => {
      expect(run([q('PHQ9', 12, 13 * D)]).depressionRisk).toBe(50);
      expect(run([q('PHQ9', 12, 15 * D)]).depressionRisk).toBeNull();
    });
    it('DASS-21 counts for 7 days, OCI-R for 30', () => {
      expect(run([dass(20, 0, 0, 6 * D)]).depressionRisk).toBe(60);
      expect(run([dass(20, 0, 0, 8 * D)]).depressionRisk).toBeNull();
      expect(run([q('OCIR', 16, 29 * D)]).ocdRisk).toBe(50);
      expect(run([q('OCIR', 21, 31 * D)]).ocdRisk).toBeNull();
    });
    it('signals count for 24 hours', () => {
      expect(run([], [text({ dep: 0.3 }, {}, 23 * H)]).depressionRisk).toBe(30);
      expect(run([], [text({ dep: 0.3 }, {}, 25 * H)]).depressionRisk).toBeNull();
    });
    it('uses the latest submission per instrument', () => {
      expect(run([q('PHQ9', 4, 2 * D), q('PHQ9', 12, 1 * D), q('PHQ9', 27, 5 * D)]).depressionRisk).toBe(50);
    });
    it('averages at most the 5 most recent signals of a modality', () => {
      const many = [1, 2, 3, 4, 5].map((i) => text({ dep: 0.2 }, {}, i * H)).concat([text({ dep: 1 }, {}, 10 * H)]);
      expect(run([], many).depressionRisk).toBe(20); // the 6th (1.0) is excluded
    });
    it('ignores inputs dated in the future', () => {
      expect(run([q('PHQ9', 12, -1 * D)]).depressionRisk).toBeNull();
    });
  });

  describe('recorded but NOT scored: voice timing, eye contact, head pose', () => {
    it('voice timing does not change any score, and voice alone scores nothing', () => {
      const base = run([q('PHQ9', 12)]);
      const withVoice = run([q('PHQ9', 12)], [voice({ speakingRate: 40, pauseCount: 30 })]);
      expect(withVoice.depressionRisk).toBe(base.depressionRisk);
      expect(run([], [voice()]).depressionRisk).toBeNull();
      expect(withVoice.breakdown.recordedNotScored.voice).toMatchObject({ speakingRate: 40, pauseCount: 30 });
    });
    it('eye contact and head pose are reported but do not affect the score', () => {
      const a = run([], [face({ sad: 0.5 }, { eyeContact: true, headPose: { yaw: 0, pitch: 0, roll: 0 } })]);
      const b = run([], [face({ sad: 0.5 }, { eyeContact: false, headPose: { yaw: 45, pitch: 30, roll: 10 } })]);
      expect(a.depressionRisk).toBe(b.depressionRisk);
      expect(b.breakdown.recordedNotScored.facial).toEqual({ eyeContact: false, headPose: { yaw: 45, pitch: 30, roll: 10 } });
    });
    it('"voice" appears in inputsUsed only when its transcript fed a scored text signal', () => {
      expect(run([], [text({ dep: 0.5 }, { source: 'voice' })]).inputsUsed).toContain('voice');
      expect(run([], [text({ dep: 0.5 })]).inputsUsed).not.toContain('voice');
      expect(run([q('PHQ9', 12)], [voice()]).inputsUsed).toEqual(['questionnaire']);
    });
  });

  describe('crisis', () => {
    it('PHQ-9 item 9 raises crisisFlag even when the score is minimal', () => {
      const answers = [0, 0, 0, 0, 0, 0, 0, 0, 1];
      const r = run([q('PHQ9', 1, 0, { answers })]);
      expect(r.depressionRisk).toBeLessThan(25);
      expect(r.crisisFlag).toBe(true);
      expect(r.breakdown.crisisSources).toContain('PHQ-9 item 9');
      expect(r.breakdown.recommendations[0]).toMatchObject({ id: 'crisis_support', priority: 'urgent' });
    });
    it('a crisis-flagged text signal raises it even when no model scored anything', () => {
      const r = run([], [text({}, { crisisFlag: true })]);
      expect(r.crisisFlag).toBe(true);
      expect(r.depressionRisk).toBeNull();
    });
    it('an old PHQ-9 item-9 answer outside its window no longer counts', () => {
      const answers = [0, 0, 0, 0, 0, 0, 0, 0, 2];
      expect(run([q('PHQ9', 2, 15 * D, { answers })]).crisisFlag).toBe(false);
    });
    it('no crisis flag when item 9 is zero', () => {
      expect(run([q('PHQ9', 12)]).crisisFlag).toBe(false);
    });
  });

  describe('recommendations (static rules, no AI)', () => {
    const ids = (r: ReturnType<typeof run>) => r.breakdown.recommendations.map((x) => x.id);
    it('high risk -> book_therapist and cbt_exercises', () => {
      expect(ids(run([q('PHQ9', 20)]))).toEqual(expect.arrayContaining(['book_therapist', 'cbt_exercises']));
    });
    it('low risk -> keep_tracking, no therapist push', () => {
      const r = run([q('PHQ9', 2)]);
      expect(ids(r)).toContain('keep_tracking');
      expect(ids(r)).not.toContain('book_therapist');
    });
    it('low confidence -> asks for a questionnaire', () => {
      expect(ids(run([], [text({ dep: 0.7 })]))).toContain('complete_questionnaire');
    });
    it('does NOT push "book a therapist" on a low-confidence (capped, text-only) score', () => {
      const r = run([], [text({ dep: 1, anx: 1, str: 1 })]); // all three capped at 60, no questionnaire
      expect(r.depressionRisk).toBe(60);
      expect(ids(r)).not.toContain('book_therapist');
      expect(ids(r)).toEqual(expect.arrayContaining(['complete_questionnaire', 'cbt_exercises']));
    });
    it('does push it when the high risk is questionnaire-backed, even if another condition is low-confidence', () => {
      expect(ids(run([q('PHQ9', 20)], [text({ anx: 0.3 })]))).toContain('book_therapist');
    });
    it('always suggests re-screening later', () => {
      expect(ids(run([q('PHQ9', 2)]).breakdown && run([q('PHQ9', 2)]))).toContain('retake_later');
    });
  });

  it('with no inputs at all: everything null, no crisis, nothing used', () => {
    const r = run();
    expect([r.depressionRisk, r.anxietyRisk, r.stressRisk, r.ocdRisk]).toEqual([null, null, null, null]);
    expect(r.crisisFlag).toBe(false);
    expect(r.inputsUsed).toEqual([]);
  });

  it('is labelled a screening result / risk indicator, never a diagnosis or trained model', () => {
    const r = run([q('PHQ9', 12)]);
    expect(r.disclaimer).toMatch(/not a medical diagnosis/);
    expect(r.disclaimer).toMatch(/not the output of a trained/);
    expect(r.breakdown.method).toMatch(/not a trained model/);
    expect(r.computedAt).toEqual(NOW);
  });

  it('breakdown lists which questionnaires were used', () => {
    const r = run([q('PHQ9', 12, 1 * D), q('GAD7', 8, 2 * D)]);
    expect(r.breakdown.questionnairesUsed.map((x) => x.type)).toEqual(['PHQ9', 'GAD7']);
  });

  describe('camera switched off (disabledSources: facial)', () => {
    const inputs = { questionnaires: [q('PHQ9', 12)], signals: [face({ sad: 0.9, fear: 0.8 }), text({ dep: 0.4 })] };

    it('gives facial signals no weight at all: the other weights renormalize as if no photo existed', () => {
      const off = svc.computeRiskIndicator({ ...inputs, disabledSources: ['facial'] }, NOW);
      const noPhoto = svc.computeRiskIndicator({ questionnaires: inputs.questionnaires, signals: [text({ dep: 0.4 })] }, NOW);
      expect(off.depressionRisk).toBe(noPhoto.depressionRisk);
      expect(off.breakdown.conditions.depression!.sources.map((x) => x.source)).toEqual(['questionnaire', 'text']);
      const weights = off.breakdown.conditions.depression!.sources.map((x) => x.weight);
      expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
    });

    it('leaves facial out of inputsUsed and recordedNotScored, and reports it as disabled', () => {
      const off = svc.computeRiskIndicator({ ...inputs, disabledSources: ['facial'] }, NOW);
      expect(off.inputsUsed).not.toContain('facial');
      expect(off.breakdown.recordedNotScored.facial).toBeUndefined();
      expect(off.breakdown.disabledSources).toEqual(['facial']);
    });

    it('still uses the camera when it is on', () => {
      const on = svc.computeRiskIndicator(inputs, NOW);
      expect(on.inputsUsed).toContain('facial');
      expect(on.breakdown.disabledSources).toEqual([]);
    });
  });
});
