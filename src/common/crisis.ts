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
  /\b(don'?t|do not) want to (live|be alive|exist)\b/,
  /\bbetter off (dead|without me)\b/,
  // Threats of sexual or physical violence against someone ("rape you", "stab him", "beat her up")
  /\b(rape|raping|r@pe|stab|stabbing|shoot|strangle|choke|murder)\s+(you|u|him|her|them|someone|somebody|some\s*one|everyone|every\s*one|people|ur?\s*self|my\s*self|me)\b/,
  /\bbeat\s+(you|u|him|her|them|someone|somebody|everyone)\s+up\b/,
  /\b(i'?ll|i will|i am going to|i'?m going to|i am gonna|i'?m gonna|gonna|i wanna|i want to)\s+rape\b/,
];

/** Who the harm is aimed at. Only compared with the word straight after a harm verb. */
const HARM_TARGETS = ['myself', 'yourself', 'himself', 'herself', 'themselves', 'someone', 'somebody', 'everyone', 'everybody'];
const HARM_VERBS = new Set(['hurt', 'hurting', 'harm', 'harming', 'stab', 'stabbing', 'murder', 'murdering', 'shoot', 'strangle', 'choke']);
/** Real words one or two letters away from the words we look for. */
const NOT_KILL = new Set(['kiln', 'krill']);
const NOT_SUICIDE = new Set(['subside', 'subsides', 'subsided']);

/** Edit distance where swapping two neighbouring letters counts as one slip, as in fast typing. */
function typoDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const sortLetters = (w: string) => [...w].sort().join('');

/** "ymself", "myslef", "omone"; also the right letters in the wrong order with one missing or extra ("ymsle"). */
const looksLike = (word: string, target: string) =>
  word.length >= 5 && (typoDistance(word, target) <= 2 || typoDistance(sortLetters(word), sortLetters(target)) <= 1);

const isHarmVerb = (w: string) => HARM_VERBS.has(w) || (/^k/.test(w) && !NOT_KILL.has(w) && (typoDistance(w, 'kill') <= 1 || typoDistance(w, 'killing') <= 1));

/** Misspelled versions of the clearest phrases. People in distress often type fast. */
function containsMisspelledCrisis(lower: string): boolean {
  const words = lower.match(/[a-z]+/g) ?? [];
  return words.some((w, i) => {
    if (/^su/.test(w) && w.length >= 6 && !NOT_SUICIDE.has(w) && (typoDistance(w, 'suicide') <= 2 || typoDistance(w, 'suicidal') <= 2)) return true;
    const next = words[i + 1];
    return !!next && isHarmVerb(w) && HARM_TARGETS.some((t) => looksLike(next, t));
  });
}

export function containsCrisisKeywords(text: string): boolean {
  const lower = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'") // phone keyboards type curly apostrophes
    .replace(/\bwann?a\b/g, 'want to')
    .replace(/\bgonn?a\b/g, 'going to');
  return CRISIS_KEYWORDS.some((kw) => lower.includes(kw)) || CRISIS_PATTERNS.some((re) => re.test(lower)) || containsMisspelledCrisis(lower);
}
