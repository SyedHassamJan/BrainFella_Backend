import { CbtService } from './cbt.service';
import { buildPatternPrompt, parsePatternLabels, THINKING_PATTERNS } from './thinking-patterns';

describe('thinking patterns', () => {
  it('lists all ten labels in the prompt', () => {
    expect(THINKING_PATTERNS).toHaveLength(10);
    for (const p of THINKING_PATTERNS) expect(buildPatternPrompt(2)).toContain(p.id);
  });

  it('keeps known labels, once each, up to the limit', () => {
    expect(parsePatternLabels('{"labels":["Mind reading","mind reading","nonsense","labeling","magnification"]}', 2)).toEqual(['mind reading', 'labeling']);
    expect(parsePatternLabels('```json\n{"labels":[]}\n```', 2)).toEqual([]);
  });

  it('throws on an unusable reply instead of inventing a pattern', () => {
    expect(() => parsePatternLabels('I think this is mind reading', 2)).toThrow();
    expect(() => parsePatternLabels('{"label":"x"}', 2)).toThrow();
  });

  it('a crisis thought raises support and never reaches the model', async () => {
    const notify = { createNotification: jest.fn(), alertSupporters: jest.fn() };
    const fetchMock = jest.fn();
    const original = global.fetch;
    global.fetch = fetchMock as any;
    try {
      const r = await new CbtService({} as any, notify as any).spotThinkingPattern('u1', 'I want to kill myself');
      expect(r.patterns).toEqual([]);
      expect(r.crisisSupport).toContain('0317-4288665');
      expect(notify.alertSupporters).toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });
});
