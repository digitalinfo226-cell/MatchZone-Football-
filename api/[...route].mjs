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
  if (req.url && !req.url.startsWith("/api")) {
    req.url = `/api${req.url.startsWith("/") ? req.url : `/${req.url}`}`;
  }
  return app(req, res);
}
