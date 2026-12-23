import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import {
  pool,
  isDatabaseConnected,
  initializeDatabase,
  lastDatabaseError,
  dbHost,
} from "../database/mysql";
import { asyncHandler } from "../utils/async-handler";

const router: IRouter = Router();

router.get("/healthz", asyncHandler(async (_req, res) => {
  if (isDatabaseConnected) {
    try {
      await pool.query("SELECT 1");
    } catch {
      // ignore if db is unreachable
    }
  }
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
}));

router.get("/healthz/db", asyncHandler(async (_req, res) => {
  if (!isDatabaseConnected) {
    await initializeDatabase();
  }
  let pingOk = false;
  let pingError: string | null = null;
  let currentDb: string | null = null;
  let databases: string[] = [];
  try {
    const [dbRows] = await pool.query<any[]>("SELECT DATABASE() AS db");
    currentDb = dbRows?.[0]?.db ?? null;
    const [showRows] = await pool.query<any[]>("SHOW DATABASES");
    databases = Array.isArray(showRows) ? showRows.map((r) => String(Object.values(r)[0])) : [];
    pingOk = true;
  } catch (err: any) {
    pingError = err?.message || String(err);
  }
  res.json({
    connected: pingOk,
    initialized: isDatabaseConnected,
    host: dbHost,
    currentDb,
    databases,
    initError: lastDatabaseError,
    pingError,
  });
}));

export default router;
