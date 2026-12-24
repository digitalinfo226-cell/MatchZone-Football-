import type { RowDataPacket } from "mysql2/promise";
import { execute, isDatabaseConnected, queryRows } from "../database/mysql";
import { logger } from "../lib/logger";
import type { ApiFootballFixture } from "./api-football.service";

export interface ArchivedMatchData {
  matchId: string;
  matchDate: string;
  homeName: string;
  awayName: string;
  fixture: ApiFootballFixture | null;
  events: any[] | null;
  statistics: any[] | null;
  lineups: any[] | null;
}

interface ArchiveRow extends RowDataPacket {
  match_id: string;
  match_date: string;
  league_id: number | null;
  home_name: string;
  away_name: string;
  fixture_json: string | null;
  events_json: string | null;
  statistics_json: string | null;
  lineups_json: string | null;
}

const memoryById = new Map<string, ArchivedMatchData>();
const memoryByDate = new Map<string, Map<string, ArchivedMatchData>>();

function normalizeTeamKey(name?: string | null): string {
  return (name || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\b(fc|cf|sc|ac|as|us|cd|rc|cd|club|al|el)\b/gi, "")
    .replace(/[^\w\u0600-\u06FF]/g, "")
    .trim();
}

function toDateYmd(dateStr?: string | null): string {
  if (!dateStr) return new Date().toISOString().slice(0, 10);
  const m = String(dateStr).match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : new Date().toISOString().slice(0, 10);
}

function safeJsonParse<T>(raw?: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function upsertMemoryArchive(record: ArchivedMatchData): void {
  const existing = memoryById.get(record.matchId);
  const merged: ArchivedMatchData = {
    matchId: record.matchId,
    matchDate: record.matchDate || existing?.matchDate || toDateYmd(null),
    homeName: record.homeName || existing?.homeName || "",
    awayName: record.awayName || existing?.awayName || "",
    fixture: record.fixture ?? existing?.fixture ?? null,
    events: record.events && record.events.length > 0 ? record.events : existing?.events ?? null,
    statistics:
      record.statistics && record.statistics.length > 0
        ? record.statistics
        : existing?.statistics ?? null,
    lineups: record.lineups && record.lineups.length > 0 ? record.lineups : existing?.lineups ?? null,
  };

  memoryById.set(merged.matchId, merged);
  if (merged.matchDate) {
    let dayMap = memoryByDate.get(merged.matchDate);
    if (!dayMap) {
      dayMap = new Map();
      memoryByDate.set(merged.matchDate, dayMap);
    }
    dayMap.set(merged.matchId, merged);
  }
}

export async function saveArchivedMatchPart(
  key: {
    matchId: string | number;
    homeName?: string | null;
    awayName?: string | null;
    matchDate?: string | null;
    leagueId?: number | null;
  },
  part: {
    fixture?: ApiFootballFixture | null;
    events?: any[] | null;
    statistics?: any[] | null;
    lineups?: any[] | null;
  }
): Promise<void> {
  const matchId = String(key.matchId || "").trim();
  if (!matchId || matchId === "0") return;

  const homeName =
    (key.homeName || part.fixture?.teams?.home?.name || "").trim().slice(0, 190);
  const awayName =
    (key.awayName || part.fixture?.teams?.away?.name || "").trim().slice(0, 190);
  const matchDate = toDateYmd(key.matchDate || part.fixture?.fixture?.date);
  const leagueId = key.leagueId ?? part.fixture?.league?.id ?? null;

  const events = Array.isArray(part.events) && part.events.length > 0 ? part.events : null;
  const statistics =
    Array.isArray(part.statistics) && part.statistics.length > 0 ? part.statistics : null;
  const lineups = Array.isArray(part.lineups) && part.lineups.length > 0 ? part.lineups : null;
  const fixture = part.fixture || null;

  if (!fixture && !events && !statistics && !lineups) return;

  upsertMemoryArchive({
    matchId,
    matchDate,
    homeName,
    awayName,
    fixture,
    events,
    statistics,
    lineups,
  });

  if (!isDatabaseConnected) return;

  try {
    await execute(
      `INSERT INTO match_archives (
        match_id, match_date, league_id, home_name, away_name, home_key, away_key,
        fixture_json, events_json, statistics_json, lineups_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        match_date = IF(VALUES(match_date) <> '', VALUES(match_date), match_date),
        league_id = COALESCE(VALUES(league_id), league_id),
        home_name = IF(VALUES(home_name) <> '', VALUES(home_name), home_name),
        away_name = IF(VALUES(away_name) <> '', VALUES(away_name), away_name),
        home_key = IF(VALUES(home_key) <> '', VALUES(home_key), home_key),
        away_key = IF(VALUES(away_key) <> '', VALUES(away_key), away_key),
        fixture_json = COALESCE(VALUES(fixture_json), fixture_json),
        events_json = COALESCE(VALUES(events_json), events_json),
        statistics_json = COALESCE(VALUES(statistics_json), statistics_json),
        lineups_json = COALESCE(VALUES(lineups_json), lineups_json)`,
      [
        matchId,
        matchDate,
        leagueId,
        homeName,
        awayName,
        normalizeTeamKey(homeName).slice(0, 190),
        normalizeTeamKey(awayName).slice(0, 190),
        fixture ? JSON.stringify(fixture) : null,
        events ? JSON.stringify(events) : null,
        statistics ? JSON.stringify(statistics) : null,
        lineups ? JSON.stringify(lineups) : null,
      ]
    );
  } catch (err) {
    logger.warn({ err, matchId }, "Failed to persist match archive record");
  }
}

export async function saveArchivedFixturesBatch(
  fixtures: ApiFootballFixture[],
  defaultDate?: string
): Promise<void> {
  if (!Array.isArray(fixtures) || fixtures.length === 0) return;

  const finishedStatuses = new Set(["FT", "AET", "PEN", "1H", "2H", "HT", "ET", "P", "LIVE"]);
  const toSave = fixtures.filter((f) => {
    const st = (f?.fixture?.status?.short || "").toUpperCase();
    return finishedStatuses.has(st) || (f?.goals?.home ?? 0) > 0 || (f?.goals?.away ?? 0) > 0;
  });

  if (toSave.length === 0) return;

  // Limit concurrent DB writes in a batch so serverless stays snappy
  const chunkSize = 8;
  for (let i = 0; i < toSave.length; i += chunkSize) {
    const chunk = toSave.slice(i, i + chunkSize);
    await Promise.allSettled(
      chunk.map((f) =>
        saveArchivedMatchPart(
          {
            matchId: f.fixture.id,
            homeName: f.teams?.home?.name,
            awayName: f.teams?.away?.name,
            matchDate: f.fixture?.date || defaultDate,
            leagueId: f.league?.id,
          },
          { fixture: f }
        )
      )
    );
  }
}

export async function getArchivedMatchData(
  matchId: string | number,
  opts?: { home?: string; away?: string; date?: string }
): Promise<ArchivedMatchData | null> {
  const idStr = String(matchId || "").trim();
  const mem = idStr ? memoryById.get(idStr) : undefined;

  if (!isDatabaseConnected) {
    if (mem) return mem;
    if (opts?.home && opts?.away) {
      const hKey = normalizeTeamKey(opts.home);
      const aKey = normalizeTeamKey(opts.away);
      for (const item of memoryById.values()) {
        if (
          normalizeTeamKey(item.homeName) === hKey &&
          normalizeTeamKey(item.awayName) === aKey &&
          (!opts.date || item.matchDate === toDateYmd(opts.date))
        ) {
          return item;
        }
      }
    }
    return null;
  }

  try {
    if (idStr && idStr !== "0") {
      const rows = await queryRows<ArchiveRow>(
        "SELECT match_id, match_date, league_id, home_name, away_name, fixture_json, events_json, statistics_json, lineups_json FROM match_archives WHERE match_id = ? LIMIT 1",
        [idStr]
      );
      if (rows.length > 0) {
        const r = rows[0];
        const parsed: ArchivedMatchData = {
          matchId: r.match_id,
          matchDate: r.match_date,
          homeName: r.home_name,
          awayName: r.away_name,
          fixture: safeJsonParse<ApiFootballFixture>(r.fixture_json),
          events: safeJsonParse<any[]>(r.events_json),
          statistics: safeJsonParse<any[]>(r.statistics_json),
          lineups: safeJsonParse<any[]>(r.lineups_json),
        };
        upsertMemoryArchive(parsed);
        return parsed;
      }
    }

    if (opts?.home && opts?.away) {
      const hKey = normalizeTeamKey(opts.home);
      const aKey = normalizeTeamKey(opts.away);
      if (hKey && aKey) {
        const rows = opts.date
          ? await queryRows<ArchiveRow>(
              "SELECT match_id, match_date, league_id, home_name, away_name, fixture_json, events_json, statistics_json, lineups_json FROM match_archives WHERE home_key = ? AND away_key = ? AND match_date = ? LIMIT 1",
              [hKey, aKey, toDateYmd(opts.date)]
            )
          : await queryRows<ArchiveRow>(
              "SELECT match_id, match_date, league_id, home_name, away_name, fixture_json, events_json, statistics_json, lineups_json FROM match_archives WHERE home_key = ? AND away_key = ? ORDER BY updated_at DESC LIMIT 1",
              [hKey, aKey]
            );

        if (rows.length > 0) {
          const r = rows[0];
          const parsed: ArchivedMatchData = {
            matchId: r.match_id,
            matchDate: r.match_date,
            homeName: r.home_name,
            awayName: r.away_name,
            fixture: safeJsonParse<ApiFootballFixture>(r.fixture_json),
            events: safeJsonParse<any[]>(r.events_json),
            statistics: safeJsonParse<any[]>(r.statistics_json),
            lineups: safeJsonParse<any[]>(r.lineups_json),
          };
          upsertMemoryArchive(parsed);
          return parsed;
        }
      }
    }
  } catch (err) {
    logger.warn({ err, matchId: idStr }, "Failed to read match archive record");
  }

  return mem || null;
}

export async function getArchivedFixturesByDate(dateStr: string): Promise<ApiFootballFixture[]> {
  const ymd = toDateYmd(dateStr);
  const memMap = memoryByDate.get(ymd);
  const memFixtures = memMap
    ? Array.from(memMap.values())
        .map((m) => m.fixture)
        .filter((f): f is ApiFootballFixture => Boolean(f))
    : [];

  if (!isDatabaseConnected) {
    return memFixtures;
  }

  try {
    const rows = await queryRows<ArchiveRow>(
      "SELECT match_id, match_date, league_id, home_name, away_name, fixture_json, events_json, statistics_json, lineups_json FROM match_archives WHERE match_date = ? AND fixture_json IS NOT NULL",
      [ymd]
    );
    const out: ApiFootballFixture[] = [];
    for (const r of rows) {
      const f = safeJsonParse<ApiFootballFixture>(r.fixture_json);
      if (f) {
        out.push(f);
        upsertMemoryArchive({
          matchId: r.match_id,
          matchDate: r.match_date,
          homeName: r.home_name,
          awayName: r.away_name,
          fixture: f,
          events: safeJsonParse<any[]>(r.events_json),
          statistics: safeJsonParse<any[]>(r.statistics_json),
          lineups: safeJsonParse<any[]>(r.lineups_json),
        });
      }
    }
    return out.length > 0 ? out : memFixtures;
  } catch (err) {
    logger.warn({ err, dateStr: ymd }, "Failed to read archived fixtures by date");
    return memFixtures;
  }
}
