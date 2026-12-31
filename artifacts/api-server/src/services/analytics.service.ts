import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Request } from "express";
import type { RowDataPacket } from "mysql2/promise";
import { execute, isDatabaseConnected, pool, queryRows } from "../database/mysql";
import { listAllUsers } from "../models/user.model";
import { logger } from "../lib/logger";

export type DeviceType = "mobile" | "desktop" | "tablet";

export interface VisitorRecord {
  visitorId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  visitsCount: number;
  countryCode: string;
  countryName: string;
  city?: string;
  deviceType: DeviceType;
  deviceModel?: string;
  os: string;
  browser: string;
  lastPath: string;
  userEmail?: string | null;
  userName?: string | null;
}

export interface RecentVisitEvent {
  id: string;
  visitorId: string;
  path: string;
  countryCode: string;
  countryName: string;
  deviceType: DeviceType;
  deviceModel?: string;
  os: string;
  browser: string;
  userEmail?: string | null;
  userName?: string | null;
  timestamp: string;
}

export interface DailyStat {
  date: string; // YYYY-MM-DD
  pageViews: number;
  uniqueVisitorIds: string[];
}

export interface TrackedUserAccount {
  id: string | number;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: "google" | "email";
  isGmail: boolean;
  role: string;
  createdAt: string;
  lastLoginAt: string;
  loginCount: number;
  countryCode: string;
  countryName: string;
  deviceType: DeviceType;
  os: string;
  browser: string;
}

interface AnalyticsStoreData {
  totalPageViews: number;
  visitors: Record<string, VisitorRecord>;
  recentVisits: RecentVisitEvent[];
  daily: Record<string, DailyStat>;
  pageCounts: Record<string, number>;
  accounts: Record<string, TrackedUserAccount>;
}

const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.FUNCTION_TARGET || process.env.K_SERVICE);
const DATA_DIR = isServerlessRuntime
  ? path.join(os.tmpdir(), "matchzone-data")
  : path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "analytics-store.json");
const MAX_RECENT_VISITS = 80;
const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

const COUNTRY_NAMES_AR: Record<string, string> = {
  MA: "المغرب",
  DZ: "الجزائر",
  TN: "تونس",
  EG: "مصر",
  SA: "السعودية",
  AE: "الإمارات",
  QA: "قطر",
  KW: "الكويت",
  BH: "البحرين",
  OM: "عمان",
  JO: "الأردن",
  LB: "لبنان",
  IQ: "العراق",
  SY: "سوريا",
  PS: "فلسطين",
  LY: "ليبيا",
  SD: "السودان",
  YE: "اليمن",
  MR: "موريتانيا",
  FR: "فرنسا",
  ES: "إسبانيا",
  IT: "إيطاليا",
  DE: "ألمانيا",
  GB: "المملكة المتحدة",
  UK: "المملكة المتحدة",
  NL: "هولندا",
  BE: "بلجيكا",
  PT: "البرتغال",
  CH: "سويسرا",
  SE: "السويد",
  TR: "تركيا",
  US: "الولايات المتحدة",
  CA: "كندا",
  BR: "البرازيل",
  AR: "الأرجنتين",
  MX: "المكسيك",
  AU: "أستراليا",
  JP: "اليابان",
  IN: "الهند",
  XX: "غير محدد",
};

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  "africa/casablanca": "MA",
  "africa/algiers": "DZ",
  "africa/tunis": "TN",
  "africa/cairo": "EG",
  "asia/riyadh": "SA",
  "asia/dubai": "AE",
  "asia/qatar": "QA",
  "asia/kuwait": "KW",
  "asia/bahrain": "BH",
  "asia/muscat": "OM",
  "asia/amman": "JO",
  "asia/beirut": "LB",
  "asia/baghdad": "IQ",
  "africa/tripoli": "LY",
  "europe/paris": "FR",
  "europe/madrid": "ES",
  "europe/rome": "IT",
  "europe/berlin": "DE",
  "europe/london": "GB",
  "europe/amsterdam": "NL",
  "europe/brussels": "BE",
  "europe/lisbon": "PT",
  "europe/zurich": "CH",
  "europe/istanbul": "TR",
  "america/new_york": "US",
  "america/chicago": "US",
  "america/los_angeles": "US",
  "america/toronto": "CA",
  "america/sao_paulo": "BR",
};

function getArabicCountry(code: string, fallbackName?: string): string {
  const upper = (code || "XX").toUpperCase();
  if (COUNTRY_NAMES_AR[upper]) return COUNTRY_NAMES_AR[upper];
  return fallbackName || "غير محدد";
}

function normalizeReadableDeviceModel(rawModel: string, uaRaw: string, os: string, deviceType: DeviceType): string {
  const clean = (rawModel || "").trim();
  const ua = uaRaw || "";

  // 1. Check explicit model from UA-CH or Android UA
  const candidate = clean || (() => {
    const m = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|[;)])/i);
    const token = m?.[1]?.trim() || "";
    if (!token || /^k$/i.test(token) || /^linux/i.test(token)) return "";
    return token;
  })();

  if (candidate) {
    const up = candidate.toUpperCase();
    if (up.startsWith("IPHONE") || up.startsWith("IPAD")) return candidate;
    if (up.startsWith("SM-S928")) return `Samsung Galaxy S24 Ultra`;
    if (up.startsWith("SM-S926")) return `Samsung Galaxy S24+`;
    if (up.startsWith("SM-S921")) return `Samsung Galaxy S24`;
    if (up.startsWith("SM-S918")) return `Samsung Galaxy S23 Ultra`;
    if (up.startsWith("SM-S916")) return `Samsung Galaxy S23+`;
    if (up.startsWith("SM-S911")) return `Samsung Galaxy S23`;
    if (up.startsWith("SM-S908")) return `Samsung Galaxy S22 Ultra`;
    if (up.startsWith("SM-A556")) return `Samsung Galaxy A55`;
    if (up.startsWith("SM-A546")) return `Samsung Galaxy A54`;
    if (up.startsWith("SM-A356")) return `Samsung Galaxy A35`;
    if (up.startsWith("SM-A346")) return `Samsung Galaxy A34`;
    if (up.startsWith("SM-A256")) return `Samsung Galaxy A25`;
    if (up.startsWith("SM-A155") || up.startsWith("SM-A156")) return `Samsung Galaxy A15`;
    if (up.startsWith("SM-A")) return `Samsung Galaxy A (${candidate})`;
    if (up.startsWith("SM-S")) return `Samsung Galaxy S (${candidate})`;
    if (up.startsWith("SM-G")) return `Samsung Galaxy (${candidate})`;
    if (up.startsWith("SM-")) return `Samsung (${candidate})`;
    if (up.startsWith("2312DRA50")) return `Xiaomi Redmi Note 13 Pro`;
    if (up.startsWith("23090RA98")) return `Xiaomi Redmi Note 13 Pro+`;
    if (up.startsWith("23129RAA4")) return `Xiaomi Redmi Note 13`;
    if (up.startsWith("22101316")) return `Xiaomi Redmi Note 12 Pro`;
    if (up.startsWith("23021RAA")) return `Xiaomi Redmi Note 12`;
    if (up.startsWith("CPH")) return `OPPO (${candidate})`;
    if (up.startsWith("RMX")) return `Realme (${candidate})`;
    if (up.startsWith("M2") || up.startsWith("22") || up.startsWith("23") || up.startsWith("24")) {
      return `Xiaomi / Redmi (${candidate})`;
    }
    if (up.startsWith("PIXEL")) return `Google ${candidate}`;
    return candidate;
  }

  // 2. Fallback from User-Agent
  const uaLow = ua.toLowerCase();
  if (uaLow.includes("iphone")) return "iPhone";
  if (uaLow.includes("ipad")) return "iPad";
  if (uaLow.includes("ipod")) return "iPod";
  if (uaLow.includes("samsung")) return "هاتف Samsung";
  if (uaLow.includes("redmi")) return "هاتف Redmi";
  if (uaLow.includes("xiaomi") || uaLow.includes("mi ")) return "هاتف Xiaomi";
  if (uaLow.includes("huawei") || uaLow.includes("honor")) return "هاتف Huawei";
  if (uaLow.includes("oppo")) return "هاتف OPPO";
  if (uaLow.includes("realme")) return "هاتف Realme";
  if (uaLow.includes("pixel")) return "Google Pixel";
  if (uaLow.includes("infinix")) return "هاتف Infinix";
  if (uaLow.includes("tecno")) return "هاتف Tecno";
  if (uaLow.includes("android")) return "هاتف Android";
  if (deviceType === "desktop") {
    if (os === "Windows") return "حاسوب Windows";
    if (os === "macOS") return "جهاز Mac";
    if (os === "Linux") return "حاسوب Linux";
    return "حاسوب PC";
  }
  if (deviceType === "tablet") return "جهاز لوحي (Tablet)";
  return "هاتف ذكي";
}

export function parseDeviceInfo(userAgentRaw?: string, screenWidth?: number, clientDeviceModel?: string): {
  deviceType: DeviceType;
  deviceModel: string;
  os: string;
  browser: string;
} {
  const ua = (userAgentRaw || "").toLowerCase();

  // Detect OS
  let os = "غير معروف";
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod") || ua.includes("ios")) {
    os = "iOS";
  } else if (ua.includes("android")) {
    os = "Android";
  } else if (ua.includes("windows")) {
    os = "Windows";
  } else if (ua.includes("mac os") || ua.includes("macintosh")) {
    os = "macOS";
  } else if (ua.includes("linux") || ua.includes("ubuntu")) {
    os = "Linux";
  }

  // Detect Browser
  let browser = "متصفح آخر";
  if (ua.includes("edg/") || ua.includes("edge/")) {
    browser = "Edge";
  } else if (ua.includes("opr/") || ua.includes("opera")) {
    browser = "Opera";
  } else if (ua.includes("samsungbrowser")) {
    browser = "Samsung Internet";
  } else if (ua.includes("firefox") || ua.includes("fxios")) {
    browser = "Firefox";
  } else if (ua.includes("chrome") || ua.includes("crios")) {
    browser = "Chrome";
  } else if (ua.includes("safari")) {
    browser = "Safari";
  }

  // Detect Device Type
  let deviceType: DeviceType = "desktop";
  if (
    ua.includes("ipad") ||
    ua.includes("tablet") ||
    (ua.includes("android") && !ua.includes("mobile"))
  ) {
    deviceType = "tablet";
  } else if (
    ua.includes("mobile") ||
    ua.includes("iphone") ||
    ua.includes("ipod") ||
    ua.includes("android") ||
    ua.includes("blackberry") ||
    ua.includes("opera mini") ||
    ua.includes("iemobile")
  ) {
    deviceType = "mobile";
  } else if (typeof screenWidth === "number" && screenWidth > 0) {
    if (screenWidth < 768) deviceType = "mobile";
    else if (screenWidth < 1024) deviceType = "tablet";
    else deviceType = "desktop";
  }

  const deviceModel = normalizeReadableDeviceModel(clientDeviceModel || "", userAgentRaw || "", os, deviceType);
  return { deviceType, deviceModel, os, browser };
}

function extractClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return (req.ip || req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
}

function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  return (
    ip === "::1" ||
    ip === "127.0.0.1" ||
    ip === "localhost" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

const geoCache = new Map<string, { code: string; name: string; city?: string; expiresAt: number }>();

export async function resolveRequestCountry(
  req: Request,
  timezone?: string
): Promise<{ countryCode: string; countryName: string; city?: string }> {
  // 1. Check reverse proxy / CDN headers (Cloudflare, Railway, Vercel, Fastly)
  const headerCode = String(
    req.headers["cf-ipcountry"] ||
      req.headers["x-vercel-ip-country"] ||
      req.headers["x-railway-country"] ||
      req.headers["x-country-code"] ||
      ""
  )
    .trim()
    .toUpperCase();

  if (headerCode && headerCode.length === 2 && headerCode !== "XX" && headerCode !== "T1") {
    return {
      countryCode: headerCode,
      countryName: getArabicCountry(headerCode),
    };
  }

  // 2. Check client IP via fast cached GeoIP lookup
  const ip = extractClientIp(req);
  if (ip && !isPrivateIp(ip)) {
    const cached = geoCache.get(ip);
    if (cached && Date.now() < cached.expiresAt) {
      return { countryCode: cached.code, countryName: cached.name, city: cached.city };
    }

    try {
      const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,city`, {
        headers: { "User-Agent": "MatchZone-Analytics/1.0" },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          country?: string;
          country_code?: string;
          city?: string;
        };
        if (data?.success && data.country_code) {
          const code = data.country_code.toUpperCase();
          const name = getArabicCountry(code, data.country);
          geoCache.set(ip, {
            code,
            name,
            city: data.city,
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          });
          return { countryCode: code, countryName: name, city: data.city };
        }
      }
    } catch {
      // Fallback gracefully to timezone
    }
  }

  // 3. Fallback to browser timezone (great for localhost or private networks!)
  if (timezone) {
    const tzLower = timezone.trim().toLowerCase();
    const tzCode = TIMEZONE_TO_COUNTRY[tzLower];
    if (tzCode) {
      return {
        countryCode: tzCode,
        countryName: getArabicCountry(tzCode),
      };
    }
  }

  return { countryCode: "MA", countryName: getArabicCountry("MA") };
}

let store: AnalyticsStoreData = {
  totalPageViews: 0,
  visitors: {},
  recentVisits: [],
  daily: {},
  pageCounts: {},
  accounts: {},
};

let saveTimer: NodeJS.Timeout | null = null;

function loadStoreFromDisk() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf8");
      const parsed = JSON.parse(raw) as Partial<AnalyticsStoreData>;
      store = {
        totalPageViews: parsed.totalPageViews || 0,
        visitors: parsed.visitors || {},
        recentVisits: Array.isArray(parsed.recentVisits) ? parsed.recentVisits.slice(0, MAX_RECENT_VISITS) : [],
        daily: parsed.daily || {},
        pageCounts: parsed.pageCounts || {},
        accounts: parsed.accounts || {},
      };
    }
  } catch (err) {
    logger.warn({ err }, "Could not load analytics store from disk; starting fresh");
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      // Trim daily stats to last 30 days
      const dates = Object.keys(store.daily).sort();
      if (dates.length > 30) {
        for (const oldDate of dates.slice(0, dates.length - 30)) {
          delete store.daily[oldDate];
        }
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
    } catch (err) {
      logger.warn({ err }, "Failed to persist analytics store");
    }
  }, 1500);
}

// Initialize on import
loadStoreFromDisk();

let analyticsTablesReady = false;

async function ensureAnalyticsDbReady(): Promise<boolean> {
  if (analyticsTablesReady) return true;
  if (!isDatabaseConnected) return false;
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS analytics_visitors (
      visitor_id VARCHAR(100) NOT NULL PRIMARY KEY,
      first_seen_at VARCHAR(40) NOT NULL,
      last_seen_at VARCHAR(40) NOT NULL,
      visits_count INT NOT NULL DEFAULT 1,
      country_code VARCHAR(10) NOT NULL DEFAULT 'MA',
      country_name VARCHAR(100) NOT NULL DEFAULT 'المغرب',
      city VARCHAR(100) NULL,
      device_type VARCHAR(20) NOT NULL DEFAULT 'desktop',
      device_model VARCHAR(140) NULL,
      os VARCHAR(60) NOT NULL DEFAULT 'غير معروف',
      browser VARCHAR(60) NOT NULL DEFAULT 'متصفح آخر',
      last_path VARCHAR(255) NOT NULL DEFAULT '/',
      user_email VARCHAR(255) NULL,
      user_name VARCHAR(140) NULL,
      INDEX idx_av_last_seen (last_seen_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await pool.query(`CREATE TABLE IF NOT EXISTS analytics_visits (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      visitor_id VARCHAR(100) NOT NULL,
      path VARCHAR(255) NOT NULL DEFAULT '/',
      country_code VARCHAR(10) NOT NULL DEFAULT 'MA',
      country_name VARCHAR(100) NOT NULL DEFAULT 'المغرب',
      device_type VARCHAR(20) NOT NULL DEFAULT 'desktop',
      device_model VARCHAR(140) NULL,
      os VARCHAR(60) NOT NULL DEFAULT 'غير معروف',
      browser VARCHAR(60) NOT NULL DEFAULT 'متصفح آخر',
      user_email VARCHAR(255) NULL,
      user_name VARCHAR(140) NULL,
      visited_at VARCHAR(40) NOT NULL,
      date_key VARCHAR(12) NOT NULL,
      INDEX idx_avis_date (date_key),
      INDEX idx_avis_path (path)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    analyticsTablesReady = true;
    return true;
  } catch (err) {
    logger.warn({ err }, "ensureAnalyticsDbReady failed");
    return false;
  }
}

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function recordPageVisit(
  req: Request,
  payload: {
    visitorId?: string;
    path?: string;
    screenWidth?: number;
    timezone?: string;
    heartbeatOnly?: boolean;
    deviceModel?: string;
    userEmail?: string;
    userName?: string;
  }
) {
  const rawPath = (payload.path || "/").split("?")[0] || "/";
  // Do not count /admin pages in public traffic stats
  if (rawPath.startsWith("/admin")) {
    return { tracked: false };
  }

  const ua = String(req.headers["user-agent"] || "");
  // Skip obvious bots/crawlers
  if (/bot|crawler|spider|headless|uptime|pingdom|curl|wget/i.test(ua)) {
    return { tracked: false };
  }

  const nowIso = new Date().toISOString();
  const todayKey = getTodayDateKey();
  const device = parseDeviceInfo(ua, payload.screenWidth, payload.deviceModel);
  const visitorId =
    (payload.visitorId && payload.visitorId.trim().slice(0, 80)) ||
    `ip-${extractClientIp(req) || "anon"}`;

  const existing = store.visitors[visitorId];
  const geo =
    existing && existing.countryCode && existing.countryCode !== "XX"
      ? { countryCode: existing.countryCode, countryName: existing.countryName, city: existing.city }
      : await resolveRequestCountry(req, payload.timezone);

  const cleanEmail = payload.userEmail?.trim() || existing?.userEmail || null;
  const cleanName = payload.userName?.trim() || existing?.userName || null;

  if (existing) {
    existing.lastSeenAt = nowIso;
    existing.lastPath = rawPath;
    existing.deviceType = device.deviceType;
    existing.deviceModel = device.deviceModel;
    existing.os = device.os;
    existing.browser = device.browser;
    existing.userEmail = cleanEmail;
    existing.userName = cleanName;
    if (!payload.heartbeatOnly) {
      existing.visitsCount += 1;
    }
  } else {
    store.visitors[visitorId] = {
      visitorId,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      visitsCount: 1,
      countryCode: geo.countryCode,
      countryName: geo.countryName,
      city: geo.city,
      deviceType: device.deviceType,
      deviceModel: device.deviceModel,
      os: device.os,
      browser: device.browser,
      lastPath: rawPath,
      userEmail: cleanEmail,
      userName: cleanName,
    };
  }

  if (!payload.heartbeatOnly) {
    store.totalPageViews += 1;
    store.pageCounts[rawPath] = (store.pageCounts[rawPath] || 0) + 1;

    if (!store.daily[todayKey]) {
      store.daily[todayKey] = { date: todayKey, pageViews: 0, uniqueVisitorIds: [] };
    }
    store.daily[todayKey].pageViews += 1;
    if (!store.daily[todayKey].uniqueVisitorIds.includes(visitorId)) {
      store.daily[todayKey].uniqueVisitorIds.push(visitorId);
    }

    store.recentVisits.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      visitorId,
      path: rawPath,
      countryCode: geo.countryCode,
      countryName: geo.countryName,
      deviceType: device.deviceType,
      deviceModel: device.deviceModel,
      os: device.os,
      browser: device.browser,
      userEmail: cleanEmail,
      userName: cleanName,
      timestamp: nowIso,
    });
    if (store.recentVisits.length > MAX_RECENT_VISITS) {
      store.recentVisits = store.recentVisits.slice(0, MAX_RECENT_VISITS);
    }
  }

  scheduleSave();

  // Persist to shared TiDB/MySQL so all serverless instances see the exact same analytics
  if (await ensureAnalyticsDbReady()) {
    try {
      const incrementVisits = payload.heartbeatOnly ? 0 : 1;
      await execute(
        `INSERT INTO analytics_visitors (
          visitor_id, first_seen_at, last_seen_at, visits_count,
          country_code, country_name, city, device_type, device_model,
          os, browser, last_path, user_email, user_name
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          last_seen_at = VALUES(last_seen_at),
          last_path = VALUES(last_path),
          device_type = VALUES(device_type),
          device_model = CASE
            WHEN VALUES(device_model) IS NOT NULL AND VALUES(device_model) NOT IN ('iPhone', 'هاتف ذكي', '') THEN VALUES(device_model)
            ELSE COALESCE(device_model, VALUES(device_model))
          END,
          os = VALUES(os),
          browser = VALUES(browser),
          user_email = COALESCE(VALUES(user_email), user_email),
          user_name = COALESCE(VALUES(user_name), user_name),
          visits_count = visits_count + ?`,
        [
          visitorId,
          nowIso,
          nowIso,
          geo.countryCode,
          geo.countryName,
          geo.city || null,
          device.deviceType,
          device.deviceModel,
          device.os,
          device.browser,
          rawPath.slice(0, 255),
          cleanEmail,
          cleanName,
          incrementVisits,
        ]
      );

      if (!payload.heartbeatOnly) {
        await execute(
          `INSERT INTO analytics_visits (
            visitor_id, path, country_code, country_name,
            device_type, device_model, os, browser,
            user_email, user_name, visited_at, date_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            visitorId,
            rawPath.slice(0, 255),
            geo.countryCode,
            geo.countryName,
            device.deviceType,
            device.deviceModel,
            device.os,
            device.browser,
            cleanEmail,
            cleanName,
            nowIso,
            todayKey,
          ]
        );
      }
    } catch (err) {
      logger.warn({ err }, "Failed to persist analytics visit to DB");
    }
  }

  return { tracked: true };
}

export async function recordUserAuthEvent(
  req: Request,
  user: {
    id: number | string;
    email: string;
    displayName: string;
    avatarUrl?: string | null;
    role?: string;
    createdAt?: Date | string;
  },
  authProvider: "google" | "email",
  timezone?: string
) {
  try {
    const emailLower = user.email.toLowerCase().trim();
    const nowIso = new Date().toISOString();
    const device = parseDeviceInfo(String(req.headers["user-agent"] || ""));
    const geo = await resolveRequestCountry(req, timezone);
    const isGmail =
      authProvider === "google" ||
      emailLower.endsWith("@gmail.com") ||
      emailLower.endsWith("@googlemail.com");

    const existing = store.accounts[emailLower];
    if (existing) {
      existing.displayName = user.displayName || existing.displayName;
      existing.avatarUrl = user.avatarUrl ?? existing.avatarUrl;
      existing.authProvider = authProvider === "google" ? "google" : existing.authProvider;
      existing.isGmail = isGmail || existing.isGmail;
      existing.lastLoginAt = nowIso;
      existing.loginCount += 1;
      existing.countryCode = geo.countryCode;
      existing.countryName = geo.countryName;
      existing.deviceType = device.deviceType;
      existing.os = device.os;
      existing.browser = device.browser;
    } else {
      store.accounts[emailLower] = {
        id: user.id,
        email: emailLower,
        displayName: user.displayName || emailLower.split("@")[0],
        avatarUrl: user.avatarUrl || null,
        authProvider,
        isGmail,
        role: user.role || "user",
        createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : nowIso,
        lastLoginAt: nowIso,
        loginCount: 1,
        countryCode: geo.countryCode,
        countryName: geo.countryName,
        deviceType: device.deviceType,
        os: device.os,
        browser: device.browser,
      };
    }

    scheduleSave();
  } catch (err) {
    logger.warn({ err }, "Failed to record user auth analytics");
  }
}

export async function getAdminAnalyticsOverview() {
  const nowMs = Date.now();
  const todayKey = getTodayDateKey();

  let allVisitors: VisitorRecord[] = Object.values(store.visitors);
  let totalPageViews = store.totalPageViews;
  let todayVisitors = store.daily[todayKey]?.uniqueVisitorIds.length ?? 0;
  let todayPageViews = store.daily[todayKey]?.pageViews ?? 0;
  let recentVisitsOut: RecentVisitEvent[] = store.recentVisits.slice(0, 30);
  let topPagesOut: Array<{ path: string; views: number }> = [];
  let dailyTrendOut: Array<{ date: string; visitors: number; pageViews: number }> = [];

  const dbReady = await ensureAnalyticsDbReady();
  if (dbReady) {
    try {
      const sevenDaysAgoKey = new Date(nowMs - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const [visitorRows, totalViewsRows, dailyRows, topPageRows, recentRows] = await Promise.all([
        queryRows<RowDataPacket>(
          `SELECT visitor_id, first_seen_at, last_seen_at, visits_count, country_code, country_name, city, device_type, device_model, os, browser, last_path, user_email, user_name
           FROM analytics_visitors ORDER BY last_seen_at DESC LIMIT 5000`
        ),
        queryRows<RowDataPacket>(`SELECT COUNT(*) AS cnt FROM analytics_visits`),
        queryRows<RowDataPacket>(
          `SELECT date_key, COUNT(*) AS page_views, COUNT(DISTINCT visitor_id) AS unique_visitors
           FROM analytics_visits WHERE date_key >= ? GROUP BY date_key`,
          [sevenDaysAgoKey]
        ),
        queryRows<RowDataPacket>(
          `SELECT path, COUNT(*) AS views FROM analytics_visits GROUP BY path ORDER BY views DESC LIMIT 10`
        ),
        queryRows<RowDataPacket>(
          `SELECT v.id, v.visitor_id, v.path, v.country_code, v.country_name, v.device_type,
                  CASE
                    WHEN v.device_model IS NOT NULL AND v.device_model NOT IN ('iPhone', 'هاتف ذكي', '') THEN v.device_model
                    ELSE COALESCE(av.device_model, v.device_model)
                  END AS device_model,
                  v.os, v.browser,
                  COALESCE(v.user_email, av.user_email) AS user_email,
                  COALESCE(v.user_name, av.user_name) AS user_name,
                  v.visited_at
           FROM analytics_visits v
           LEFT JOIN analytics_visitors av ON av.visitor_id = v.visitor_id
           ORDER BY v.id DESC LIMIT 30`
        ),
      ]);

      allVisitors = visitorRows.map((r) => ({
        visitorId: String(r.visitor_id),
        firstSeenAt: String(r.first_seen_at),
        lastSeenAt: String(r.last_seen_at),
        visitsCount: Number(r.visits_count || 1),
        countryCode: String(r.country_code || "MA"),
        countryName: String(r.country_name || "المغرب"),
        city: r.city ? String(r.city) : undefined,
        deviceType: (r.device_type as DeviceType) || "desktop",
        deviceModel: r.device_model ? String(r.device_model) : undefined,
        os: String(r.os || "غير معروف"),
        browser: String(r.browser || "متصفح آخر"),
        lastPath: String(r.last_path || "/"),
        userEmail: r.user_email ? String(r.user_email) : null,
        userName: r.user_name ? String(r.user_name) : null,
      }));

      totalPageViews = Number(totalViewsRows[0]?.cnt || 0);

      const dailyMap = new Map<string, { visitors: number; pageViews: number }>();
      for (const dr of dailyRows) {
        dailyMap.set(String(dr.date_key), {
          visitors: Number(dr.unique_visitors || 0),
          pageViews: Number(dr.page_views || 0),
        });
      }
      todayVisitors = dailyMap.get(todayKey)?.visitors ?? 0;
      todayPageViews = dailyMap.get(todayKey)?.pageViews ?? 0;

      for (let i = 6; i >= 0; i--) {
        const key = new Date(nowMs - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const entry = dailyMap.get(key);
        dailyTrendOut.push({
          date: key,
          visitors: entry ? entry.visitors : 0,
          pageViews: entry ? entry.pageViews : 0,
        });
      }

      topPagesOut = topPageRows.map((p) => ({
        path: String(p.path || "/"),
        views: Number(p.views || 0),
      }));

      recentVisitsOut = recentRows.map((r) => ({
        id: String(r.id),
        visitorId: String(r.visitor_id),
        path: String(r.path || "/"),
        countryCode: String(r.country_code || "MA"),
        countryName: String(r.country_name || "المغرب"),
        deviceType: (r.device_type as DeviceType) || "desktop",
        deviceModel: r.device_model ? String(r.device_model) : undefined,
        os: String(r.os || "غير معروف"),
        browser: String(r.browser || "متصفح آخر"),
        userEmail: r.user_email ? String(r.user_email) : null,
        userName: r.user_name ? String(r.user_name) : null,
        timestamp: String(r.visited_at),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to read analytics from DB; using in-memory fallback");
    }
  }

  // Active online users in last 5 minutes
  const onlineNow = allVisitors.filter(
    (v) => nowMs - new Date(v.lastSeenAt).getTime() <= ONLINE_WINDOW_MS
  ).length;

  // Device breakdown
  const devices: Record<DeviceType, number> = { mobile: 0, desktop: 0, tablet: 0 };
  const osMap: Record<string, number> = {};
  const browserMap: Record<string, number> = {};
  const countryMap = new Map<string, { code: string; name: string; visitors: number; visits: number }>();

  for (const v of allVisitors) {
    devices[v.deviceType] = (devices[v.deviceType] || 0) + 1;
    osMap[v.os] = (osMap[v.os] || 0) + 1;
    browserMap[v.browser] = (browserMap[v.browser] || 0) + 1;

    const cCode = (v.countryCode || "XX").toUpperCase();
    const cur = countryMap.get(cCode);
    if (cur) {
      cur.visitors += 1;
      cur.visits += v.visitsCount;
    } else {
      countryMap.set(cCode, {
        code: cCode,
        name: v.countryName || getArabicCountry(cCode),
        visitors: 1,
        visits: v.visitsCount,
      });
    }
  }

  const countries = Array.from(countryMap.values()).sort((a, b) => b.visitors - a.visitors);

  const operatingSystems = Object.entries(osMap)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const browsers = Object.entries(browserMap)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  // Fallback daily trend & top pages if DB wasn't ready
  if (dailyTrendOut.length === 0) {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const entry = store.daily[key];
      dailyTrendOut.push({
        date: key,
        visitors: entry ? entry.uniqueVisitorIds.length : 0,
        pageViews: entry ? entry.pageViews : 0,
      });
    }
  }

  if (topPagesOut.length === 0) {
    topPagesOut = Object.entries(store.pageCounts)
      .map(([p, views]) => ({ path: p, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);
  }

  // Merge tracked accounts + DB users (so any user already in MySQL also appears!)
  const mergedAccounts = new Map<string, TrackedUserAccount>();
  for (const acc of Object.values(store.accounts)) {
    mergedAccounts.set(acc.email.toLowerCase(), acc);
  }

  try {
    const dbUsers = await listAllUsers();
    for (const u of dbUsers) {
      const emailLower = String(u.email || "").toLowerCase();
      if (!emailLower) continue;
      if (!mergedAccounts.has(emailLower)) {
        const isGmail = emailLower.endsWith("@gmail.com") || emailLower.endsWith("@googlemail.com");
        mergedAccounts.set(emailLower, {
          id: u.id,
          email: emailLower,
          displayName: u.display_name || emailLower.split("@")[0],
          avatarUrl: u.avatar_url || null,
          authProvider: isGmail ? "google" : "email",
          isGmail,
          role: u.role || "user",
          createdAt: u.created_at ? new Date(u.created_at).toISOString() : new Date().toISOString(),
          lastLoginAt: u.updated_at ? new Date(u.updated_at).toISOString() : new Date().toISOString(),
          loginCount: 1,
          countryCode: "MA",
          countryName: "المغرب",
          deviceType: "desktop",
          os: "غير محدد",
          browser: "غير محدد",
        });
      }
    }
  } catch {
    // DB offline — continue with persistent JSON accounts
  }

  const accountsList = Array.from(mergedAccounts.values()).sort(
    (a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime()
  );

  const gmailAccountsCount = accountsList.filter((a) => a.isGmail || a.authProvider === "google").length;
  const loginsTodayCount = accountsList.filter((a) => a.lastLoginAt.slice(0, 10) === todayKey).length;

  return {
    summary: {
      totalVisitors: allVisitors.length,
      totalPageViews,
      onlineNow,
      todayVisitors,
      todayPageViews,
      totalAccounts: accountsList.length,
      gmailAccounts: gmailAccountsCount,
      emailAccounts: accountsList.length - gmailAccountsCount,
      loginsToday: loginsTodayCount,
    },
    devices,
    operatingSystems,
    browsers,
    countries,
    dailyTrend: dailyTrendOut,
    topPages: topPagesOut,
    recentVisits: recentVisitsOut,
    accounts: accountsList,
  };
}
