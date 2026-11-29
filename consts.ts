// consts.ts — shared constants for the min2phase port.
// Kept in its own module so cubie.ts / coord.ts / search.ts can share them
// without circular imports. Values mirror CoordCube.java / Search.java.
export const N_MOVES = 18;
export const N_MOVES2 = 10;
export const N_SLICE = 495;
export const N_TWIST = 2187;
export const N_TWIST_SYM = 324;
export const N_FLIP = 2048;
export const N_FLIP_SYM = 336;
export const N_PERM = 40320;
export const N_PERM_SYM = 2768;
export const N_MPERM = 24;
// USE_TWIST_FLIP_PRUN = true  =>  USE_COMBP_PRUN = true, USE_CONJ_PRUN = true
export const USE_TWIST_FLIP_PRUN = true;
export const USE_COMBP_PRUN = true;
export const USE_CONJ_PRUN = true;
export const N_COMB = USE_COMBP_PRUN ? 140 : 70;
export const P2_PARITY_MOVE = USE_COMBP_PRUN ? 0xA5 : 0;
