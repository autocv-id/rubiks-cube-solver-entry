// search.ts — Search ported from Search.java (cs0x7f/min2phase, MIT).
// Two-phase Kociemba with symmetry reduction, conjugate search (6 urf
// orientations) and probe-based phase 2 (anytime). Budgets are probe COUNTS,
// never wall-clock time, so two runs are byte-identical by construction.
// The optimal mode (searchopt / OPTIMAL_SOLUTION) is deliberately NOT ported:
// it is infeasible inside the 60 s wall (see research report).
import * as Util from './util.ts';
import * as CubieCube from './cubie.ts';
import * as CoordCube from './coord.ts';
import { N_COMB, N_MPERM } from './consts.ts';

export const USE_SEPARATOR = 0x1;
export const INVERSE_SOLUTION = 0x2;
export const APPEND_LENGTH = 0x4;
export const OPTIMAL_SOLUTION = 0x8;

const MAX_PRE_MOVES = 20;
const TRY_INVERSE = true;
const TRY_THREE_AXES = true;
const MIN_P1LENGTH_PRE = 7;
const MAX_DEPTH2 = 12;

export class Solution {
  length = 0;
  depth1 = 0;
  verbose = 0;
  urfIdx = 0;
  moves: number[] = new Array(31).fill(0);

  setArgs(verbose: number, urfIdx: number, depth1: number): void {
    this.verbose = verbose;
    this.urfIdx = urfIdx;
    this.depth1 = depth1;
  }

  appendSolMove(curMove: number): void {
    if (this.length === 0) {
      this.moves[this.length++] = curMove;
      return;
    }
    const axisCur = Math.floor(curMove / 3);
    const axisLast = Math.floor(this.moves[this.length - 1] / 3);
    if (axisCur === axisLast) {
      const pow = ((curMove % 3) + (this.moves[this.length - 1] % 3) + 1) % 4;
      if (pow === 3) {
        this.length--;
      } else {
        this.moves[this.length - 1] = axisCur * 3 + pow;
      }
      return;
    }
    if (this.length > 1
      && axisCur % 3 === axisLast % 3
      && axisCur === Math.floor(this.moves[this.length - 2] / 3)) {
      const pow = ((curMove % 3) + (this.moves[this.length - 2] % 3) + 1) % 4;
      if (pow === 3) {
        this.moves[this.length - 2] = this.moves[this.length - 1];
        this.length--;
      } else {
        this.moves[this.length - 2] = axisCur * 3 + pow;
      }
      return;
    }
    this.moves[this.length++] = curMove;
  }

  toString(): string {
    let sb = '';
    const urf = (this.verbose & INVERSE_SOLUTION) !== 0 ? (this.urfIdx + 3) % 6 : this.urfIdx;
    if (urf < 3) {
      for (let s = 0; s < this.length; s++) {
        if ((this.verbose & USE_SEPARATOR) !== 0 && s === this.depth1) {
          sb += '.  ';
        }
        sb += Util.move2str[CubieCube.urfMove[urf][this.moves[s]]] + ' ';
      }
    } else {
      for (let s = this.length - 1; s >= 0; s--) {
        sb += Util.move2str[CubieCube.urfMove[urf][this.moves[s]]] + ' ';
        if ((this.verbose & USE_SEPARATOR) !== 0 && s === this.depth1) {
          sb += '.  ';
        }
      }
    }
    if ((this.verbose & APPEND_LENGTH) !== 0) {
      sb += '(' + this.length + 'f)';
    }
    return sb;
  }
}

export class Search {
  move: number[] = new Array(31).fill(0);

  nodeUD: CoordCube.CoordCube[] = [];
  nodeRL: CoordCube.CoordCube[] = [];
  nodeFB: CoordCube.CoordCube[] = [];
  phase1Cubie: CubieCube.CubieCube[] = [];

  selfSym = 0;
  conjMask = 0;
  urfIdx = 0;
  length1 = 0;
  depth1 = 0;
  maxDep2 = 0;
  solLen = 0;
  sol: Solution | null = null;
  probe = 0;
  probeMax = 0;
  probeMin = 0;
  verbose = 0;
  valid1 = 0;
  allowShorter = false;
  cc: CubieCube.CubieCube = new CubieCube.CubieCube();
  urfCubieCube: CubieCube.CubieCube[] = [];
  urfCoordCube: CoordCube.CoordCube[] = [];

  preMoveCubes: CubieCube.CubieCube[] = [];
  preMoves: number[] = new Array(MAX_PRE_MOVES).fill(0);
  preMoveLen = 0;
  maxPreMoves = 0;

  isRec = false;

  constructor() {
    for (let i = 0; i < 21; i++) {
      this.nodeUD.push(new CoordCube.CoordCube());
      this.nodeRL.push(new CoordCube.CoordCube());
      this.nodeFB.push(new CoordCube.CoordCube());
      this.phase1Cubie.push(new CubieCube.CubieCube());
      this.preMoveCubes.push(new CubieCube.CubieCube());
    }
    for (let i = 0; i < 6; i++) {
      this.urfCubieCube.push(new CubieCube.CubieCube());
      this.urfCoordCube.push(new CoordCube.CoordCube());
    }
  }

  /**
   * Computes the solution string for a given cube (54-char facelet string).
   * maxDepth: maximal maneuver length. probeMax: max phase-2 probes before
   * any solution is found (Error 8 if exceeded). probeMin: minimum probes
   * once a solution exists — the search keeps improving until probeMin
   * probes are done. verbose: 0 for a plain move string.
   * Returns the solution string or "Error N".
   */
  solution(facelets: string, maxDepth: number, probeMax: number, probeMin: number, verbose: number): string {
    const check = this.verify(facelets);
    if (check !== 0) {
      return 'Error ' + Math.abs(check);
    }
    this.solLen = maxDepth + 1;
    this.probe = 0;
    this.probeMax = probeMax;
    this.probeMin = Math.min(probeMin, probeMax);
    this.verbose = verbose;
    this.sol = null;
    this.isRec = false;

    CoordCube.init(false);
    this.initSearch();

    return this.search();
  }

  /** Continue the previous search with new probe budgets. */
  next(probeMax: number, probeMin: number, verbose: number): string {
    this.probe = 0;
    this.probeMax = probeMax;
    this.probeMin = Math.min(probeMin, probeMax);
    this.sol = null;
    this.isRec = (this.verbose & OPTIMAL_SOLUTION) === (verbose & OPTIMAL_SOLUTION);
    this.verbose = verbose;
    return this.search();
  }

  numberOfProbes(): number {
    return this.probe;
  }

  length(): number {
    return this.solLen;
  }

  /** Full table init (like the Java benchmark driver). */
  static init(): void {
    CoordCube.init(true);
  }

  verify(facelets: string): number {
    let count = 0x000000;
    const f: number[] = new Array(54).fill(0);
    try {
      const center = [
        facelets.charAt(Util.U5),
        facelets.charAt(Util.R5),
        facelets.charAt(Util.F5),
        facelets.charAt(Util.D5),
        facelets.charAt(Util.L5),
        facelets.charAt(Util.B5),
      ].join('');
      for (let i = 0; i < 54; i++) {
        f[i] = center.indexOf(facelets.charAt(i));
        if (f[i] === -1) {
          return -1;
        }
        count += 1 << (f[i] << 2);
      }
    } catch (e) {
      return -1;
    }
    if (count !== 0x999999) {
      return -1;
    }
    Util.toCubieCube(f, this.cc);
    return this.cc.verify();
  }

  initSearch(): void {
    this.conjMask = (TRY_INVERSE ? 0 : 0x38) | (TRY_THREE_AXES ? 0 : 0x36);
    this.selfSym = this.cc.selfSymmetry();
    // Java shifts a 64-bit long; the mask is < 2^49, so exact halving works.
    this.conjMask |= (Math.floor(this.selfSym / 65536) & 0xffff) !== 0 ? 0x12 : 0;
    this.conjMask |= (Math.floor(this.selfSym / 4294967296) & 0xffff) !== 0 ? 0x24 : 0;
    this.conjMask |= (Math.floor(this.selfSym / 281474976710656) & 0xffff) !== 0 ? 0x38 : 0;
    this.selfSym = this.selfSym % 281474976710656;
    this.maxPreMoves = this.conjMask > 7 ? 0 : MAX_PRE_MOVES;

    for (let i = 0; i < 6; i++) {
      this.urfCubieCube[i].copyFrom(this.cc);
      this.urfCoordCube[i].setWithPrun(this.urfCubieCube[i], 20);
      this.cc.URFConjugate();
      if (i % 3 === 2) {
        this.cc.invCubieCube();
      }
    }
  }

  phase1PreMoves(maxl: number, lm: number, cc: CubieCube.CubieCube, ssym: number): number {
    this.preMoveLen = this.maxPreMoves - maxl;
    if (this.isRec ? this.depth1 === this.length1 - this.preMoveLen
      : (this.preMoveLen === 0 || ((0x36FB7 >> lm) & 1) === 0)) {
      this.depth1 = this.length1 - this.preMoveLen;
      this.phase1Cubie[0] = cc;
      this.allowShorter = this.depth1 === MIN_P1LENGTH_PRE && this.preMoveLen !== 0;

      if (this.nodeUD[this.depth1 + 1].setWithPrun(cc, this.depth1)
        && this.phase1(this.nodeUD[this.depth1 + 1], ssym, this.depth1, -1) === 0) {
        return 0;
      }
    }

    if (maxl === 0 || this.preMoveLen + MIN_P1LENGTH_PRE >= this.length1) {
      return 1;
    }

    let skipMoves = CubieCube.CubieCube.getSkipMoves(ssym);
    if (maxl === 1 || this.preMoveLen + 1 + MIN_P1LENGTH_PRE >= this.length1) { // last pre move
      skipMoves |= 0x36FB7; // 11 0110 1111 1011 0111
    }

    lm = Math.trunc(lm / 3) * 3;
    for (let m = 0; m < 18; m++) {
      if (m === lm || m === lm - 9 || m === lm + 9) {
        m += 2;
        continue;
      }
      if ((this.isRec && m !== this.preMoves[this.maxPreMoves - maxl]) || (skipMoves & (1 << m)) !== 0) {
        continue;
      }
      CubieCube.CubieCube.CornMult(CubieCube.moveCube[m], cc, this.preMoveCubes[maxl]);
      CubieCube.CubieCube.EdgeMult(CubieCube.moveCube[m], cc, this.preMoveCubes[maxl]);
      this.preMoves[this.maxPreMoves - maxl] = m;
      const ret = this.phase1PreMoves(maxl - 1, m, this.preMoveCubes[maxl], (ssym & (CubieCube.moveCubeSym[m] | 0)) >>> 0);
      if (ret === 0) {
        return 0;
      }
    }
    return 1;
  }

  search(): string {
    for (this.length1 = this.isRec ? this.length1 : 0; this.length1 < this.solLen; this.length1++) {
      this.maxDep2 = Math.min(MAX_DEPTH2, this.solLen - this.length1 - 1);
      for (this.urfIdx = this.isRec ? this.urfIdx : 0; this.urfIdx < 6; this.urfIdx++) {
        if ((this.conjMask & (1 << this.urfIdx)) !== 0) {
          continue;
        }
        if (this.phase1PreMoves(this.maxPreMoves, -30, this.urfCubieCube[this.urfIdx], this.selfSym & 0xffff) === 0) {
          return this.sol === null ? 'Error 8' : this.sol.toString();
        }
      }
    }
    return this.sol === null ? 'Error 7' : this.sol.toString();
  }

  /**
   * @return
   *      0: Found or Probe limit exceeded
   *      1: at least 1 + maxDep2 moves away, Try next power
   *      2: at least 2 + maxDep2 moves away, Try next axis
   */
  initPhase2Pre(): number {
    this.isRec = false;
    if (this.probe >= (this.sol === null ? this.probeMax : this.probeMin)) {
      return 0;
    }
    ++this.probe;

    for (let i = this.valid1; i < this.depth1; i++) {
      CubieCube.CubieCube.CornMult(this.phase1Cubie[i], CubieCube.moveCube[this.move[i]], this.phase1Cubie[i + 1]);
      CubieCube.CubieCube.EdgeMult(this.phase1Cubie[i], CubieCube.moveCube[this.move[i]], this.phase1Cubie[i + 1]);
    }
    this.valid1 = this.depth1;

    let p2corn = this.phase1Cubie[this.depth1].getCPermSym();
    let p2csym = p2corn & 0xf;
    p2corn >>= 4;
    let p2edge = this.phase1Cubie[this.depth1].getEPermSym();
    let p2esym = p2edge & 0xf;
    p2edge >>= 4;
    let p2mid = this.phase1Cubie[this.depth1].getMPerm();
    let edgei = CubieCube.CubieCube.getPermSymInv(p2edge, p2esym, false);
    let corni = CubieCube.CubieCube.getPermSymInv(p2corn, p2csym, true);

    const lastMove = this.depth1 === 0 ? -1 : this.move[this.depth1 - 1];
    const lastPre = this.preMoveLen === 0 ? -1 : this.preMoves[this.preMoveLen - 1];

    let ret = 0;
    const p2switchMax = (this.preMoveLen === 0 ? 1 : 2) * (this.depth1 === 0 ? 1 : 2);
    for (let p2switch = 0, p2switchMask = (1 << p2switchMax) - 1;
      p2switch < p2switchMax; p2switch++) {
      // 0 normal; 1 lastmove; 2 lastmove + premove; 3 premove
      if (((p2switchMask >> p2switch) & 1) !== 0) {
        p2switchMask &= ~(1 << p2switch);
        ret = this.initPhase2(p2corn, p2csym, p2edge, p2esym, p2mid, edgei, corni);
        if (ret === 0 || ret > 2) {
          break;
        } else if (ret === 2) {
          p2switchMask &= 0x4 << p2switch; // 0->2; 1=>3; 2=>N/A
        }
      }
      if (p2switchMask === 0) {
        break;
      }
      if ((p2switch & 1) === 0 && this.depth1 > 0) {
        const m = Util.std2ud[Math.trunc(lastMove / 3) * 3 + 1];
        this.move[this.depth1 - 1] = Util.ud2std[m] * 2 - this.move[this.depth1 - 1];

        p2mid = CoordCube.MPermMove[p2mid][m];
        p2corn = CoordCube.CPermMove[p2corn][CubieCube.SymMoveUD[p2csym][m]];
        p2csym = CubieCube.SymMult[p2corn & 0xf][p2csym];
        p2corn >>= 4;
        p2edge = CoordCube.EPermMove[p2edge][CubieCube.SymMoveUD[p2esym][m]];
        p2esym = CubieCube.SymMult[p2edge & 0xf][p2esym];
        p2edge >>= 4;
        corni = CubieCube.CubieCube.getPermSymInv(p2corn, p2csym, true);
        edgei = CubieCube.CubieCube.getPermSymInv(p2edge, p2esym, false);
      } else if (this.preMoveLen > 0) {
        const m = Util.std2ud[Math.trunc(lastPre / 3) * 3 + 1];
        this.preMoves[this.preMoveLen - 1] = Util.ud2std[m] * 2 - this.preMoves[this.preMoveLen - 1];

        p2mid = CubieCube.MPermInv[CoordCube.MPermMove[CubieCube.MPermInv[p2mid]][m]];
        p2corn = CoordCube.CPermMove[corni >> 4][CubieCube.SymMoveUD[corni & 0xf][m]];
        corni = (p2corn & ~0xf) | CubieCube.SymMult[p2corn & 0xf][corni & 0xf];
        p2corn = CubieCube.CubieCube.getPermSymInv(corni >> 4, corni & 0xf, true);
        p2csym = p2corn & 0xf;
        p2corn >>= 4;
        p2edge = CoordCube.EPermMove[edgei >> 4][CubieCube.SymMoveUD[edgei & 0xf][m]];
        edgei = (p2edge & ~0xf) | CubieCube.SymMult[p2edge & 0xf][edgei & 0xf];
        p2edge = CubieCube.CubieCube.getPermSymInv(edgei >> 4, edgei & 0xf, false);
        p2esym = p2edge & 0xf;
        p2edge >>= 4;
      }
    }
    if (this.depth1 > 0) {
      this.move[this.depth1 - 1] = lastMove;
    }
    if (this.preMoveLen > 0) {
      this.preMoves[this.preMoveLen - 1] = lastPre;
    }
    return ret === 0 ? 0 : 2;
  }

  initPhase2(p2corn: number, p2csym: number, p2edge: number, p2esym: number, p2mid: number, edgei: number, corni: number): number {
    const prun = Math.max(
      CoordCube.getPruning(CoordCube.EPermCCombPPrun,
        ((edgei >> 4) * N_COMB) + CoordCube.CCombPConj[CubieCube.Perm2CombP[corni >> 4] & 0xff][CubieCube.SymMultInv[edgei & 0xf][corni & 0xf]]),
      Math.max(
        CoordCube.getPruning(CoordCube.EPermCCombPPrun,
          p2edge * N_COMB + CoordCube.CCombPConj[CubieCube.Perm2CombP[p2corn] & 0xff][CubieCube.SymMultInv[p2esym][p2csym]]),
        CoordCube.getPruning(CoordCube.MCPermPrun,
          p2corn * N_MPERM + CoordCube.MPermConj[p2mid][p2csym])));

    if (prun > this.maxDep2) {
      return prun - this.maxDep2;
    }

    let depth2: number;
    for (depth2 = this.maxDep2; depth2 >= prun; depth2--) {
      const ret = this.phase2(p2edge, p2esym, p2corn, p2csym, p2mid, depth2, this.depth1, 10);
      if (ret < 0) {
        break;
      }
      depth2 -= ret;
      this.solLen = 0;
      this.sol = new Solution();
      this.sol.setArgs(this.verbose, this.urfIdx, this.depth1);
      for (let i = 0; i < this.depth1 + depth2; i++) {
        this.sol.appendSolMove(this.move[i]);
      }
      for (let i = this.preMoveLen - 1; i >= 0; i--) {
        this.sol.appendSolMove(this.preMoves[i]);
      }
      this.solLen = this.sol.length;
    }

    if (depth2 !== this.maxDep2) { // At least one solution has been found.
      this.maxDep2 = Math.min(MAX_DEPTH2, this.solLen - this.length1 - 1);
      return this.probe >= this.probeMin ? 0 : 1;
    }
    return 1;
  }

  /**
   * @return
   *      0: Found or Probe limit exceeded
   *      1: Try Next Power
   *      2: Try Next Axis
   */
  phase1(node: CoordCube.CoordCube, ssym: number, maxl: number, lm: number): number {
    if (node.prun === 0 && maxl < 5) {
      if (this.allowShorter || maxl === 0) {
        this.depth1 -= maxl;
        const ret = this.initPhase2Pre();
        this.depth1 += maxl;
        return ret;
      } else {
        return 1;
      }
    }

    const skipMoves = CubieCube.CubieCube.getSkipMoves(ssym);

    for (let axis = 0; axis < 18; axis += 3) {
      if (axis === lm || axis === lm - 9) {
        continue;
      }
      for (let power = 0; power < 3; power++) {
        const m = axis + power;

        if ((this.isRec && m !== this.move[this.depth1 - maxl])
          || (skipMoves !== 0 && (skipMoves & (1 << m)) !== 0)) {
          continue;
        }

        const prun = this.nodeUD[maxl].doMovePrun(node, m, true);
        if (prun > maxl) {
          break;
        } else if (prun === maxl) {
          continue;
        }

        if (CoordCube.USE_CONJ_PRUN) {
          const prunC = this.nodeUD[maxl].doMovePrunConj(node, m);
          if (prunC > maxl) {
            break;
          } else if (prunC === maxl) {
            continue;
          }
        }

        this.move[this.depth1 - maxl] = m;
        this.valid1 = Math.min(this.valid1, this.depth1 - maxl);
        const ret = this.phase1(this.nodeUD[maxl], (ssym & (CubieCube.moveCubeSym[m] | 0)) >>> 0, maxl - 1, axis);
        if (ret === 0) {
          return 0;
        } else if (ret >= 2) {
          break;
        }
      }
    }
    return 1;
  }

  //-1: no solution found
  // X: solution with X moves shorter than expectation. Hence, the length of the solution is depth - X
  phase2(edge: number, esym: number, corn: number, csym: number, mid: number, maxl: number, depth: number, lm: number): number {
    if (edge === 0 && corn === 0 && mid === 0) {
      return maxl;
    }
    const moveMask = Util.ckmv2bit[lm];
    for (let m = 0; m < 10; m++) {
      if (((moveMask >> m) & 1) !== 0) {
        m += (0x42 >> m) & 3;
        continue;
      }
      const midx = CoordCube.MPermMove[mid][m];
      let cornx = CoordCube.CPermMove[corn][CubieCube.SymMoveUD[csym][m]];
      let csymx = CubieCube.SymMult[cornx & 0xf][csym];
      cornx >>= 4;
      let edgex = CoordCube.EPermMove[edge][CubieCube.SymMoveUD[esym][m]];
      let esymx = CubieCube.SymMult[edgex & 0xf][esym];
      edgex >>= 4;
      const edgei = CubieCube.CubieCube.getPermSymInv(edgex, esymx, false);
      const corni = CubieCube.CubieCube.getPermSymInv(cornx, csymx, true);

      let prun = CoordCube.getPruning(CoordCube.EPermCCombPPrun,
        ((edgei >> 4) * N_COMB) + CoordCube.CCombPConj[CubieCube.Perm2CombP[corni >> 4] & 0xff][CubieCube.SymMultInv[edgei & 0xf][corni & 0xf]]);
      if (prun > maxl + 1) {
        return maxl - prun + 1;
      } else if (prun >= maxl) {
        m += ((0x42 >> m) & 3) & (maxl - prun);
        continue;
      }
      prun = Math.max(
        CoordCube.getPruning(CoordCube.MCPermPrun,
          cornx * N_MPERM + CoordCube.MPermConj[midx][csymx]),
        CoordCube.getPruning(CoordCube.EPermCCombPPrun,
          edgex * N_COMB + CoordCube.CCombPConj[CubieCube.Perm2CombP[cornx] & 0xff][CubieCube.SymMultInv[esymx][csymx]]));
      if (prun >= maxl) {
        m += ((0x42 >> m) & 3) & (maxl - prun);
        continue;
      }
      const ret = this.phase2(edgex, esymx, cornx, csymx, midx, maxl - 1, depth + 1, m);
      if (ret >= 0) {
        this.move[depth] = Util.ud2std[m];
        return ret;
      }
      if (ret < -2) {
        break;
      }
      if (ret < -1) {
        m += (0x42 >> m) & 3;
      }
    }
    return -1;
  }
}
