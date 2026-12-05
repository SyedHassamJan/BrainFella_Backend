/**
 * Sleep-change flag for human review (Disorder-Specific Report, bipolar
 * "Mood, Energy and Sleep Chart": tracking is not diagnosis; flag major sleep
 * reduction for human review). A fixed, documented rule, not a model:
 *
 *   3 or more check-ins in the last 7 days with under 5 hours of sleep.
 *
 * It never tells the patient they are unwell; it asks a person (their linked
 * therapist, and their guardian if they chose to share sleep) to check in.
 */
export const SLEEP_SHORT_HOURS = 5;
export const SLEEP_WINDOW_DAYS = 7;
export const SLEEP_SHORT_NIGHTS = 3;
/** Each recipient is alerted at most once per patient in this window. */
export const SLEEP_ALERT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function shouldFlagSleep(recentSleepHours: (number | null)[]): boolean {
  return recentSleepHours.filter((h) => h !== null && h < SLEEP_SHORT_HOURS).length >= SLEEP_SHORT_NIGHTS;
}

export const SLEEP_NOTICE =
  'You have logged less than 5 hours of sleep several times this week. Big changes in sleep are worth talking about with a professional, even if you feel fine. If you share your records with a therapist, they have been asked to check in.';
