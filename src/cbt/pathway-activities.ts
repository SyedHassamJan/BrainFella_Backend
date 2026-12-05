import type { ActivityField } from './activity-fields';

/**
 * Structured CBT self-help activities for the OCD and bipolar pathways, based on
 * "BrainHealth Disorder-Specific Research and Technical Implementation Report"
 * §4.3 (OCD) and §5.3 (bipolar). Seeded into `cbt_exercises` by
 * prisma/seed-pathways.ts (upsert by slug).
 *
 * Status: DRAFT. Every activity must be reviewed by a qualified clinician before
 * real use. Two report activities are deliberately not here:
 *  - the ERP plan: written by the patient's therapist (ErpPlan), never by the app;
 *  - the mood, energy and sleep chart: built from mood check-ins (MoodLog).
 */
export interface PathwayActivity {
  slug: string;
  pathway: 'OCD' | 'BIPOLAR';
  title: string;
  description: string;
  category: string;
  /** Short guidance shown above the form. */
  steps: string[];
  duration: number;
  difficulty: string;
  safetyNote: string;
  fields: ActivityField[];
}

const DISTRESS: Pick<ActivityField, 'kind' | 'min' | 'max' | 'ends'> = { kind: 'scale', min: 0, max: 10, ends: ['None', 'Extreme'] };

export const PATHWAY_ACTIVITIES: PathwayActivity[] = [
  // ---------------------------------------------------------------- OCD
  {
    slug: 'ocd-cycle-map',
    pathway: 'OCD',
    title: 'OCD Cycle Map',
    description: 'Map one moment of the OCD cycle: what set it off, the thought that came, how it felt, what you did, and what happened afterwards.',
    category: 'OCD',
    steps: [
      'Think of one recent moment when an unwanted thought or urge showed up.',
      'Fill in each part of the cycle in your own words. Short answers are fine.',
      'At the end, look at the whole cycle and notice what keeps it going.',
    ],
    duration: 10,
    difficulty: 'beginner',
    safetyNote: 'This is a reflection tool, not a diagnosis. You do not need to stop any behaviour on your own: plan any changes with your therapist.',
    fields: [
      { key: 'trigger', label: 'Trigger', kind: 'text', required: true, help: 'What was happening just before? Where were you?' },
      { key: 'thought', label: 'Intrusive thought, image or urge', kind: 'longtext', required: true },
      { key: 'distress', label: 'How distressing was it?', ...DISTRESS, required: true },
      { key: 'response', label: 'What did you do to feel better?', kind: 'longtext', help: 'For example checking, washing, counting, asking for reassurance, or a mental routine.' },
      { key: 'relief', label: 'How long did any relief last?', kind: 'choice', options: ['No relief', 'A few minutes', 'About an hour', 'Most of the day', 'Not sure'] },
      { key: 'noticing', label: 'Looking at the whole cycle, what do you notice?', kind: 'longtext' },
    ],
  },
  {
    slug: 'ocd-uncertainty-record',
    pathway: 'OCD',
    title: 'Thought and Uncertainty Record',
    description: 'Write down a situation, the thought that came with it, how you felt and what you did, then reflect on living with uncertainty.',
    category: 'OCD',
    steps: [
      'Describe the situation and the thought in a sentence or two.',
      'Rate how strong the feeling was.',
      'The last question is about uncertainty: there is no right answer.',
    ],
    duration: 10,
    difficulty: 'beginner',
    safetyNote: 'Try not to use this record to look for certainty or reassurance. If filling it in makes you check more, stop and mention it to your therapist.',
    fields: [
      { key: 'situation', label: 'Situation', kind: 'text', required: true },
      { key: 'thought', label: 'The thought', kind: 'longtext', required: true },
      { key: 'feeling', label: 'Feeling', kind: 'text', placeholder: 'e.g. anxious, guilty, disgusted' },
      { key: 'intensity', label: 'How strong was the feeling?', ...DISTRESS },
      { key: 'response', label: 'What did you do?', kind: 'longtext' },
      { key: 'uncertainty', label: 'What would it be like to carry on without knowing for sure?', kind: 'longtext' },
    ],
  },
  {
    slug: 'ocd-reassurance-tracker',
    pathway: 'OCD',
    title: 'Reassurance Tracker',
    description: 'Notice when you look for reassurance, who or what you ask, and how your distress changes before and after.',
    category: 'OCD',
    steps: [
      'Fill this in after a time you looked for reassurance.',
      'The aim is only to notice the pattern, not to change it yet.',
    ],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: "Notice the pattern only. Don't try to stop reassurance-seeking suddenly; plan any change with your therapist.",
    fields: [
      { key: 'question', label: 'What did you want reassurance about?', kind: 'text', required: true },
      { key: 'asked', label: 'Where did you look for it?', kind: 'choice', options: ['A family member', 'A friend', 'An internet search', 'Checking in my head', 'Somewhere else'], required: true },
      { key: 'timesToday', label: 'About how many times today?', kind: 'number', min: 0, max: 200 },
      { key: 'distressBefore', label: 'Distress before', ...DISTRESS, required: true },
      { key: 'distressAfter', label: 'Distress just after', ...DISTRESS, required: true },
      { key: 'reliefLasted', label: 'How long did the relief last?', kind: 'choice', options: ['No relief', 'A few minutes', 'About an hour', 'Most of the day', 'Not sure'] },
    ],
  },
  {
    slug: 'ocd-activity-planner',
    pathway: 'OCD',
    title: 'Daily Activity Planner',
    description: 'Plan up to three small, realistic things for today, so the day has room for study, rest and things that matter to you.',
    category: 'OCD',
    steps: [
      'Choose up to three small goals. Smaller is better.',
      'Come back later and note how the day went, if you like.',
    ],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: 'Keep goals small and kind. Doing less on a hard day is fine.',
    fields: [
      { key: 'goals', label: 'Small goals for today', kind: 'list', maxItems: 3, required: true },
      { key: 'rest', label: 'One restful or enjoyable thing', kind: 'text' },
      { key: 'managed', label: 'How many did you manage?', kind: 'choice', options: ['Not yet', 'None', 'Some', 'All of them'] },
      { key: 'reflection', label: 'How did the day go?', kind: 'longtext' },
    ],
  },
  // ------------------------------------------------------------ Bipolar
  {
    slug: 'bp-warning-signs',
    pathway: 'BIPOLAR',
    title: 'Early Warning Signs Plan',
    description: 'Write down your own early signs of a change in mood or energy, what helps, and who you can contact.',
    category: 'Bipolar',
    steps: [
      'Think about what you, or people close to you, notice first when things start to change.',
      'List what helps and who you trust. You can update this plan at any time.',
    ],
    duration: 15,
    difficulty: 'beginner',
    safetyNote: 'Review this plan with a clinician where possible. In an emergency, contact emergency services or the Umang helpline (0317-4288665).',
    fields: [
      { key: 'signsHigh', label: 'Early signs my mood or energy may be getting too high', kind: 'list', maxItems: 6, required: true, help: 'e.g. sleeping much less, talking faster, spending more' },
      { key: 'signsLow', label: 'Early signs my mood may be getting low', kind: 'list', maxItems: 6 },
      { key: 'helps', label: 'What helps me when I notice these signs', kind: 'longtext' },
      { key: 'contacts', label: 'Trusted people I can contact (name and number)', kind: 'list', maxItems: 4 },
      { key: 'professional', label: 'My professional contact', kind: 'text' },
    ],
  },
  {
    slug: 'bp-routine-planner',
    pathway: 'BIPOLAR',
    title: 'Healthy Routine Planner',
    description: 'Plan regular times for sleep, meals, study or work and rest. A steady routine can support wellbeing.',
    category: 'Bipolar',
    steps: ['Plan tomorrow, or today if it is still early.', 'Come back later and note how well the plan held.'],
    duration: 5,
    difficulty: 'beginner',
    safetyNote: 'Routine supports wellbeing but does not treat bipolar disorder on its own.',
    fields: [
      { key: 'wake', label: 'Planned wake-up time', kind: 'text', required: true, placeholder: 'e.g. 7:30' },
      { key: 'bed', label: 'Planned bedtime', kind: 'text', required: true, placeholder: 'e.g. 23:00' },
      { key: 'meals', label: 'Meal times', kind: 'list', maxItems: 4 },
      { key: 'work', label: 'Study or work time', kind: 'text' },
      { key: 'rest', label: 'Rest or calm activity', kind: 'text' },
      { key: 'keptTo', label: 'How well did you keep to it?', kind: 'choice', options: ['Not yet', 'Mostly', 'Partly', 'Not really'] },
    ],
  },
  {
    slug: 'bp-problem-solving',
    pathway: 'BIPOLAR',
    title: 'Problem-Solving Worksheet',
    description: 'Break an everyday problem into manageable steps: describe it, list options, weigh them, choose one small first step.',
    category: 'Bipolar',
    steps: ['Pick one everyday problem.', 'List options without judging them yet, then choose one and its first small step.'],
    duration: 15,
    difficulty: 'intermediate',
    safetyNote: 'If you feel unusually energetic, very high or very low, put big decisions (money, relationships, quitting) on hold and talk to someone you trust first.',
    fields: [
      { key: 'problem', label: 'The problem', kind: 'longtext', required: true },
      { key: 'options', label: 'Possible options', kind: 'list', maxItems: 5 },
      { key: 'weighing', label: 'Pros and cons of the options', kind: 'longtext' },
      { key: 'chosen', label: 'The option I will try', kind: 'text' },
      { key: 'firstStep', label: 'My first small step', kind: 'text' },
      { key: 'review', label: 'How did it go?', kind: 'longtext' },
    ],
  },
  {
    slug: 'bp-relapse-plan',
    pathway: 'BIPOLAR',
    title: 'Relapse Prevention Plan',
    description: 'Record your triggers, early signs, coping steps agreed with your clinician, the people to contact and your next follow-up.',
    category: 'Bipolar',
    steps: ['Fill this in with your clinician if you can.', 'Keep it somewhere you and the people you trust can find it.'],
    duration: 20,
    difficulty: 'intermediate',
    safetyNote: 'Make this plan with your clinician where possible. Never start, stop or change medication without talking to the prescriber.',
    fields: [
      { key: 'triggers', label: 'Things that can trigger a change for me', kind: 'list', maxItems: 6 },
      { key: 'earlySigns', label: 'My early warning signs', kind: 'list', maxItems: 6, required: true },
      { key: 'coping', label: 'Coping steps agreed with my clinician', kind: 'list', maxItems: 6 },
      { key: 'contacts', label: 'People to contact', kind: 'list', maxItems: 4 },
      { key: 'followUp', label: 'My next appointment or follow-up', kind: 'text' },
    ],
  },
];
