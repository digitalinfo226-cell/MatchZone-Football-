import { Router, type IRouter, type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { asyncHandler } from "../utils/async-handler";
import { AppError } from "../utils/app-error";
import { getAdminAnalyticsOverview, recordPageVisit } from "../services/analytics.service";
import {
  getAdminRecoveryEmail,
  getAuthorizedAdminEmails,
  setAdminRecoveryEmail,
  updateAdminPassword,
  verifyAdminPassword,
} from "../services/admin-auth.service";
import { sendPasswordResetOtp, verifyOtpAsync } from "../services/email.service";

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
      deviceModel?: string;
      userEmail?: string;
      userName?: string;
    };

    const result = await recordPageVisit(req, {
      visitorId: typeof body.visitorId === "string" ? body.visitorId : undefined,
      path: typeof body.path === "string" ? body.path : "/",
      screenWidth: typeof body.screenWidth === "number" ? body.screenWidth : undefined,
      timezone: typeof body.timezone === "string" ? body.timezone : undefined,
      heartbeatOnly: Boolean(body.heartbeatOnly),
      deviceModel: typeof body.deviceModel === "string" ? body.deviceModel.slice(0, 120) : undefined,
      userEmail: typeof body.userEmail === "string" ? body.userEmail.slice(0, 160) : undefined,
      userName: typeof body.userName === "string" ? body.userName.slice(0, 120) : undefined,
    });

    res.json({ ok: true, ...result });
  })
);

// Admin login with password (checks DB updated password first, then ADMIN_PASSWORD env var)
router.post(
  "/admin/login",
  asyncHandler(async (req, res) => {
    const password = String(req.body?.password || "").trim();
    if (!password) {
      throw new AppError(400, "الرجاء إدخال كلمة مرور الإدارة");
    }

    const isValid = await verifyAdminPassword(password);
    if (!isValid) {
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

// Admin security info (recovery email)
router.get(
  "/admin/security",
  requireAdminPanelAuth,
  asyncHandler(async (_req, res) => {
    const recoveryEmail = await getAdminRecoveryEmail();
    res.json({ recoveryEmail });
  })
);

// Update admin password (and optional recovery email)
router.post(
  "/admin/change-password",
  requireAdminPanelAuth,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "").trim();
    const newPassword = String(req.body?.newPassword || "").trim();
    const recoveryEmail =
      typeof req.body?.recoveryEmail === "string" ? req.body.recoveryEmail.trim().toLowerCase() : "";

    if (!currentPassword) {
      throw new AppError(400, "يرجى إدخال كلمة المرور الحالية");
    }
    const validCurrent = await verifyAdminPassword(currentPassword);
    if (!validCurrent) {
      throw new AppError(401, "كلمة المرور الحالية غير صحيحة");
    }
    if (newPassword.length < 6) {
      throw new AppError(400, "يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل");
    }

    await updateAdminPassword(newPassword);

    if (recoveryEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)) {
        throw new AppError(400, "يرجى إدخال بريد إلكتروني صحيح للاستعادة");
      }
      await setAdminRecoveryEmail(recoveryEmail);
    }

    res.json({
      success: true,
      message: "تم تحديث كلمة مرور الإدارة بنجاح.",
      recoveryEmail: await getAdminRecoveryEmail(),
    });
  })
);

// Update admin password directly from admin login gate using current password
router.post(
  "/admin/update-password",
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "").trim();
    const newPassword = String(req.body?.newPassword || "").trim();

    if (!currentPassword) {
      throw new AppError(400, "يرجى إدخال كلمة المرور القديمة");
    }
    const validCurrent = await verifyAdminPassword(currentPassword);
    if (!validCurrent) {
      throw new AppError(401, "كلمة المرور القديمة غير صحيحة");
    }
    if (newPassword.length < 6) {
      throw new AppError(400, "يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل");
    }

    await updateAdminPassword(newPassword);

    res.json({
      success: true,
      message: "تم تحديث كلمة مرور الإدارة بنجاح. يمكنك الدخول الآن بكلمة المرور الجديدة.",
    });
  })
);

// Admin forgot password - send OTP to authorized admin email
router.post(
  "/admin/forgot-password",
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new AppError(400, "يرجى إدخال بريد إلكتروني صحيح");
    }

    const authorized = await getAuthorizedAdminEmails();
    if (authorized.length === 0) {
      throw new AppError(
        400,
        "لم يتم ضبط بريد استعادة للإدارة بعد. أدخل بريد الاستعادة من إعدادات الأمان داخل لوحة الإدارة أو أضف ADMIN_EMAIL في إعدادات الخادم."
      );
    }
    if (!authorized.includes(email)) {
      throw new AppError(403, "هذا البريد الإلكتروني غير مخوّل لاستعادة كلمة مرور الإدارة");
    }

    await sendPasswordResetOtp(email, "مدير MatchZone");
    res.json({
      success: true,
      message: "تم إرسال رمز التحقق إلى بريد الإدارة بنجاح.",
    });
  })
);

// Admin reset password via OTP
router.post(
  "/admin/reset-password",
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    const newPassword = String(req.body?.newPassword || "").trim();

    if (!email || !email.includes("@")) {
      throw new AppError(400, "يرجى إدخال بريد إلكتروني صحيح");
    }
    const authorized = await getAuthorizedAdminEmails();
    if (authorized.length === 0 || !authorized.includes(email)) {
      throw new AppError(403, "هذا البريد الإلكتروني غير مخوّل لاستعادة كلمة مرور الإدارة");
    }
    if (code.length !== 6) {
      throw new AppError(400, "يرجى إدخال رمز التحقق المكون من 6 أرقام");
    }
    if (newPassword.length < 6) {
      throw new AppError(400, "يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل");
    }

    const validOtp = await verifyOtpAsync(email, code);
    if (!validOtp) {
      throw new AppError(400, "رمز التحقق غير صحيح أو انتهت صلاحيته.");
    }

    await updateAdminPassword(newPassword);

    const token = jwt.sign(
      { role: "admin", isAdminPanel: true },
      env.jwtSecret,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      token,
      message: "تم إعادة تعيين كلمة مرور الإدارة بنجاح.",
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
