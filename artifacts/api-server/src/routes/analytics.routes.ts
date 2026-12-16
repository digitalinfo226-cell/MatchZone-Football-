import { Router, type IRouter, type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { asyncHandler } from "../utils/async-handler";
import { AppError } from "../utils/app-error";
import { getAdminAnalyticsOverview, recordPageVisit } from "../services/analytics.service";

const router: IRouter = Router();

interface AdminJwtPayload {
  role: string;
  isAdminPanel?: boolean;
}

const requireAdminPanelAuth: RequestHandler = (req, _res, next) => {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length).trim()
    : undefined;

  if (!token) {
    next(new AppError(401, "يرجى تسجيل الدخول إلى لوحة الإدارة أولاً"));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AdminJwtPayload;
    if (decoded.role !== "admin" || !decoded.isAdminPanel) {
      next(new AppError(403, "صلاحيات الإدارة مطلوبة للوصول إلى هذه البيانات"));
      return;
    }
    next();
  } catch {
    next(new AppError(401, "انتهت صلاحية جلسة الإدارة. يرجى إعادة تسجيل الدخول"));
  }
};

// Public lightweight endpoint to track page visits & active presence
router.post(
  "/track",
  asyncHandler(async (req, res) => {
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as {
      visitorId?: string;
      path?: string;
      screenWidth?: number;
      timezone?: string;
      heartbeatOnly?: boolean;
    };

    const result = await recordPageVisit(req, {
      visitorId: typeof body.visitorId === "string" ? body.visitorId : undefined,
      path: typeof body.path === "string" ? body.path : "/",
      screenWidth: typeof body.screenWidth === "number" ? body.screenWidth : undefined,
      timezone: typeof body.timezone === "string" ? body.timezone : undefined,
      heartbeatOnly: Boolean(body.heartbeatOnly),
    });

    res.json({ ok: true, ...result });
  })
);

// Admin login with password (ADMIN_PASSWORD env var, defaults to hamza2026)
router.post(
  "/admin/login",
  asyncHandler(async (req, res) => {
    const password = String(req.body?.password || "").trim();
    if (!password) {
      throw new AppError(400, "الرجاء إدخال كلمة مرور الإدارة");
    }

    if (password !== env.adminPassword) {
      throw new AppError(401, "كلمة المرور غير صحيحة");
    }

    const token = jwt.sign(
      { role: "admin", isAdminPanel: true },
      env.jwtSecret,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      token,
    });
  })
);

// Verify current admin token
router.get("/admin/verify", requireAdminPanelAuth, (_req, res) => {
  res.json({ valid: true });
});

// Protected overview with full visitor stats, countries, devices, and signed-in Gmail/Email accounts
router.get(
  "/admin/overview",
  requireAdminPanelAuth,
  asyncHandler(async (_req, res) => {
    const data = await getAdminAnalyticsOverview();
    res.json(data);
  })
);

export default router;
