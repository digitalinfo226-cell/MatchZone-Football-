import { logger } from "../lib/logger";
import type { ApiFootballFixture } from "./api-football.service";
import { resolveTeamBadge } from "./team-logos";
import { getComprehensiveStandings, resolveTeamEnglishSearchName, type StandingEntry } from "./football.service";
import { getMenaAndScheduleFixtures } from "./mena-schedule.service";
import { getLiveFootballNews, type LiveNewsArticle } from "./news.service";

export interface TeamPlayerProfile {
  id: string;
  name: string;
  photo: string | null;
  jersey: string;
  position: string;
  positionAr: string;
  age: number | null;
  nationality: string | null;
  appearances: number;
  subIns: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  yellowCards: number;
  redCards: number;
  saves: number;
  goalsConceded: number;
}

export interface TeamScheduleMatchItem {
  id: string;
  date: string;
  rawDate: string;
  timeMorocco: string;
  status: "upcoming" | "live" | "finished";
  minute: string | null;
  competitionId: string;
  competitionName: string;
  competitionLogo: string | null;
  homeName: string;
  awayName: string;
  homeLogo: string;
  awayLogo: string;
  homeScore: number;
  awayScore: number;
  venue: string | null;
  result?: "W" | "D" | "L";
}

export interface TeamNewsItem {
  id: string;
  title: string;
  excerpt: string;
  source: string;
  url: string;
  imageUrl: string | null;
  pubDate: string;
  timeAgo: string;
}

export interface TeamProfileResponse {
  team: {
    id: string;
    espnId: string | null;
    name: string;
    arabicName: string;
    shortName: string;
    logo: string;
    color: string | null;
    isNationalTeam: boolean;
    country: string;
    leagueName: string;
    leagueId: string;
    leagueSlug: string;
    venueName: string | null;
    venueCity: string | null;
    coachName: string | null;
    standingSummary: string | null;
    recordSummary: string | null;
  };
  statistics: {
    played: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
    winRate: number;
    cleanSheets: number;
    avgGoalsFor: number;
    avgGoalsAgainst: number;
    totalAssists: number;
    totalShots: number;
    shotsOnTarget: number;
    yellowCards: number;
    redCards: number;
    saves: number;
    form: Array<"W" | "D" | "L">;
  };
  topScorers: TeamPlayerProfile[];
  squad: TeamPlayerProfile[];
  upcomingMatches: TeamScheduleMatchItem[];
  recentMatches: TeamScheduleMatchItem[];
  standings: StandingEntry[];
  news: TeamNewsItem[];
}

const profileCache = new Map<string, { data: TeamProfileResponse; expiresAt: number }>();
const PROFILE_TTL_MS = 5 * 60 * 1000;

const ARABIC_TO_EN_EXTRA: Record<string, string> = {
  "المغرب": "Morocco",
  "المنتخب المغربي": "Morocco",
  "مصر": "Egypt",
  "المنتخب المصري": "Egypt",
  "الجزائر": "Algeria",
  "المنتخب الجزائري": "Algeria",
  "تونس": "Tunisia",
  "المنتخب التونسي": "Tunisia",
  "السعودية": "Saudi Arabia",
  "المنتخب السعودي": "Saudi Arabia",
  "الأردن": "Jordan",
  "العراق": "Iraq",
  "قطر": "Qatar",
  "الإمارات": "United Arab Emirates",
  "البرازيل": "Brazil",
  "الأرجنتين": "Argentina",
  "فرنسا": "France",
  "إسبانيا": "Spain",
  "اسبانيا": "Spain",
  "ألمانيا": "Germany",
  "المانيا": "Germany",
  "إنجلترا": "England",
  "انجلترا": "England",
  "البرتغال": "Portugal",
  "إيطاليا": "Italy",
  "ايطاليا": "Italy",
  "هولندا": "Netherlands",
  "بلجيكا": "Belgium",
  "كرواتيا": "Croatia",
  "السنغال": "Senegal",
  "نيجيريا": "Nigeria",
  "ساحل العاج": "Ivory Coast",
  "كوت ديفوار": "Ivory Coast",
  "اليابان": "Japan",
  "كوريا الجنوبية": "South Korea",
  "الولايات المتحدة": "United States",
  "المكسيك": "Mexico",
  "كولومبيا": "Colombia",
  "أوروجواي": "Uruguay",
  "أوروغواي": "Uruguay",
  "الوداد الرياضي": "Wydad Casablanca",
  "الوداد": "Wydad Casablanca",
  "الرجاء الرياضي": "Raja Casablanca",
  "الرجاء": "Raja Casablanca",
  "الجيش الملكي": "FAR Rabat",
  "نهضة بركان": "RS Berkane",
  "الأهلي": "Al Ahly",
  "الأهلي المصري": "Al Ahly",
  "الزمالك": "Zamalek",
  "بيراميدز": "Pyramids",
  "الترجي": "Esperance Tunis",
  "الترجي التونسي": "Esperance Tunis",
  "الهلال": "Al Hilal",
  "النصر": "Al Nassr",
  "الاتحاد": "Al Ittihad",
  "أهلي جدة": "Al Ahli",
};

function resolveEnglishSearchQuery(rawName: string): string {
  const clean = (rawName || "").trim();
  if (ARABIC_TO_EN_EXTRA[clean]) return ARABIC_TO_EN_EXTRA[clean];
  for (const [k, v] of Object.entries(ARABIC_TO_EN_EXTRA)) {
    if (clean.includes(k)) return v;
  }
  const helper = resolveTeamEnglishSearchName(clean);
  if (helper && helper !== clean) return helper;
  return clean;
}

function normalizeTeamTokens(s?: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\b(fc|cf|sc|ac|as|rc|cd|ud|sd|ca|fk|sk|afc|ssc|al|el)\b/g, " ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isWomensOrYouthItem(item: any): boolean {
  const name = (item?.displayName || "").toLowerCase();
  const league = (item?.league || "").toLowerCase();
  return (
    league.includes(".w.") ||
    league.includes("women") ||
    league.includes("u20") ||
    league.includes("u19") ||
    league.includes("u21") ||
    league.includes("u17") ||
    name.includes("women") ||
    name.includes("féminin") ||
    name.includes("femenil") ||
    name.includes("ladies") ||
    /\bu-?1[5-9]\b/i.test(name) ||
    /\bu-?2[0-3]\b/i.test(name) ||
    /\s(ii|iii|b)$/i.test(name)
  );
}

function mapPositionAr(pos: string): string {
  const p = (pos || "").toUpperCase();
  if (p === "G" || p === "GK" || p.includes("GOAL")) return "حارس مرمى";
  if (p === "D" || p === "DF" || p.includes("DEF") || p.includes("BACK")) return "مدافع";
  if (p === "M" || p === "MF" || p.includes("MID")) return "وسط ميدان";
  if (p === "F" || p === "FW" || p.includes("FOR") || p.includes("STR") || p.includes("WING")) return "مهاجم";
  return "لاعب";
}

function cleanCompetitionTitle(raw?: string): string {
  const s = (raw || "")
    .replace(/\b20\d{2}[-/]\d{2,4}\b/g, "")
    .replace(/\b20\d{2}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const low = s.toLowerCase();
  if (low.includes("copa del rey")) return "كأس ملك إسبانيا";
  if (low.includes("supercopa de espa") || low.includes("spanish super")) return "كأس السوبر الإسباني";
  if (low.includes("laliga") || low.includes("la liga") || low.includes("primera")) return "الدوري الإسباني";
  if (low.includes("premier league")) return "الدوري الإنجليزي الممتاز";
  if (low.includes("fa cup")) return "كأس الاتحاد الإنجليزي";
  if (low.includes("carabao") || low.includes("efl cup")) return "كأس الرابطة الإنجليزية";
  if (low.includes("serie a")) return "الدوري الإيطالي";
  if (low.includes("coppa italia")) return "كأس إيطاليا";
  if (low.includes("bundesliga")) return "الدوري الألماني";
  if (low.includes("dfb")) return "كأس ألمانيا";
  if (low.includes("ligue 1")) return "الدوري الفرنسي";
  if (low.includes("coupe de france")) return "كأس فرنسا";
  if (low.includes("uefa champions") || low === "champions league") return "دوري أبطال أوروبا";
  if (low.includes("europa league")) return "الدوري الأوروبي";
  if (low.includes("conference league")) return "دوري المؤتمر الأوروبي";
  if (low.includes("world cup")) return "كأس العالم";
  if (low.includes("nations league")) return "دوري الأمم الأوروبية";
  return s || "مباراة";
}

function isSameTeamScheduleFixture(a: TeamScheduleMatchItem, b: TeamScheduleMatchItem): boolean {
  const tsA = new Date(a.rawDate || a.date).getTime();
  const tsB = new Date(b.rawDate || b.date).getTime();
  const closeInTime =
    (!isNaN(tsA) && !isNaN(tsB) && Math.abs(tsA - tsB) < 36 * 3600 * 1000) ||
    (a.date && b.date && a.date === b.date);
  if (!closeInTime) return false;

  // A football team never plays two official fixtures within 36 hours
  return true;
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

function formatArabicTimeAgoSafe(pubDate: string): string {
  try {
    const diffMs = Date.now() - new Date(pubDate).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 5) return "الآن";
    if (mins < 60) return `منذ ${mins} دقيقة`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs === 1 ? "منذ ساعة" : `منذ ${hrs} ساعة`;
    const days = Math.floor(hrs / 24);
    return days === 1 ? "أمس" : `منذ ${days} أيام`;
  } catch {
    return "حديث";
  }
}

async function resolveEspnTeamIdServer(rawName: string): Promise<{ id: string; league?: string; displayName?: string } | null> {
  const enName = resolveEnglishSearchQuery(rawName);
  const queries = Array.from(new Set([enName, rawName].filter((s) => Boolean(s && s.trim()))));

  for (const q of queries) {
    try {
      const url = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&limit=10&type=team`;
      const res = await fetch(url, {
        headers: { "User-Agent": "MatchZoneApp/1.0" },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as any;
      const items = (data.items || []).filter(
        (it: any) => it.type === "team" && it.sport === "soccer" && !isWomensOrYouthItem(it)
      );
      if (items.length === 0) continue;
      const targetKey = normalizeTeamTokens(q);
      const best =
        items.find((it: any) => normalizeTeamTokens(it.displayName) === targetKey) ||
        items.find((it: any) => {
          const n = normalizeTeamTokens(it.displayName);
          return n.includes(targetKey) || targetKey.includes(n);
        }) ||
        items[0];
      if (best?.id) {
        return {
          id: String(best.id),
          league: best.league || undefined,
          displayName: best.displayName || undefined,
        };
      }
    } catch {
      // try next query
    }
  }
  return null;
}

async function fetchWikipediaPlayerPhotos(playerNames: string[]): Promise<Map<string, string>> {
  const photoMap = new Map<string, string>();
  const unique = Array.from(new Set(playerNames.map((n) => n.trim()).filter(Boolean)));
  if (unique.length === 0) return photoMap;

  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    try {
      const titlesParam = chunk.join("|");
      const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(titlesParam)}&prop=pageimages&pithumbsize=300`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "MatchZoneApp/1.0 (https://matchzone-mu.vercel.app)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as any;
      const normalizedMap = new Map<string, string>();
      for (const n of data?.query?.normalized || []) {
        normalizedMap.set(n.to, n.from);
      }
      const redirectMap = new Map<string, string>();
      for (const r of data?.query?.redirects || []) {
        redirectMap.set(r.to, r.from);
      }
      const pages = data?.query?.pages || {};
      for (const page of Object.values(pages) as any[]) {
        const src = page?.thumbnail?.source;
        if (!src) continue;
        const title = String(page.title || "");
        const origFromRedir = redirectMap.get(title) || title;
        const orig = normalizedMap.get(origFromRedir) || origFromRedir;
        photoMap.set(title.toLowerCase(), src);
        photoMap.set(orig.toLowerCase(), src);
      }
    } catch {
      // non-fatal
    }
  }
  return photoMap;
}

async function fetchGoogleNewsArabicForTeam(teamName: string): Promise<TeamNewsItem[]> {
  if (!teamName.trim()) return [];
  try {
    const q = `${teamName} كرة القدم`;
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ar&gl=MA&ceid=MA:ar`;
    const res = await fetch(url, {
      headers: { "User-Agent": "MatchZoneApp/1.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 10);
    const articles: TeamNewsItem[] = [];
    for (let idx = 0; idx < itemMatches.length; idx++) {
      const block = itemMatches[idx][1];
      const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "")
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .trim();
      const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || "").trim();
      const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || "").trim();
      const sourceMatch = (block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || "")
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .trim();
      if (!rawTitle) continue;
      const parts = rawTitle.split(" - ");
      const source = sourceMatch || (parts.length > 1 ? parts[parts.length - 1].trim() : "أخبار الرياضة");
      const title = parts.length > 1 ? parts.slice(0, -1).join(" - ").trim() : rawTitle;
      articles.push({
        id: `gnews-${idx}-${Math.abs(title.length * 97)}`,
        title,
        excerpt: `آخر مستجدات ${teamName} — ${title}`,
        source,
        url: link,
        imageUrl: null,
        pubDate: pubDate || new Date().toISOString(),
        timeAgo: formatArabicTimeAgoSafe(pubDate),
      });
    }
    return articles;
  } catch {
    return [];
  }
}

export async function getComprehensiveTeamProfile(params: {
  name: string;
  id?: string;
  league?: string;
  logo?: string;
}): Promise<TeamProfileResponse> {
  const rawName = (params.name || "").trim();
  const cacheKey = `${(params.id || "").trim()}::${normalizeTeamTokens(rawName)}::${params.league || ""}`;
  const cached = profileCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const enSearch = resolveEnglishSearchQuery(rawName);
  const directIdCandidate =
    params.id && /^\d+$/.test(params.id) && Number(params.id) < 800_000_000 ? params.id : undefined;

  const resolvedSearch = directIdCandidate
    ? { id: directIdCandidate, league: params.league, displayName: enSearch || rawName }
    : await resolveEspnTeamIdServer(rawName);

  const espnId = resolvedSearch?.id || null;

  let espnTeamInfo: any = null;
  let espnRosterAthletes: any[] = [];
  let espnCoachName: string | null = null;
  let espnTeamStatsCats: any[] = [];
  let espnSchedEvents: any[] = [];
  let espnNewsArticles: any[] = [];

  if (espnId) {
    const [teamRes, schedUpcomingRes, schedPastRes, newsRes] = await Promise.allSettled([
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}`, {
        headers: { "User-Agent": "MatchZoneApp/1.0" },
        signal: AbortSignal.timeout(5500),
      }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}/schedule?fixture=true`, {
        headers: { "User-Agent": "MatchZoneApp/1.0" },
        signal: AbortSignal.timeout(5500),
      }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}/schedule`, {
        headers: { "User-Agent": "MatchZoneApp/1.0" },
        signal: AbortSignal.timeout(5500),
      }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/news?team=${espnId}&limit=8`, {
        headers: { "User-Agent": "MatchZoneApp/1.0" },
        signal: AbortSignal.timeout(5000),
      }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
    ]);

    if (teamRes.status === "fulfilled" && teamRes.value?.team) {
      espnTeamInfo = teamRes.value.team;
    }
    const schedMap = new Map<string, any>();
    for (const r of [schedUpcomingRes, schedPastRes]) {
      if (r.status === "fulfilled" && Array.isArray(r.value?.events)) {
        for (const ev of r.value.events) {
          if (ev?.id && !schedMap.has(String(ev.id))) schedMap.set(String(ev.id), ev);
        }
      }
    }
    espnSchedEvents = Array.from(schedMap.values());
    if (newsRes.status === "fulfilled" && Array.isArray(newsRes.value?.articles)) {
      espnNewsArticles = newsRes.value.articles;
    }

    const leagueSlug =
      espnTeamInfo?.defaultLeague?.slug || resolvedSearch?.league || "";
    const isNational =
      leagueSlug.includes("world") ||
      leagueSlug.includes("nations") ||
      leagueSlug.includes("euro") ||
      leagueSlug.includes("america") ||
      leagueSlug.includes("gold") ||
      leagueSlug.includes("asian.cup");

    if (leagueSlug) {
      const [rosterRes, statsRes] = await Promise.allSettled([
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/teams/${espnId}/roster`, {
          headers: { "User-Agent": "MatchZoneApp/1.0" },
          signal: AbortSignal.timeout(5500),
        }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/teams/${espnId}/statistics`, {
          headers: { "User-Agent": "MatchZoneApp/1.0" },
          signal: AbortSignal.timeout(5000),
        }).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve(null))),
      ]);

      if (rosterRes.status === "fulfilled" && Array.isArray(rosterRes.value?.athletes)) {
        espnRosterAthletes = rosterRes.value.athletes;
        espnCoachName = rosterRes.value?.coach?.[0]?.displayName || null;
      }
      if (statsRes.status === "fulfilled" && Array.isArray(statsRes.value?.results?.stats?.categories)) {
        espnTeamStatsCats = statsRes.value.results.stats.categories;
      }
    }

    // Fallback squad for National Teams or leagues where /roster returns 400: pull latest completed match summary
    if (espnRosterAthletes.length === 0) {
      const completedMatches = espnSchedEvents
        .filter((e: any) => e?.competitions?.[0]?.status?.type?.completed)
        .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());

      const latestMatchId = completedMatches[0]?.id;
      if (latestMatchId) {
        try {
          const sumRes = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${latestMatchId}`,
            { headers: { "User-Agent": "MatchZoneApp/1.0" }, signal: AbortSignal.timeout(5500) }
          );
          if (sumRes.ok) {
            const sum = (await sumRes.json()) as any;
            const teamRoster = (sum.rosters || []).find(
              (r: any) => String(r?.team?.id || "") === String(espnId)
            );
            if (teamRoster?.roster?.length) {
              espnCoachName = teamRoster.coach?.[0]?.displayName || espnCoachName;
              espnRosterAthletes = teamRoster.roster.map((p: any) => ({
                id: p.athlete?.id,
                fullName: p.athlete?.displayName || p.athlete?.fullName || "لاعب",
                displayName: p.athlete?.displayName || p.athlete?.fullName || "لاعب",
                jersey: p.jersey || "",
                position: p.position || {},
                headshot: p.athlete?.headshot || {},
                age: p.athlete?.age || null,
                citizenship: isNational ? rawName : null,
                statistics: null,
              }));
            }
          }
        } catch {}
      }
    }
  }

  // Also pull MENA fixtures across today + next 6 days + yesterday for Arab clubs / complete coverage
  const teamTokens = new Set([normalizeTeamTokens(rawName), normalizeTeamTokens(enSearch)].filter(Boolean));
  const menaMatches: TeamScheduleMatchItem[] = [];
  try {
    const dayOffsets = [-1, 0, 1, 2, 3, 4, 5, 6];
    const now = new Date();
    const dates = dayOffsets.map((d) => {
      const dt = new Date(now);
      dt.setUTCDate(dt.getUTCDate() + d);
      return dt.toISOString().slice(0, 10);
    });
    const menaLists = await Promise.all(
      dates.map((d) => getMenaAndScheduleFixtures(d).catch(() => [] as ApiFootballFixture[]))
    );
    const seenMenaIds = new Set<string>();
    for (const dayList of menaLists) {
      for (const f of dayList) {
        const fid = String(f.fixture?.id || "");
        if (!fid || seenMenaIds.has(fid)) continue;
        const hk = normalizeTeamTokens(f.teams?.home?.name);
        const ak = normalizeTeamTokens(f.teams?.away?.name);
        const matchesThisTeam = Array.from(teamTokens).some(
          (tk) => tk && ((hk && (hk.includes(tk) || tk.includes(hk))) || (ak && (ak.includes(tk) || tk.includes(ak))))
        );
        if (!matchesThisTeam) continue;
        seenMenaIds.add(fid);
        const stShort = (f.fixture?.status?.short || "NS").toUpperCase();
        const isLive = ["1H", "2H", "HT", "LIVE", "ET", "P"].includes(stShort);
        const isFinished = ["FT", "AET", "PEN"].includes(stShort);
        const rawDate = f.fixture?.date || new Date().toISOString();
        menaMatches.push({
          id: fid,
          date: rawDate.slice(0, 10),
          rawDate,
          timeMorocco: formatMoroccoTimeOnly(rawDate),
          status: isLive ? "live" : isFinished ? "finished" : "upcoming",
          minute: f.fixture?.status?.elapsed ? `${f.fixture.status.elapsed}'` : null,
          competitionId: String(f.league?.id || ""),
          competitionName: f.league?.name || "مباراة",
          competitionLogo: f.league?.logo || null,
          homeName: f.teams?.home?.name || "",
          awayName: f.teams?.away?.name || "",
          homeLogo: f.teams?.home?.logo || "",
          awayLogo: f.teams?.away?.logo || "",
          homeScore: f.goals?.home ?? 0,
          awayScore: f.goals?.away ?? 0,
          venue: f.fixture?.venue?.name || null,
        });
      }
    }
  } catch (err) {
    logger.warn({ err, rawName }, "MENA team schedule lookup failed");
  }

  // Parse ESPN schedule into Upcoming (next 5) + Recent (last 5)
  const nowMs = Date.now();
  const parsedEspnMatches: TeamScheduleMatchItem[] = [];
  for (const ev of espnSchedEvents) {
    const comp = ev?.competitions?.[0];
    if (!comp) continue;
    const hComp = comp.competitors?.find((c: any) => c.homeAway === "home") || comp.competitors?.[0];
    const aComp = comp.competitors?.find((c: any) => c.homeAway === "away") || comp.competitors?.[1];
    if (!hComp || !aComp) continue;
    const rawDate = ev.date || comp.date || new Date().toISOString();
    const state = comp.status?.type?.state || "pre";
    const completed = Boolean(comp.status?.type?.completed);
    const ts = new Date(rawDate).getTime();
    const status: "upcoming" | "live" | "finished" =
      state === "in" ? "live" : completed || state === "post" || ts < nowMs - 3 * 3600 * 1000 ? "finished" : "upcoming";

    const homeScore = Number(hComp.score?.value ?? hComp.score ?? 0) || 0;
    const awayScore = Number(aComp.score?.value ?? aComp.score ?? 0) || 0;
    const isHome = String(hComp.id || hComp.team?.id || "") === String(espnId || "");

    let result: "W" | "D" | "L" | undefined;
    if (status === "finished") {
      const myScore = isHome ? homeScore : awayScore;
      const oppScore = isHome ? awayScore : homeScore;
      result = myScore > oppScore ? "W" : myScore < oppScore ? "L" : "D";
    }

    parsedEspnMatches.push({
      id: String(ev.id || `${rawDate}-${hComp.team?.id}`),
      date: rawDate.slice(0, 10),
      rawDate,
      timeMorocco: formatMoroccoTimeOnly(rawDate),
      status,
      minute: status === "live" ? comp.status?.displayClock || "LIVE" : status === "finished" ? "FT" : null,
      competitionId: String(ev.league?.id || comp.league?.id || ""),
      competitionName: cleanCompetitionTitle(
        ev.season?.displayName || ev.league?.name || espnTeamInfo?.defaultLeague?.name || "مباراة"
      ),
      competitionLogo: null,
      homeName: hComp.team?.displayName || hComp.team?.name || "",
      awayName: aComp.team?.displayName || aComp.team?.name || "",
      homeLogo: hComp.team?.logos?.[0]?.href || hComp.team?.logo || "",
      awayLogo: aComp.team?.logos?.[0]?.href || aComp.team?.logo || "",
      homeScore,
      awayScore,
      venue: comp.venue?.fullName || null,
      result,
    });
  }

  // Merge ESPN + MENA matches cleanly (prefer MENA Arabic names/live IDs when both sources have the same fixture)
  const allMatchesMerged: TeamScheduleMatchItem[] = [...parsedEspnMatches];
  for (const mm of menaMatches) {
    const dupIdx = allMatchesMerged.findIndex((em) => isSameTeamScheduleFixture(em, mm));
    if (dupIdx === -1) {
      allMatchesMerged.push(mm);
    } else {
      const existing = allMatchesMerged[dupIdx];
      allMatchesMerged[dupIdx] = {
        ...existing,
        id: mm.id || existing.id,
        status: mm.status === "live" ? "live" : existing.status,
        minute: mm.minute || existing.minute,
        competitionId: mm.competitionId || existing.competitionId,
        competitionName: mm.competitionName || existing.competitionName,
        competitionLogo: mm.competitionLogo || existing.competitionLogo,
        homeName: /[\u0600-\u06FF]/.test(mm.homeName) ? mm.homeName : existing.homeName,
        awayName: /[\u0600-\u06FF]/.test(mm.awayName) ? mm.awayName : existing.awayName,
        homeLogo: existing.homeLogo || mm.homeLogo,
        awayLogo: existing.awayLogo || mm.awayLogo,
      };
    }
  }

  const upcomingMatches = allMatchesMerged
    .filter((m) => m.status === "upcoming" || m.status === "live")
    .sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime())
    .slice(0, 5);

  const recentMatches = allMatchesMerged
    .filter((m) => m.status === "finished")
    .sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime())
    .slice(0, 5);

  // Batch fetch real Wikipedia player photos for roster athletes missing headshot
  const namesNeedingPhotos = espnRosterAthletes
    .filter((a: any) => !a?.headshot?.href)
    .map((a: any) => String(a?.fullName || a?.displayName || "").trim())
    .filter(Boolean);

  const [wikiPhotoMap, googleNewsItems, globalArabicNews] = await Promise.all([
    fetchWikipediaPlayerPhotos(namesNeedingPhotos),
    fetchGoogleNewsArabicForTeam(rawName || enSearch),
    getLiveFootballNews("all").catch(() => [] as LiveNewsArticle[]),
  ]);

  const squad: TeamPlayerProfile[] = espnRosterAthletes.map((a: any, idx: number) => {
    const fullName = String(a?.fullName || a?.displayName || "لاعب").trim();
    const posAbbr = String(a?.position?.abbreviation || a?.position?.name || "M");
    const statsMap = new Map<string, number>();
    for (const cat of a?.statistics?.splits?.categories || []) {
      for (const st of cat?.stats || []) {
        statsMap.set(st.name, Number(st.value || 0) || 0);
      }
    }
    const headshot =
      a?.headshot?.href ||
      wikiPhotoMap.get(fullName.toLowerCase()) ||
      null;

    return {
      id: String(a?.id || idx + 1),
      name: fullName,
      photo: headshot,
      jersey: String(a?.jersey || "-"),
      position: posAbbr,
      positionAr: mapPositionAr(posAbbr),
      age: a?.age ? Number(a.age) : null,
      nationality: a?.citizenship || a?.flag?.alt || null,
      appearances: statsMap.get("appearances") ?? 0,
      subIns: statsMap.get("subIns") ?? 0,
      goals: statsMap.get("totalGoals") ?? 0,
      assists: statsMap.get("goalAssists") ?? 0,
      shots: statsMap.get("totalShots") ?? 0,
      shotsOnTarget: statsMap.get("shotsOnTarget") ?? 0,
      yellowCards: statsMap.get("yellowCards") ?? 0,
      redCards: statsMap.get("redCards") ?? 0,
      saves: statsMap.get("saves") ?? 0,
      goalsConceded: statsMap.get("goalsConceded") ?? 0,
    };
  });

  const topScorers = [...squad]
    .filter((p) => p.goals > 0 || p.assists > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || b.appearances - a.appearances)
    .slice(0, 10);

  // Extract Team Season Statistics (from record + schedule + roster)
  const recordStats = new Map<string, number>();
  const recItem = espnTeamInfo?.record?.items?.[0];
  for (const st of recItem?.stats || []) {
    recordStats.set(st.name, Number(st.value || 0) || 0);
  }
  for (const cat of espnTeamStatsCats) {
    for (const st of cat?.stats || []) {
      recordStats.set(st.name, Number(st.value || 0) || 0);
    }
  }

  const finishedSeason = allMatchesMerged.filter((m) => m.status === "finished");
  let wins = recordStats.get("wins") ?? 0;
  let draws = recordStats.get("ties") ?? recordStats.get("draws") ?? 0;
  let losses = recordStats.get("losses") ?? 0;
  let played = recordStats.get("gamesPlayed") ?? wins + draws + losses;
  let goalsFor = recordStats.get("pointsFor") ?? 0;
  let goalsAgainst = recordStats.get("pointsAgainst") ?? 0;
  let cleanSheets = recordStats.get("cleanSheets") ?? 0;

  if (played === 0 && finishedSeason.length > 0) {
    played = finishedSeason.length;
    wins = finishedSeason.filter((m) => m.result === "W").length;
    draws = finishedSeason.filter((m) => m.result === "D").length;
    losses = finishedSeason.filter((m) => m.result === "L").length;
  }

  if ((goalsFor === 0 && goalsAgainst === 0) && finishedSeason.length > 0) {
    for (const fm of finishedSeason) {
      const amHome = Array.from(teamTokens).some((tk) => normalizeTeamTokens(fm.homeName).includes(tk));
      const gf = amHome ? fm.homeScore : fm.awayScore;
      const ga = amHome ? fm.awayScore : fm.homeScore;
      goalsFor += gf;
      goalsAgainst += ga;
      if (ga === 0) cleanSheets++;
    }
  } else if (cleanSheets === 0 && finishedSeason.length > 0) {
    for (const fm of finishedSeason) {
      const amHome = Array.from(teamTokens).some((tk) => normalizeTeamTokens(fm.homeName).includes(tk));
      const ga = amHome ? fm.awayScore : fm.homeScore;
      if (ga === 0) cleanSheets++;
    }
  }

  const points = recordStats.get("points") ?? wins * 3 + draws;
  const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
  const avgGoalsFor = played > 0 ? Number((goalsFor / played).toFixed(2)) : 0;
  const avgGoalsAgainst = played > 0 ? Number((goalsAgainst / played).toFixed(2)) : 0;

  const totalAssists = squad.reduce((acc, p) => acc + p.assists, 0);
  const totalShots = squad.reduce((acc, p) => acc + p.shots, 0);
  const shotsOnTarget = squad.reduce((acc, p) => acc + p.shotsOnTarget, 0);
  const yellowCards = squad.reduce((acc, p) => acc + p.yellowCards, 0);
  const redCards = squad.reduce((acc, p) => acc + p.redCards, 0);
  const saves = squad.reduce((acc, p) => acc + p.saves, 0);

  // Merge Google News Arabic RSS + filtered global RSS + ESPN team news
  const matchedGlobalNews: TeamNewsItem[] = globalArabicNews
    .filter((art) => {
      const hay = normalizeTeamTokens(`${art.title} ${art.excerpt} ${art.tags.join(" ")}`);
      return Array.from(teamTokens).some((tk) => tk && hay.includes(tk));
    })
    .slice(0, 5)
    .map((art) => ({
      id: art.id,
      title: art.title,
      excerpt: art.excerpt,
      source: art.source,
      url: art.sourceUrl,
      imageUrl: art.imageUrl,
      pubDate: art.pubDate,
      timeAgo: art.timeAgo,
    }));

  const espnMappedNews: TeamNewsItem[] = espnNewsArticles.map((art: any, idx: number) => ({
    id: `espn-news-${art.dataSourceIdentifier || idx}`,
    title: art.headline || "",
    excerpt: art.description || art.headline || "",
    source: "ESPN",
    url: art.links?.web?.href || "",
    imageUrl: art.images?.[0]?.url || null,
    pubDate: art.published || new Date().toISOString(),
    timeAgo: formatArabicTimeAgoSafe(art.published),
  }));

  const mergedNews = [...googleNewsItems, ...matchedGlobalNews, ...espnMappedNews].slice(0, 12);

  const defaultSlug = espnTeamInfo?.defaultLeague?.slug || resolvedSearch?.league || "";
  const effectiveLeagueId =
    params.league ||
    (espnTeamInfo?.defaultLeague?.id ? String(espnTeamInfo.defaultLeague.id) : "") ||
    menaMatches[0]?.competitionId ||
    defaultSlug;
  const effectiveLeagueName =
    espnTeamInfo?.defaultLeague?.name || menaMatches[0]?.competitionName || "";

  let standings: StandingEntry[] = [];
  if (effectiveLeagueId) {
    try {
      standings = await getComprehensiveStandings(effectiveLeagueId, effectiveLeagueName);
    } catch {
      standings = [];
    }
  }

  let standingSummary = espnTeamInfo?.standingSummary || null;
  if (standings.length > 0) {
    const matchedRow = standings.find((row) => {
      const rk = normalizeTeamTokens(row.teamName);
      return Array.from(teamTokens).some((tk) => tk && rk && (rk.includes(tk) || tk.includes(rk)));
    });
    if (matchedRow) {
      if (!standingSummary) {
        standingSummary = `المركز #${matchedRow.position}${effectiveLeagueName ? ` في ${effectiveLeagueName}` : ""}`;
      }
      if (played === 0 && matchedRow.played > 0) {
        played = matchedRow.played;
        wins = matchedRow.wins;
        draws = matchedRow.draws;
        losses = matchedRow.losses;
        goalsFor = matchedRow.goalsFor;
        goalsAgainst = matchedRow.goalsAgainst;
      }
    }
  }

  const isNationalTeam =
    defaultSlug.includes("world") ||
    defaultSlug.includes("nations") ||
    defaultSlug.includes("euro") ||
    defaultSlug.includes("america") ||
    defaultSlug.includes("gold") ||
    defaultSlug.includes("asian");

  const resolvedLogo =
    espnTeamInfo?.logos?.[0]?.href ||
    params.logo ||
    resolveTeamBadge(null, rawName || enSearch, espnTeamInfo?.location);

  const payload: TeamProfileResponse = {
    team: {
      id: String(espnId || params.id || rawName),
      espnId,
      name: espnTeamInfo?.displayName || enSearch || rawName,
      arabicName: rawName || espnTeamInfo?.displayName || enSearch,
      shortName: espnTeamInfo?.abbreviation || (rawName || enSearch).slice(0, 3).toUpperCase(),
      logo: resolvedLogo,
      color: espnTeamInfo?.color ? `#${espnTeamInfo.color}` : null,
      isNationalTeam,
      country: espnTeamInfo?.location || "",
      leagueName: espnTeamInfo?.defaultLeague?.name || effectiveLeagueName || "",
      leagueId: String(effectiveLeagueId || ""),
      leagueSlug: defaultSlug,
      venueName: espnTeamInfo?.venue?.fullName || espnTeamInfo?.franchise?.venue?.fullName || null,
      venueCity: espnTeamInfo?.venue?.address?.city || null,
      coachName: espnCoachName,
      standingSummary,
      recordSummary: recItem?.summary || (played > 0 ? `${wins}-${draws}-${losses}` : null),
    },
    statistics: {
      played,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      goalDifference: goalsFor - goalsAgainst,
      points: recordStats.get("points") ?? wins * 3 + draws,
      winRate: played > 0 ? Math.round((wins / played) * 100) : 0,
      cleanSheets,
      avgGoalsFor: played > 0 ? Number((goalsFor / played).toFixed(2)) : 0,
      avgGoalsAgainst: played > 0 ? Number((goalsAgainst / played).toFixed(2)) : 0,
      totalAssists,
      totalShots,
      shotsOnTarget,
      yellowCards,
      redCards,
      saves,
      form: recentMatches
        .map((m) => m.result)
        .filter((r): r is "W" | "D" | "L" => Boolean(r))
        .slice(0, 5),
    },
    topScorers,
    squad,
    upcomingMatches,
    recentMatches,
    standings,
    news: mergedNews,
  };

  profileCache.set(cacheKey, { data: payload, expiresAt: Date.now() + PROFILE_TTL_MS });
  return payload;
}
