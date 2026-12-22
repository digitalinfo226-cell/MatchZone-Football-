import { app, initializeDatabase } from "./_server/app.mjs";

let dbInitPromise = null;

function ensureInitialized() {
  if (!dbInitPromise) {
    dbInitPromise = initializeDatabase().catch(() => {});
  }
  return dbInitPromise;
}

export default async function handler(req, res) {
  await ensureInitialized();

  if (req.url) {
    const parsed = new URL(req.url, "http://localhost");
    const rewrittenPath = parsed.searchParams.get("__path");
    if (rewrittenPath !== null) {
      parsed.searchParams.delete("__path");
      const qs = parsed.searchParams.toString();
      const normalizedSub = rewrittenPath.startsWith("/") ? rewrittenPath : `/${rewrittenPath}`;
      req.url = `/api${normalizedSub === "/" ? "" : normalizedSub}${qs ? `?${qs}` : ""}`;
    } else if (!req.url.startsWith("/api")) {
      req.url = `/api${req.url.startsWith("/") ? req.url : `/${req.url}`}`;
    }
  }

  return app(req, res);
}
