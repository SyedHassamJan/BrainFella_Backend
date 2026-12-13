import type { ActivityField } from './activity-fields';
import type { PathwayActivity } from './pathway-activities';

/**
 * General structured CBT self-help activities (low mood, worry, stress, sleep),
 * not tied to a pathway. They use the same generic form as the pathway
 * activities and are seeded by prisma/seed-pathways.ts (upsert by slug).
 *
 * Content follows standard low-intensity CBT techniques: the thought record and
 * behavioural activation (Beck; Martell et al.), worry time / worry tree
 * (Borkovec; Butler & Hope), relaxed breathing, a sleep diary (CBT-I), and
 * "three good things" (Seligman et al., 2005).
 *
 * Status: DRAFT until a qualified clinician has reviewed it. Exposure tasks are
 * deliberately not here: they are planned by a therapist (see ErpPlan).
 */
export type GeneralActivity = Omit<PathwayActivity, 'pathway'> & { pathway: null };

const INTENSITY: Pick<ActivityField, 'kind' | 'min' | 'max' | 'ends'> = { kind: 'scale', min: 0, max: 10, ends: ['None', 'Extreme'] };
const SUPPORT = 'If you feel unsafe or have thoughts of harming yourself, contact the Umang helpline (0317-4288665) or emergency services now.';

export const GENERAL_ACTIVITIES: GeneralActivity[] = [
  {
    slug: 'gen-thought-record',
    pathway: null,
    title: 'Thought Record',
    description: 'Catch an upsetting thought, look at the evidence for and against it, and write a more balanced thought.',
    category: 'Low mood and worry',
    steps: [
      'Pick one recent moment when your mood dropped or you felt anxious.',
      'Write the thought that went through your mind, as you thought it.',
      'Look at the evidence on both sides, then write a thought that fits all of it.',
    ],
    duration: 15,
    difficulty: 'beginner',
    safetyNote: `This helps you look at thoughts, not judge yourself. ${SUPPORT}`,
    fields: [
      { key: 'situation', label: 'Situation', kind: 'text', required: true, help: 'Where were you, who was there, what was happening?' },
      { key: 'thought', label: 'The thought that went through my mind', kind: 'longtext', required: true },
      { key: 'emotion', label: 'What I felt', kind: 'choice', required: true, options: ['Sad', 'Anxious', 'Angry', 'Guilty', 'Ashamed', 'Other'] },
      { key: 'intensityBefore', label: 'How strong was the feeling?', ...INTENSITY, required: true },
      { key: 'evidenceFor', label: 'Evidence that supports the thought', kind: 'longtext' },
      { key: 'evidenceAgainst', label: 'Evidence that does not support it', kind: 'longtext' },
      { key: 'balanced', label: 'A more balanced thought', kind: 'longtext', required: true },
      { key: 'intensityAfter', label: 'How strong is the feeling now?', ...INTENSITY },
    ],
  },
  {
    slug: 'gen-activity-scheduling',
    pathway: null,
    title: 'Activity and Mood Planner',
    description: 'Plan one small, doable activity, then notice how much you enjoyed it and how much you achieved.',
    category: 'Low mood',
    steps: [
      'Choose something small: a short walk, a call to a friend, one household task.',
      'Plan when you will do it. After doing it, rate enjoyment and achievement.',
      'Small steps count. Doing it even when you do not feel like it is the point.',
    ],
    duration: 10,
    difficulty: 'beginner',
    safetyNote: `Go at your own pace; there is no wrong answer. ${SUPPORT}`,
    fields: [
      { key: 'activity', label: 'The activity I plan to do', kind: 'text', required: true },
      { key: 'when', label: 'When I will do it', kind: 'text', required: true, help: 'e.g. today after lunch' },
      { key: 'done', label: 'Did you do it?', kind: 'choice', options: ['Yes', 'Partly', 'Not yet'] },
      { key: 'enjoyment', label: 'Enjoyment', kind: 'scale', min: 0, max: 10, ends: ['None', 'A lot'] },
      { key: 'achievement', label: 'Sense of achievement', kind: 'scale', min: 0, max: 10, ends: ['None', 'A lot'] },
      { key: 'noticed', label: 'What I noticed', kind: 'longtext' },
    ],
  },
  {
    slug: 'gen-worry-time',
    pathway: null,
    title: 'Worry Time and Worry Tree',
    description: 'Write the worry down, decide whether you can act on it now, and either plan a step or set it aside for your worry time.',
    category: 'Worry',
    steps: [
      'Write down the worry in a sentence.',
      'Ask: is this a problem I can do something about now?',
      'If yes, plan one small step. If not, save it for a set 15-minute worry time later in the day and return to what you were doing.',
    ],
    duration: 10,
    difficulty: 'beginner',
    safetyNote: `This is a self-help technique for everyday worry. ${SUPPORT}`,
    fields: [
      { key: 'worry', label: 'My worry', kind: 'longtext', required: true },
      { key: 'distress', label: 'How much is it bothering me?', ...INTENSITY, required: true },
      { key: 'actionable', label: 'Can I do something about it now?', kind: 'choice', required: true, options: ['Yes', 'Not now', 'No, it is out of my control'] },
      { key: 'step', label: 'If yes: one small step I will take, and when', kind: 'text' },
      { key: 'worryTime', label: 'If not: my worry time today', kind: 'text', help: 'e.g. 6:00 to 6:15 pm' },
      { key: 'refocus', label: 'What I will turn my attention to now', kind: 'text' },
    ],
  },
  {
    slug: 'gen-relaxed-breathing',
    pathway: null,
    title: 'Relaxed Breathing Practice Log',
    description: 'Practise slow breathing for a few minutes and record your tension before and after.',
    category: 'Stress',
    steps: [
      'Sit comfortably. Breathe in gently through your nose for about 4 counts and out slowly for about 6.',
      'Keep going for 3 to 5 minutes. If you feel dizzy, breathe normally and stop.',
      'Rate your tension before and after. Regular practice works better than one long session.',
    ],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: `Stop if you feel dizzy or unwell. If breathing problems are a medical concern, check with a doctor first. ${SUPPORT}`,
    fields: [
      { key: 'tensionBefore', label: 'Tension before', ...INTENSITY, required: true },
      { key: 'minutes', label: 'Minutes practised', kind: 'number', min: 1, max: 60, required: true },
      { key: 'tensionAfter', label: 'Tension after', ...INTENSITY, required: true },
      { key: 'situation', label: 'What was going on (optional)', kind: 'text' },
    ],
  },
  {
    slug: 'gen-sleep-diary',
    pathway: null,
    title: 'Sleep Diary',
    description: 'Record one night of sleep and what happened around it, to spot patterns you can change.',
    category: 'Sleep',
    steps: [
      'Fill this in each morning for one to two weeks.',
      'Look for patterns: late caffeine, screens in bed, naps, irregular times.',
      'A regular wake-up time every day is one of the most helpful changes.',
    ],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: 'If poor sleep continues for weeks, or you feel full of energy despite very little sleep, talk to a doctor or your therapist.',
    fields: [
      { key: 'bedtime', label: 'Time I went to bed', kind: 'text', required: true, placeholder: 'e.g. 11:30 pm' },
      { key: 'wakeTime', label: 'Time I got up', kind: 'text', required: true, placeholder: 'e.g. 7:00 am' },
      { key: 'hours', label: 'About how many hours I slept', kind: 'number', min: 0, max: 24, required: true },
      { key: 'quality', label: 'Sleep quality', kind: 'scale', min: 0, max: 10, ends: ['Very poor', 'Very good'] },
      { key: 'factors', label: 'What may have affected it', kind: 'list', maxItems: 6, help: 'e.g. tea or coffee after 4 pm, phone in bed, a nap, worry' },
    ],
  },
  {
    slug: 'gen-three-good-things',
    pathway: null,
    title: 'Three Good Things',
    description: 'At the end of the day, write down three things that went well and why.',
    category: 'Low mood',
    steps: [
      'Before bed, think back over the day.',
      'Write three things that went well, however small, and what helped them happen.',
    ],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: `On hard days it is fine to write very small things. ${SUPPORT}`,
    fields: [
      { key: 'goodThings', label: 'Three things that went well today', kind: 'list', maxItems: 3, required: true },
      { key: 'why', label: 'Why they happened, or what I did to help', kind: 'longtext' },
    ],
  },
];
