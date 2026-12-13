import { QuestionnaireType } from 'src/types/enums';

/**
 * Fixed, standardized screening instruments. Item wording and answer options
 * are the published clinical text — do not reword. Scoring lives in scoring.ts.
 *
 * Sources:
 *  - PHQ-9:   Kroenke, Spitzer & Williams (2001), J Gen Intern Med 16(9).
 *  - GAD-7:   Spitzer, Kroenke, Williams & Löwe (2006), Arch Intern Med 166(10).
 *  - OCI-R:   Foa et al. (2002), Psychological Assessment 14(4).
 *  - DASS-21: Lovibond & Lovibond (1995), Manual for the DASS, 2nd ed.
 *  - MDQ:     Hirschfeld et al. (2000), Am J Psychiatry 157:1873-1875. Wording
 *             and scoring copied from the OHSU / CMS quality-measure reprint
 *             ("Adapted from Hirschfeld R, Williams J, Spitzer RL, et al.").
 *  - PQ-16:   Ising et al. (2012), Schizophrenia Bulletin 38(6):1288-1296.
 *  - HCL-32:  Angst et al. (2005), J Affect Disord 88(2):217-233.
 *
 * PQ-16 and HCL-32 (added 2026-12-13): `wordingCheck` is set because their item
 * text here has not yet been compared line by line with the published English
 * form. Check it (Clinician_Review_Pack.md) and then remove the flag; bump
 * SCORING_VERSION if any wording changes.
 */
export interface AnswerOption {
  value: number;
  label: string;
}

export interface InstrumentDefinition {
  type: QuestionnaireType;
  name: string;
  measures: string;
  instructions: string;
  /** Answer options shared by every item unless `itemOptions` overrides one. */
  options: AnswerOption[];
  items: string[];
  /** Per-item answer options, by 0-based item index (instruments whose items are not all on one scale). */
  itemOptions?: Record<number, AnswerOption[]>;
  /** Text the published form prints alongside the items (shown to the user verbatim). */
  note?: string;
  /** Set while the item text still has to be checked against the published form. */
  wordingCheck?: 'PENDING';
}

/** Answer options for item `index` of an instrument. */
export function optionsFor(def: InstrumentDefinition, index: number): AnswerOption[] {
  return def.itemOptions?.[index] ?? def.options;
}

const yesNo: AnswerOption[] = [
  { value: 1, label: 'Yes' },
  { value: 0, label: 'No' },
];

/** MDQ question 1 has 13 yes/no sub-items; questions 2-5 follow as items 14-17. */
export const MDQ_Q1_ITEMS = 13;

const frequency2Weeks = [
  { value: 0, label: 'Not at all' },
  { value: 1, label: 'Several days' },
  { value: 2, label: 'More than half the days' },
  { value: 3, label: 'Nearly every day' },
];

/**
 * Version of each instrument's item text + scoring rules as implemented here.
 * Stored on every response; bump it when the wording or scoring changes, so
 * results are only compared with results from the same version (report §8.3).
 */
export const SCORING_VERSION: Record<QuestionnaireType, string> = { PHQ9: '1', GAD7: '1', OCIR: '1', DASS21: '1', MDQ: '1', PQ16: '1', HCL32: '1' };

/** PQ-16: "false", or "true" plus how much distress it caused. Value 0 = false; 1-4 = true with distress none..severe. */
const PQ16_OPTIONS: AnswerOption[] = [
  { value: 0, label: 'False' },
  { value: 1, label: 'True: no distress' },
  { value: 2, label: 'True: mild distress' },
  { value: 3, label: 'True: moderate distress' },
  { value: 4, label: 'True: severe distress' },
];

export const INSTRUMENTS: Record<QuestionnaireType, InstrumentDefinition> = {
  PHQ9: {
    type: 'PHQ9',
    name: 'PHQ-9',
    measures: 'Depression symptoms',
    instructions:
      'Over the last 2 weeks, how often have you been bothered by any of the following problems?',
    options: frequency2Weeks,
    items: [
      'Little interest or pleasure in doing things',
      'Feeling down, depressed, or hopeless',
      'Trouble falling or staying asleep, or sleeping too much',
      'Feeling tired or having little energy',
      'Poor appetite or overeating',
      'Feeling bad about yourself — or that you are a failure or have let yourself or your family down',
      'Trouble concentrating on things, such as reading the newspaper or watching television',
      'Moving or speaking so slowly that other people could have noticed? Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual',
      'Thoughts that you would be better off dead, or of hurting yourself in some way',
    ],
  },
  GAD7: {
    type: 'GAD7',
    name: 'GAD-7',
    measures: 'Anxiety symptoms',
    instructions:
      'Over the last 2 weeks, how often have you been bothered by the following problems?',
    options: frequency2Weeks,
    items: [
      'Feeling nervous, anxious, or on edge',
      'Not being able to stop or control worrying',
      'Worrying too much about different things',
      'Trouble relaxing',
      'Being so restless that it is hard to sit still',
      'Becoming easily annoyed or irritable',
      'Feeling afraid, as if something awful might happen',
    ],
  },
  OCIR: {
    type: 'OCIR',
    name: 'OCI-R',
    measures: 'Obsessive-compulsive symptoms',
    instructions:
      'The following statements refer to experiences that many people have in their everyday lives. Select the number that best describes how much that experience has DISTRESSED or BOTHERED you during the PAST MONTH.',
    options: [
      { value: 0, label: 'Not at all' },
      { value: 1, label: 'A little' },
      { value: 2, label: 'Moderately' },
      { value: 3, label: 'A lot' },
      { value: 4, label: 'Extremely' },
    ],
    items: [
      'I have saved up so many things that they get in the way.',
      'I check things more often than necessary.',
      'I get upset if objects are not arranged properly.',
      'I feel compelled to count while I am doing things.',
      'I find it difficult to touch an object when I know it has been touched by strangers or certain people.',
      'I find it difficult to control my own thoughts.',
      "I collect things I don't need.",
      'I repeatedly check doors, windows, drawers, etc.',
      'I get upset if others change the way I have arranged things.',
      'I feel I have to repeat certain numbers.',
      'I sometimes have to wash or clean myself simply because I feel contaminated.',
      'I am upset by unpleasant thoughts that come into my mind against my will.',
      'I avoid throwing things away because I am afraid I might need them later.',
      'I repeatedly check gas and water taps and light switches after turning them off.',
      'I need things to be arranged in a particular way.',
      'I feel that there are good and bad numbers.',
      'I wash my hands more often and longer than necessary.',
      'I frequently get nasty thoughts and have difficulty in getting rid of them.',
    ],
  },
  DASS21: {
    type: 'DASS21',
    name: 'DASS-21',
    measures: 'Depression, anxiety and stress',
    instructions:
      'Please read each statement and select a number that indicates how much the statement applied to you over the PAST WEEK.',
    options: [
      { value: 0, label: 'Did not apply to me at all' },
      { value: 1, label: 'Applied to me to some degree, or some of the time' },
      {
        value: 2,
        label:
          'Applied to me to a considerable degree, or a good part of the time',
      },
      { value: 3, label: 'Applied to me very much, or most of the time' },
    ],
    items: [
      'I found it hard to wind down',
      'I was aware of dryness of my mouth',
      "I couldn't seem to experience any positive feeling at all",
      'I experienced breathing difficulty (e.g. excessively rapid breathing, breathlessness in the absence of physical exertion)',
      'I found it difficult to work up the initiative to do things',
      'I tended to over-react to situations',
      'I experienced trembling (e.g. in the hands)',
      'I felt that I was using a lot of nervous energy',
      'I was worried about situations in which I might panic and make a fool of myself',
      'I felt that I had nothing to look forward to',
      'I found myself getting agitated',
      'I found it difficult to relax',
      'I felt down-hearted and blue',
      'I was intolerant of anything that kept me from getting on with what I was doing',
      'I felt I was close to panic',
      'I was unable to become enthusiastic about anything',
      "I felt I wasn't worth much as a person",
      'I felt that I was rather touchy',
      'I was aware of the action of my heart in the absence of physical exertion (e.g. sense of heart rate increase, heart missing a beat)',
      'I felt scared without any good reason',
      'I felt that life was meaningless',
    ],
  },
  MDQ: {
    type: 'MDQ',
    name: 'MDQ',
    measures: 'Past periods of elevated or irritable mood (bipolar-related experiences)',
    instructions:
      'Check the answer that best applies to you. Please answer each question as best you can.\n\n1. Has there ever been a period of time when you were not your usual self and…',
    options: yesNo,
    items: [
      '…you felt so good or so hyper that other people thought you were not your normal self or you were so hyper that you got into trouble?',
      '…you were so irritable that you shouted at people or started fights or arguments?',
      '…you felt much more self-confident than usual?',
      '…you got much less sleep than usual and found you didn’t really miss it?',
      '…you were much more talkative or spoke faster than usual?',
      '…thoughts raced through your head or you couldn’t slow your mind down?',
      '…you were so easily distracted by things around you that you had trouble concentrating or staying on track?',
      '…you had much more energy than usual?',
      '…you were much more active or did many more things than usual?',
      '…you were much more social or outgoing than usual, for example, you telephoned friends in the middle of the night?',
      '…you were much more interested in sex than usual?',
      '…you did things that were unusual for you or that other people might have thought were excessive, foolish, or risky?',
      '…spending money got you or your family in trouble?',
      '2. If you checked YES to more than one of the above, have several of these ever happened during the same period of time? Please check 1 response only.',
      '3. How much of a problem did any of these cause you — like being able to work; having family, money, or legal troubles; getting into arguments or fights? Please check 1 response only.',
      '4. Have any of your blood relatives (ie, children, siblings, parents, grandparents, aunts, uncles) had manic-depressive illness or bipolar disorder?',
      '5. Has a health professional ever told you that you have manic-depressive illness or bipolar disorder?',
    ],
    itemOptions: {
      14: [
        { value: 0, label: 'No problem' },
        { value: 1, label: 'Minor problem' },
        { value: 2, label: 'Moderate problem' },
        { value: 3, label: 'Serious problem' },
      ],
    },
    note:
      'This questionnaire should be used as a starting point. It is not a substitute for a full medical evaluation. Bipolar disorder is a complex illness, and an accurate, thorough diagnosis can only be made through a personal evaluation by your doctor.',
  },
  PQ16: {
    type: 'PQ16',
    name: 'PQ-16',
    measures: 'Unusual experiences over the past month (a screen for whether a further assessment may help)',
    instructions:
      'Please read each statement and indicate whether it was true or false for you during the past month. If it was true, also say how much distress it caused you.',
    options: PQ16_OPTIONS,
    items: [
      'I feel uninterested in the things I used to enjoy.',
      'I often seem to live through events exactly as they happened before (déjà vu).',
      'I sometimes smell or taste things that other people can’t smell or taste.',
      'I often hear unusual sounds like banging, clicking, hissing, clapping or ringing in my ears.',
      'I have been confused at times whether something I experienced was real or imaginary.',
      'When I look at a person, or look at myself in a mirror, I have seen the face change right in front of me.',
      'I get extremely anxious when meeting people for the first time.',
      'I have seen things that other people apparently can’t see.',
      'My thoughts are sometimes so strong that I can almost hear them.',
      'I sometimes see special meanings in advertisements, shop windows, or in the way things are arranged around me.',
      'Sometimes I have felt that I’m not in control of my own ideas or thoughts.',
      'Sometimes I feel suddenly distracted by distant sounds that I am not normally aware of.',
      'I have heard things other people can’t hear like voices of people whispering or talking.',
      'I often feel that others have it in for me.',
      'I have had the sense that some person or force is around me, even though I could not see anyone.',
      'I feel that parts of my body have changed in some way, or that parts of my body are working differently than before.',
    ],
    note: 'These experiences are common and have many causes, such as stress, lack of sleep, illness or substances. This is a screening questionnaire, not a diagnosis.',
    wordingCheck: 'PENDING',
  },
  HCL32: {
    type: 'HCL32',
    name: 'HCL-32',
    measures: 'Past "high" periods of raised mood or energy (hypomanic symptoms)',
    instructions:
      'Please try to remember a period when you were in a "high" state. How did you feel then? Please answer all these statements independently of your present condition.\n\nIn such a state:',
    options: yesNo,
    items: [
      'I need less sleep',
      'I feel more energetic and more active',
      'I am more self-confident',
      'I enjoy my work more',
      'I am more sociable (make more phone calls, go out more)',
      'I want to travel and/or do travel more',
      'I tend to drive faster or take more risks when driving',
      'I spend more money/too much money',
      'I take more risks in my daily life (in my work and/or other activities)',
      'I am physically more active (sport etc.)',
      'I plan more activities or projects',
      'I have more ideas, I am more creative',
      'I am less shy or inhibited',
      'I wear more colourful and more extravagant clothes/make-up',
      'I want to meet or actually do meet more people',
      'I am more interested in sex, and/or have increased sexual desire',
      'I am more flirtatious and/or am more sexually active',
      'I talk more',
      'I think faster',
      'I make more jokes or puns when I am talking',
      'I am more easily distracted',
      'I engage in lots of new things',
      'My thoughts jump from topic to topic',
      'I do things more quickly and/or more easily',
      'I am more impatient and/or get irritable more easily',
      'I can be exhausting or irritating for others',
      'I get into more quarrels',
      'My mood is higher, more optimistic',
      'I drink more coffee',
      'I smoke more cigarettes',
      'I drink more alcohol',
      'I take more drugs (sedatives, anti-anxiety pills, stimulants …)',
    ],
    note: 'A high score suggests a professional assessment may help. It is not a diagnosis of bipolar disorder.',
    wordingCheck: 'PENDING',
  },
};
