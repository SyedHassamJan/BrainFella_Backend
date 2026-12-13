import { buildSystemPrompt } from './chatbot-guidelines';
import { PATHWAYS } from 'src/pathway/pathway-content';

describe('chatbot system prompt', () => {
  const base = buildSystemPrompt({ emotion: null });

  it('states every report §12.2 boundary', () => {
    expect(base).toMatch(/NEVER diagnose/);
    expect(base).toMatch(/NEVER give medication advice/);
    expect(base).toMatch(/NEVER confirm hallucinations, voices or unusual beliefs as real/);
    expect(base).toMatch(/confront, obey, answer or argue with voices/);
    expect(base).toMatch(/NEVER design or suggest exposure tasks/);
    expect(base).toMatch(/face, voice tone/);
    expect(base).toMatch(/guardian says as proof/);
  });

  it('gives only the verified helpline and says it is not a crisis service', () => {
    expect(base).toContain('0317-4288665');
    expect(base).toMatch(/Never invent phone numbers/);
    expect(base).toMatch(/not a crisis service/);
  });

  it('treats the emotion label as a weak hint, and leaves it out when unavailable', () => {
    expect(base).not.toMatch(/emotion model labelled/);
    expect(buildSystemPrompt({ emotion: 'fear', emotionScore: 0.81 })).toMatch(/labelled the latest message "fear" \(confidence 81%\).*weak hint/);
  });

  it('adds the pathway questions (not the safety question) for a pathway chat, one at a time, without conclusions', () => {
    const prompt = buildSystemPrompt({ emotion: null, pathway: 'PSYCHOSIS' });
    expect(prompt).toContain(PATHWAYS.PSYCHOSIS.questions[0].text);
    expect(prompt).not.toContain('Right now, are you having thoughts of harming');
    expect(prompt).toMatch(/one at a time/);
    expect(prompt).toMatch(/Do not interpret the answers, do not score them/);
  });
});
