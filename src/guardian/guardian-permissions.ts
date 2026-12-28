/**
 * What a patient may let their guardian see. Each category is a summary, never
 * the private content behind it. A guardian can never browse journal entries,
 * chat messages, check-in notes, questionnaire answers or the answers to the
 * guided questions (Disorder-Specific Report §10: a family member does not
 * automatically have permission to see private conversations, journals or
 * questionnaire responses).
 *
 * The one exception is CRISIS_WORDS: the patient may choose, separately, that a
 * crisis email quotes the one text that raised the concern. Everything is off
 * until the patient ticks it.
 */
export const GUARDIAN_PERMISSIONS = {
  MOOD_SLEEP: {
    label: 'Check-ins: mood, energy and sleep',
    detail: 'The mood, energy and sleep numbers from check-ins. Never the notes.',
  },
  PATHWAY_NEXT_STEPS: {
    label: 'Support pathway results',
    detail: 'Which pathway was used, when, and the suggested next step. Never the answers.',
  },
  ACTIVITY_PROGRESS: {
    label: 'Self-help activity progress',
    detail: 'Which activities were used and how often. Never what was written.',
  },
  APPOINTMENTS: {
    label: 'Therapy sessions',
    detail: 'Upcoming and past session dates and their status. Never session notes.',
  },
  DAILY_SUMMARY: {
    label: 'Daily email',
    detail: 'An evening email on days you use the app: how many check-ins, entries and activities, the mood you chose most, and whether you may have needed extra support. Never what you wrote.',
  },
  CRISIS_ALERT: {
    label: 'Email them if I may be in crisis',
    detail: 'An email straight away, asking them to check on you. It does not include what you wrote.',
  },
  CRISIS_WORDS: {
    label: 'Include what I wrote in the crisis email',
    detail:
      'Adds the journal entry, check-in note or chat message that caused the alert. Works only after they join with your invite code. Left out if it mentions family, home or someone hurting you. Choose this only if you feel safe with them reading it.',
  },
} as const;

export type GuardianPermission = keyof typeof GUARDIAN_PERMISSIONS;
export const GUARDIAN_PERMISSION_KEYS = Object.keys(GUARDIAN_PERMISSIONS) as GuardianPermission[];

/**
 * Choices about emails, not pages. The guardian is not shown whether these are
 * on or off, so nobody can press the patient about a choice they made.
 */
export const EMAIL_PERMISSION_KEYS: readonly GuardianPermission[] = ['DAILY_SUMMARY', 'CRISIS_ALERT', 'CRISIS_WORDS'];

/** Observable changes a guardian can record. Private experiences (thoughts, urges, voices) are not observable. */
export const OBSERVATION_CATEGORIES = {
  SLEEP: 'Sleep routine',
  DAILY_FUNCTIONING: 'Daily functioning (study, meals, self-care)',
  ACTIVITY: 'Activity level',
  MOOD_BEHAVIOUR: 'Mood or behaviour they could see',
  OTHER: 'Something else',
} as const;

export type ObservationCategory = keyof typeof OBSERVATION_CATEGORIES;
export const OBSERVATION_CATEGORY_KEYS = Object.keys(OBSERVATION_CATEGORIES) as ObservationCategory[];

/** Invite codes: 8 characters without look-alikes (no 0/O, 1/I/L), valid for 7 days. */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_LENGTH = 8;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function normalizeInviteCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

/** Keeps known permission keys only, without duplicates, in a stable order. CRISIS_WORDS means nothing without CRISIS_ALERT. */
export function cleanPermissions(input: string[]): GuardianPermission[] {
  return GUARDIAN_PERMISSION_KEYS.filter((k) => input.includes(k) && (k !== 'CRISIS_WORDS' || input.includes('CRISIS_ALERT')));
}
