import { escapeHtml } from 'src/common/mail.service';

/** A guardian gets at most one crisis email per patient in this window. */
export const GUARDIAN_ALERT_WINDOW_MS = 6 * 60 * 60 * 1000;

/** Longest excerpt of the patient's words put in an email. */
export const MAX_WORDS_IN_EMAIL = 2000;

const FAMILY_OR_HARM_BY_OTHERS =
  /\b(mum|mom|mummy|mommy|mama|mother|dad|daddy|papa|father|parents?|guardian|brother|sister|sibling|uncle|aunt|aunty|auntie|cousin|grand(?:ma|pa|mother|father)|husband|wife|family|ammi|amma|ami|abbu|abba|abu|baba|bhai|behen|baji|chacha|mamu|home|hits?|hitting|beats?|beating|beaten|abus(?:e|es|ed|ing|ive)|rape[ds]?|molest\w*|touch(?:es|ed|ing)? me|hurts? me|hurting me)\b/i;
const FAMILY_URDU = /امی|ابو|ماں|باپ|والد|بھائی|بہن|شوہر|بیوی|چچا|ماموں|گھر/;

/**
 * Whether a patient's own words should stay out of the guardian's email even
 * though they allowed them. If the text mentions family, home or being hurt by
 * someone, the reader could be part of the problem, and sending it could put the
 * patient in danger. The alert itself still goes out. Over-cautious on purpose.
 */
export function shouldWithholdWords(text: string, guardianName?: string | null): boolean {
  if (FAMILY_OR_HARM_BY_OTHERS.test(text) || FAMILY_URDU.test(text)) return true;
  const lower = text.toLowerCase();
  return (guardianName ?? '')
    .toLowerCase()
    .split(/\s+/)
    .some((part) => part.length >= 3 && lower.includes(part));
}

const wrap = (inner: string) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; background: #f9f9f9; border-radius: 12px;">
        ${inner}
        <p style="margin-top:24px; color:#6b7280; font-size:13px;">This message was generated automatically by BrainHealth. Please do not reply to it.</p>
      </div>`;

/** `words` is null when the patient did not allow them, or they were held back (the email does not say which). */
export function guardianCrisisEmail(input: { guardianName: string | null; patientName: string; words: string | null; when: Date }) {
  const to = input.guardianName || 'there';
  const time = input.when.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });
  const excerpt = input.words && input.words.length > MAX_WORDS_IN_EMAIL ? `${input.words.slice(0, MAX_WORDS_IN_EMAIL)}…` : input.words;
  const intro = `${input.patientName} may be going through a very difficult time (noticed on ${time}, Pakistan time). They chose you as someone to tell.`;
  const advice = [
    'Please contact them now, calmly. Listen first, and try not to blame or punish them.',
    'If they may be in danger, stay with them and go to the nearest emergency department. The Umang helpline is 0317-4288665.',
    'This was noticed automatically from their words or answers. It can be wrong, and it is not a diagnosis.',
  ];
  return {
    // No name in the subject: it can show on a lock screen.
    subject: 'BrainHealth: someone you support may need you',
    text: [`Hello ${to},`, '', intro, ...(excerpt ? ['', 'What they wrote:', excerpt] : []), '', ...advice].join('\n'),
    html: wrap(`<h2 style="color: #92400e;">Someone you support may need you</h2>
        <p>Hello ${escapeHtml(to)},</p>
        <p>${escapeHtml(intro)}</p>
        ${excerpt ? `<p><strong>What they wrote:</strong></p><blockquote style="margin:0; padding:12px 16px; background:#ffffff; border-left:4px solid #d97706; white-space:pre-wrap;">${escapeHtml(excerpt)}</blockquote>` : ''}
        ${advice.map((a) => `<p>${escapeHtml(a)}</p>`).join('\n        ')}`),
  };
}

export interface DailyNumbers {
  checkIns: number;
  mainMood: string | null;
  journalEntries: number;
  activities: number;
  neededSupport: boolean;
}

export function guardianDailyEmail(input: { guardianName: string | null; patientName: string; numbers: DailyNumbers }) {
  const to = input.guardianName || 'there';
  const n = input.numbers;
  const rows: [string, string][] = [
    ['Check-ins', String(n.checkIns)],
    ['Mood they chose most', n.mainMood ? n.mainMood.charAt(0).toUpperCase() + n.mainMood.slice(1).toLowerCase() : 'No check-in'],
    ['Journal entries', String(n.journalEntries)],
    ['Self-help activities', String(n.activities)],
  ];
  const intro = `Here is today's short summary for ${input.patientName}. It shows numbers only, never what they wrote.`;
  const support = 'They may have needed extra support today. Please check in with them kindly. The Umang helpline is 0317-4288665.';
  return {
    subject: 'BrainHealth: daily summary',
    text: [`Hello ${to},`, '', intro, '', ...rows.map(([k, v]) => `${k}: ${v}`), ...(n.neededSupport ? ['', support] : [])].join('\n'),
    html: wrap(`<h2 style="color: #4f46e5;">Daily summary</h2>
        <p>Hello ${escapeHtml(to)},</p>
        <p>${escapeHtml(intro)}</p>
        <table style="width:100%; border-collapse:collapse;">${rows.map(([k, v]) => `<tr><td style="padding:8px;"><strong>${escapeHtml(k)}</strong></td><td style="padding:8px;">${escapeHtml(v)}</td></tr>`).join('')}</table>
        ${n.neededSupport ? `<p style="color:#92400e;">${escapeHtml(support)}</p>` : ''}`),
  };
}
