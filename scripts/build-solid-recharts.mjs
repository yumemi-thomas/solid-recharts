// Builds the published package:
//   dist/source   JSX source + type declarations, for the `solid` export condition
//                 (the consumer's @solidjs/vite-plugin compiles it for its own target)
//   dist/browser  compiled DOM output   | for tools that do not know the
//   dist/server   compiled SSR output   | `solid` condition
// Modules are kept one to one, so bundlers can tree-shake.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "@solidjs/compiler";

const packageRoot = resolve(fileURLToPath(new URL("../packages/solid-recharts", import.meta.url)));
const dist = join(packageRoot, "dist");
const source = join(dist, "source");

rmSync(dist, { recursive: true, force: true });
execFileSync("tsc", ["-p", "tsconfig.build.json"], { cwd: packageRoot, stdio: "inherit" });

// tsc does not emit the vendored d3-shape modules (plain JavaScript, with hand-written types): copy them, and their
// license next to every copy that ships.
const vendored = join(packageRoot, "src/vendor/d3-shape");
const vendoredFiles = readdirSync(vendored, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(?:js|d\.ts)$/.test(entry.name))
  .map((entry) => relative(vendored, join(entry.parentPath, entry.name)));
for (const file of vendoredFiles) {
  const output = join(source, "vendor/d3-shape", file);
  mkdirSync(dirname(output), { recursive: true });
  copyFileSync(join(vendored, file), output);
}
for (const target of ["source", "browser", "server"]) {
  mkdirSync(join(dist, target, "vendor/d3-shape"), { recursive: true });
  copyFileSync(join(vendored, "LICENSE"), join(dist, target, "vendor/d3-shape/LICENSE"));
}

const files = readdirSync(source, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== "LICENSE")
  .map((entry) => join(entry.parentPath, entry.name));

// The sources use extensionless imports; Node and TypeScript's `nodenext` resolution
// need the real file name. (The vendored d3-shape modules already give it.)
function resolveSpecifier(file, specifier) {
  const base = resolve(dirname(file), specifier);
  if (/\.js$/.test(specifier) && existsSync(base)) {
    return specifier;
  }
  for (const suffix of [".js", ".jsx", "/index.js", "/index.jsx"]) {
    if (existsSync(base + suffix)) {
      return specifier + suffix;
    }
  }
  throw new Error(`${relative(packageRoot, file)}: cannot resolve "${specifier}"`);
}

const RELATIVE_IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.\.?(?:\/[^"']*)?)\2/g;

for (const file of files) {
  const code = readFileSync(file, "utf8").replace(
    RELATIVE_IMPORT,
    (_match, keyword, quote, specifier) =>
      `${keyword}${quote}${resolveSpecifier(file, specifier)}${quote}`,
  );
  writeFileSync(file, code);
  if (file.endsWith(".d.ts")) {
    continue;
  }
  for (const [target, generate] of [
    ["browser", "dom"],
    ["server", "ssr"],
  ]) {
    const output = join(dist, target, relative(source, file)).replace(/\.jsx$/, ".js");
    const compiled = transform(code, { filename: file, generate, hydratable: true }).code;
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, compiled.replace(RELATIVE_IMPORT, (match) => match.replace(/\.jsx(["'])$/, ".js$1")));
  }
}
// npm shows the README of the package directory.
copyFileSync(join(packageRoot, "../../README.md"), join(packageRoot, "README.md"));
console.log(`✓ built ${files.length} files to ${relative(process.cwd(), dist) || "dist"}`);
