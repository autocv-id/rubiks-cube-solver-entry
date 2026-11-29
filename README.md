# Rubik's Cube Solver — make.fun entry

A TypeScript port of min2phase (Chen Shuang, MIT), Herbert Kociemba's two-phase
algorithm with pruning tables and pre-moves. Stdlib only, Node 22, no
dependencies, no network.

## How it works

Each set holds 10 scrambled 3x3 cubes. The solver budgets the 60-second wall
by work, never by the wall clock (two executions must be byte-identical):

- **Pass 1:** a fresh two-phase search (`maxDepth` 21, probeMin 10,000) on every
  cube.
- **Pass 2:** a fresh search (probeMin 75,000) on the 5 longest pass-1
  solutions.

The phase-1 move/conjugate tables are held as flat `Uint16Array`s in the
search hot path (one load instead of a row load plus an element load), and
the symmetry skip-mask is computed by walking set bits only — together
~17% faster than the v1b code, which is what makes the wider pass 2 fit
inside the 60-second wall.

## Results (verified with the kit's `grade-local`)

- Practice set: **828,887** / 1,000,000 (10/10 answered, deterministic).
- Fresh unseen sets (5 drawn with the kit generator): **803,765** average
  (753,741 / 858,801 / 815,885 / 803,858 / 786,539).
- Wall: 36–43 s per set on the dev VM (limit 60 s).

## Run

```sh
node main.ts
```

Reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt` per instance.

## License

MIT — see `LICENSE` (Copyright (c) 2023 Chen Shuang, min2phase).
