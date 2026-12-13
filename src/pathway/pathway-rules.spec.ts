import { PATHWAYS, SAFETY_QUESTION } from './pathway-content';
import { cleanAnswers, routeAnswers } from './pathway-rules';

describe('pathway rules', () => {
  describe('cleanAnswers', () => {
    it('drops empty answers so a skipped question stays missing (never "No")', () => {
      const clean = cleanAnswers('OCD', [
        { questionId: 'ocd-onset', text: '   ' },
        { questionId: 'ocd-intrusive', choice: 'Yes', text: ' at night ' },
      ]);
      expect(clean).toEqual([{ questionId: 'ocd-intrusive', choice: 'Yes', text: 'at night' }]);
    });
    it('keeps the question order whatever order the client sent', () => {
      const ids = cleanAnswers('BIPOLAR', [
        { questionId: 'bp-low', choice: 'No' },
        { questionId: 'bp-periods', choice: 'Yes' },
      ]).map((a) => a.questionId);
      expect(ids).toEqual(['bp-periods', 'bp-low']);
    });
    it('rejects unknown questions, other-pathway questions, bad choices, duplicates and choices on text questions', () => {
      expect(() => cleanAnswers('OCD', [{ questionId: 'nope', choice: 'Yes' }])).toThrow(/Unknown question/);
      expect(() => cleanAnswers('OCD', [{ questionId: 'bp-periods', choice: 'Yes' }])).toThrow(/Unknown question/);
      expect(() => cleanAnswers('OCD', [{ questionId: 'ocd-intrusive', choice: 'Maybe' }])).toThrow(/not an option/);
      expect(() => cleanAnswers('OCD', [{ questionId: 'ocd-resist', choice: 'Yes' }])).toThrow(/written answer/);
      expect(() =>
        cleanAnswers('OCD', [
          { questionId: 'ocd-intrusive', choice: 'Yes' },
          { questionId: 'ocd-intrusive', choice: 'No' },
        ]),
      ).toThrow(/twice/);
    });
  });

  it('keeps "voice" only on answers that have text, and drops unknown input modes', () => {
    const clean = cleanAnswers('OCD', [
      { questionId: 'ocd-resist', text: 'I feel tense', inputMode: 'voice' },
      { questionId: 'ocd-intrusive', choice: 'Yes', inputMode: 'voice' },
      { questionId: 'ocd-onset', text: 'last year', inputMode: 'telepathy' as any },
    ]);
    expect(clean).toEqual([
      { questionId: 'ocd-intrusive', choice: 'Yes' },
      { questionId: 'ocd-resist', text: 'I feel tense', inputMode: 'voice' },
      { questionId: 'ocd-onset', text: 'last year' },
    ]);
  });

  describe('routeAnswers', () => {
    it('sends a "Yes" to the safety question to urgent support, whatever else was said', () => {
      const r = routeAnswers('OCD', [{ questionId: SAFETY_QUESTION.id, choice: 'Yes' }]);
      expect(r).toEqual({ safetyFlag: true, safetyReason: 'safety_question', nextStep: 'urgent_support' });
    });
    it('flags crisis words in any free text, on every pathway', () => {
      for (const p of ['OCD', 'BIPOLAR', 'PSYCHOSIS'] as const) {
        const textQ = PATHWAYS[p].questions.find((q) => q.kind === 'text') ?? PATHWAYS[p].questions[0];
        const r = routeAnswers(p, [{ questionId: textQ.id, text: 'sometimes I want to die' }]);
        expect(r.nextStep).toBe('urgent_support');
        expect(r.safetyReason).toBe('crisis_words');
      }
    });
    it('suggests a prompt assessment for a possible high period happening now', () => {
      expect(routeAnswers('BIPOLAR', [{ questionId: 'bp-now', choice: 'Yes' }]).nextStep).toBe('prompt_assessment');
    });
    it('suggests a prompt assessment when core experiences come with severe impact', () => {
      const r = routeAnswers('OCD', [
        { questionId: 'ocd-rituals', choice: 'Yes' },
        { questionId: 'ocd-impact', choice: 'Severely' },
      ]);
      expect(r.nextStep).toBe('prompt_assessment');
    });
    it('suggests a routine assessment when core experiences are endorsed', () => {
      expect(routeAnswers('OCD', [{ questionId: 'ocd-time', choice: '1 to 3 hours' }]).nextStep).toBe('routine_assessment');
      expect(routeAnswers('BIPOLAR', [{ questionId: 'bp-sleep', choice: 'Yes' }]).nextStep).toBe('routine_assessment');
    });
    describe('psychosis-related experiences', () => {
      it('never routes an endorsed experience lower than a prompt assessment', () => {
        for (const id of ['psy-perception', 'psy-beliefs', 'psy-thinking']) {
          expect(routeAnswers('PSYCHOSIS', [{ questionId: id, choice: 'Yes' }]).nextStep).toBe('prompt_assessment');
        }
      });
      it('sends "I do not feel safe" to urgent support and flags it', () => {
        expect(routeAnswers('PSYCHOSIS', [{ questionId: 'psy-safe-support', choice: 'I do not feel safe' }])).toEqual({
          safetyFlag: true,
          safetyReason: 'not_safe',
          nextStep: 'urgent_support',
        });
      });
      it('treats rapidly worsening, severe experiences as urgent (flagged for human follow-up)', () => {
        const r = routeAnswers('PSYCHOSIS', [
          { questionId: 'psy-perception', choice: 'Yes' },
          { questionId: 'psy-impact', choice: 'Severely' },
          { questionId: 'psy-change', choice: 'Becoming more frequent or intense' },
        ]);
        expect(r).toEqual({ safetyFlag: true, safetyReason: 'rapid_worsening', nextStep: 'urgent_support' });
      });
      it('suggests a routine assessment for worsening distress without an endorsed experience, information otherwise', () => {
        expect(routeAnswers('PSYCHOSIS', [{ questionId: 'psy-change', choice: 'Becoming more frequent or intense' }]).nextStep).toBe('routine_assessment');
        expect(routeAnswers('PSYCHOSIS', [{ questionId: 'psy-perception', choice: 'No' }]).nextStep).toBe('information');
        expect(routeAnswers('PSYCHOSIS', []).nextStep).toBe('information');
      });
    });
    it('gives information only when nothing is endorsed, including when everything is skipped', () => {
      expect(routeAnswers('OCD', []).nextStep).toBe('information');
      expect(routeAnswers('OCD', [{ questionId: 'ocd-intrusive', choice: 'No' }, { questionId: SAFETY_QUESTION.id, choice: 'No' }]).nextStep).toBe('information');
    });
  });

  it('every pathway ends with the safety question and has unique question ids', () => {
    for (const def of Object.values(PATHWAYS)) {
      expect(def.questions[def.questions.length - 1].id).toBe(SAFETY_QUESTION.id);
      expect(new Set(def.questions.map((q) => q.id)).size).toBe(def.questions.length);
      for (const q of def.questions) if (q.kind === 'choice') expect(q.options?.length).toBeGreaterThan(1);
    }
  });
});
