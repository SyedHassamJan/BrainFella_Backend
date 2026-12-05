/**
 * Form definitions for structured CBT activities. One generic validator and one
 * generic mobile form handle every activity, so adding an activity is content,
 * not code. Answers are stored exactly as the patient entered them.
 */
export type FieldKind = 'text' | 'longtext' | 'scale' | 'number' | 'choice' | 'list';

export interface ActivityField {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  help?: string;
  placeholder?: string;
  /** scale / number bounds (scale: integers; number: any number, e.g. hours of sleep). */
  min?: number;
  max?: number;
  /** Labels for the two ends of a scale, e.g. ["None", "Extreme"]. */
  ends?: [string, string];
  /** choice options. */
  options?: string[];
  /** list: most items allowed. */
  maxItems?: number;
}

export type ActivityAnswers = Record<string, string | number | string[]>;

const LIMITS = { text: 300, longtext: 3000, listItem: 300 };

export interface CleanResult {
  answers: ActivityAnswers;
  /** Every piece of free text, for the shared crisis check. */
  texts: string[];
}

/** Validates `raw` against `fields`. Throws a readable message string on bad input. */
export function cleanActivityAnswers(fields: ActivityField[], raw: unknown): CleanResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw 'answers must be an object';
  const input = raw as Record<string, unknown>;
  const known = new Set(fields.map((f) => f.key));
  for (const key of Object.keys(input)) if (!known.has(key)) throw `Unknown field "${key}"`;

  const answers: ActivityAnswers = {};
  const texts: string[] = [];
  for (const f of fields) {
    const v = input[f.key];
    const empty = v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.some((x) => typeof x === 'string' && x.trim()));
    if (empty) {
      if (f.required) throw `"${f.label}" is required`;
      continue;
    }
    switch (f.kind) {
      case 'text':
      case 'longtext': {
        if (typeof v !== 'string') throw `"${f.label}" must be text`;
        const s = v.trim();
        if (s.length > LIMITS[f.kind]) throw `"${f.label}" is too long (at most ${LIMITS[f.kind]} characters)`;
        answers[f.key] = s;
        texts.push(s);
        break;
      }
      case 'scale':
      case 'number': {
        if (typeof v !== 'number' || !Number.isFinite(v)) throw `"${f.label}" must be a number`;
        if (f.kind === 'scale' && !Number.isInteger(v)) throw `"${f.label}" must be a whole number`;
        if ((f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max)) {
          throw `"${f.label}" must be between ${f.min} and ${f.max}`;
        }
        answers[f.key] = v;
        break;
      }
      case 'choice': {
        if (typeof v !== 'string' || !f.options?.includes(v)) throw `"${f.label}" must be one of: ${f.options?.join(', ')}`;
        answers[f.key] = v;
        break;
      }
      case 'list': {
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw `"${f.label}" must be a list of text`;
        const items = (v as string[]).map((x) => x.trim()).filter(Boolean);
        if (f.maxItems && items.length > f.maxItems) throw `"${f.label}" allows at most ${f.maxItems} items`;
        if (items.some((x) => x.length > LIMITS.listItem)) throw `Each item in "${f.label}" must be at most ${LIMITS.listItem} characters`;
        answers[f.key] = items;
        texts.push(...items);
        break;
      }
    }
  }
  return { answers, texts };
}
