/**
 * Tests "Spot the thinking pattern" against two public, human-labelled datasets,
 * using the same prompt and model as the app. Nothing is trained.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/evaluate-thinking-patterns.ts <data-dir> <out.json>
 *
 * Answers are cached in <out.json>.predictions.json, so a run that meets Groq's
 * daily limit can be repeated the next day and carries on. Add --score to only
 * score what is cached.
 *
 * <data-dir> holds the two files, which are NOT kept in this repository:
 *  - distortions_test.json  huggingface.co/datasets/Psychotherapy-LLM/CBT-Bench (CC BY-NC 4.0, Zhang et al., NAACL 2025)
 *  - corpus.jsonl           huggingface.co/datasets/masked-kunsiquat/shreevastava-cognitive-distortions (data/corpus.jsonl;
 *                           Shreevastava & Foltz, CLPsych 2021)
 */
import 'dotenv/config';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { buildPatternPrompt, labelThought, MAX_PATTERNS, PATTERN_MODEL, THINKING_PATTERNS } from '../src/cbt/thinking-patterns';

type Item = { id: string; text: string; situation?: string; gold: string[] };
const IDS = THINKING_PATTERNS.map((p) => p.id);
const PER_GROUP = 50;

function cbtBench(dir: string): Item[] {
  return JSON.parse(readFileSync(join(dir, 'distortions_test.json'), 'utf8')).map((r: any) => ({
    id: `cbt-${r.id}`, text: r.thoughts, situation: r.situation, gold: r.distortions,
  }));
}

/** Fixed-seed sample: PER_GROUP posts with a pattern and PER_GROUP without. */
function shreevastava(dir: string): Item[] {
  const index: Record<number, string> = {
    0: 'all-or-nothing thinking', 1: 'overgeneralization', 2: 'mental filter', 4: 'mind reading', 5: 'fortune-telling',
    6: 'magnification', 7: 'emotional reasoning', 8: 'should statements', 9: 'labeling', 10: 'personalization',
  };
  const rows: Item[] = readFileSync(join(dir, 'corpus.jsonl'), 'utf8').trim().split('\n').map((l, i) => {
    const r = JSON.parse(l);
    return { id: `shr-${i}`, text: String(r.text).slice(0, 1000), gold: r.labels.flatMap((on: boolean, k: number) => (on && index[k] ? [index[k]] : [])) };
  });
  let seed = 20261217;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = (xs: Item[]) => xs.map((x) => [rand(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, PER_GROUP).map((x) => x[1]);
  return [...pick(rows.filter((r) => r.gold.length)), ...pick(rows.filter((r) => !r.gold.length))];
}

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : null);

function score(items: Item[], pred: Record<string, string[]>) {
  const withGold = items.filter((i) => i.gold.length);
  const none = items.filter((i) => !i.gold.length);
  let tp = 0, fp = 0, fn = 0;
  const perLabel = IDS.map((l) => {
    const t = items.filter((i) => i.gold.includes(l) && pred[i.id].includes(l)).length;
    const p = items.filter((i) => pred[i.id].includes(l)).length;
    const g = items.filter((i) => i.gold.includes(l)).length;
    tp += t; fp += p - t; fn += g - t;
    return { label: l, support: g, f1: pct(2 * t, p + g) };
  });
  const counted = perLabel.filter((x) => x.support);
  // Chance level: always offer the most common labels of this dataset.
  const common = [...perLabel].sort((a, b) => b.support - a.support).slice(0, MAX_PATTERNS).map((x) => x.label);
  const firstRight = withGold.filter((i) => i.gold.includes(pred[i.id][0])).length;
  return {
    items: items.length,
    atLeastOneSuggestionMatches: pct(withGold.filter((i) => pred[i.id].some((l) => i.gold.includes(l))).length, withGold.length),
    baselineAlwaysMostCommon: pct(withGold.filter((i) => common.some((l) => i.gold.includes(l))).length, withGold.length),
    firstSuggestionMatches: pct(firstRight, withGold.length),
    precision: pct(tp, tp + fp),
    recall: pct(tp, tp + fn),
    microF1: pct(2 * tp, 2 * tp + fp + fn),
    macroF1: Math.round((10 * counted.reduce((s, x) => s + (x.f1 ?? 0), 0)) / counted.length) / 10,
    noPatternCorrectlyLeftAlone: pct(none.filter((i) => !pred[i.id].length).length, none.length),
    perLabel,
  };
}

(async () => {
  const [dir, out, flag] = process.argv.slice(2);
  const sets = { cbtBench: cbtBench(dir), shreevastava: shreevastava(dir) };
  const cache = `${out}.predictions.json`;
  const pred: Record<string, string[]> = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {};
  const failed: Record<string, string> = {};
  for (const item of flag === '--score' ? [] : Object.values(sets).flat()) {
    for (let attempt = 0; !pred[item.id] && attempt < 6; attempt++) {
      try {
        pred[item.id] = await labelThought(item.text, item.situation, MAX_PATTERNS);
        delete failed[item.id];
      } catch (e) {
        failed[item.id] = (e as Error).message;
        await new Promise((r) => setTimeout(r, 12_000));
      }
    }
    writeFileSync(cache, JSON.stringify(pred));
    if (failed[item.id]) break; // out of quota: stop here, rerun later
  }
  // Items the model never answered are reported, not silently counted as right or wrong.
  const done = (xs: Item[]) => xs.filter((x) => pred[x.id]);
  const result = {
    model: PATTERN_MODEL, maxSuggestions: MAX_PATTERNS, date: new Date().toISOString().slice(0, 10), failed,
    totals: { cbtBench: sets.cbtBench.length, shreevastava: sets.shreevastava.length },
    cbtBench: score(done(sets.cbtBench), pred), shreevastava: score(done(sets.shreevastava), pred), prompt: buildPatternPrompt(MAX_PATTERNS),
  };
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, prompt: undefined }, null, 1));
})();
