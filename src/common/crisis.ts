/**
 * Shared keyword-based crisis detection, used by journal, chatbot, mood
 * check-ins and screening text analysis so all channels flag the same phrases.
 *
 * Deliberately over-sensitive: a false alarm costs a gentle helpline message,
 * a miss can cost far more. It is still only keyword matching, so phrasing it
 * has never seen (or heavy misspelling) can slip through.
 */
export const CRISIS_KEYWORDS = [
  // Thoughts of self-harm or suicide
  'suicide',
  'kill myself',
  'end my life',
  'want to die',
  'self harm',
  'cut myself',
  'hurt myself',
  'no reason to live',
  'hopeless',
  'worthless',
  // Thoughts of harming someone else
  'kill someone',
  'kill somebody',
  'kill everyone',
  'hurt someone',
  'hurt somebody',
  'want to murder',
  'going to murder',
  // Urdu and Roman Urdu (draft list, to be reviewed by a native-speaking clinician)
  'خودکشی',
  'خود کشی',
  'خود کو مار',
  'خود کو نقصان',
  'مرنا چاہتا',
  'مرنا چاہتی',
  'مر جانا چاہ',
  'جینے کی کوئی وجہ نہیں',
  'جان دے دوں',
  'khudkushi',
  'khud kushi',
  'khudkashi',
  'marna chahta',
  'marna chahti',
  'mar jana chahta',
  'mar jana chahti',
  'khud ko maar',
  'khud ko mar',
  'jaan de dun',
  'jaan de doon',
];

/**
 * Patterns for what plain phrases miss: common misspellings ("kil", "kils"),
 * any target pronoun ("kill you", "kill them") and chat shorthand.
 * Word boundaries keep e.g. "skills" from matching. "kms" is left out on
 * purpose: it is far more often kilometres than "kill myself".
 */
export const CRISIS_PATTERNS: RegExp[] = [
  /\bkil+s?\s+(my\s*self|me|you|u|him|her|them|ur?\s*self|everyone|every\s*one)\b/,
  /\bhurt\s+(you|u|him|her|them)\b/,
  // Third person, as a guardian or friend would write it ("she wants to kill herself", "he cuts himself")
  /\b(kil+s?|kil+ing|kil+ed|hurt(s|ing)?|harm(s|ing|ed)?|cut(s|ting)?)\s+(him|her|them|your|my)\s*sel(f|ves)\b/,
  /\bwants?\s+to\s+die\b/,
  /\b(end|ending|ended|take|taking|took)\s+(my|his|her|their)\s+(own\s+)?life\b/,
  /\bkys\b/, // "kill yourself"
  // Threats of sexual or physical violence against someone ("rape you", "stab him", "beat her up")
  /\b(rape|raping|r@pe|stab|stabbing|shoot|strangle|choke|murder)\s+(you|u|him|her|them|someone|somebody|some\s*one|everyone|every\s*one|people|ur?\s*self|my\s*self|me)\b/,
  /\bbeat\s+(you|u|him|her|them|someone|somebody|everyone)\s+up\b/,
  /\b(i'?ll|i will|i am going to|i'?m going to|i am gonna|i'?m gonna|gonna|i wanna|i want to)\s+rape\b/,
];

export function containsCrisisKeywords(text: string): boolean {
  const lower = text.toLowerCase();
  return CRISIS_KEYWORDS.some((kw) => lower.includes(kw)) || CRISIS_PATTERNS.some((re) => re.test(lower));
}
