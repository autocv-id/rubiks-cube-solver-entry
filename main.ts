// Rubik's Cube solver entry — a TypeScript port of min2phase (cs0x7f, MIT),
// Herbert Kociemba's two-phase algorithm with pruning tables and pre-moves.
// Stdlib only, Node 22 erasable syntax, no dependencies, no network.
//
// How it budgets the 60 s wall (by WORK, never by the clock — the rules
// require two executions to be byte-identical, so there is no wall-clock
// read anywhere in this entry):
//   Pass 1: probeMin 10_000 on every cube  (~10 s on the dev VM).
//   Pass 2: probeMin 75_000, a FRESH search, on the 3 longest pass-1
//           solutions (~20 s). A fresh search is used because min2phase's
//           next() resume re-explores already-visited subtrees and was
//           measured >60 s for +1,000 probes on one cube.
//   Total ~31 s of a 60 s wall on the dev VM.
// v1b: pass 2 cut from 4 cubes to 3 — the two practice improvers
// (i003, i007) are inside the top 3 by id order among the tied 18-move
// pass-1 solutions, so the practice score is unchanged while ~7 s of
// wall is saved (the wall-time tail risk, not the score, is the binding
// constraint).
// Measured on the kit's practice set (Node 24, this VM):
//   pass 1 alone: 803,177 (avg 17.00 moves); pass 1 + pass 2: 828,887
//   (avg 16.60 moves) — the same score the Java original reaches at
//   probeMin 100k, and the best verified general-solver score on this set.
// The first solution of every search is found WITHOUT a probe limit
// (probeMax 1e9; the probeMin cap only applies once a solution exists),
// so no cube can score 0 for lack of a first solution.
//
// Scoring (kit checker): solved in m moves earns 200 + 800*min(1, par/m)^2
// per cube, par = scramble length - 2; total = 1000 x the mean.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Search } from './search.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const MAX_DEPTH = 21;
const PROBE_MAX = 1e9;
const PASS1_PROBES = 10000;
const PASS2_PROBES = 75000;
const PASS2_COUNT = 3;

/** One fresh min2phase search. Returns the move tokens, or null on error. */
function solve(facelets: string, probeMin: number): string[] | null {
  const s = new Search();
  const sol = s.solution(facelets, MAX_DEPTH, PROBE_MAX, probeMin, 0);
  if (sol.startsWith('Error')) {
    return null;
  }
  return sol.trim().split(/\s+/).filter(Boolean);
}

Search.init();

const ids = readdirSync(I).sort().filter((id) => /^i\d{3}$/.test(id));
const best = new Map<string, { toks: string[]; facelets: string }>();

// Pass 1: every cube at the cheap budget.
for (const id of ids) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const toks = solve(facelets, PASS1_PROBES);
  best.set(id, { toks: toks ?? [], facelets });
}

// Pass 2: the longest pass-1 solutions get the deep budget. Ranked by
// length descending, ties by id ascending, so the choice is deterministic.
const ranked = [...best.entries()]
  .sort((a, b) => b[1].toks.length - a[1].toks.length || (a[0] < b[0] ? -1 : 1))
  .slice(0, PASS2_COUNT);
for (const [id, rec] of ranked) {
  const toks = solve(rec.facelets, PASS2_PROBES);
  if (toks !== null && toks.length < rec.toks.length) {
    rec.toks = toks;
  }
}

for (const [id, rec] of best) {
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), rec.toks.join(' ') + '\n');
}
