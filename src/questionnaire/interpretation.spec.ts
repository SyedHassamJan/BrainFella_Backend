import { BadRequestException } from '@nestjs/common';
import { ActivePathwayPipe, ActiveQuestionnairePipe } from 'src/common/scope';
import { INSTRUMENTS } from './instruments';
import { interpret } from './interpretation';
import { scoreQuestionnaire } from './scoring';

const of = (type: 'OCIR' | 'MDQ' | 'HCL32', answers: number[]) => {
  const r = scoreQuestionnaire(type, answers);
  return interpret(type, r.score, r.subscores)!;
};

describe('what a score means', () => {
  it('OCI-R: score, severity range, cut-off and six subscales', () => {
    const r = of('OCIR', INSTRUMENTS.OCIR.items.map((_, i) => i % 3)); // 18
    expect(r).toMatchObject({ score: 18, maxScore: 72, rating: 'Moderate', ratingKind: 'SEVERITY', screenPositive: false, cutoff: 21 });
    expect(r.screenText).toMatch(/Below .* 21/);
    expect(r.parts).toHaveLength(6);
    expect(r.parts.reduce((t, p) => t + p.score, 0)).toBe(18);
  });

  it('OCI-R bands cover 0 to 72 without gaps', () => {
    const { bands } = interpret('OCIR', 0, null)!;
    expect(bands[0].from).toBe(0);
    expect(bands[bands.length - 1].to).toBe(72);
    bands.slice(1).forEach((b, i) => expect(b.from).toBe(bands[i].to + 1));
  });

  it('MDQ: a high count alone is not a positive screen, and the rating is the person’s own', () => {
    const yes13 = Array(13).fill(1);
    expect(of('MDQ', [...yes13, 1, 2, 0, 0])).toMatchObject({ score: 13, rating: 'Moderate problem', ratingKind: 'IMPACT', screenPositive: true });
    expect(of('MDQ', [...yes13, 0, 3, 0, 0])).toMatchObject({ rating: 'Serious problem', screenPositive: false });
  });

  it('HCL-32: cut-off only, no invented severity level', () => {
    const r = of('HCL32', Array(32).fill(0).map((_, i) => (i < 14 ? 1 : 0)));
    expect(r).toMatchObject({ score: 14, ratingKind: 'NONE', ratingLevel: null, screenPositive: true });
  });

  it('never words a result as having the condition', () => {
    for (const [t, s] of [['OCIR', 60], ['MDQ', 13], ['HCL32', 30]] as const) {
      expect(JSON.stringify(interpret(t, s, { screenPositive: true }))).not.toMatch(/you have (ocd|bipolar)/i);
    }
  });
});

describe('scope: only OCD and bipolar are offered', () => {
  it('refuses retired scales and the psychosis pathway', () => {
    const q = new ActiveQuestionnairePipe();
    for (const t of ['OCIR', 'MDQ', 'HCL32']) expect(q.transform(t)).toBe(t);
    for (const t of ['PHQ9', 'GAD7', 'DASS21', 'PQ16', 'undefined']) expect(() => q.transform(t)).toThrow(BadRequestException);
    expect(() => new ActivePathwayPipe().transform('PSYCHOSIS')).toThrow(BadRequestException);
    expect(new ActivePathwayPipe().transform('OCD')).toBe('OCD');
  });
});
