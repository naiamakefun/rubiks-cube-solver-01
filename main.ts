// rubiks-cube-solver-01: Kociemba two-phase solver, written from scratch in this session.
// Reads $MAKEFUN_INPUT_DIR/*/cube.txt (10 instances), writes $MAKEFUN_OUTPUT_DIR/<id>/solution.txt
// (whitespace-separated moves in the half-turn metric, at most 1,024 bytes).
//
// Design: an improving two-phase search (solver.mjs) over six views of each cube (the cube,
// its inverse, and the cube conjugated by a whole-cube X or Z rotation, each also inverted),
// keeping the shortest solution found. A main pass banks a solution for every cube; a deep
// pass then improves the worst cubes (longest solutions first) with the idle and depth caps
// off. Every budget is a node count, never the clock, so two runs write byte-identical output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solveWithViews, DEEP_VIEWS } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budgets (counts, never wall-clock). The main pass banks a solution of at most 22
// moves for every cube; the deep pass improves the worst cubes within the set budget.
const MAIN_BUDGET = { total: 8_000_000, idleCap: 4_000_000, depthCap: 8_000_000 };
const DEEP_BUDGET = { total: 60_000_000, idleCap: Infinity, depthCap: Infinity };
const DEEP_PER_CUBE = 110_000_000;
const DEEP_PER_SET = 200_000_000;
const RESCUE_BUDGET = { total: 40_000_000, idleCap: 20_000_000, depthCap: 40_000_000 };

initTables();

const ids = readdirSync(I).sort();
const results = [];
for (const id of ids) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let r = solveWithViews(cube, { maxLength: 22, budget: MAIN_BUDGET });
  if (!r.moves) {
    // Rescue: a solution within 22 moves almost always exists; if the main pass's budget
    // ran out first, retry longer and wider rather than leave the cube unanswered.
    r = solveWithViews(cube, { maxLength: 26, budget: RESCUE_BUDGET });
  }
  results.push({ id, cube, moves: r.moves, nodes: r.nodes });
}

// Deep pass: worst cubes first (longest solution, then id order, so the order is fixed),
// improving on the banked solution with the caps off, within the per-cube and set budgets.
const deep = results
  .filter((r) => r.moves && r.moves.length >= 18)
  .sort((a, b) => b.moves.length - a.moves.length || (a.id < b.id ? -1 : 1));
let deepSpent = 0;
for (const r of deep) {
  if (deepSpent >= DEEP_PER_SET) break;
  const before = r.moves.length;
  const d = solveWithViews(r.cube, {
    maxLength: before,
    budget: DEEP_BUDGET,
    seed: r.moves,
    maxNodes: Math.min(DEEP_PER_CUBE, DEEP_PER_SET - deepSpent),
    views: DEEP_VIEWS,
  });
  deepSpent += d.nodes;
  if (d.moves && d.moves.length < before) r.moves = d.moves;
  r.nodes += d.nodes;
}

for (const r of results) {
  mkdirSync(join(O, r.id), { recursive: true });
  writeFileSync(join(O, r.id, 'solution.txt'), (r.moves ?? []).map(moveName).join(' ') + '\n');
}
