/**
 * What a patient may let their guardian see. Each category is a summary, never
 * the private content behind it. Journal entries, chat messages, check-in notes,
 * questionnaire answers and the answers to the guided questions are NEVER
 * shareable with a guardian (Disorder-Specific Report §10: a family member does
 * not automatically have permission to see private conversations, journals or
 * questionnaire responses).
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
} as const;

export type GuardianPermission = keyof typeof GUARDIAN_PERMISSIONS;
export const GUARDIAN_PERMISSION_KEYS = Object.keys(GUARDIAN_PERMISSIONS) as GuardianPermission[];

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

/** Keeps known permission keys only, without duplicates, in a stable order. */
export function cleanPermissions(input: string[]): GuardianPermission[] {
  return GUARDIAN_PERMISSION_KEYS.filter((k) => input.includes(k));
}
