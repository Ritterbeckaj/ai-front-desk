import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outdir = path.join(root, "tests", ".build");
const outfile = path.join(outdir, "suite.mjs");

await mkdir(outdir, { recursive: true });
await build({
  entryPoints: [path.join(root, "tests", "suite.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  packages: "external",
  logLevel: "warning",
});

await import(pathToFileURL(outfile).href);
