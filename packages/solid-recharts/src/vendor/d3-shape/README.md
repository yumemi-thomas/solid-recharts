# Vendored d3-shape modules

The modules of [d3-shape](https://github.com/d3/d3-shape) that solid-recharts uses, copied **unchanged** from the
`src/` directory of the `d3-shape@3.2.0` npm package, under d3-shape's ISC license (`LICENSE`, next to this file).
`index.js` is d3-shape's `src/index.js` with only the exports the library imports.

## Why

`d3-shape@3.2.1` (the current release, same code as 3.2.0) publishes a single bundled file, and its `exports` map
exposes nothing else. A bundler must keep every top-level statement of that file — each curve's prototype, the
cardinal / Catmull–Rom / bundle factories — though the library never uses them: about 1–1.7 KiB gzip in a
line or bar chart. Separate modules let the bundler drop what a chart does not import, whatever version of d3-shape
the application resolves.

## Rules

- Do not edit the copied files. Change which modules are here, never what they say.
- Types come from `@types/d3-shape` (`index.d.ts` re-exports them). Import types from `"d3-shape"`, values from
  this directory.
- `d3-path` (imported by `path.js`) is a dependency of solid-recharts. `d3-shape` remains a dev dependency:
  `test/util/vendoredD3Shape.spec.ts` checks that these modules draw exactly what the package does.

## Updating

1. `npm pack d3-shape@<version>` and compare its code with the copies here (for 3.2.1+, which ship no `src/`,
   check out the matching tag of the d3-shape repository).
2. Copy the changed modules over, and any new module they import.
3. Raise the `d3-shape` dev dependency to the same version and run `test/util/vendoredD3Shape.spec.ts`.
