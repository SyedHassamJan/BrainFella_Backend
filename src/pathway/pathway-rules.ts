import { containsCrisisKeywords } from 'src/common/crisis';
import { Pathway } from 'src/types/enums';
import { PATHWAYS, PathwayQuestion, SAFETY_QUESTION } from './pathway-content';

/**
 * Transparent, rule-based routing for the guided questions. No score, no
 * probability, no diagnosis: only which cautious next step to suggest.
 * A safety answer always wins over everything else.
 */
export interface PathwayAnswer {
  questionId: string;
  /** One of the question's options (choice questions only). */
  choice?: string;
  /** The person's own words (any question). */
  text?: string;
}

export type NextStep = 'information' | 'routine_assessment' | 'prompt_assessment' | 'urgent_support';

export const NEXT_STEP_TEXT: Record<NextStep, string> = {
  urgent_support:
    'Please reach out for support now. Call the Umang helpline (0317-4288665) or go to your nearest emergency department. If you can, tell someone you trust how you are feeling. You do not need to finish anything in the app first.',
  prompt_assessment:
    'Your answers describe experiences that are worth discussing with a qualified mental health professional soon. Consider booking a session with a therapist or psychiatrist in the next few days.',
  routine_assessment:
    'Your answers suggest that a further assessment by a qualified mental health professional may be helpful. You can book a session from the Care tab whenever you are ready.',
  information:
    'Your answers do not point to a need for urgent help. The activities in this pathway are here if you would like them, and you can talk to a professional at any time.',
};

/** Choice answers that count as "endorsing" the core experiences of a pathway. */
const CORE: Record<Pathway, Record<string, string[]>> = {
  OCD: {
    'ocd-intrusive': ['Yes'],
    'ocd-rituals': ['Yes'],
    'ocd-time': ['1 to 3 hours', '3 to 8 hours', 'More than 8 hours'],
  },
  BIPOLAR: {
    'bp-periods': ['Yes'],
    'bp-sleep': ['Yes'],
    'bp-speech': ['Yes'],
    'bp-risk': ['Yes'],
  },
};
const IMPACT_QUESTION: Record<Pathway, string> = { OCD: 'ocd-impact', BIPOLAR: 'bp-impact' };

/**
 * Checks the answers against the pathway's questions and returns a cleaned copy
 * (trimmed, unknown/empty answers dropped: a skipped question stays missing and
 * is never treated as "No"). Throws a message string on invalid input.
 */
export function cleanAnswers(pathway: Pathway, answers: PathwayAnswer[]): PathwayAnswer[] {
  const questions = new Map<string, PathwayQuestion>(PATHWAYS[pathway].questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const clean: PathwayAnswer[] = [];
  for (const a of answers) {
    const q = questions.get(a.questionId);
    if (!q) throw `Unknown question "${a.questionId}" for this pathway`;
    if (seen.has(q.id)) throw `Question "${q.id}" was answered twice`;
    seen.add(q.id);
    const choice = a.choice?.trim() || undefined;
    const text = a.text?.trim() || undefined;
    if (choice && q.kind !== 'choice') throw `Question "${q.id}" takes a written answer, not a choice`;
    if (choice && !q.options!.includes(choice)) throw `"${choice}" is not an option for question "${q.id}"`;
    if (choice || text) clean.push({ questionId: q.id, ...(choice && { choice }), ...(text && { text }) });
  }
  // Keep the questionnaire order, whatever order the client sent.
  const order = PATHWAYS[pathway].questions.map((q) => q.id);
  return clean.sort((x, y) => order.indexOf(x.questionId) - order.indexOf(y.questionId));
}

export interface Routing {
  safetyFlag: boolean;
  /** Why the safety flag was raised (for the summary; never the content itself). */
  safetyReason: 'safety_question' | 'crisis_words' | null;
  nextStep: NextStep;
}

export function routeAnswers(pathway: Pathway, answers: PathwayAnswer[]): Routing {
  const byId = new Map(answers.map((a) => [a.questionId, a]));
  const safetyYes = byId.get(SAFETY_QUESTION.id)?.choice === 'Yes';
  const crisisWords = answers.some((a) => !!a.text && containsCrisisKeywords(a.text));
  if (safetyYes || crisisWords) {
    return { safetyFlag: true, safetyReason: safetyYes ? 'safety_question' : 'crisis_words', nextStep: 'urgent_support' };
  }

  const impact = byId.get(IMPACT_QUESTION[pathway])?.choice;
  // A possible high period happening now (little sleep, lots of energy) needs a prompt human look.
  if (pathway === 'BIPOLAR' && byId.get('bp-now')?.choice === 'Yes') {
    return { safetyFlag: false, safetyReason: null, nextStep: 'prompt_assessment' };
  }
  const endorsed = Object.entries(CORE[pathway]).filter(([id, yes]) => yes.includes(byId.get(id)?.choice ?? '')).length;
  if (endorsed > 0 && impact === 'Severely') return { safetyFlag: false, safetyReason: null, nextStep: 'prompt_assessment' };
  if (endorsed > 0 || impact === 'Quite a lot' || impact === 'Severely') {
    return { safetyFlag: false, safetyReason: null, nextStep: 'routine_assessment' };
  }
  return { safetyFlag: false, safetyReason: null, nextStep: 'information' };
}
