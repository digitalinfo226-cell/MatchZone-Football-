import crypto from "node:crypto";
import type { Request, Response } from "express";
import { createAccessToken, type AuthUser } from "../middlewares/auth.middleware";
import {
  createUser,
  findUserByEmail,
  findUserById,
  updateUser,
  updateUserPassword,
} from "../models/user.model";
import { AppError } from "../utils/app-error";
import {
  sendPasswordResetOtp,
  sendVerificationOtp,
  verifyOtpAsync,
} from "../services/email.service";
import { recordUserAuthEvent } from "../services/analytics.service";

const SALT_ROUNDS = 12;

let cachedBcrypt: typeof import("bcrypt") | null | undefined;
async function getBcrypt(): Promise<typeof import("bcrypt") | null> {
  if (cachedBcrypt !== undefined) return cachedBcrypt;
  try {
    const mod = await import("bcrypt");
    cachedBcrypt = (mod.default || mod) as typeof import("bcrypt");
  } catch {
    cachedBcrypt = null;
  }
  return cachedBcrypt;
}

async function hashPassword(password: string): Promise<string> {
  const bcrypt = await getBcrypt();
  if (bcrypt) return bcrypt.hash(password, SALT_ROUNDS);
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith("scrypt:")) {
    const [, salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(key, "hex");
    return storedBuf.length === derived.length && crypto.timingSafeEqual(storedBuf, derived);
  }
  const bcrypt = await getBcrypt();
  if (!bcrypt) return false;
  return bcrypt.compare(password, storedHash);
}

function getClientTimezone(req: Request): string | undefined {
  const tz = req.headers["x-client-timezone"];
  return typeof tz === "string" && tz.trim() ? tz.trim() : undefined;
}

function upgradeGoogleAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  if (!/googleusercontent\.com|ggpht\.com/i.test(url)) return url;
  if (/=s\d+(?:-[a-z0-9-]+)*/i.test(url)) {
    return url.replace(/=s\d+(?:-[a-z0-9-]+)*/i, "=s512-c");
  }
  if (/([?&])sz=\d+/i.test(url)) {
    return url.replace(/([?&])sz=\d+/i, "$1sz=512");
  }
  return url;
}

function serializeUser(user: NonNullable<Awaited<ReturnType<typeof findUserById>>>) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    role: user.role,
    avatarUrl: upgradeGoogleAvatarUrl(user.avatar_url),
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

export async function requestVerification(req: Request, res: Response) {
  const { email, displayName } = req.body;
  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError(409, "هذا البريد الإلكتروني مسجل بالفعل. يرجى تسجيل الدخول.");
  }

  const result = await sendVerificationOtp(email, displayName);
  res.json({
    success: true,
    message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني بنجاح.",
    devCode: result.devCode,
  });
}

export async function verifyAndRegister(req: Request, res: Response) {
  const { email, code, password, displayName } = req.body;

  const isValidOtp = await verifyOtpAsync(email, code);
  if (!isValidOtp) {
    throw new AppError(400, "رمز التحقق غير صحيح أو انتهت صلاحيته. يرجى إعادة المحاولة.");
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError(409, "هذا البريد الإلكتروني مسجل بالفعل.");
  }

  const passwordHash = await hashPassword(password);
  const user = await createUser({ email, passwordHash, displayName });
  if (!user) {
    throw new AppError(500, "تعذر إنشاء الحساب");
  }

  const safeUser = serializeUser(user);
  void recordUserAuthEvent(req, safeUser, "email", getClientTimezone(req));
  res.status(201).json({
    user: safeUser,
    token: createAccessToken({
      id: safeUser.id,
      email: safeUser.email,
      displayName: safeUser.displayName,
      role: safeUser.role,
    }),
  });
}

export async function register(req: Request, res: Response) {
  const { email, password, displayName } = req.body;
  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError(409, "An account with that email already exists");
  }

  const passwordHash = await hashPassword(password);
  const user = await createUser({ email, passwordHash, displayName });
  if (!user) {
    throw new AppError(500, "Unable to create account");
  }

  const safeUser = serializeUser(user);
  void recordUserAuthEvent(req, safeUser, "email", getClientTimezone(req));
  res.status(201).json({ user: safeUser, token: createAccessToken({
    id: safeUser.id,
    email: safeUser.email,
    displayName: safeUser.displayName,
    role: safeUser.role,
  }) });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body;
  const user = await findUserByEmail(email);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw new AppError(401, "Invalid email or password");
  }

  const safeUser = serializeUser(user);
  void recordUserAuthEvent(req, safeUser, "email", getClientTimezone(req));
  res.json({ user: safeUser, token: createAccessToken({
    id: safeUser.id,
    email: safeUser.email,
    displayName: safeUser.displayName,
    role: safeUser.role,
  }) });
}

async function resolveAuthenticatedUser(authUser: AuthUser) {
  let user = await findUserById(authUser.id);
  if (!user && authUser.email) {
    user = await findUserByEmail(authUser.email);
  }
  if (!user && authUser.email) {
    const passwordHash = await hashPassword(crypto.randomUUID());
    try {
      user = await createUser({
        email: authUser.email.toLowerCase(),
        passwordHash,
        displayName: authUser.displayName || authUser.email.split("@")[0] || "مشجع MatchZone",
        role: authUser.role === "admin" ? "admin" : "user",
      });
    } catch {
      user = await findUserByEmail(authUser.email);
    }
  }
  return user;
}

export async function getCurrentUser(req: Request, res: Response) {
  const user = await resolveAuthenticatedUser(req.user!);
  if (!user) {
    throw new AppError(401, "User account no longer exists");
  }
  const safeUser = serializeUser(user);
  res.json({
    user: safeUser,
    ...(safeUser.id !== req.user!.id
      ? {
          token: createAccessToken({
            id: safeUser.id,
            email: safeUser.email,
            displayName: safeUser.displayName,
            role: safeUser.role,
          }),
        }
      : {}),
  });
}

export async function updateCurrentUser(req: Request, res: Response) {
  const existing = await resolveAuthenticatedUser(req.user!);
  if (!existing) {
    throw new AppError(404, "User account not found");
  }
  const user = await updateUser(existing.id, {
    displayName: req.body.displayName,
    avatarUrl: req.body.avatarUrl,
  });
  if (!user) {
    throw new AppError(404, "User account not found");
  }
  const safeUser = serializeUser(user);
  res.json({
    user: safeUser,
    ...(safeUser.id !== req.user!.id
      ? {
          token: createAccessToken({
            id: safeUser.id,
            email: safeUser.email,
            displayName: safeUser.displayName,
            role: safeUser.role,
          }),
        }
      : {}),
  });
}

export async function googleAuth(req: Request, res: Response) {
  let { credential, email, displayName, avatarUrl } = req.body;

  if (credential) {
    try {
      const googleRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
      if (googleRes.ok) {
        const payload = (await googleRes.json()) as {
          email?: string;
          name?: string;
          picture?: string;
          email_verified?: string | boolean;
        };
        if (payload.email) {
          email = payload.email.toLowerCase();
          displayName = payload.name || displayName || email.split('@')[0];
          avatarUrl = upgradeGoogleAvatarUrl(payload.picture) || avatarUrl;
        }
      } else {
        const parts = credential.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
          if (payload.email) {
            email = payload.email.toLowerCase();
            displayName = payload.name || displayName || email.split('@')[0];
            avatarUrl = upgradeGoogleAvatarUrl(payload.picture) || avatarUrl;
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  if (!email) {
    throw new AppError(400, "Google authentication failed: missing email address");
  }

  let user = await findUserByEmail(email.toLowerCase());

  if (!user) {
    const passwordHash = await hashPassword(Math.random().toString(36) + Date.now());
    const name = displayName || email.split('@')[0] || 'مشجع MatchZone';
    user = await createUser({
      email: email.toLowerCase(),
      passwordHash,
      displayName: name,
    });
    if (!user) {
      throw new AppError(500, "Unable to create account with Google");
    }
  }

  const normalizedGoogleAvatar = upgradeGoogleAvatarUrl(avatarUrl);
  const nextAvatarUrl =
    user.avatar_url && user.avatar_url.startsWith("data:")
      ? user.avatar_url
      : normalizedGoogleAvatar || upgradeGoogleAvatarUrl(user.avatar_url);

  if (nextAvatarUrl || displayName) {
    await updateUser(user.id, {
      avatarUrl: nextAvatarUrl,
      displayName: displayName || user.display_name,
    });
    user = (await findUserById(user.id)) ?? user;
  }

  const safeUser = serializeUser(user);
  void recordUserAuthEvent(req, safeUser, "google", getClientTimezone(req));
  res.json({
    user: safeUser,
    token: createAccessToken({
      id: safeUser.id,
      email: safeUser.email,
      displayName: safeUser.displayName,
      role: safeUser.role,
    }),
  });
}

export async function forgotPassword(req: Request, res: Response) {
  const { email } = req.body;
  const user = await findUserByEmail(email);
  if (!user) {
    throw new AppError(404, "لا يوجد حساب مسجل بهذا البريد الإلكتروني.");
  }

  const result = await sendPasswordResetOtp(email, user.display_name);
  res.json({
    success: true,
    message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني بنجاح.",
    devCode: result.devCode,
  });
}

export async function resetPassword(req: Request, res: Response) {
  const { email, code, newPassword } = req.body;

  const isValidOtp = await verifyOtpAsync(email, code);
  if (!isValidOtp) {
    throw new AppError(400, "رمز التحقق غير صحيح أو انتهت صلاحيته.");
  }

  const user = await findUserByEmail(email);
  if (!user) {
    throw new AppError(404, "المستخدم غير موجود.");
  }

  const passwordHash = await hashPassword(newPassword);
  await updateUserPassword(user.id, passwordHash);

  const safeUser = serializeUser(user);
  res.json({
    success: true,
    message: "تم تغيير كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.",
    user: safeUser,
    token: createAccessToken({
      id: safeUser.id,
      email: safeUser.email,
      displayName: safeUser.displayName,
      role: safeUser.role,
    }),
  });
}