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
  let pingError: string | null = lastDatabaseError;
  try {
    await pool.query("SELECT 1");
    pingOk = true;
    pingError = null;
  } catch (err: any) {
    pingError = err?.message || lastDatabaseError || String(err);
  }
  res.json({
    connected: pingOk,
    initialized: isDatabaseConnected,
    host: dbHost,
    error: pingError,
  });
}));

export default router;
