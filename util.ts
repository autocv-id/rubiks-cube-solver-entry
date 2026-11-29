// util.ts — helpers for the min2phase port (ported from Util.java, cs0x7f/min2phase).
// TypeScript port, stdlib only. All arithmetic mirrors Java int semantics:
// every value that feeds a bitwise op is reduced mod 2^32 by that op, exactly
// like a Java int. See the notes in min2phase.ts / search.ts for the long (64-bit)
// cases, which are rewritten with plain numbers or direct Lehmer code.
import type { CubieCube } from './cubie.ts';

// Moves: Ux1=0 Ux2=1 Ux3=2 Rx1=3 ... Bx3=17 (face*3 + power, power 0=90deg, 1=180, 2=270)
export const Ux1 = 0, Ux2 = 1, Ux3 = 2;
export const Rx1 = 3, Rx2 = 4, Rx3 = 5;
export const Fx1 = 6, Fx2 = 7, Fx3 = 8;
export const Dx1 = 9, Dx2 = 10, Dx3 = 11;
export const Lx1 = 12, Lx2 = 13, Lx3 = 14;
export const Bx1 = 15, Bx2 = 16, Bx3 = 17;

// Facelets: U1..U9=0..8, R1..R9=9..17, F=18..26, D=27..35, L=36..44, B=45..53
export const U1 = 0, U2 = 1, U3 = 2, U4 = 3, U5 = 4, U6 = 5, U7 = 6, U8 = 7, U9 = 8;
export const R1 = 9, R2 = 10, R3 = 11, R4 = 12, R5 = 13, R6 = 14, R7 = 15, R8 = 16, R9 = 17;
export const F1 = 18, F2 = 19, F3 = 20, F4 = 21, F5 = 22, F6 = 23, F7 = 24, F8 = 25, F9 = 26;
export const D1 = 27, D2 = 28, D3 = 29, D4 = 30, D5 = 31, D6 = 32, D7 = 33, D8 = 34, D9 = 35;
export const L1 = 36, L2 = 37, L3 = 38, L4 = 39, L5 = 40, L6 = 41, L7 = 42, L8 = 43, L9 = 44;
export const B1 = 45, B2 = 46, B3 = 47, B4 = 48, B5 = 49, B6 = 50, B7 = 51, B8 = 52, B9 = 53;

// Colors: U=0 R=1 F=2 D=3 L=4 B=5
export const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;

export const cornerFacelet: number[][] = [
  [U9, R1, F3], [U7, F1, L3], [U1, L1, B3], [U3, B1, R3],
  [D3, F9, R7], [D1, L9, F7], [D7, B9, L7], [D9, R9, B7],
];
export const edgeFacelet: number[][] = [
  [U6, R2], [U8, F2], [U4, L2], [U2, B2], [D6, R8], [D2, F8],
  [D4, L8], [D8, B8], [F6, R4], [F4, L6], [B6, L4], [B4, R6],
];

export const Cnk: number[][] = [];
export const move2str: string[] = [
  'U ', 'U2', "U'", 'R ', 'R2', "R'", 'F ', 'F2', "F'",
  'D ', 'D2', "D'", 'L ', 'L2', "L'", 'B ', 'B2', "B'",
];
// ud order: U1 U2 U3 R2 F2 D1 D2 D3 L2 B2 R1 R3 F1 F3 L1 L3 B1 B3 (phase-2 move order)
export const ud2std: number[] = [Ux1, Ux2, Ux3, Rx2, Fx2, Dx1, Dx2, Dx3, Lx2, Bx2, Rx1, Rx3, Fx1, Fx3, Lx1, Lx3, Bx1, Bx3];
export const std2ud: number[] = new Array(18).fill(0);
export const ckmv2bit: number[] = new Array(11).fill(0);

for (let i = 0; i < 18; i++) {
  std2ud[ud2std[i]] = i;
}
for (let i = 0; i < 10; i++) {
  const ix = Math.floor(ud2std[i] / 3);
  ckmv2bit[i] = 0;
  for (let j = 0; j < 10; j++) {
    const jx = Math.floor(ud2std[j] / 3);
    ckmv2bit[i] |= ((ix === jx) || ((ix % 3 === jx % 3) && (ix >= jx)) ? 1 : 0) << j;
  }
}
ckmv2bit[10] = 0;
for (let i = 0; i < 13; i++) {
  Cnk.push(new Array(13).fill(0));
  Cnk[i][0] = Cnk[i][i] = 1;
  for (let j = 1; j < i; j++) {
    Cnk[i][j] = Cnk[i - 1][j - 1] + Cnk[i - 1][j];
  }
}

export function toCubieCube(f: ArrayLike<number>, ccRet: CubieCube): void {
  for (let i = 0; i < 8; i++) ccRet.ca[i] = 0;
  for (let i = 0; i < 12; i++) ccRet.ea[i] = 0;
  let col1: number, col2: number;
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    for (; ori < 3; ori++) {
      if (f[cornerFacelet[i][ori]] === U || f[cornerFacelet[i][ori]] === D) break;
    }
    col1 = f[cornerFacelet[i][(ori + 1) % 3]];
    col2 = f[cornerFacelet[i][(ori + 2) % 3]];
    for (let j = 0; j < 8; j++) {
      if (col1 === Math.floor(cornerFacelet[j][1] / 9) && col2 === Math.floor(cornerFacelet[j][2] / 9)) {
        ccRet.ca[i] = ((ori % 3) << 3) | j;
        break;
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      if (f[edgeFacelet[i][0]] === Math.floor(edgeFacelet[j][0] / 9)
        && f[edgeFacelet[i][1]] === Math.floor(edgeFacelet[j][1] / 9)) {
        ccRet.ea[i] = j << 1;
        break;
      }
      if (f[edgeFacelet[i][0]] === Math.floor(edgeFacelet[j][1] / 9)
        && f[edgeFacelet[i][1]] === Math.floor(edgeFacelet[j][0] / 9)) {
        ccRet.ea[i] = (j << 1) | 1;
        break;
      }
    }
  }
}

export function toFaceCube(cc: CubieCube): string {
  const f: string[] = new Array(54);
  const ts = ['U', 'R', 'F', 'D', 'L', 'B'];
  for (let i = 0; i < 54; i++) {
    f[i] = ts[Math.floor(i / 9)];
  }
  for (let c = 0; c < 8; c++) {
    const j = cc.ca[c] & 0x7;
    const ori = cc.ca[c] >> 3;
    for (let n = 0; n < 3; n++) {
      f[cornerFacelet[c][(n + ori) % 3]] = ts[Math.floor(cornerFacelet[j][n] / 9)];
    }
  }
  for (let e = 0; e < 12; e++) {
    const j = cc.ea[e] >> 1;
    const ori = cc.ea[e] & 1;
    for (let n = 0; n < 2; n++) {
      f[edgeFacelet[e][(n + ori) % 2]] = ts[Math.floor(edgeFacelet[j][n] / 9)];
    }
  }
  return f.join('');
}

export function getNParity(idx: number, n: number): number {
  let p = 0;
  for (let i = n - 2; i >= 0; i--) {
    p ^= idx % (n - i);
    idx = Math.floor(idx / (n - i));
  }
  return p & 1;
}

export function setVal(val0: number, val: number, isEdge: boolean): number {
  return isEdge ? ((val << 1) | (val0 & 1)) : (val | (val0 & ~7));
}

export function getVal(val0: number, isEdge: boolean): number {
  return isEdge ? val0 >> 1 : val0 & 7;
}

// Direct Lehmer-code permutation index. The Java original uses a 64-bit
// nibble trick (0xFEDCBA9876543210L); a JS double cannot hold that exactly,
// so this is rewritten as plain O(n^2) counting — verified to give the same
// index for every permutation (same factorial number system).
export function getNPerm(arr: ArrayLike<number>, n: number, isEdge: boolean): number {
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    const vi = getVal(arr[i], isEdge);
    let cnt = 0;
    for (let j = i + 1; j < n; j++) {
      if (getVal(arr[j], isEdge) < vi) cnt++;
    }
    idx = idx * (n - i) + cnt;
  }
  return idx;
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];

export function setNPerm(arr: number[], idx: number, n: number, isEdge: boolean): void {
  const rem: number[] = [];
  for (let i = 0; i < n; i++) rem.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = Math.floor(idx / f);
    idx = idx % f;
    arr[i] = setVal(arr[i], rem[d], isEdge);
    rem.splice(d, 1);
  }
}

export function getComb(arr: ArrayLike<number>, mask: number, isEdge: boolean): number {
  const end = arr.length - 1;
  let idxC = 0, r = 4;
  for (let i = end; i >= 0; i--) {
    const perm = getVal(arr[i], isEdge);
    if ((perm & 0xc) === mask) {
      idxC += Cnk[i][r--];
    }
  }
  return idxC;
}

export function setComb(arr: number[], idxC: number, mask: number, isEdge: boolean): void {
  const end = arr.length - 1;
  let r = 4, fill = end;
  for (let i = end; i >= 0; i--) {
    if (idxC >= Cnk[i][r]) {
      idxC -= Cnk[i][r--];
      arr[i] = setVal(arr[i], r | mask, isEdge);
    } else {
      if ((fill & 0xc) === mask) {
        fill -= 4;
      }
      arr[i] = setVal(arr[i], fill--, isEdge);
    }
  }
}
