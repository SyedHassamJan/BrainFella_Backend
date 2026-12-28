import { scoreQuestionnaire, validateAnswers } from './scoring';

const fill = (n: number, value: number) => Array(n).fill(value);

describe('questionnaire scoring', () => {
  describe('validateAnswers', () => {
    it('rejects wrong length', () => {
      expect(validateAnswers('PHQ9', fill(8, 0))).toMatch(/exactly 9/);
    });
    it('rejects out-of-range and non-integer values', () => {
      expect(validateAnswers('PHQ9', [...fill(8, 0), 4])).toMatch(/one of 0, 1, 2, 3$/);
      expect(validateAnswers('OCIR', [...fill(17, 0), 5])).toMatch(/one of 0, 1, 2, 3, 4$/);
      expect(validateAnswers('GAD7', [...fill(6, 0), -1])).not.toBeNull();
      expect(validateAnswers('GAD7', [...fill(6, 0), 1.5])).not.toBeNull();
    });
    it('accepts valid answers', () => {
      expect(validateAnswers('DASS21', fill(21, 3))).toBeNull();
      expect(validateAnswers('OCIR', fill(18, 4))).toBeNull();
    });
  });

  describe('PHQ-9', () => {
    const cases: [number[], number, string][] = [
      [fill(9, 0), 0, 'Minimal'],
      [[1, 1, 1, 1, 0, 0, 0, 0, 0], 4, 'Minimal'],
      [[1, 1, 1, 1, 1, 0, 0, 0, 0], 5, 'Mild'],
      [[2, 2, 2, 2, 1, 0, 0, 0, 0], 9, 'Mild'],
      [[2, 2, 2, 2, 2, 0, 0, 0, 0], 10, 'Moderate'],
      [[2, 2, 2, 2, 2, 2, 2, 0, 0], 14, 'Moderate'],
      [[2, 2, 2, 2, 2, 2, 2, 1, 0], 15, 'Moderately severe'],
      [[3, 3, 3, 3, 3, 3, 1, 0, 0], 19, 'Moderately severe'],
      [[3, 3, 3, 3, 3, 3, 2, 0, 0], 20, 'Severe'],
      [fill(9, 3), 27, 'Severe'],
    ];
    it.each(cases)('%j → %i (%s)', (answers, score, label) => {
      const r = scoreQuestionnaire('PHQ9', answers);
      expect(r.score).toBe(score);
      expect(r.severityLabel).toBe(label);
    });

    it('flags crisis when item 9 is non-zero, even with a low total', () => {
      const r = scoreQuestionnaire('PHQ9', [0, 0, 0, 0, 0, 0, 0, 0, 1]);
      expect(r.severityLabel).toBe('Minimal');
      expect(r.crisisFlag).toBe(true);
    });
    it('does not flag crisis when item 9 is zero', () => {
      expect(scoreQuestionnaire('PHQ9', fill(8, 3).concat(0)).crisisFlag).toBe(
        false,
      );
    });
  });

  describe('GAD-7', () => {
    const cases: [number, string][] = [
      [0, 'Minimal'],
      [4, 'Minimal'],
      [5, 'Mild'],
      [9, 'Mild'],
      [10, 'Moderate'],
      [14, 'Moderate'],
      [15, 'Severe'],
      [21, 'Severe'],
    ];
    it.each(cases)('total %i → %s', (total, label) => {
      const answers = fill(7, 0);
      for (let i = 0, left = total; left > 0; i++) {
        answers[i] = Math.min(3, left);
        left -= answers[i];
      }
      const r = scoreQuestionnaire('GAD7', answers);
      expect(r.score).toBe(total);
      expect(r.severityLabel).toBe(label);
      expect(r.crisisFlag).toBe(false);
    });
  });

  describe('OCI-R', () => {
    it.each([
      [0, 'Mild'], [15, 'Mild'], [16, 'Moderate'], [27, 'Moderate'], [28, 'Severe'], [72, 'Severe'],
    ])('total %i is in the published "%s" range', (total, label) => {
      const answers = fill(18, 0).map((_, i) => Math.min(4, Math.max(0, total - i * 4)));
      expect(scoreQuestionnaire('OCIR', answers)).toMatchObject({ score: total, severityLabel: label });
    });
    it('reaches the maximum of 72', () => {
      expect(scoreQuestionnaire('OCIR', fill(18, 4)).score).toBe(72);
    });
    it('computes the six subscales from the right items', () => {
      const answers = fill(18, 0);
      [5, 11, 17].forEach((n) => (answers[n - 1] = 2)); // washing
      [1, 7, 13].forEach((n) => (answers[n - 1] = 1)); // hoarding
      const r = scoreQuestionnaire('OCIR', answers);
      expect(r.subscores).toEqual({
        washing: 6,
        obsessing: 0,
        hoarding: 3,
        ordering: 0,
        checking: 0,
        neutralizing: 0,
      });
    });
  });

  describe('DASS-21', () => {
    it('all zeros is Normal on every subscale', () => {
      const r = scoreQuestionnaire('DASS21', fill(21, 0));
      expect(r.score).toBe(0);
      expect(r.severityLabel).toBe('Normal');
    });
    it('all threes gives 42 per subscale (extremely severe)', () => {
      const r = scoreQuestionnaire('DASS21', fill(21, 3));
      expect(r.score).toBe(126);
      expect(r.severityLabel).toBe('Extremely severe');
      expect(r.subscores).toEqual({
        depression: { score: 42, severity: 'Extremely severe' },
        anxiety: { score: 42, severity: 'Extremely severe' },
        stress: { score: 42, severity: 'Extremely severe' },
      });
    });
    it('maps items to the correct subscale and doubles the sum', () => {
      const answers = fill(21, 0);
      [3, 5, 10, 13, 16, 17, 21].forEach((n) => (answers[n - 1] = 2)); // D: 14 → 28
      const r = scoreQuestionnaire('DASS21', answers);
      expect(r.subscores).toEqual({
        depression: { score: 28, severity: 'Extremely severe' },
        anxiety: { score: 0, severity: 'Normal' },
        stress: { score: 0, severity: 'Normal' },
      });
      expect(r.severityLabel).toBe('Extremely severe');
    });
    it('uses per-subscale band boundaries', () => {
      const sub = (items: number[], each: number, base = fill(21, 0)) => {
        items.forEach((n) => (base[n - 1] = each));
        return base;
      };
      // Anxiety raw 4 → 8: Mild for anxiety (would still be Normal for depression).
      const a = fill(21, 0);
      [2, 4, 7, 9].forEach((n) => (a[n - 1] = 1));
      expect(scoreQuestionnaire('DASS21', a).subscores).toMatchObject({
        anxiety: { score: 8, severity: 'Mild' },
      });
      // Stress raw 7 → 14: still Normal for stress.
      expect(
        scoreQuestionnaire('DASS21', sub([1, 6, 8, 11, 12, 14, 18], 1))
          .subscores,
      ).toMatchObject({ stress: { score: 14, severity: 'Normal' } });
    });
  });

  describe('MDQ (rule printed on the form)', () => {
    // 13 yes/no events, then Q2 (same period), Q3 (problem 0-3), Q4, Q5.
    const mdq = (yes: number, sameTime: number, problem: number, q4 = 0, q5 = 0) => [
      ...Array.from({ length: 13 }, (_, i) => (i < yes ? 1 : 0)),
      sameTime,
      problem,
      q4,
      q5,
    ];
    it('is positive only with >=7 events AND same period AND moderate/serious problem', () => {
      expect(scoreQuestionnaire('MDQ', mdq(7, 1, 2)).subscores).toMatchObject({ screenPositive: true });
      expect(scoreQuestionnaire('MDQ', mdq(13, 1, 3)).subscores).toMatchObject({ screenPositive: true });
      expect(scoreQuestionnaire('MDQ', mdq(6, 1, 3)).subscores).toMatchObject({ screenPositive: false });
      expect(scoreQuestionnaire('MDQ', mdq(13, 0, 3)).subscores).toMatchObject({ screenPositive: false });
      expect(scoreQuestionnaire('MDQ', mdq(13, 1, 1)).subscores).toMatchObject({ screenPositive: false });
    });
    it('scores the number of question-1 events and never says "bipolar" in the label', () => {
      const r = scoreQuestionnaire('MDQ', mdq(9, 1, 2, 1, 0));
      expect(r.score).toBe(9);
      expect(r.severityLabel).toBe('Further professional assessment suggested');
      expect(r.subscores).toMatchObject({ problemLevel: 'Moderate problem', familyHistory: true, previouslyToldByProfessional: false });
      expect(scoreQuestionnaire('MDQ', mdq(2, 0, 0)).severityLabel).toBe('Screening criteria not met');
      expect(r.crisisFlag).toBe(false);
    });
    it('validates per-item options (yes/no items cannot be 2; Q3 can)', () => {
      expect(validateAnswers('MDQ', mdq(7, 1, 3))).toBeNull();
      const bad = mdq(7, 1, 3);
      bad[0] = 2;
      expect(validateAnswers('MDQ', bad)).toMatch(/answer 1 must be one of/);
      expect(validateAnswers('MDQ', mdq(7, 1, 4))).toMatch(/answer 15/);
      expect(validateAnswers('MDQ', mdq(7, 1, 2).slice(0, 16))).toMatch(/exactly 17/);
    });
  });

  describe('PQ-16 (Ising et al. 2012)', () => {
    const pq = (trueCount: number, level = 1) => Array.from({ length: 16 }, (_, i) => (i < trueCount ? level : 0));
    it('counts true items and sums distress', () => {
      const r = scoreQuestionnaire('PQ16', pq(4, 3));
      expect(r.score).toBe(4);
      expect(r.subscores).toMatchObject({ trueItems: 4, distress: 8, screenPositive: false });
    });
    it('is positive at 6 or more true items', () => {
      expect(scoreQuestionnaire('PQ16', pq(6)).subscores).toMatchObject({ screenPositive: true });
      expect(scoreQuestionnaire('PQ16', pq(5, 4)).subscores).toMatchObject({ screenPositive: false });
    });
    it('rejects answers outside 0-4', () => {
      expect(validateAnswers('PQ16', pq(1, 5))).toMatch(/must be one of/);
      expect(validateAnswers('PQ16', pq(16, 4))).toBeNull();
    });
  });

  describe('HCL-32 (Angst et al. 2005)', () => {
    const hcl = (yes: number) => Array.from({ length: 32 }, (_, i) => (i < yes ? 1 : 0));
    it('counts yes answers; 14 or more is positive', () => {
      expect(scoreQuestionnaire('HCL32', hcl(13)).subscores).toMatchObject({ screenPositive: false });
      expect(scoreQuestionnaire('HCL32', hcl(14))).toMatchObject({ score: 14, subscores: { screenPositive: true } });
    });
    it('needs exactly 32 yes/no answers', () => {
      expect(validateAnswers('HCL32', hcl(3).slice(0, 31))).toMatch(/exactly 32/);
      expect(validateAnswers('HCL32', [2, ...hcl(0).slice(1)])).toMatch(/must be one of/);
    });
  });
});
