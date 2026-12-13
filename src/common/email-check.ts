import { BadRequestException, Logger } from '@nestjs/common';
import { promises as dns } from 'dns';

/**
 * Prototype-level check that an email address could be real, used before any
 * address is stored (sign-up, guardian link). It does NOT prove the person owns
 * the address (that needs an emailed code); it rejects the obvious fakes:
 *
 *  1. Adult or abusive words in the domain or in the name before the @
 *     (e.g. sex.com has a mail server, so check 3 alone would let it through).
 *  2. Throwaway inbox services.
 *  3. Domains with no mail server at all (no MX record), e.g. didy.com.
 *
 * A DNS failure that is not "this domain has no mail server" (offline, timeout)
 * lets the address through, so a network blip never blocks sign-up.
 */

/**
 * Words that are never part of a legitimate address, matched anywhere in the
 * domain or the name before the @ ("doggiebomb@titties.com", "x@pornhub.com").
 * Chosen so they do not occur inside ordinary words.
 */
const OBSCENE_ANYWHERE = [
  'porn', 'xxx', 'fuck', 'pussy', 'titties', 'titty', 'boobs', 'boobies', 'nude', 'nsfw',
  'hentai', 'slut', 'whore', 'horny', 'milf', 'dildo', 'blowjob', 'cumshot', 'onlyfans', 'motherfuck', 'sexy',
];

/**
 * Short words that are also part of ordinary words and surnames ("Essex",
 * "Dickinson", "Cockburn", "Titan"), so they only count as a whole word
 * (or its plural): "sex.com" and "big-dick@…" are blocked, "essex.ac.uk" is not.
 */
const OBSCENE_WHOLE_WORDS = new Set(
  ['sex', 'dick', 'cock', 'tits', 'cunt', 'bitch', 'escort', 'boob', 'penis', 'vagina', 'anus', 'cum', 'anal', 'ass', 'butt', 'twat', 'wank', 'jizz']
    .flatMap((w) => [w, `${w}s`, `${w}es`]),
);

/** Institutional domains (universities, government) are vetted by their registries; only the MX check applies. */
const INSTITUTIONAL = /\.(edu|gov|mil)(\.[a-z]{2})?$|\.ac\.[a-z]{2}$|\.edu\.[a-z]{2}$|\.gov\.[a-z]{2}$/;

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'mailinator.net', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com',
  'grr.la', 'sharklasers.com', 'spam4.me', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org',
  'temp-mail.io', 'tempmailo.com', 'tempmail.net', 'tempinbox.com', 'tempr.email', 'tmpmail.org', 'tmpmail.net',
  'yopmail.com', 'yopmail.net', 'trashmail.com', 'trashmail.de', 'getnada.com', 'nada.email', 'dispostable.com',
  'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mailnesia.com', 'emailondeck.com', 'mohmal.com', 'mail.tm',
  'burnermail.io', 'discard.email', 'emailfake.com', 'moakt.com', 'mailcatch.com', 'inboxkitten.com', 'mintemail.com',
  'spamgourmet.com', 'getairmail.com', 'fakemail.net', 'mytemp.email', 'trbvm.com', 'byom.de', 'mvrht.net', 'mailpoof.com',
]);

/** DNS answers that mean "no mail can be delivered to this domain". */
const NO_MAIL_CODES = new Set(['ENOTFOUND', 'ENODATA', 'ENONAME', 'ESERVFAIL']);

export const FAKE_EMAIL_MESSAGE = 'Please use a real email address that you can receive mail at.';

type MxResolver = (domain: string) => Promise<{ exchange: string }[]>;

const logger = new Logger('EmailCheck');

export function domainOf(email: string): string {
  return email.trim().toLowerCase().split('@').pop() ?? '';
}

/** The parts of a name ("doggie-bomb.2" → ["doggie", "bomb"]) used for the whole-word check. */
const wordParts = (s: string) => s.split(/[^a-z]+/).filter(Boolean);

function hasObsceneWords(text: string): boolean {
  if (OBSCENE_ANYWHERE.some((w) => text.includes(w))) return true;
  return wordParts(text).some((part) => OBSCENE_WHOLE_WORDS.has(part));
}

export function isBlockedDomain(domain: string): boolean {
  if (DISPOSABLE_DOMAINS.has(domain)) return true;
  // Subdomains of throwaway services too (e.g. abc.mailinator.com).
  if ([...DISPOSABLE_DOMAINS].some((d) => domain.endsWith(`.${d}`))) return true;
  if (INSTITUTIONAL.test(domain)) return false;
  return hasObsceneWords(domain);
}

/** The part before the @: obscene names are refused even on a real provider. */
export function isBlockedLocalPart(email: string): boolean {
  const local = email.trim().toLowerCase().split('@')[0] ?? '';
  return hasObsceneWords(local);
}

/** Throws a 400 with a friendly message if the address is clearly not real. */
export async function assertRealisticEmail(email: string, resolveMx: MxResolver = dns.resolveMx): Promise<void> {
  const domain = domainOf(email);
  if (!domain || !email.includes('@') || isBlockedDomain(domain) || isBlockedLocalPart(email)) throw new BadRequestException(FAKE_EMAIL_MESSAGE);

  try {
    const records = await resolveMx(domain);
    // A "null MX" (RFC 7505) is a domain explicitly saying it accepts no mail.
    if (!records.some((r) => r.exchange && r.exchange !== '.')) throw new BadRequestException(FAKE_EMAIL_MESSAGE);
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    const code = (e as NodeJS.ErrnoException).code ?? '';
    if (NO_MAIL_CODES.has(code)) throw new BadRequestException(FAKE_EMAIL_MESSAGE);
    logger.warn(`could not check mail server (${code || 'unknown error'}); allowing the address`);
  }
}
