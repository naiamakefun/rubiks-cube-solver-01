// Kociemba two-phase solver for rubiks-cube-solver-01, written from scratch in this session.
// Coordinate scheme (the standard Kociemba/cubejs scheme, re-derived here): twist 2187, flip 2048,
// FRtoBR 11880 (slice 495 x middle-edge permutation 24), URFtoDLF 20160, URtoUL 1320, UBtoDF 1320,
// merged URtoDF 20160 (phase 2 only), corner parity 2. Move tables and BFS pruning tables are
// generated at startup from these coordinates; the search counts nodes only, never the clock,
// so two runs write byte-identical output.
import { BASIC, Cube, conjugate, invertMoves, renameMoves, ROTX_CUBE, ROTZ_CUBE, ROT_X, ROT_Z } from './cube.mjs';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_MEDGE = 24;
export const N_FRTOBR = 11880;
export const N_URFTODLF = 20160;
export const N_URTOUL = 1320;
export const N_UBTODF = 1320;
export const N_URTODF = 20160;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** The moves allowed after a move of face f (no face twice running, opposite faces only in
 * the order U D, R L, F B). Index 6 = "no previous move". */
export const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});
export const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const Cnk = (n, k) => {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

/** Factorial rank of a permutation (values 0..n-1, each once): sum over i of
 * (smaller elements to the right) * (n-1-i)!. */
function permRank(p) {
  let r = 0;
  for (let i = 0; i < p.length; i++) {
    let k = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) k++;
    r += k * FACT[p.length - 1 - i];
  }
  return r;
}

/** Inverse of permRank: the permutation of 0..n-1 with the given rank. */
function permUnrank(rank, n) {
  const pool = Array.from({ length: n }, (_, i) => i);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (rank / f) | 0;
    rank %= f;
    out[i] = pool.splice(k, 1)[0];
  }
  return out;
}

/** Combination rank of sorted positions q[0] < ... < q[k-1] (each < 12, k of them):
 * C(q0,1) + C(q1,2) + ... . A bijection onto 0..C(12,k)-1. */
function combRank(q) {
  let r = 0;
  for (let i = 0; i < q.length; i++) r += Cnk(q[i], i + 1);
  return r;
}

/** Inverse of combRank: the sorted positions of the given rank (k of them, each < 12). */
function combUnrank(rank, k) {
  const q = new Array(k);
  let x = 11;
  for (let i = k - 1; i >= 0; i--) {
    while (Cnk(x, i + 1) > rank) x--;
    q[i] = x;
    rank -= Cnk(x, i + 1);
    x--;
  }
  return q;
}

// ---------------------------------------------------------------- coordinates
// All get/set functions work on plain arrays (cp/co length 8, ep/eo length 12).
// "set" leaves untracked slots at -1 unless fill=true (then the remaining pieces fill
// the free slots in ascending order, for building complete representative cubes).

export function getTwist(co) {
  let v = 0;
  for (let i = 0; i <= 6; i++) v = 3 * v + co[i];
  return v;
}
export function setTwist(co, t) {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = t % 3;
    t = (t / 3) | 0;
    parity += co[i];
  }
  co[7] = (3 - (parity % 3)) % 3;
}

export function getFlip(eo) {
  let v = 0;
  for (let i = 0; i <= 10; i++) v = 2 * v + eo[i];
  return v;
}
export function setFlip(eo, f) {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = f % 2;
    f = (f / 2) | 0;
    parity += eo[i];
  }
  eo[11] = (2 - (parity % 2)) % 2;
}

/** FRtoBR = slice * 24 + middle-edge permutation. Slice ranks the positions of the four
 * middle edges (FR, FL, BL, BR = 8..11) by the reversed-complement combination rank, so the
 * solved state (positions 8, 9, 10, 11) ranks 0. */
export function getFRtoBR(ep) {
  const q = [];
  const vals = [];
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) {
      q.push(i);
      vals.push(ep[i] - 8);
    }
  }
  // Reversed complement: a_k = 11 - q[3-k], ranked C(a0,1)+C(a1,2)+C(a2,3)+C(a3,4).
  let slice = 0;
  for (let k = 0; k < 4; k++) slice += Cnk(11 - q[3 - k], k + 1);
  return slice * 24 + permRank(vals);
}
export function setFRtoBR(ep, v, fill = false) {
  const slice = (v / 24) | 0;
  const medge = v % 24;
  // Unrank the slice: find a3..a0 with C(a_k, k+1) the standard combination digits.
  let rem = slice;
  const a = new Array(4);
  for (let k = 3; k >= 0; k--) {
    let x = 11;
    while (Cnk(x, k + 1) > rem) x--;
    a[k] = x;
    rem -= Cnk(x, k + 1);
  }
  const q = [11 - a[3], 11 - a[2], 11 - a[1], 11 - a[0]];
  const perm = permUnrank(medge, 4);
  for (let i = 0; i < 12; i++) ep[i] = -1;
  for (let k = 0; k < 4; k++) ep[q[k]] = perm[k] + 8;
  if (fill) {
    let next = 0;
    for (let i = 0; i < 12; i++) {
      if (ep[i] === -1) ep[i] = next++;
    }
  }
}

/** URFtoDLF = combination of the six tracked corners' positions * 720 + their permutation rank.
 * Tracks corners 0..5 among the 8 slots. */
export function getURFtoDLF(cp) {
  const q = [];
  const vals = [];
  for (let i = 0; i < 8; i++) {
    if (cp[i] >= 0 && cp[i] <= 5) {
      q.push(i);
      vals.push(cp[i]);
    }
  }
  return combRank(q) * 720 + permRank(vals);
}
export function setURFtoDLF(cp, v, fill = false) {
  const comb = (v / 720) | 0;
  const perm = permUnrank(v % 720, 6);
  const q = combUnrank(comb, 6);
  for (let i = 0; i < 8; i++) cp[i] = -1;
  for (let k = 0; k < 6; k++) cp[q[k]] = perm[k];
  if (fill) {
    let next = 6;
    for (let i = 0; i < 8; i++) if (cp[i] === -1) cp[i] = next++;
  }
}

/** URtoUL = combination of edges 0..2 positions * 6 + their permutation rank (0..1319). */
export function getURtoUL(ep) {
  const q = [];
  const vals = [];
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 0 && ep[i] <= 2) {
      q.push(i);
      vals.push(ep[i]);
    }
  }
  return combRank(q) * 6 + permRank(vals);
}
export function setURtoUL(ep, v, fill = false) {
  const comb = (v / 6) | 0;
  const perm = permUnrank(v % 6, 3);
  const q = combUnrank(comb, 3);
  for (let i = 0; i < 12; i++) ep[i] = -1;
  for (let k = 0; k < 3; k++) ep[q[k]] = perm[k];
  if (fill) {
    let next = 3;
    for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = next++;
  }
}

/** UBtoDF = combination of edges 3..5 positions * 6 + their permutation rank (0..1319). */
export function getUBtoDF(ep) {
  const q = [];
  const vals = [];
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 3 && ep[i] <= 5) {
      q.push(i);
      vals.push(ep[i] - 3);
    }
  }
  return combRank(q) * 6 + permRank(vals);
}
export function setUBtoDF(ep, v, fill = false) {
  const comb = (v / 6) | 0;
  const perm = permUnrank(v % 6, 3);
  const q = combUnrank(comb, 3);
  for (let i = 0; i < 12; i++) ep[i] = -1;
  for (let k = 0; k < 3; k++) ep[q[k]] = perm[k] + 3;
  if (fill) {
    let next = 0;
    for (let i = 0; i < 12; i++) {
      if (ep[i] === -1) {
        while (next >= 3 && next <= 5) next++;
        ep[i] = next++;
      }
    }
  }
}

/** URtoDF (phase 2 only): combination of edges 0..5 positions among the 8 UD slots * 720 +
 * their permutation rank (0..20159). Returns -1 when any of edges 0..5 sits outside the UD slots. */
export function getURtoDF(ep) {
  const q = [];
  const vals = [];
  for (let i = 0; i < 8; i++) {
    if (ep[i] >= 0 && ep[i] <= 5) {
      q.push(i);
      vals.push(ep[i]);
    }
  }
  if (q.length !== 6) return -1;
  return combRank(q) * 720 + permRank(vals);
}

/** Corner parity: the permutation parity of cp (0 even, 1 odd). */
export function getParity(cp) {
  let s = 0;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (cp[i] > cp[j]) s++;
  return s % 2;
}

/** A quarter turn flips corner parity, a half turn does not. */
export const parityAfter = (parity, m) => (m % 3 === 1 ? parity : parity ^ 1);

// ---------------------------------------------------------------- move application on raw arrays
// Applies BASIC[face] (m%3 + 1) times to the four arrays, in place, via small temp arrays.
const TMP_CP = new Array(8);
const TMP_CO = new Array(8);
const TMP_EP = new Array(12);
const TMP_EO = new Array(12);
export function applyMoveRaw(cp, co, ep, eo, m) {
  const face = BASIC[(m / 3) | 0];
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) {
    for (let to = 0; to < 8; to++) {
      TMP_CP[to] = cp[face.cp[to]];
      TMP_CO[to] = (co[face.cp[to]] + face.co[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      TMP_EP[to] = ep[face.ep[to]];
      TMP_EO[to] = (eo[face.ep[to]] + face.eo[to]) % 2;
    }
    for (let i = 0; i < 8; i++) {
      cp[i] = TMP_CP[i];
      co[i] = TMP_CO[i];
    }
    for (let i = 0; i < 12; i++) {
      ep[i] = TMP_EP[i];
      eo[i] = TMP_EO[i];
    }
  }
}

// ---------------------------------------------------------------- tables
const T = {};

function buildPruning(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let done = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i];
    for (const m of moves) {
      const j = next(i, m);
      if (j < 0 || table[j] !== 255) continue;
      table[j] = d + 1;
      queue[tail++] = j;
      done++;
    }
  }
  if (done < size) throw new Error(`pruning table incomplete: ${done}/${size}`);
  return table;
}

/** Builds every table once. Returns the table set. */
export function initTables() {
  if (T.ready) return T;
  const t0 = Date.now();
  // Coordinate move tables, by construction: set a representative cube, apply the move,
  // read the new coordinate.
  T.twist = new Int32Array(N_TWIST * 18);
  T.flip = new Int32Array(N_FLIP * 18);
  T.frtobr = new Int32Array(N_FRTOBR * 18);
  T.urftodlf = new Int32Array(N_URFTODLF * 18);
  T.urtoul = new Int32Array(N_URTOUL * 18);
  T.ubtodf = new Int32Array(N_UBTODF * 18);
  const build = (table, size, setFn, getFn, kind) => {
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = [0, 0, 0, 0, 0, 0, 0, 0];
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < 8; j++) {
        cp[j] = j;
        co[j] = 0;
      }
      for (let j = 0; j < 12; j++) {
        ep[j] = j;
        eo[j] = 0;
      }
      setFn(cp, co, ep, eo, i);
      for (let m = 0; m < 18; m++) {
        const cp2 = cp.slice();
        const co2 = co.slice();
        const ep2 = ep.slice();
        const eo2 = eo.slice();
        applyMoveRaw(cp2, co2, ep2, eo2, m);
        table[i * 18 + m] = getFn(cp2, co2, ep2, eo2);
      }
    }
  };
  build(T.twist, N_TWIST, (cp, co, ep, eo, i) => setTwist(co, i), (cp, co) => getTwist(co));
  build(T.flip, N_FLIP, (cp, co, ep, eo, i) => setFlip(eo, i), (cp, co, ep, eo) => getFlip(eo));
  build(T.frtobr, N_FRTOBR, (cp, co, ep, eo, i) => setFRtoBR(ep, i, true), (cp, co, ep) => getFRtoBR(ep));
  build(T.urftodlf, N_URFTODLF, (cp, co, ep, eo, i) => setURFtoDLF(cp, i, true), (cp) => getURFtoDLF(cp));
  build(T.urtoul, N_URTOUL, (cp, co, ep, eo, i) => setURtoUL(ep, i, true), (cp, co, ep) => getURtoUL(ep));
  build(T.ubtodf, N_UBTODF, (cp, co, ep, eo, i) => setUBtoDF(ep, i, true), (cp, co, ep) => getUBtoDF(ep));
  // Merged URtoDF move table (phase-2 moves only): set a G1 cube from the coordinate.
  T.urtodf = new Int32Array(N_URTODF * 10);
  {
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = [0, 0, 0, 0, 0, 0, 0, 0];
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < N_URTODF; i++) {
      const comb = (i / 720) | 0;
      const perm = permUnrank(i % 720, 6);
      const q = combUnrank(comb, 6);
      for (let j = 0; j < 12; j++) ep[j] = -1;
      for (let k = 0; k < 6; k++) ep[q[k]] = perm[k];
      let next = 6;
      for (let j = 0; j < 8; j++) if (ep[j] === -1) ep[j] = next++;
      for (let j = 8; j < 12; j++) ep[j] = j;
      for (let k = 0; k < 10; k++) {
        const m = MOVES2[k];
        const ep2 = ep.slice();
        const cp2 = cp.slice();
        const co2 = co.slice();
        const eo2 = eo.slice();
        applyMoveRaw(cp2, co2, ep2, eo2, m);
        T.urtodf[i * 10 + k] = getURtoDF(ep2);
      }
    }
  }
  // Merge table [336][336] -> URtoDF or -1, by construction from the two partial coordinates.
  T.merge = new Int32Array(336 * 336).fill(-1);
  {
    const epA = new Array(12);
    const epB = new Array(12);
    for (let x = 0; x < 336; x++) {
      setURtoUL(epA, x);
      for (let y = 0; y < 336; y++) {
        setUBtoDF(epB, y);
        const ep = epB.slice();
        let ok = true;
        for (let i = 0; i < 8; i++) {
          if (epA[i] !== -1) {
            if (ep[i] !== -1) {
              ok = false;
              break;
            }
            ep[i] = epA[i];
          }
        }
        if (!ok) continue;
        T.merge[x * 336 + y] = getURtoDF(ep);
      }
    }
  }
  // Pruning tables (BFS from solved).
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = buildPruning(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return T.twist[twist * 18 + m] * N_SLICE + ((T.frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = buildPruning(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return T.flip[flip * 18 + m] * N_SLICE + ((T.frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = buildPruning(N_MEDGE * N_URFTODLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const medge = ((i / 2) | 0) % N_MEDGE;
    const corn = ((i / 2 / N_MEDGE) | 0);
    return (T.urftodlf[corn * 18 + m] * N_MEDGE + T.frtobr[medge * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.sliceURtoDFParity = buildPruning(N_MEDGE * N_URTODF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const medge = ((i / 2) | 0) % N_MEDGE;
    const ud = ((i / 2 / N_MEDGE) | 0);
    const k = MOVES2.indexOf(m);
    return (T.urtodf[ud * 10 + k] * N_MEDGE + T.frtobr[medge * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.ready = true;
  T.buildMs = Date.now() - t0;
  return T;
}

// ---------------------------------------------------------------- the search
/**
 * Solves one cube with an improving two-phase search. `budget` is a node budget object:
 * { total, idleCap, depthCap } (all node counts; Infinity disables a cap). `seed` is a known
 * solution (an array of moves) that the search must improve on; it is returned unchanged when
 * nothing shorter is found within the budget. Returns { moves, nodes, bestLen } with moves
 * null when nothing was found within the budget (and no seed was given).
 * The search is deterministic: node counts only, never the clock.
 */
export function solveCube(cube, { maxLength = 22, budget = {}, seed = null } = {}) {
  initTables();
  const totalBudget = budget.total ?? Infinity;
  const idleCap = budget.idleCap ?? Infinity;
  const depthCap = budget.depthCap ?? Infinity;
  const flip0 = getFlip(cube.eo);
  const twist0 = getTwist(cube.co);
  const frtobr0 = getFRtoBR(cube.ep);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = getParity(cube.cp);
  const urftodlf0 = getURFtoDLF(cube.cp);
  const urtoul0 = getURtoUL(cube.ep);
  const ubtodf0 = getUBtoDF(cube.ep);

  const path = new Int8Array(64);
  let best = seed ? seed.slice() : null;
  let bestLen = seed ? seed.length : maxLength + 1;
  let spent = 0;
  let stop = false;
  let lastImproveAt = 0;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[N_SLICE * flip + slice], T.sliceTwist[N_SLICE * twist + slice]);
  const dist2 = (urtodf, urftodlf, medge, parity) =>
    Math.max(
      T.sliceURtoDFParity[(N_MEDGE * urtodf + medge) * 2 + parity],
      T.sliceURFtoDLFParity[(N_MEDGE * urftodlf + medge) * 2 + parity],
    );

  function phase2(depth, togo, urtodf, urftodlf, medge, parity, last) {
    if (++spent > totalBudget || spent - lastImproveAt > idleCap) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, medge, parity) === 0;
    if (dist2(urtodf, urftodlf, medge, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      const kk = MOVES2.indexOf(m);
      if (
        phase2(
          depth + 1,
          togo - 1,
          T.urtodf[urtodf * 10 + kk],
          T.urftodlf[urftodlf * 18 + m],
          T.frtobr[medge * 18 + m],
          parityAfter(parity, m),
          (m / 3) | 0,
        )
      ) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.urftodlf[urftodlf * 18 + m];
      frtobr = T.frtobr[frtobr * 18 + m];
      parity = parityAfter(parity, m);
      urtoul = T.urtoul[urtoul * 18 + m];
      ubtodf = T.ubtodf[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const medge = frtobr; // in G1, slice is 0, so FRtoBR is the middle-edge permutation (< 24)
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, medge, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, medge, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        lastImproveAt = spent;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > totalBudget || spent - lastImproveAt > idleCap) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flip[flip * 18 + m],
        T.twist[twist * 18 + m],
        (T.frtobr[slice * 24 * 18 + m] / 24) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  let levelStart = 0;
  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    levelStart = spent;
    phase1(0, d1, flip0, twist0, slice0, 6);
    if (spent - levelStart > depthCap) stop = true;
  }
  return { moves: best, nodes: Math.min(spent, totalBudget), bestLen: best ? bestLen : null };
}

// ---------------------------------------------------------------- the six views
// A cube can be solved from any of six orientations: the cube itself, its inverse, and the
// cube conjugated by a whole-cube rotation (X or Z), each also inverted. Each view runs the
// same two-phase search on a different search tree; the shortest solution found maps back
// to the original cube. All six views were verified to roundtrip (test-views.mjs): solving
// a view and mapping back always solves the original cube.
export const VIEWS = [
  {
    name: 'plain',
    view: (c) => c,
    back: (m) => m,
    seed: (s) => s,
  },
  {
    name: 'inv',
    view: (c) => c.inverse(),
    back: (m) => invertMoves(m),
    seed: (s) => invertMoves(s),
  },
  {
    name: 'rotX',
    view: (c) => conjugate(c, ROTX_CUBE),
    back: (m) => renameMoves(m, ROT_X.rename),
    seed: (s) => renameMoves(s, ROT_X.pi),
  },
  {
    name: 'rotXinv',
    view: (c) => conjugate(c.inverse(), ROTX_CUBE),
    back: (m) => invertMoves(renameMoves(m, ROT_X.rename)),
    seed: (s) => renameMoves(invertMoves(s), ROT_X.pi),
  },
  {
    name: 'rotZ',
    view: (c) => conjugate(c, ROTZ_CUBE),
    back: (m) => renameMoves(m, ROT_Z.rename),
    seed: (s) => renameMoves(s, ROT_Z.pi),
  },
  {
    name: 'rotZinv',
    view: (c) => conjugate(c.inverse(), ROTZ_CUBE),
    back: (m) => invertMoves(renameMoves(m, ROT_Z.rename)),
    seed: (s) => renameMoves(invertMoves(s), ROT_Z.pi),
  },
];

/**
 * Solves one cube from the given views (default: all six) with the given per-view budget and
 * returns the shortest solution found (mapped back to the original cube), or null when no
 * view found one. `seed` (a known solution, in the original cube's moves) seeds every view's
 * search so the deep pass improves on it instead of starting over; the seed is updated
 * between views, so a view that finds a shorter solution tightens the bound for the next.
 * `maxNodes` caps the total nodes spent across all views (a view is not started once the
 * cap is reached).
 */
export function solveWithViews(cube, { maxLength = 22, budget = {}, seed = null, maxNodes = Infinity, views = VIEWS } = {}) {
  let best = seed ? seed.slice() : null;
  let bestLen = seed ? seed.length : null;
  let nodes = 0;
  const perView = [];
  for (const v of views) {
    if (nodes >= maxNodes) break;
    const viewCube = v.view(cube);
    // Map the current best into this view's coordinates so the view improves on it.
    const viewSeed = best ? v.seed(best) : null;
    const r = solveCube(viewCube, { maxLength, budget, seed: viewSeed });
    nodes += r.nodes;
    perView.push({ view: v.name, len: r.bestLen, nodes: r.nodes });
    if (r.moves) {
      const mapped = v.back(r.moves);
      if (bestLen === null || mapped.length < bestLen) {
        best = mapped;
        bestLen = mapped.length;
      }
    }
  }
  return { moves: best, nodes, bestLen, perView };
}

/** The deep pass runs the rotated views first: a cube stuck at 20 in the plain/inverse
 * views is most often cracked by a different phase-1 axis, and the per-cube budget only
 * stretches to a few views, so the different axes get the first shot. */
export const DEEP_VIEWS = [
  VIEWS.find((v) => v.name === 'rotX'),
  VIEWS.find((v) => v.name === 'rotZ'),
  VIEWS.find((v) => v.name === 'rotXinv'),
  VIEWS.find((v) => v.name === 'rotZinv'),
  VIEWS.find((v) => v.name === 'plain'),
  VIEWS.find((v) => v.name === 'inv'),
];
