# Rubik's Cube Solver — make.fun entry for rubiks-cube-solver-01-run-20261129

A from-scratch Kociemba two-phase solver in dependency-free JavaScript (Node 22), written
in a single post-opening session for the make.fun bounty "Build the best Rubik's Cube
solver, 29 November 2026" ($175, entries close 2 December 2026 19:00 WIB).

## How it works

- `cube.mjs` — the cubie model: corner/edge permutation and orientation arrays, the 18
  moves in the half-turn metric, facelet parsing in Kociemba order (U, R, F, D, L, B), whole-
  cube rotations (X and Z) built from 3D geometry, and conjugation (a cube seen with a
  different axis as U/D).
- `solver.mjs` — the two-phase search. Coordinates (twist 2187, flip 2048, FRtoBR 11880,
  URFtoDLF 20160, URtoUL 1320, UBtoDF 1320, merged URtoDF 20160, corner parity) with move
  tables and BFS pruning tables (maxima 9/9/14/12) generated at startup. Phase 1 reaches the
  subgroup G1, phase 2 finishes inside it; the search improves on its first solution until
  its node budget is spent. Each cube is solved from six views (the cube, its inverse, and
  the cube conjugated by a whole-cube X or Z rotation, each also inverted) and the shortest
  solution wins. A deep pass then improves the worst cubes with the caps off.
- `main.ts` — the entry point. Reads `$MAKEFUN_INPUT_DIR/*/cube.txt`, writes
  `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (whitespace-separated moves, at most 1,024 bytes).

Every budget is a node count, never the clock, so two runs write byte-identical output
(verified: three consecutive practice runs, `diff -r` clean).

## Results (official kit scorer, practice set)

| | Score | Moves | Wall (this VM) |
| | --- | --- | --- |
| House baseline (two-phase 1.0.0) | 564,967 | 21–22 | 1.9 s |
| This entry | **746,041** | 15–20 | ~27 s |

Per cube: 16, 19, 18, 15, 17, 19, 20, 19, 20, 17 moves (pars 14, 15, 14, 14, 16, 14,
14, 15, 16, 15). All 10 answered, 0 unsolved.

Fresh sets (30 sets of 10 cubes drawn with the kit's own generator, same distribution as
the final set): mean score **753,141**, mean length 18.21, worst length 20, **0 unsolved
in 300 cubes**, mean wall 28.5 s — see `REPORT-v2.md` in the campaign folder for the full
numbers.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

No dependencies to install, no network, no clock reads in the search path.

## License

MIT — see `LICENSE`. The cube model and the two-phase scheme follow the standard
Kociemba/cubejs coordinate design; all code in this repository was written from scratch
for this entry.
