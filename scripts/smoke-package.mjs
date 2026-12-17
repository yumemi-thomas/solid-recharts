// Installs the packed tarball in a throwaway app and uses it the way consumers do:
// types (bundler and nodenext resolution), client build and SSR through the `solid`
// condition, and the compiled browser / server builds without the Solid plugin.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const packageRoot = join(repoRoot, "packages/solid-recharts");
const { devDependencies: versions } = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
const app = mkdtempSync(join(tmpdir(), "solid-recharts-smoke-"));

const run = (command, args) => execFileSync(command, args, { cwd: app, stdio: "inherit" });
const write = (file, content) => writeFileSync(join(app, file), content);

const chart = `
import { Line, LineChart, Tooltip, XAxis, YAxis } from "solid-recharts";
const data = [{ name: "A", value: 1 }, { name: "B", value: 2 }];
export const Chart = () => (
  <LineChart width={400} height={240} data={data}>
    <XAxis dataKey="name" />
    <YAxis />
    <Tooltip />
    <Line dataKey="value" isAnimationActive={false} />
  </LineChart>
);
`;

async function expectChartInBrowser(browser, dir) {
  const types = { ".html": "text/html", ".js": "text/javascript" };
  const server = createServer((request, response) => {
    const path = request.url === "/" ? "/index.html" : request.url;
    try {
      const body = readFileSync(join(app, dir, path));
      response.writeHead(200, { "content-type": types[extname(path)] ?? "text/plain" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, done));
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  try {
    await page.waitForSelector("path.recharts-line-curve", { state: "attached", timeout: 5000 });
    // The tooltip must follow the mouse *inside* the chart. mousemove is a delegated event: a build
    // whose handler keys do not match the runtime's only reacts to the (native) mouseenter.
    const box = await page.locator(".recharts-wrapper").boundingBox();
    const label = page.locator(".recharts-tooltip-label");
    for (const [x, expected] of [
      [0.25, "A"],
      [0.9, "B"],
      [0.25, "A"],
    ]) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height / 2, { steps: 5 });
      await label.filter({ hasText: expected }).waitFor({ timeout: 2000 });
    }
  } finally {
    server.close();
    await page.close();
    if (errors.length > 0) {
      console.error(`${dir}: ${errors.join("\n")}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`${dir}: page errors`);
  }
  console.log(`✓ ${dir}: chart rendered in Chromium, tooltip follows the mouse`);
}

let browser;
try {
  execFileSync("pnpm", ["pack", "--pack-destination", app], { cwd: packageRoot, stdio: "inherit" });
  const tarball = readdirSync(app).find((file) => file.endsWith(".tgz"));
  const entries = execFileSync("tar", ["-tf", join(app, tarball)], { encoding: "utf8" }).trim().split("\n");
  const unexpected = entries.filter(
    (entry) => !/^package\/(dist\/|package\.json$|LICENSE$|README\.md$)/.test(entry),
  );
  if (unexpected.length > 0) {
    throw new Error(`unexpected files in the package: ${unexpected.join(", ")}`);
  }

  mkdirSync(join(app, "src"));
  write(
    "package.json",
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: {
        "@solidjs/web": versions["@solidjs/web"],
        "solid-js": versions["solid-js"],
        "solid-recharts": `file:./${tarball}`,
      },
      devDependencies: {
        "@solidjs/vite-plugin": versions["@solidjs/vite-plugin"],
        typescript: versions.typescript,
        vite: "^8.0.0",
      },
    }),
  );
  write("pnpm-workspace.yaml", "allowBuilds:\n  esbuild: true\n");
  write("index.html", '<div id="root"></div><script type="module" src="/src/main.tsx"></script>');
  write("plain.html", '<div id="root"></div><script type="module" src="/src/plain.js"></script>');
  write(
    "vite.config.js",
    'import solid from "@solidjs/vite-plugin";\nexport default { plugins: [solid({ ssr: true })] };\n',
  );
  write(
    "vite.plain.config.js",
    'export default { build: { rolldownOptions: { input: { index: "plain.html" } } } };\n',
  );
  for (const [name, module, moduleResolution] of [
    ["bundler", "ESNext", "bundler"],
    ["nodenext", "NodeNext", "nodenext"],
  ]) {
    write(
      `tsconfig.${name}.json`,
      JSON.stringify({
        compilerOptions: {
          target: "ESNext",
          module,
          moduleResolution,
          jsx: "preserve",
          jsxImportSource: "@solidjs/web",
          strict: true,
          noEmit: true,
          // The package's own declarations must be valid too.
          skipLibCheck: false,
          lib: ["ESNext", "DOM", "DOM.Iterable"],
          types: [],
        },
        files: ["src/Chart.tsx", "src/types.ts"],
      }),
    );
  }
  write("src/Chart.tsx", chart);
  write(
    "src/types.ts",
    `import type { LineProps } from "solid-recharts";
// Fails to compile when the declarations resolve to \`any\`.
type IsAny<T> = 0 extends 1 & T ? true : false;
export const lineIsTyped: IsAny<LineProps["strokeWidth"]> = false;
`,
  );
  write(
    "src/main.tsx",
    `import { render } from "@solidjs/web";
import { Chart } from "./Chart";
const root = document.getElementById("root");
if (root) render(() => <Chart />, root);
`,
  );
  write(
    "src/plain.js",
    `import { createComponent, render } from "@solidjs/web";
import { Line, LineChart, Tooltip, XAxis } from "solid-recharts";
const data = [{ name: "A", value: 1 }, { name: "B", value: 2 }];
render(
  () =>
    createComponent(LineChart, {
      width: 400,
      height: 240,
      data,
      get children() {
        return [
          createComponent(XAxis, { dataKey: "name" }),
          createComponent(Tooltip, {}),
          createComponent(Line, { dataKey: "value", isAnimationActive: false }),
        ];
      },
    }),
  document.getElementById("root"),
);
`,
  );
  write(
    "src/entry-server.tsx",
    `import { renderToString } from "@solidjs/web";
import { Chart } from "./Chart";
const html = renderToString(() => <Chart />);
if (!html.includes("recharts-wrapper")) throw new Error("SSR did not render the chart: " + html);
console.log("✓ SSR through the solid condition");
`,
  );
  write(
    "server-plain.mjs",
    `import { createComponent, renderToString } from "@solidjs/web";
import { Dot, Surface } from "solid-recharts";
const html = renderToString(() =>
  createComponent(Surface, {
    width: 40,
    height: 40,
    get children() {
      return createComponent(Dot, { cx: 10, cy: 10, r: 4 });
    },
  }),
);
if (!html.includes("<svg") || !html.includes("<circle")) throw new Error("bad SSR output: " + html);
console.log("✓ SSR with the compiled server build in plain Node");
`,
  );

  run("pnpm", ["install", "--silent"]);
  run("pnpm", ["exec", "tsc", "-p", "tsconfig.bundler.json"]);
  run("pnpm", ["exec", "tsc", "-p", "tsconfig.nodenext.json"]);
  console.log("✓ types (bundler, nodenext)");
  run("pnpm", ["exec", "vite", "build", "--outDir", "out/solid"]);
  run("pnpm", ["exec", "vite", "build", "--config", "vite.plain.config.js", "--outDir", "out/plain"]);
  run("pnpm", ["exec", "vite", "build", "--ssr", "src/entry-server.tsx", "--outDir", "out/server"]);
  run("node", ["out/server/entry-server.js"]);
  run("node", ["server-plain.mjs"]);
  writeFileSync(join(app, "out/plain/index.html"), readFileSync(join(app, "out/plain/plain.html")));
  browser = await chromium.launch();
  await expectChartInBrowser(browser, "out/solid");
  await expectChartInBrowser(browser, "out/plain");
} finally {
  await browser?.close();
  if (process.env.KEEP_SMOKE_APP) {
    console.log(app);
  } else {
    rmSync(app, { recursive: true, force: true });
  }
}
