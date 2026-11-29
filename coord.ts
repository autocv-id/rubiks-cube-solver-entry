// coord.ts — CoordCube ported from CoordCube.java (cs0x7f/min2phase, MIT).
// Move tables are Uint16Array rows; pruning tables are Int32Array with 4-bit
// packed nibbles (nibble value = depth, 0 = solved). All 32-bit arithmetic
// mirrors Java int overflow: Int32Array stores wrap mod 2^32, and JS bitwise
// ops reduce their operands mod 2^32, exactly like Java ints.
import * as Util from './util.ts';
import * as CubieCube from './cubie.ts';
import { N_COMB, N_FLIP, N_FLIP_SYM, N_MPERM, N_MOVES, N_MOVES2, N_PERM_SYM, N_SLICE, N_TWIST_SYM, P2_PARITY_MOVE, USE_CONJ_PRUN, USE_TWIST_FLIP_PRUN } from './consts.ts';

// phase 1
export const UDSliceMove: Uint16Array[] = [];
export const TwistMove: Uint16Array[] = [];
export const FlipMove: Uint16Array[] = [];
export const UDSliceConj: Uint16Array[] = [];
for (let i = 0; i < N_SLICE; i++) { UDSliceMove.push(new Uint16Array(N_MOVES)); UDSliceConj.push(new Uint16Array(8)); }
for (let i = 0; i < N_TWIST_SYM; i++) TwistMove.push(new Uint16Array(N_MOVES));
for (let i = 0; i < N_FLIP_SYM; i++) FlipMove.push(new Uint16Array(N_MOVES));
export const UDSliceTwistPrun: Int32Array = new Int32Array(Math.floor(N_SLICE * N_TWIST_SYM / 8) + 1);
export const UDSliceFlipPrun: Int32Array = new Int32Array(Math.floor(N_SLICE * N_FLIP_SYM / 8) + 1);
export const TwistFlipPrun: Int32Array = new Int32Array(Math.floor(N_FLIP * N_TWIST_SYM / 8) + 1);

// phase 2
export const CPermMove: Uint16Array[] = [];
export const EPermMove: Uint16Array[] = [];
export const MPermMove: Uint16Array[] = [];
export const MPermConj: Uint16Array[] = [];
for (let i = 0; i < N_PERM_SYM; i++) { CPermMove.push(new Uint16Array(N_MOVES2)); EPermMove.push(new Uint16Array(N_MOVES2)); }
for (let i = 0; i < N_MPERM; i++) { MPermMove.push(new Uint16Array(N_MOVES2)); MPermConj.push(new Uint16Array(16)); }
export let CCombPMove: Uint16Array[] = [];
export const CCombPConj: Uint16Array[] = [];
for (let i = 0; i < N_COMB; i++) CCombPConj.push(new Uint16Array(16));
export const MCPermPrun: Int32Array = new Int32Array(Math.floor(N_MPERM * N_PERM_SYM / 8) + 1);
export const EPermCCombPPrun: Int32Array = new Int32Array(Math.floor(N_COMB * N_PERM_SYM / 8) + 1);

/** 0: not initialized, 1: partially initialized, 2: finished */
export let initLevel = 0;

// Flat copies of the phase-1 move/conj tables, built once after the 2D
// tables are initialized. The search hot path (doMovePrun/doMovePrunConj)
// reads these: one flat Uint16Array load replaces a JS-array row load plus
// a typed-array load. The 2D tables remain the source of truth for init
// (initRawSymPrun) and for the cold setWithPrun/calcPruning paths.
export let UDSliceMoveF = new Uint16Array(0);
export let TwistMoveF = new Uint16Array(0);
export let FlipMoveF = new Uint16Array(0);
export let UDSliceConjF = new Uint16Array(0);

function flatten2D(rows: Uint16Array[], width: number): Uint16Array {
  const out = new Uint16Array(rows.length * width);
  for (let i = 0; i < rows.length; i++) out.set(rows[i], i * width);
  return out;
}

export function init(fullInit: boolean): void {
  if (initLevel === 2 || (initLevel === 1 && !fullInit)) {
    return;
  }
  if (initLevel === 0) {
    CubieCube.initPermSym2Raw();
    initCPermMove();
    initEPermMove();
    initMPermMoveConj();
    initCombPMoveConj();

    CubieCube.initFlipSym2Raw();
    CubieCube.initTwistSym2Raw();
    initFlipMove();
    initTwistMove();
    initUDSliceMoveConj();
    UDSliceMoveF = flatten2D(UDSliceMove, N_MOVES);
    TwistMoveF = flatten2D(TwistMove, N_MOVES);
    FlipMoveF = flatten2D(FlipMove, N_MOVES);
    UDSliceConjF = flatten2D(UDSliceConj, 8);
  }
  initMCPermPrun(fullInit);
  initPermCombPPrun(fullInit);
  initSliceTwistPrun(fullInit);
  initSliceFlipPrun(fullInit);
  if (USE_TWIST_FLIP_PRUN) {
    initTwistFlipPrun(fullInit);
  }
  initLevel = fullInit ? 2 : 1;
}

export function setPruning(table: Int32Array, index: number, value: number): void {
  table[index >> 3] ^= value << (index << 2); // index << 2 <=> (index & 7) << 2
}

export function getPruning(table: Int32Array, index: number): number {
  return (table[index >> 3] >> (index << 2)) & 0xf; // index << 2 <=> (index & 7) << 2
}

export function initUDSliceMoveConj(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_SLICE; i++) {
    c.setUDSlice(i);
    for (let j = 0; j < N_MOVES; j += 3) {
      CubieCube.CubieCube.EdgeMult(c, CubieCube.moveCube[j], d);
      UDSliceMove[i][j] = d.getUDSlice();
    }
    for (let j = 0; j < 16; j += 2) {
      CubieCube.CubieCube.EdgeConjugate(c, CubieCube.SymMultInv[0][j], d);
      UDSliceConj[i][j >> 1] = d.getUDSlice();
    }
  }
  for (let i = 0; i < N_SLICE; i++) {
    for (let j = 0; j < N_MOVES; j += 3) {
      let udslice = UDSliceMove[i][j];
      for (let k = 1; k < 3; k++) {
        udslice = UDSliceMove[udslice][j];
        UDSliceMove[i][j + k] = udslice;
      }
    }
  }
}

export function initFlipMove(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_FLIP_SYM; i++) {
    c.setFlip(CubieCube.FlipS2R[i]);
    for (let j = 0; j < N_MOVES; j++) {
      CubieCube.CubieCube.EdgeMult(c, CubieCube.moveCube[j], d);
      FlipMove[i][j] = d.getFlipSym();
    }
  }
}

export function initTwistMove(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_TWIST_SYM; i++) {
    c.setTwist(CubieCube.TwistS2R[i]);
    for (let j = 0; j < N_MOVES; j++) {
      CubieCube.CubieCube.CornMult(c, CubieCube.moveCube[j], d);
      TwistMove[i][j] = d.getTwistSym();
    }
  }
}

export function initCPermMove(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_PERM_SYM; i++) {
    c.setCPerm(CubieCube.EPermS2R[i]);
    for (let j = 0; j < N_MOVES2; j++) {
      CubieCube.CubieCube.CornMult(c, CubieCube.moveCube[Util.ud2std[j]], d);
      CPermMove[i][j] = d.getCPermSym();
    }
  }
}

export function initEPermMove(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_PERM_SYM; i++) {
    c.setEPerm(CubieCube.EPermS2R[i]);
    for (let j = 0; j < N_MOVES2; j++) {
      CubieCube.CubieCube.EdgeMult(c, CubieCube.moveCube[Util.ud2std[j]], d);
      EPermMove[i][j] = d.getEPermSym();
    }
  }
}

export function initMPermMoveConj(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  for (let i = 0; i < N_MPERM; i++) {
    c.setMPerm(i);
    for (let j = 0; j < N_MOVES2; j++) {
      CubieCube.CubieCube.EdgeMult(c, CubieCube.moveCube[Util.ud2std[j]], d);
      MPermMove[i][j] = d.getMPerm();
    }
    for (let j = 0; j < 16; j++) {
      CubieCube.CubieCube.EdgeConjugate(c, CubieCube.SymMultInv[0][j], d);
      MPermConj[i][j] = d.getMPerm();
    }
  }
}

export function initCombPMoveConj(): void {
  const c = new CubieCube.CubieCube();
  const d = new CubieCube.CubieCube();
  CCombPMove = [];
  for (let i = 0; i < N_COMB; i++) CCombPMove.push(new Uint16Array(N_MOVES2));
  for (let i = 0; i < N_COMB; i++) {
    c.setCComb(i % 70);
    for (let j = 0; j < N_MOVES2; j++) {
      CubieCube.CubieCube.CornMult(c, CubieCube.moveCube[Util.ud2std[j]], d);
      CCombPMove[i][j] = d.getCComb() + 70 * (((P2_PARITY_MOVE >> j) & 1) ^ Math.floor(i / 70));
    }
    for (let j = 0; j < 16; j++) {
      CubieCube.CubieCube.CornConjugate(c, CubieCube.SymMultInv[0][j], d);
      CCombPConj[i][j] = d.getCComb() + 70 * Math.floor(i / 70);
    }
  }
}

export function hasZero(val: number): boolean {
  return ((val - 0x11111111) & ~val & 0x88888888) !== 0;
}

//          |   4 bits  |   4 bits  |   4 bits  |  2 bits | 1b |  1b |   4 bits  |
// PrunFlag: | MIN_DEPTH | MAX_DEPTH | INV_DEPTH | Padding | P2 | E2C | SYM_SHIFT |
export function initRawSymPrun(
  PrunTable: Int32Array,
  RawMove: Uint16Array[] | null, RawConj: Uint16Array[] | null,
  SymMove: Uint16Array[], SymState: Uint16Array,
  PrunFlag: number, fullInit: boolean,
): void {
  const SYM_SHIFT = PrunFlag & 0xf;
  const SYM_E2C_MAGIC = ((PrunFlag >> 4) & 1) === 1 ? CubieCube.SYM_E2C_MAGIC : 0x00000000;
  const IS_PHASE2 = ((PrunFlag >> 5) & 1) === 1;
  const INV_DEPTH = (PrunFlag >> 8) & 0xf;
  const MAX_DEPTH = (PrunFlag >> 12) & 0xf;
  const MIN_DEPTH = (PrunFlag >> 16) & 0xf;
  const SEARCH_DEPTH = fullInit ? MAX_DEPTH : MIN_DEPTH;

  const SYM_MASK = (1 << SYM_SHIFT) - 1;
  const ISTFP = RawMove === null;
  const N_RAW = ISTFP ? N_FLIP : (RawMove as Uint16Array[]).length;
  const N_SIZE = N_RAW * SymMove.length;
  const N_MOVES = IS_PHASE2 ? 10 : 18;
  const NEXT_AXIS_MAGIC = N_MOVES === 10 ? 0x42 : 0x92492;

  let depth = getPruning(PrunTable, N_SIZE) - 1;
  let done = 0;

  if (depth === -1) {
    for (let i = 0; i < Math.floor(N_SIZE / 8) + 1; i++) {
      PrunTable[i] = 0x11111111;
    }
    setPruning(PrunTable, 0, 0 ^ 1);
    depth = 0;
    done = 1;
  }

  while (depth < SEARCH_DEPTH) {
    const mask = ((depth + 1) * 0x11111111) ^ 0xffffffff;
    for (let i = 0; i < PrunTable.length; i++) {
      let val = PrunTable[i] ^ mask;
      val &= val >> 1;
      PrunTable[i] += val & (val >> 2) & 0x11111111;
    }

    const inv = depth > INV_DEPTH;
    const select = inv ? depth + 2 : depth;
    const selArrMask = select * 0x11111111;
    const check = inv ? depth : depth + 2;
    depth++;
    const xorVal = depth ^ (depth + 1);
    let val = 0;
    for (let i = 0; i < N_SIZE; i++, val >>= 4) {
      if ((i & 7) === 0) {
        val = PrunTable[i >> 3];
        if (!hasZero(val ^ selArrMask)) {
          i += 7;
          continue;
        }
      }
      if ((val & 0xf) !== select) {
        continue;
      }
      const raw = i % N_RAW;
      const sym = Math.floor(i / N_RAW);
      let flip = 0, fsym = 0;
      if (ISTFP) {
        flip = CubieCube.FlipR2S[raw];
        fsym = flip & 7;
        flip >>= 3;
      }

      for (let m = 0; m < N_MOVES; m++) {
        let symx = SymMove[sym][m];
        let rawx: number;
        if (ISTFP) {
          rawx = CubieCube.FlipS2RF[
            FlipMove[flip][CubieCube.Sym8Move[(m << 3) | fsym]] ^
            fsym ^ (symx & SYM_MASK)];
        } else {
          rawx = (RawConj as Uint16Array[])[(RawMove as Uint16Array[])[raw][m]][symx & SYM_MASK];
        }
        symx >>= SYM_SHIFT;
        const idx = symx * N_RAW + rawx;
        const prun = getPruning(PrunTable, idx);
        if (prun !== check) {
          if (prun < depth - 1) {
            m += (NEXT_AXIS_MAGIC >> m) & 3;
          }
          continue;
        }
        done++;
        if (inv) {
          setPruning(PrunTable, i, xorVal);
          break;
        }
        setPruning(PrunTable, idx, xorVal);
        for (let j = 1, symState = SymState[symx]; (symState >>= 1) !== 0; j++) {
          if ((symState & 1) !== 1) {
            continue;
          }
          let idxx = symx * N_RAW;
          if (ISTFP) {
            idxx += CubieCube.FlipS2RF[CubieCube.FlipR2S[rawx] ^ j];
          } else {
            idxx += (RawConj as Uint16Array[])[rawx][j ^ ((SYM_E2C_MAGIC >> (j << 1)) & 3)];
          }
          if (getPruning(PrunTable, idxx) === check) {
            setPruning(PrunTable, idxx, xorVal);
            done++;
          }
        }
      }
    }
  }
  void done;
}

export function initTwistFlipPrun(fullInit: boolean): void {
  initRawSymPrun(
    TwistFlipPrun,
    null, null,
    TwistMove, CubieCube.SymStateTwist, 0x19603,
    fullInit,
  );
}

export function initSliceTwistPrun(fullInit: boolean): void {
  initRawSymPrun(
    UDSliceTwistPrun,
    UDSliceMove, UDSliceConj,
    TwistMove, CubieCube.SymStateTwist, 0x69603,
    fullInit,
  );
}

export function initSliceFlipPrun(fullInit: boolean): void {
  initRawSymPrun(
    UDSliceFlipPrun,
    UDSliceMove, UDSliceConj,
    FlipMove, CubieCube.SymStateFlip, 0x69603,
    fullInit,
  );
}

export function initMCPermPrun(fullInit: boolean): void {
  initRawSymPrun(
    MCPermPrun,
    MPermMove, MPermConj,
    CPermMove, CubieCube.SymStatePerm, 0x8ea34,
    fullInit,
  );
}

export function initPermCombPPrun(fullInit: boolean): void {
  initRawSymPrun(
    EPermCCombPPrun,
    CCombPMove, CCombPConj,
    EPermMove, CubieCube.SymStatePerm, 0x7d824,
    fullInit,
  );
}

export class CoordCube {
  twist = 0;
  tsym = 0;
  flip = 0;
  fsym = 0;
  slice = 0;
  prun = 0;

  twistc = 0;
  flipc = 0;

  set(node: CoordCube): void {
    this.twist = node.twist;
    this.tsym = node.tsym;
    this.flip = node.flip;
    this.fsym = node.fsym;
    this.slice = node.slice;
    this.prun = node.prun;

    if (USE_CONJ_PRUN) {
      this.twistc = node.twistc;
      this.flipc = node.flipc;
    }
  }

  calcPruning(isPhase1: boolean): void {
    void isPhase1;
    this.prun = Math.max(
      Math.max(
        getPruning(UDSliceTwistPrun,
          this.twist * N_SLICE + UDSliceConj[this.slice][this.tsym]),
        getPruning(UDSliceFlipPrun,
          this.flip * N_SLICE + UDSliceConj[this.slice][this.fsym])),
      Math.max(
        USE_CONJ_PRUN ? getPruning(TwistFlipPrun,
          ((this.twistc >> 3) << 11) | CubieCube.FlipS2RF[this.flipc ^ (this.twistc & 7)]) : 0,
        USE_TWIST_FLIP_PRUN ? getPruning(TwistFlipPrun,
          (this.twist << 11) | CubieCube.FlipS2RF[(this.flip << 3) | (this.fsym ^ this.tsym)]) : 0));
  }

  setWithPrun(cc: CubieCube.CubieCube, depth: number): boolean {
    this.twist = cc.getTwistSym();
    this.flip = cc.getFlipSym();
    this.tsym = this.twist & 7;
    this.twist = this.twist >> 3;

    this.prun = USE_TWIST_FLIP_PRUN ? getPruning(TwistFlipPrun,
      (this.twist << 11) | CubieCube.FlipS2RF[this.flip ^ this.tsym]) : 0;
    if (this.prun > depth) {
      return false;
    }

    this.fsym = this.flip & 7;
    this.flip = this.flip >> 3;

    this.slice = cc.getUDSlice();
    this.prun = Math.max(this.prun, Math.max(
      getPruning(UDSliceTwistPrun,
        this.twist * N_SLICE + UDSliceConj[this.slice][this.tsym]),
      getPruning(UDSliceFlipPrun,
        this.flip * N_SLICE + UDSliceConj[this.slice][this.fsym])));
    if (this.prun > depth) {
      return false;
    }

    if (USE_CONJ_PRUN) {
      const pc = new CubieCube.CubieCube();
      CubieCube.CubieCube.CornConjugate(cc, 1, pc);
      CubieCube.CubieCube.EdgeConjugate(cc, 1, pc);
      this.twistc = pc.getTwistSym();
      this.flipc = pc.getFlipSym();
      this.prun = Math.max(this.prun,
        getPruning(TwistFlipPrun,
          ((this.twistc >> 3) << 11) | CubieCube.FlipS2RF[this.flipc ^ (this.twistc & 7)]));
    }

    return this.prun <= depth;
  }

  /** @return pruning value */
  doMovePrun(cc: CoordCube, m: number, isPhase1: boolean): number {
    void isPhase1;
    this.slice = UDSliceMoveF[cc.slice * N_MOVES + m];

    this.flip = FlipMoveF[cc.flip * N_MOVES + CubieCube.Sym8Move[(m << 3) | cc.fsym]];
    this.fsym = (this.flip & 7) ^ cc.fsym;
    this.flip >>= 3;

    this.twist = TwistMoveF[cc.twist * N_MOVES + CubieCube.Sym8Move[(m << 3) | cc.tsym]];
    this.tsym = (this.twist & 7) ^ cc.tsym;
    this.twist >>= 3;

    this.prun = Math.max(
      Math.max(
        getPruning(UDSliceTwistPrun,
          this.twist * N_SLICE + UDSliceConjF[this.slice * 8 + this.tsym]),
        getPruning(UDSliceFlipPrun,
          this.flip * N_SLICE + UDSliceConjF[this.slice * 8 + this.fsym])),
      USE_TWIST_FLIP_PRUN ? getPruning(TwistFlipPrun,
        (this.twist << 11) | CubieCube.FlipS2RF[(this.flip << 3) | (this.fsym ^ this.tsym)]) : 0);
    return this.prun;
  }

  doMovePrunConj(cc: CoordCube, m: number): number {
    m = CubieCube.SymMove[3][m];
    this.flipc = FlipMoveF[(cc.flipc >> 3) * N_MOVES + CubieCube.Sym8Move[(m << 3) | (cc.flipc & 7)]] ^ (cc.flipc & 7);
    this.twistc = TwistMoveF[(cc.twistc >> 3) * N_MOVES + CubieCube.Sym8Move[(m << 3) | (cc.twistc & 7)]] ^ (cc.twistc & 7);
    return getPruning(TwistFlipPrun,
      ((this.twistc >> 3) << 11) | CubieCube.FlipS2RF[this.flipc ^ (this.twistc & 7)]);
  }
}
