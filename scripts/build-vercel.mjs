import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, rm } from "node:fs/promises";

const require = createRequire(import.meta.url);
const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, "..");
const apiServerNodeModules = path.resolve(repoRoot, "artifacts/api-server/node_modules");

const { build: esbuild } = require(path.join(apiServerNodeModules, "esbuild"));

async function buildVercelServer() {
  const outDir = path.resolve(repoRoot, "api/_server");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  await esbuild({
    entryPoints: [path.resolve(scriptsDir, "vercel-entry.ts")],
    platform: "node",
    bundle: true,
    format: "esm",
    outfile: path.resolve(outDir, "app.mjs"),
    logLevel: "info",
    // Self-contained bundle: only externalize optional native addons & node builtins
    external: ["*.node", "bcrypt"],
    banner: {
      js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
`,
    },
  });
}

buildVercelServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
