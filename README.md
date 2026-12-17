# solid-recharts

[Recharts](https://recharts.org) for [SolidJS 2.0](https://www.solidjs.com/) — the composable
charting API you know, rebuilt on fine-grained reactivity.

A behavior-parity port of recharts (reference pinned at **v3.11.3**): same components, same props,
same rendered SVG — with recharts' internal Redux/reselect layer replaced by Solid-native stores
and projections, and a stricter type surface (no `any`, no `as`).

```tsx
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "solid-recharts";

<LineChart width={500} height={300} data={data}>
  <CartesianGrid strokeDasharray="3 3" />
  <XAxis dataKey="name" />
  <YAxis />
  <Tooltip />
  <Line type="monotone" dataKey="uv" stroke="#82ca9d" />
</LineChart>;
```

## Chart families

`LineChart`, `AreaChart`, `BarChart`, `ComposedChart`, `ScatterChart`, `PieChart`, `RadarChart`,
`RadialBarChart`, `FunnelChart`, `Treemap`, `Sankey`, `SunburstChart` — plus the full component
surface: axes, grids, `Tooltip`, `Legend`, `Brush` (with panorama), `ResponsiveContainer`,
reference lines/areas/dots, `ErrorBar`, `Cell`, labels, custom shapes, animations, and
declarative `zIndex` layering.

## Differences from recharts

Props match recharts exactly, except a closed list of framework-idiomatic renames:

| recharts (React)       | solid-recharts               |
| ---------------------- | ---------------------------- |
| `className`            | `class`                      |
| `style` (React object) | Solid `JSX.CSSProperties`    |
| React synthetic events | Solid delegated DOM handlers |
| `forwardRef`           | `ref` prop                   |

Everything else — data shape, `dataKey`, layout, domain/ticks, stacking, animation props — is
unchanged, so recharts documentation and examples translate 1:1.

One consequence of the `style` rename is a known deviation. `style` is Solid's `JSX.CSSProperties`
(kebab-case keys, string values with units), so a chart's `style.width` / `style.height` are string
lengths, never numbers: give a fixed size in pixels with the `width` / `height` props. A string
length (`"600px"`, `"50%"`), like a percentage `width` / `height` prop, is **measured from the DOM**
when the chart mounts, so until the wrapper has been laid out the chart has no size and draws no SVG
(recharts reads a numeric `style` dimension directly). On the server, no chart draws SVG, whatever its
size, as in recharts, which reports the size from an effect. Where
a dimension is set in both places, `style.width` / `style.height` win in the wrapper's CSS, as in
recharts, and the chart is drawn at the size of the props.

## Requirements

- `solid-js` and `@solidjs/web` **2.x** as peer dependencies (tested against `2.0.5`). Compile your app
  with `@solidjs/vite-plugin` (the renamed `vite-plugin-solid`); it compiles the library's JSX source for
  your target (client, SSR, hydration). Other tools get a compiled build.
- On Solid 1.9? Use `solid-recharts@1` (the `1.x` branch).

## Repository layout

| path                        | what it is                                                      |
| --------------------------- | --------------------------------------------------------------- |
| `packages/solid-recharts`   | the library                                                     |
| `app/docs`                  | documentation site (TanStack Start; standalone pnpm root)       |
| `app/dev`                   | dev playground used by the e2e suite                            |
| `e2e/`                      | Playwright real-browser rendering + a11y gates                  |
| `bench/bundle-size`         | bundle-size comparison vs recharts                              |
| `vendor/recharts-reference` | pinned recharts checkout (test-parity reference; not committed) |

## Development

```sh
pnpm install
pnpm run ref:setup   # clone the pinned recharts reference (required by the test gate)
pnpm test            # ~5400 ported recharts specs under jsdom (+ re-run budgets)
npx playwright test  # real-browser rendering + a11y e2e (also asserts no Solid diagnostics)
vp check --fix       # format + type-aware lint, incl. the Solid 2 rule set
pnpm -r typecheck
```

The test suite is a port of recharts' own suite — every assertion is lifted from upstream, never
authored against this implementation. See [AGENTS.md](AGENTS.md) for the parity discipline.

Docs site: `cd app/docs && pnpm install && pnpm dev` (kept outside the workspace on purpose —
see the comment in `pnpm-workspace.yaml`).

## License

[MIT](LICENSE). Derived from [recharts](https://github.com/recharts/recharts) (MIT), rebuilt for
SolidJS 2.0.
