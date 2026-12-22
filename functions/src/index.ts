import { onRequest } from "firebase-functions/v2/https";
import app from "../../artifacts/api-server/src/app";
import { initializeDatabase } from "../../artifacts/api-server/src/database/mysql";

let dbInitPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!dbInitPromise) {
    dbInitPromise = initializeDatabase().catch(() => {
      // Fall back to live football API data cleanly when MySQL is unavailable
    });
  }
  return dbInitPromise;
}

export const api = onRequest(
  {
    region: "europe-west1",
    memory: "512MiB",
    timeoutSeconds: 60,
    maxInstances: 10,
  },
  async (req, res) => {
    await ensureInitialized();
    return app(req, res);
  },
);
