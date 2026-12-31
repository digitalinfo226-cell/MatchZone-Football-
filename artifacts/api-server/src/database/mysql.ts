import mysql, {
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import { env } from "../config/env";

const databaseUrl = new URL(env.databaseUrl);
const rawDatabaseName = databaseUrl.pathname.replace(/^\/+/, "");
const SYSTEM_DATABASES = new Set([
  "sys",
  "mysql",
  "information_schema",
  "performance_schema",
]);
const resolvedDatabaseName =
  !rawDatabaseName || SYSTEM_DATABASES.has(rawDatabaseName.toLowerCase())
    ? "test"
    : rawDatabaseName;
const isServerlessEnv = Boolean(process.env.VERCEL || process.env.FUNCTION_TARGET || process.env.K_SERVICE);
const isRemoteDb = !["localhost", "127.0.0.1"].includes(databaseUrl.hostname);
const sslParam = (
  databaseUrl.searchParams.get("ssl") ||
  databaseUrl.searchParams.get("ssl-mode") ||
  databaseUrl.searchParams.get("sslmode") ||
  ""
).toLowerCase();
const shouldUseSsl =
  sslParam !== "false" &&
  sslParam !== "disabled" &&
  (isRemoteDb || sslParam === "true" || sslParam === "required");
const isTiDb = databaseUrl.hostname.endsWith(".tidbcloud.com");

export const pool = mysql.createPool({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || 3306),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: resolvedDatabaseName,
  waitForConnections: true,
  connectionLimit: isServerlessEnv ? 3 : 10,
  connectTimeout: 8000,
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "Z",
  ...(shouldUseSsl
    ? {
        ssl: {
          minVersion: "TLSv1.2",
          rejectUnauthorized: isTiDb || databaseUrl.searchParams.get("sslreject") === "true",
        },
      }
    : {}),
});

export async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [rows] = await pool.query<T[]>(sql, params);
  return rows;
}

export async function execute(
  sql: string,
  params: unknown[] = [],
): Promise<ResultSetHeader> {
  const [result] = await pool.execute<ResultSetHeader>(sql, params as any[]);
  return result;
}

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    avatar_url MEDIUMTEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS competitions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(180) NOT NULL UNIQUE,
    country VARCHAR(100) NULL,
    logo_url VARCHAR(2048) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS teams (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    short_name VARCHAR(20) NOT NULL,
    slug VARCHAR(180) NOT NULL UNIQUE,
    country VARCHAR(100) NULL,
    logo_url VARCHAR(2048) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS matches (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    competition_id BIGINT UNSIGNED NOT NULL,
    home_team_id BIGINT UNSIGNED NOT NULL,
    away_team_id BIGINT UNSIGNED NOT NULL,
    status ENUM('live', 'upcoming', 'finished') NOT NULL DEFAULT 'upcoming',
    start_time DATETIME NOT NULL,
    minute VARCHAR(20) NULL,
    home_score INT UNSIGNED NOT NULL DEFAULT 0,
    away_score INT UNSIGNED NOT NULL DEFAULT 0,
    venue VARCHAR(200) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_matches_competition FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE RESTRICT,
    CONSTRAINT fk_matches_home_team FOREIGN KEY (home_team_id) REFERENCES teams(id) ON DELETE RESTRICT,
    CONSTRAINT fk_matches_away_team FOREIGN KEY (away_team_id) REFERENCES teams(id) ON DELETE RESTRICT,
    INDEX idx_matches_status_start (status, start_time),
    INDEX idx_matches_competition (competition_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS match_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    match_id BIGINT UNSIGNED NOT NULL,
    team_id BIGINT UNSIGNED NULL,
    minute VARCHAR(20) NOT NULL,
    type ENUM('goal', 'card', 'substitution', 'var', 'other') NOT NULL,
    player_name VARCHAR(150) NULL,
    description VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_events_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    CONSTRAINT fk_events_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
    INDEX idx_events_match_minute (match_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS lineups (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    match_id BIGINT UNSIGNED NOT NULL,
    team_id BIGINT UNSIGNED NOT NULL,
    formation VARCHAR(20) NULL,
    players JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_lineups_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    CONSTRAINT fk_lineups_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    UNIQUE KEY uq_lineup_match_team (match_id, team_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS favorites (
    user_id BIGINT UNSIGNED NOT NULL,
    entity_type ENUM('match', 'team', 'competition') NOT NULL,
    entity_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, entity_type, entity_id),
    CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_favorites_entity (entity_type, entity_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS streams (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    match_id BIGINT UNSIGNED NOT NULL,
    provider VARCHAR(100) NOT NULL,
    stream_url VARCHAR(2048) NOT NULL,
    stream_type ENUM('hls', 'dash') NOT NULL DEFAULT 'hls',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_streams_match_active (match_id, is_active)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(200) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'general',
    read_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_notifications_user_created (user_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS otp_codes (
    email VARCHAR(255) NOT NULL PRIMARY KEY,
    code VARCHAR(20) NOT NULL,
    expires_at BIGINT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS match_archives (
    match_id VARCHAR(64) NOT NULL PRIMARY KEY,
    match_date VARCHAR(20) NOT NULL,
    league_id INT NULL,
    home_name VARCHAR(200) NOT NULL DEFAULT '',
    away_name VARCHAR(200) NOT NULL DEFAULT '',
    home_key VARCHAR(200) NOT NULL DEFAULT '',
    away_key VARCHAR(200) NOT NULL DEFAULT '',
    fixture_json MEDIUMTEXT NULL,
    events_json MEDIUMTEXT NULL,
    statistics_json MEDIUMTEXT NULL,
    lineups_json MEDIUMTEXT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_match_archives_date (match_date),
    INDEX idx_match_archives_teams (home_key, away_key, match_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS analytics_visitors (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS analytics_visits (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export let isDatabaseConnected = false;
export let lastDatabaseError: string | null = null;
export const dbHost = databaseUrl.hostname;

export async function initializeDatabase() {
  const isServerless = Boolean(process.env.VERCEL || process.env.FUNCTION_TARGET || process.env.K_SERVICE);
  if (isServerless && (databaseUrl.hostname === "localhost" || databaseUrl.hostname === "127.0.0.1")) {
    isDatabaseConnected = false;
    lastDatabaseError = "Localhost database skipped in serverless environment";
    return;
  }
  try {
    for (const statement of schemaStatements) {
      await pool.query(statement);
    }
    // Upgrade legacy VARCHAR(2048) avatar_url column so base64 profile photos fit safely
    try {
      await pool.query("ALTER TABLE users MODIFY COLUMN avatar_url MEDIUMTEXT NULL");
    } catch {
      // Ignore if column already matches or alter is unsupported
    }
    isDatabaseConnected = true;
    lastDatabaseError = null;
  } catch (err: any) {
    isDatabaseConnected = false;
    lastDatabaseError = err?.message || String(err);
    console.error("[MySQL] initializeDatabase failed:", lastDatabaseError);
    // Do not crash server if MySQL is not running; we have real live API data!
  }
}