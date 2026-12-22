import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rm } from "node:fs/promises";

const require = createRequire(import.meta.url);
const functionsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(functionsDir, "..");
const apiServerNodeModules = path.resolve(repoRoot, "artifacts/api-server/node_modules");

const { build: esbuild } = require(path.join(apiServerNodeModules, "esbuild"));

async function buildFunctions() {
  const libDir = path.resolve(functionsDir, "lib");
  await rm(libDir, { recursive: true, force: true });

  await esbuild({
    entryPoints: [path.resolve(functionsDir, "src/index.ts")],
    platform: "node",
    bundle: true,
    format: "esm",
    outdir: libDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    external: [
      "*.node",
      "firebase-functions",
      "firebase-functions/*",
      "firebase-admin",
      "firebase-admin/*",
      "bcrypt",
      "mysql2",
      "mysql2/*",
      "nodemailer",
      "pino",
      "pino/*",
      "pino-pretty",
      "thread-stream",
    ],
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

buildFunctions().catch((err) => {
  console.error(err);
  process.exit(1);
});
