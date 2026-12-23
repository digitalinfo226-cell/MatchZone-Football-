import crypto from "node:crypto";
import { env } from "../config/env";
import { execute, isDatabaseConnected, queryRows } from "../database/mysql";

const ADMIN_PASSWORD_KEY = "admin_password_hash";
const ADMIN_RECOVERY_EMAIL_KEY = "admin_recovery_email";
const memorySettings = new Map<string, string>();

function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyAdminHash(password: string, storedHash: string): boolean {
  if (!storedHash.startsWith("scrypt:")) {
    return password === storedHash;
  }
  const parts = storedHash.split(":");
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hex, "hex");
  return storedBuf.length === derived.length && crypto.timingSafeEqual(storedBuf, derived);
}

async function getSetting(key: string): Promise<string | null> {
  if (isDatabaseConnected) {
    try {
      const rows = await queryRows<any>(
        "SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1",
        [key]
      );
      if (rows?.[0]?.setting_value !== undefined) {
        return String(rows[0].setting_value);
      }
    } catch {
      // Fallback to in-memory setting
    }
  }
  return memorySettings.get(key) ?? null;
}

async function setSetting(key: string, value: string): Promise<void> {
  memorySettings.set(key, value);
  if (isDatabaseConnected) {
    await execute(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [key, value]
    );
  }
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const storedHash = await getSetting(ADMIN_PASSWORD_KEY);
  if (storedHash) {
    return verifyAdminHash(candidate, storedHash);
  }
  return candidate === env.adminPassword;
}

export async function updateAdminPassword(newPassword: string): Promise<void> {
  const hash = hashAdminPassword(newPassword);
  await setSetting(ADMIN_PASSWORD_KEY, hash);
}

export async function getAdminRecoveryEmail(): Promise<string> {
  const saved = await getSetting(ADMIN_RECOVERY_EMAIL_KEY);
  if (saved && saved.includes("@")) return saved;
  const fromEnv = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (fromEnv && fromEnv.includes("@")) return fromEnv;
  if (env.smtpUser && env.smtpUser.includes("@")) {
    return env.smtpUser.trim().toLowerCase();
  }
  return "";
}

export async function setAdminRecoveryEmail(email: string): Promise<void> {
  await setSetting(ADMIN_RECOVERY_EMAIL_KEY, email.trim().toLowerCase());
}

export async function getAuthorizedAdminEmails(): Promise<string[]> {
  const emails = new Set<string>();
  const saved = await getSetting(ADMIN_RECOVERY_EMAIL_KEY);
  if (saved && saved.includes("@")) emails.add(saved.trim().toLowerCase());

  const adminEnvEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEnvEmail && adminEnvEmail.includes("@")) emails.add(adminEnvEmail);

  if (env.smtpUser && env.smtpUser.includes("@")) {
    emails.add(env.smtpUser.trim().toLowerCase());
  }

  if (isDatabaseConnected) {
    try {
      const adminUsers = await queryRows<any>(
        "SELECT email FROM users WHERE role = 'admin'"
      );
      for (const row of adminUsers) {
        if (row?.email && String(row.email).includes("@")) {
          emails.add(String(row.email).trim().toLowerCase());
        }
      }
    } catch {
      // Ignore if users query fails
    }
  }

  return Array.from(emails);
}
