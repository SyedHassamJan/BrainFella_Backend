import { ActivityField, cleanActivityAnswers } from './activity-fields';
import { PATHWAY_ACTIVITIES } from './pathway-activities';

const fields: ActivityField[] = [
  { key: 'trigger', label: 'Trigger', kind: 'text', required: true },
  { key: 'distress', label: 'Distress', kind: 'scale', min: 0, max: 10, required: true },
  { key: 'sleep', label: 'Sleep', kind: 'number', min: 0, max: 24 },
  { key: 'relief', label: 'Relief', kind: 'choice', options: ['None', 'Some'] },
  { key: 'goals', label: 'Goals', kind: 'list', maxItems: 2 },
];

describe('cleanActivityAnswers', () => {
  it('keeps valid answers, trims text, drops empty optional fields and collects text for the crisis check', () => {
    const r = cleanActivityAnswers(fields, { trigger: ' exam ', distress: 7, sleep: 6.5, relief: '', goals: [' walk ', ''] });
    expect(r.answers).toEqual({ trigger: 'exam', distress: 7, sleep: 6.5, goals: ['walk'] });
    expect(r.texts).toEqual(['exam', 'walk']);
  });
  it('rejects missing required fields, unknown keys and wrong types or ranges', () => {
    expect(() => cleanActivityAnswers(fields, { distress: 3 })).toThrow(/"Trigger" is required/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: 3, extra: 1 })).toThrow(/Unknown field/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: 11 })).toThrow(/between 0 and 10/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: 2.5 })).toThrow(/whole number/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: '3' })).toThrow(/must be a number/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: 3, relief: 'Lots' })).toThrow(/one of/);
    expect(() => cleanActivityAnswers(fields, { trigger: 'x', distress: 3, goals: ['a', 'b', 'c'] })).toThrow(/at most 2/);
    expect(() => cleanActivityAnswers(fields, [])).toThrow(/object/);
  });
});

describe('pathway activities content', () => {
  it('has unique slugs and well-formed fields, each with a safety note', () => {
    expect(new Set(PATHWAY_ACTIVITIES.map((a) => a.slug)).size).toBe(PATHWAY_ACTIVITIES.length);
    for (const a of PATHWAY_ACTIVITIES) {
      expect(a.safetyNote.length).toBeGreaterThan(10);
      expect(new Set(a.fields.map((f) => f.key)).size).toBe(a.fields.length);
      expect(a.fields.some((f) => f.required)).toBe(true);
      for (const f of a.fields) {
        if (f.kind === 'choice') expect(f.options?.length).toBeGreaterThan(1);
        if (f.kind === 'scale' || f.kind === 'number') expect(f.max).toBeGreaterThan(f.min!);
      }
    }
    expect(PATHWAY_ACTIVITIES.filter((a) => a.pathway === 'OCD')).toHaveLength(4);
    expect(PATHWAY_ACTIVITIES.filter((a) => a.pathway === 'BIPOLAR')).toHaveLength(4);
  });
  it('never asks the app to design exposure tasks', () => {
    const all = JSON.stringify(PATHWAY_ACTIVITIES).toLowerCase();
    expect(all).not.toMatch(/exposure task|expose yourself/);
  });
});
