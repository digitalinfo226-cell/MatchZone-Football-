import { logger } from "../lib/logger";
import { SUPPORTED_COMPETITIONS } from "../config/competitions.config";
import type { ApiFootballFixture } from "./api-football.service";
import {
  espnEventToFixture,
  getComprehensiveStandings,
  resolveEspnSlug,
  type StandingEntry,
} from "./football.service";
import { getKoooraTodayFixtures, getMenaAndScheduleFixtures } from "./mena-schedule.service";
import { getLiveFootballNews } from "./news.service";
import { resolveTeamBadge } from "./team-logos";

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function isWeakClubLogo(url?: string | null): boolean {
  if (!url) return true;
  const u = url.toLowerCase();
  return u.includes("/leaguelogos/") || u.endsWith("/53.png") || u.includes("default");
}

function pickBestClubLogo(name: string, rawLogo?: string | null): string {
  const candidate = resolveTeamBadge(name, rawLogo || "");
  if (candidate && !isWeakClubLogo(candidate)) return candidate;
  if (rawLogo && !isWeakClubLogo(rawLogo)) return rawLogo;
  return candidate || rawLogo || "";
}

export interface CompetitionLeaderItem {
  id: string;
  name: string;
  photo: string | null;
  jersey: string;
  teamId: string;
  teamName: string;
  teamLogo: string;
  appearances: number;
  goals: number;
  assists: number;
}

export interface CompetitionMatchItem {
  id: string;
  date: string;
  rawDate: string;
  timeMorocco: string;
  status: "upcoming" | "live" | "finished";
  minute: string | null;
  round: string;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeLogo: string;
  awayLogo: string;
  homeScore: number;
  awayScore: number;
  venue: string | null;
}

export interface CompetitionClubChip {
  id: string;
  name: string;
  logo: string;
  position?: number;
}

export interface CompetitionNewsItem {
  id: string;
  title: string;
  excerpt: string;
  source: string;
  url: string;
  imageUrl: string | null;
  pubDate: string;
  timeAgo: string;
}

export interface CompetitionProfileResponse {
  competition: {
    id: string;
    name: string;
    arabicName: string;
    country: string;
    type: "league" | "cup" | "international";
    logo: string;
    espnSlug: string | null;
    seasonLabel: string;
  };
  statistics: {
    teamsCount: number;
    playedMatches: number;
    totalGoals: number;
    avgGoalsPerMatch: number;
    leader: { teamName: string; teamLogo: string; points: number; played: number } | null;
    bestAttack: { teamName: string; teamLogo: string; goalsFor: number } | null;
    bestDefense: { teamName: string; teamLogo: string; goalsAgainst: number } | null;
    topScorer: CompetitionLeaderItem | null;
    topAssister: CompetitionLeaderItem | null;
  };
  clubs: CompetitionClubChip[];
  standings: StandingEntry[];
  topScorers: CompetitionLeaderItem[];
  topAssists: CompetitionLeaderItem[];
  liveMatches: CompetitionMatchItem[];
  upcomingMatches: CompetitionMatchItem[];
  recentMatches: CompetitionMatchItem[];
  news: CompetitionNewsItem[];
}

const compProfileCache = new Map<string, { data: CompetitionProfileResponse; expiresAt: number }>();
const COMP_PROFILE_TTL_MS = 5 * 60 * 1000;

const ARABIC_TEAM_MAP: Array<[string, string]> = [
  ["manchester city", "مانشستر سيتي"],
  ["manchester united", "مانشستر يونايتد"],
  ["liverpool", "ليفربول"],
  ["arsenal", "أرسنال"],
  ["chelsea", "تشيلسي"],
  ["tottenham", "توتنهام"],
  ["newcastle", "نيوكاسل يونايتد"],
  ["aston villa", "أستون فيلا"],
  ["west ham", "وست هام"],
  ["brighton", "برايتون"],
  ["everton", "إيفرتون"],
  ["fulham", "فولهام"],
  ["bournemouth", "بورنموث"],
  ["crystal palace", "كريستال بالاس"],
  ["brentford", "برينتفورد"],
  ["nottingham forest", "نوتنغهام فورست"],
  ["wolverhampton", "وولفرهامبتون"],
  ["wolves", "وولفرهامبتون"],
  ["real madrid", "ريال مدريد"],
  ["barcelona", "برشلونة"],
  ["atletico madrid", "أتلتيكو مدريد"],
  ["athletic club", "أتلتيك بلباو"],
  ["real sociedad", "ريال سوسيداد"],
  ["real betis", "ريال بيتيس"],
  ["villarreal", "فياريال"],
  ["sevilla", "إشبيلية"],
  ["valencia", "فالنسيا"],
  ["inter milan", "إنتر ميلان"],
  ["internazionale", "إنتر ميلان"],
  ["ac milan", "إيه سي ميلان"],
  ["juventus", "يوفنتوس"],
  ["napoli", "نابولي"],
  ["as roma", "روما"],
  ["lazio", "لاتسيو"],
  ["atalanta", "أتالانتا"],
  ["bayern munich", "بايرن ميونخ"],
  ["borussia dortmund", "بوروسيا دورتموند"],
  ["bayer leverkusen", "باير ليفركوزن"],
  ["paris saint germain", "باريس سان جيرمان"],
  ["paris saint-germain", "باريس سان جيرمان"],
  ["marseille", "مارسيليا"],
  ["monaco", "موناكو"],
  ["lyon", "ليون"],
  ["al hilal", "الهلال"],
  ["al nassr", "النصر"],
  ["al ittihad", "الاتحاد"],
  ["al ahli", "الأهلي"],
  ["al qadsiah", "القادسية"],
];

function translateTeamNameSimple(name: string): string {
  const clean = (name || "").trim();
  if (!clean || /[\u0600-\u06FF]/.test(clean)) return clean;
  const low = clean.toLowerCase();
  for (const [k, ar] of ARABIC_TEAM_MAP) {
    if (low === k || low.includes(k)) return ar;
  }
  return clean;
}

function formatMoroccoTimeOnly(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Casablanca",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "00:00";
  }
}

function formatTimeAgoAr(pubDate: string): string {
  try {
    const diffMs = Date.now() - new Date(pubDate).getTime();
    const mins = Math.max(1, Math.floor(diffMs / 60000));
    if (mins < 60) return `منذ ${mins} دقيقة`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `منذ ${hrs} ساعة`;
    const days = Math.floor(hrs / 24);
    return `منذ ${days} يوم`;
  } catch {
    return "حديثاً";
  }
}

function fixtureToMatchItem(f: ApiFootballFixture): CompetitionMatchItem {
  const stShort = String(f.fixture?.status?.short || "NS").toUpperCase();
  const isLive = ["1H", "2H", "HT", "ET", "P", "BT", "LIVE"].includes(stShort);
  const isFin = ["FT", "AET", "PEN"].includes(stShort);
  const status: "upcoming" | "live" | "finished" = isLive ? "live" : isFin ? "finished" : "upcoming";
  const elapsed = f.fixture?.status?.elapsed;
  const extra = f.fixture?.status?.extra;
  let minute: string | null = null;
  if (stShort === "HT") minute = "إستراحة";
  else if (isLive && elapsed != null) minute = `${elapsed}${extra ? `+${extra}` : ""}'`;
  else if (isFin) minute = "انتهت";

  const rawDate = f.fixture?.date || new Date().toISOString();
  const homeRaw = f.teams?.home?.name || "";
  const awayRaw = f.teams?.away?.name || "";
  const homeAr = translateTeamNameSimple(homeRaw);
  const awayAr = translateTeamNameSimple(awayRaw);

  return {
    id: String(f.fixture?.id || ""),
    date: rawDate.slice(0, 10),
    rawDate,
    timeMorocco: formatMoroccoTimeOnly(rawDate),
    status,
    minute,
    round: f.league?.round || "",
    homeId: String(f.teams?.home?.id || ""),
    awayId: String(f.teams?.away?.id || ""),
    homeName: homeAr,
    awayName: awayAr,
    homeLogo: pickBestClubLogo(homeAr, f.teams?.home?.logo),
    awayLogo: pickBestClubLogo(awayAr, f.teams?.away?.logo),
    homeScore: Number(f.goals?.home ?? 0),
    awayScore: Number(f.goals?.away ?? 0),
    venue: f.fixture?.venue?.name || null,
  };
}

function parseEspnLeaderCategory(leaders: any[]): CompetitionLeaderItem[] {
  if (!Array.isArray(leaders)) return [];
  const rows: CompetitionLeaderItem[] = [];
  for (const item of leaders) {
    const a = item?.athlete;
    if (!a?.id || !a?.displayName) continue;
    const statsArr: any[] = Array.isArray(a.statistics) ? a.statistics : [];
    const statVal = (names: string[]) => {
      const hit = statsArr.find((s) =>
        names.includes(String(s?.name || "").toLowerCase())
      );
      return Number(hit?.value || 0);
    };
    const teamNameRaw = a.team?.displayName || a.team?.shortDisplayName || "";
    const teamNameAr = translateTeamNameSimple(teamNameRaw);
    const rawLogo = a.team?.logos?.[0]?.href || "";
    rows.push({
      id: String(a.id),
      name: String(a.displayName).trim(),
      photo: `https://a.espncdn.com/i/headshots/soccer/players/full/${a.id}.png`,
      jersey: String(a.jersey || "-"),
      teamId: String(a.team?.id || ""),
      teamName: teamNameAr,
      teamLogo: pickBestClubLogo(teamNameAr, rawLogo),
      appearances: statVal(["appearances", "gamesplayed"]),
      goals: statVal(["totalgoals", "goals"]),
      assists: statVal(["goalassists", "assists"]),
    });
  }
  return rows;
}

async function fetchEspnStatistics(slug: string | null): Promise<{
  topScorers: CompetitionLeaderItem[];
  topAssists: CompetitionLeaderItem[];
  seasonLabel: string | null;
}> {
  if (!slug) return { topScorers: [], topAssists: [], seasonLabel: null };
  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/statistics`,
      {
        headers: { "User-Agent": "MatchZone/1.0", Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return { topScorers: [], topAssists: [], seasonLabel: null };
    const data = (await res.json()) as any;
    const statsList: any[] = Array.isArray(data?.stats) ? data.stats : [];
    const goalsCat = statsList.find((c) => String(c?.name || "").toLowerCase().includes("goal"));
    const assistsCat = statsList.find((c) => String(c?.name || "").toLowerCase().includes("assist"));

    return {
      topScorers: parseEspnLeaderCategory(goalsCat?.leaders || []).slice(0, 25),
      topAssists: parseEspnLeaderCategory(assistsCat?.leaders || []).slice(0, 25),
      seasonLabel: data?.season?.displayName ? String(data.season.displayName) : null,
    };
  } catch (err: any) {
    logger.warn({ err: err?.message, slug }, "ESPN competition statistics fetch failed");
    return { topScorers: [], topAssists: [], seasonLabel: null };
  }
}

async function fetchCompetitionMatches(
  compIdNum: number,
  espnSlug: string | null
): Promise<CompetitionMatchItem[]> {
  const now = new Date();
  const yesterStr = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const espnTask: Promise<ApiFootballFixture[]> = espnSlug
    ? withTimeout(
        (async () => {
          const urls = [`https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(espnSlug)}/scoreboard`];
          for (const offset of [-3, -2, -1, 0, 1, 2, 3, 4, 5]) {
            const ymd = new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
            urls.push(`https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(espnSlug)}/scoreboard?dates=${ymd}`);
          }
          const resList = await Promise.all(
            urls.map((u) =>
              fetch(u, { headers: { "User-Agent": "MatchZone/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(3500) })
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null)
            )
          );
          const out: ApiFootballFixture[] = [];
          for (const data of resList) {
            for (const ev of (data as any)?.events || []) {
              const f = espnEventToFixture(ev, espnSlug);
              if (f) out.push(f);
            }
          }
          return out;
        })(),
        4500,
        []
      )
    : Promise.resolve([]);

  const isArabComp = [200, 201, 202, 186, 233, 234, 301, 305, 307, 308, 826].includes(compIdNum);
  const menaYestTask = isArabComp
    ? withTimeout(getMenaAndScheduleFixtures(yesterStr), 3500, [])
    : Promise.resolve([] as ApiFootballFixture[]);
  const menaTodayTask = withTimeout(
    isArabComp ? getMenaAndScheduleFixtures(todayStr) : getKoooraTodayFixtures(todayStr),
    4200,
    []
  );
  const menaTomorrowTask = isArabComp
    ? withTimeout(getMenaAndScheduleFixtures(tomorrowStr), 3800, [])
    : Promise.resolve([] as ApiFootballFixture[]);

  const [espnList, yestList, todayList, tomorrowList] = await Promise.all([
    espnTask,
    menaYestTask,
    menaTodayTask,
    menaTomorrowTask,
  ]);

  const merged = new Map<string, CompetitionMatchItem>();
  const ingest = (list: ApiFootballFixture[], isEspnBatch: boolean) => {
    for (const f of list) {
      if (!isEspnBatch && Number(f.league?.id) !== compIdNum) continue;
      const item = fixtureToMatchItem(f);
      const key = `${item.date}::${item.homeName.toLowerCase()}::${item.awayName.toLowerCase()}`;
      if (!merged.has(key) || item.status === "live") {
        merged.set(key, item);
      }
    }
  };

  ingest(espnList, true);
  ingest(yestList, false);
  ingest(todayList, false);
  ingest(tomorrowList, false);

  return Array.from(merged.values());
}

const COMP_NEWS_ALIASES: Record<number, string[]> = {
  200: ["المغرب", "المغربي", "الاحترافية", "الوداد", "الرجاء", "بركان", "الجيش الملكي", "إنوي"],
  201: ["كأس العرش", "المغرب", "الوداد", "الرجاء"],
  233: ["المصري", "مصر", "الأهلي", "الزمالك", "بيراميدز", "نايل"],
  202: ["التونسي", "التونسية", "تونس", "الترجي", "الإفريقي", "الصفاقسي", "النجم الساحلي"],
  186: ["الجزائري", "الجزائرية", "الجزائر", "مولودية", "شباب بلوزداد", "اتحاد العاصمة"],
  307: ["روشن", "السعودي", "السعودية", "الهلال", "النصر", "الاتحاد", "الأهلي"],
  301: ["أدنوك", "الإماراتي", "الإمارات", "العين", "الوصل"],
  305: ["نجوم قطر", "القطري", "السد", "الدحيل"],
  12: ["أبطال إفريقيا", "أفريقيا", "الأهلي", "الوداد", "الترجي", "صن داونز"],
  17: ["أبطال آسيا", "الهلال", "النصر", "العين"],
  2: ["أبطال أوروبا", "الأبطال", "ريال مدريد", "برشلونة", "سيتي", "بايرن"],
  3: ["الدوري الأوروبي", "يوروبا ليغ"],
  39: ["الإنجليزي", "إنجلترا", "أرسنال", "ليفربول", "سيتي", "تشيلسي", "يونايتد"],
  140: ["الإسباني", "إسبانيا", "ريال مدريد", "برشلونة", "أتلتيكو"],
  135: ["الإيطالي", "إيطاليا", "إنتر", "ميلان", "يوفنتوس", "نابولي"],
  78: ["الألماني", "ألمانيا", "بايرن", "دورتموند", "ليفركوزن"],
  61: ["الفرنسي", "فرنسا", "باريس", "مارسيليا", "موناكو"],
};

async function fetchCompetitionNews(
  compIdNum: number,
  espnSlug: string | null,
  compArabic: string,
  compEn: string
): Promise<CompetitionNewsItem[]> {
  const results: CompetitionNewsItem[] = [];
  const seen = new Set<string>();

  const [espnNewsRes, arabicNews] = await Promise.all([
    espnSlug
      ? withTimeout(
          fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(espnSlug)}/news?limit=16`,
            { headers: { "User-Agent": "MatchZone/1.0" }, signal: AbortSignal.timeout(4000) }
          ).then((r) => (r.ok ? r.json() : null)),
          4200,
          null
        )
      : Promise.resolve(null),
    withTimeout(getLiveFootballNews(), 2800, []),
  ]);

  const cleanAr = compArabic.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  const extraAliases = (COMP_NEWS_ALIASES[compIdNum] || []).map((k) => k.toLowerCase());
  const keywords = Array.from(
    new Set([cleanAr, compEn.toLowerCase(), ...extraAliases].filter((k) => k.length >= 3))
  );

  for (const art of arabicNews || []) {
    const text = `${art.title || ""} ${art.excerpt || ""} ${art.category || ""}`.toLowerCase();
    if (!keywords.some((kw) => text.includes(kw))) continue;
    const key = (art.title || "").slice(0, 48).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: art.id,
      title: art.title,
      excerpt: art.excerpt,
      source: art.source,
      url: art.sourceUrl || "",
      imageUrl: art.imageUrl || null,
      pubDate: art.pubDate,
      timeAgo: art.timeAgo || formatTimeAgoAr(art.pubDate),
    });
  }

  const espnArticles: any[] = Array.isArray((espnNewsRes as any)?.articles)
    ? (espnNewsRes as any).articles
    : [];
  for (let i = 0; i < espnArticles.length; i++) {
    const art = espnArticles[i];
    const title = String(art?.headline || "").trim();
    if (!title) continue;
    const key = title.slice(0, 48).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const pubDate = art?.published || new Date().toISOString();
    results.push({
      id: `espn-news-${art?.dataSourceIdentifier || i}`,
      title,
      excerpt: String(art?.description || title),
      source: "ESPN",
      url: String(art?.links?.web?.href || ""),
      imageUrl: art?.images?.[0]?.url || null,
      pubDate,
      timeAgo: formatTimeAgoAr(pubDate),
    });
  }

  return results.slice(0, 20);
}

const COMP_ID_ALIASES: Record<string, number> = {
  "2021": 39, "eng.1": 39,
  "2014": 140, "esp.1": 140,
  "2019": 135, "ita.1": 135,
  "2002": 78, "ger.1": 78,
  "2015": 61, "fra.1": 61,
  "2001": 2, "uefa.champions": 2,
  "2146": 3, "uefa.europa": 3,
  "2000": 1, "fifa.world": 1,
  "mar.1": 200, "ksa.1": 307, "egy.1": 233, "tun.1": 202, "alg.1": 186,
};

export async function getComprehensiveCompetitionProfile(params: {
  id: string;
  name?: string;
  country?: string;
  logo?: string;
}): Promise<CompetitionProfileResponse> {
  const rawKey = String(params.id || "").trim().toLowerCase();
  const numericId = COMP_ID_ALIASES[rawKey] || parseInt(params.id, 10) || 0;
  const sc = SUPPORTED_COMPETITIONS.find((c) => c.id === numericId);
  const compNameEn = sc?.name || params.name || `Competition ${params.id}`;
  const compNameAr = sc?.arabicName || params.name || compNameEn;
  const country = sc?.country || params.country || "";
  const compType = sc?.type || "league";
  const espnSlug = resolveEspnSlug(numericId || params.id, compNameEn || compNameAr);
  const compLogo =
    params.logo ||
    (numericId > 0 ? `https://media.api-sports.io/football/leagues/${numericId}.png` : "");

  const cacheKey = `${numericId || params.id}::${espnSlug || ""}`;
  const cached = compProfileCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const [standingsRaw, statsRes, matches, news] = await Promise.all([
    numericId > 0 ? withTimeout(getComprehensiveStandings(numericId), 5500, []) : Promise.resolve([]),
    withTimeout(fetchEspnStatistics(espnSlug), 4500, {
      topScorers: [],
      topAssists: [],
      seasonLabel: null,
    }),
    fetchCompetitionMatches(numericId, espnSlug),
    fetchCompetitionNews(numericId, espnSlug, compNameAr, compNameEn),
  ]);

  const standings: StandingEntry[] = (standingsRaw || []).map((row) => {
    const arName = translateTeamNameSimple(row.teamName);
    return {
      ...row,
      teamName: arName,
      teamLogo: pickBestClubLogo(arName, row.teamLogo),
    };
  });

  const liveMatches = matches.filter((m) => m.status === "live");
  const upcomingMatches = matches
    .filter((m) => m.status === "upcoming")
    .sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime())
    .slice(0, 30);
  const recentMatches = matches
    .filter((m) => m.status === "finished")
    .sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime())
    .slice(0, 30);

  // Participating clubs strip from standings (or unique clubs from matches)
  const clubs: CompetitionClubChip[] = [];
  const seenClubs = new Set<string>();
  for (const row of standings) {
    const key = row.teamName.toLowerCase();
    if (seenClubs.has(key)) continue;
    seenClubs.add(key);
    clubs.push({
      id: String(row.teamId || ""),
      name: row.teamName,
      logo: row.teamLogo || "",
      position: row.position,
    });
  }
  if (clubs.length === 0) {
    for (const m of matches) {
      for (const side of [
        { id: m.homeId, name: m.homeName, logo: m.homeLogo },
        { id: m.awayId, name: m.awayName, logo: m.awayLogo },
      ]) {
        const key = side.name.toLowerCase();
        if (!key || seenClubs.has(key)) continue;
        seenClubs.add(key);
        clubs.push(side);
      }
    }
  }

  // Compute real aggregate competition KPIs
  const totalTeamApps = standings.reduce((acc, s) => acc + (s.played || 0), 0);
  const playedFromStandings = Math.round(totalTeamApps / 2);
  const goalsFromStandings = standings.reduce((acc, s) => acc + (s.goalsFor || 0), 0);

  const playedFromMatches = recentMatches.length;
  const goalsFromMatches = recentMatches.reduce((acc, m) => acc + m.homeScore + m.awayScore, 0);

  const playedMatches = playedFromStandings > 0 ? playedFromStandings : playedFromMatches;
  const totalGoals = goalsFromStandings > 0 ? goalsFromStandings : goalsFromMatches;
  const avgGoalsPerMatch =
    playedMatches > 0 ? Number((totalGoals / playedMatches).toFixed(2)) : 0;

  const leaderRow = standings[0] || null;
  const bestAttackRow =
    standings.length > 0
      ? [...standings].sort((a, b) => (b.goalsFor || 0) - (a.goalsFor || 0))[0]
      : null;
  const playedRows = standings.filter((s) => (s.played || 0) > 0);
  const bestDefenseRow =
    playedRows.length > 0
      ? [...playedRows].sort((a, b) => (a.goalsAgainst || 0) - (b.goalsAgainst || 0))[0]
      : null;

  const nowYear = new Date().getUTCFullYear();
  const seasonLabel =
    statsRes.seasonLabel ||
    `${nowYear}/${nowYear + 1}`;

  const payload: CompetitionProfileResponse = {
    competition: {
      id: String(numericId || params.id),
      name: compNameEn,
      arabicName: compNameAr,
      country,
      type: compType,
      logo: compLogo,
      espnSlug,
      seasonLabel,
    },
    statistics: {
      teamsCount: clubs.length,
      playedMatches,
      totalGoals,
      avgGoalsPerMatch,
      leader: leaderRow
        ? {
            teamName: leaderRow.teamName,
            teamLogo: leaderRow.teamLogo || "",
            points: leaderRow.points,
            played: leaderRow.played,
          }
        : null,
      bestAttack: bestAttackRow
        ? {
            teamName: bestAttackRow.teamName,
            teamLogo: bestAttackRow.teamLogo || "",
            goalsFor: bestAttackRow.goalsFor,
          }
        : null,
      bestDefense: bestDefenseRow
        ? {
            teamName: bestDefenseRow.teamName,
            teamLogo: bestDefenseRow.teamLogo || "",
            goalsAgainst: bestDefenseRow.goalsAgainst,
          }
        : null,
      topScorer: statsRes.topScorers[0] || null,
      topAssister: statsRes.topAssists[0] || null,
    },
    clubs,
    standings,
    topScorers: statsRes.topScorers,
    topAssists: statsRes.topAssists,
    liveMatches,
    upcomingMatches,
    recentMatches,
    news,
  };

  compProfileCache.set(cacheKey, { data: payload, expiresAt: Date.now() + COMP_PROFILE_TTL_MS });
  return payload;
}
