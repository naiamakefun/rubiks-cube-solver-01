// The 3x3x3 cube for rubiks-cube-solver-01, written from scratch in this session.
// Move definitions follow the kit's generator/subject/cube.mjs exactly (Kociemba facelet order
// U, R, F, D, L, B; cubie numbering corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB and edges
// UR, UF, UL, UB, DR, DF, DL, DB), so this model agrees with the generator and the checker.
// A move number is face * 3 + power (0 quarter turn, 1 half turn, 2 counter-quarter turn),
// the half-turn metric: every move counts as one.

export const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB and edges UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** The six face turns as cubie permutations and orientation changes (the kit's move data). */
export const BASIC = Object.freeze([
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
]);

/** A cube in cubie form: cp, co (8 corners), ep, eo (12 edges). */
export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone() {
    return new Cube(this);
  }

  cornerMultiply(m) {
    const cp = new Array(8);
    const co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }

  edgeMultiply(m) {
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  /** Applies move number m (face * 3 + power). */
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }

  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** The inverse cube: applying it undoes this cube. */
  inverse() {
    const c = new Cube();
    for (let i = 0; i < 8; i++) {
      c.cp[this.cp[i]] = i;
      c.co[this.cp[i]] = (3 - this.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      c.ep[this.ep[i]] = i;
      c.eo[this.ep[i]] = this.eo[i];
    }
    return c;
  }

  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }

  static fromFacelets(s) {
    return parseFacelets(s, true);
  }

  /** Parses a facelet string whose centres may be permuted (e.g. a whole-cube rotation of a
   * cube): the corner/edge identification does not use the centres, so the cubie state it
   * returns is correct; only the standard-centre and roundtrip checks are skipped. */
  static parseRelaxed(s) {
    return parseFacelets(s, false);
  }
}

/** Cubie multiplication A * B (apply B, then A), in the kit's multiply convention. */
export function multiply(A, B) {
  const c = new Cube();
  for (let to = 0; to < 8; to++) {
    c.cp[to] = A.cp[B.cp[to]];
    c.co[to] = (A.co[B.cp[to]] + B.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    c.ep[to] = A.ep[B.ep[to]];
    c.eo[to] = (A.eo[B.ep[to]] + B.eo[to]) % 2;
  }
  return c;
}

/** Conjugation R^-1 * C * R: the cube C seen with a different axis as U/D. Centres stay fixed,
 * so the result is a genuine cube-group state even though R itself moves the centres.
 * A solution M' of the conjugated cube maps back as renameMoves(M', ROT.rename),
 * where ROT.rename[g] is the original face of a turn of rotated face g. */
export function conjugate(C, R) {
  return multiply(multiply(R.inverse(), C), R);
}

function parseFacelets(s, strict) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  if (strict) for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = new Cube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (strict && c.toFacelets() !== s) return null;
  return c;
}

/** The name of move number m: U, U2, U', R, ... */
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** A move string (moves separated by white space) as move numbers, or null when a token is no move. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

/** The inverse of one move number (same face, quarter turns swap, half turn stays). */
export const invertMove = (m) => ((m / 3) | 0) * 3 + (m % 3 === 1 ? 1 : 2 - (m % 3));

/** The inverse of a move sequence: reversed, each move inverted. */
export const invertMoves = (moves) => moves.map(invertMove).reverse();

// ---------------------------------------------------------------- whole-cube rotations
// 3D frame: +X right, +Y up, +Z toward the viewer. Each face carries its outward normal,
// the direction toward the top of its net picture ("up"), and toward the right of it.
// A facelet's 3D position is normal + up * (1 - r) + right * (c - 1), r/c its row/column.
const FRAME = [
  { n: [0, 1, 0], up: [0, 0, -1], right: [1, 0, 0] },   // U
  { n: [1, 0, 0], up: [0, 1, 0], right: [0, 0, -1] },   // R
  { n: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0] },    // F
  { n: [0, -1, 0], up: [0, 0, 1], right: [1, 0, 0] },   // D
  { n: [-1, 0, 0], up: [0, 1, 0], right: [0, 0, 1] },   // L
  { n: [0, 0, -1], up: [0, 1, 0], right: [-1, 0, 0] },  // B
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const faceOfNormal = (n) => FRAME.findIndex((fr) => fr.n[0] === n[0] && fr.n[1] === n[1] && fr.n[2] === n[2]);

/**
 * A whole-cube rotation given as a 3x3 matrix (rows map (x, y, z) to the rotated vector).
 * Returns { perm, rename, pi } where perm[p'] = p: the facelet now at position p' came from p,
 * rename[g] = the original face of a move on rotated face g (a proper rotation keeps
 * clockwise turns clockwise as seen from outside), and pi[f] = the rotated face of original
 * face f (pi is rename's inverse).
 */
export function rotationFromMatrix(mat) {
  const rot = (v) => [dot(mat[0], v), dot(mat[1], v), dot(mat[2], v)];
  const perm = new Array(54);
  for (let face = 0; face < 6; face++) {
    const fr = FRAME[face];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const pos = [
          fr.n[0] + fr.up[0] * (1 - r) + fr.right[0] * (c - 1),
          fr.n[1] + fr.up[1] * (1 - r) + fr.right[1] * (c - 1),
          fr.n[2] + fr.up[2] * (1 - r) + fr.right[2] * (c - 1),
        ];
        const p2 = rot(pos);
        const face2 = faceOfNormal(rot(fr.n));
        const fr2 = FRAME[face2];
        const rel = [p2[0] - fr2.n[0], p2[1] - fr2.n[1], p2[2] - fr2.n[2]];
        const r2 = 1 - dot(rel, fr2.up);
        const c2 = dot(rel, fr2.right) + 1;
        perm[face2 * 9 + r2 * 3 + c2] = face * 9 + r * 3 + c;
      }
    }
  }
  const rename = new Array(6);
  // rename[g]: the original face whose turn equals a turn of rotated face g.
  // The rotation sends original face f to rotated face pi(f); a turn of rotated face g
  // is a turn of original face pi^-1(g). Compute pi from the normals directly:
  const pi = FRAME.map((fr) => faceOfNormal(rot(fr.n)));
  for (let g = 0; g < 6; g++) rename[g] = pi.indexOf(g);
  return { perm, rename, pi };
}

/** The facelet string of a cube rotated by `rot` (from rotationFromMatrix). */
export function rotateFacelets(facelets, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = facelets[rot.perm[i]];
  return out.join('');
}

/** Rename every move of a sequence through a rotation's rename table (face letters only). */
export function renameMoves(moves, rename) {
  return moves.map((m) => rename[(m / 3) | 0] * 3 + (m % 3));
}

// Two rotations that move the phase-1 subgroup to the other two axes:
// X: U -> F (quarter turn about +X, (x,y,z) -> (x,-z,y)); Z: U -> R (about +Z, (x,y,z) -> (y,-x,z)).
export const ROT_X = rotationFromMatrix([[1, 0, 0], [0, 0, -1], [0, 1, 0]]);
export const ROT_Z = rotationFromMatrix([[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);

/** The rotations as cubie states (the solved cube rotated; centres permuted, so parsed relaxed). */
const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
export const ROTX_CUBE = Cube.parseRelaxed(rotateFacelets(SOLVED_FACELETS, ROT_X));
export const ROTZ_CUBE = Cube.parseRelaxed(rotateFacelets(SOLVED_FACELETS, ROT_Z));
