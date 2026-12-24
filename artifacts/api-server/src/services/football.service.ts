import { logger } from "../lib/logger";
import type {
  ApiFootballFixture,
  ApiFootballEvent,
  ApiFootballLineup,
  ApiFootballStatistic,
} from "./api-football.service";
import { getMatchoraFixtureById } from "./matchora.service";
import { getMenaStandingsByLeague, getMenaFixtureById } from "./mena-schedule.service";
import { resolveTeamBadge } from "./team-logos";

export interface RealMatch {
  id: number;
  status: "live" | "upcoming" | "finished";
  startTime: string;
  minute: string | null;
  homeScore: number;
  awayScore: number;
  venue: string | null;
  competitionId: number;
  competitionName: string;
  competitionSlug: string;
  competitionCountry?: string;
  homeTeamId: number;
  homeTeamName: string;
  homeTeamShortName: string;
  homeTeamLogoUrl: string | null;
  awayTeamId: number;
  awayTeamName: string;
  awayTeamShortName: string;
  awayTeamLogoUrl: string | null;
}

export interface RealCompetition {
  id: number;
  name: string;
  slug: string;
  country: string | null;
  logo_url: string | null;
}

export interface RealTeam {
  id: number;
  name: string;
  short_name: string;
  slug: string;
  country: string | null;
  logo_url: string | null;
}

export interface RealEvent {
  id: number;
  minute: string;
  type: string;
  playerName: string | null;
  description: string;
  teamId: number | null;
}

const LEAGUES = [
  { slug: "eng.1", id: 1, name: "Premier League", country: "England" },
  { slug: "eng.2", id: 40, name: "EFL Championship", country: "England" },
  { slug: "esp.1", id: 2, name: "La Liga", country: "Spain" },
  { slug: "esp.2", id: 141, name: "LaLiga 2", country: "Spain" },
  { slug: "uefa.champions", id: 3, name: "UEFA Champions League", country: "Europe" },
  { slug: "ita.1", id: 4, name: "Serie A", country: "Italy" },
  { slug: "ger.1", id: 5, name: "Bundesliga", country: "Germany" },
  { slug: "fra.1", id: 6, name: "Ligue 1", country: "France" },
  { slug: "uefa.europa", id: 7, name: "UEFA Europa League", country: "Europe" },
  { slug: "usa.1", id: 253, name: "Major League Soccer", country: "USA" },
  { slug: "conmebol.libertadores", id: 13, name: "CONMEBOL Libertadores", country: "South America" },
  // Big 5 Domestic Cups
  { slug: "esp.copa_del_rey", id: 143, name: "Copa del Rey", country: "Spain" },
  { slug: "eng.fa", id: 45, name: "FA Cup", country: "England" },
  { slug: "eng.league_cup", id: 48, name: "Carabao Cup", country: "England" },
  { slug: "ita.coppa_italia", id: 137, name: "Coppa Italia", country: "Italy" },
  { slug: "ger.dfb_pokal", id: 81, name: "DFB-Pokal", country: "Germany" },
  { slug: "fra.coupe_de_france", id: 66, name: "Coupe de France", country: "France" },
  { slug: "mar.1", id: 200, name: "Botola Pro", country: "Morocco" },
  { slug: "ksa.1", id: 307, name: "Saudi Pro League", country: "Saudi Arabia" },
  { slug: "egy.1", id: 233, name: "Egyptian Premier League", country: "Egypt" },
  { slug: "qat.1", id: 305, name: "Qatar Stars League", country: "Qatar" },
  { slug: "uae.1", id: 301, name: "UAE Pro League", country: "United Arab Emirates" },
  { slug: "caf.champions", id: 12, name: "CAF Champions League", country: "Africa" },
  { slug: "afc.champions", id: 17, name: "AFC Champions League Elite", country: "Asia" },
  // Global FIFA Club Competitions
  { slug: "fifa.intercontinental_cup", id: 1168, name: "FIFA Intercontinental Cup", country: "World" },
  { slug: "fifa.cwc", id: 15, name: "FIFA Club World Cup", country: "World" },
  // Expanded Global & Continental Leagues
  { slug: "mex.1", id: 262, name: "Liga MX", country: "Mexico" },
  { slug: "conmebol.sudamericana", id: 11, name: "CONMEBOL Sudamericana", country: "South America" },
  { slug: "concacaf.champions", id: 16, name: "CONCACAF Champions Cup", country: "North America" },
  { slug: "concacaf.gold", id: 22, name: "CONCACAF Gold Cup", country: "North America" },
  { slug: "concacaf.nations.league", id: 400, name: "CONCACAF Nations League", country: "North America" },
  { slug: "sui.1", id: 207, name: "Swiss Super League", country: "Switzerland" },
  { slug: "aut.1", id: 218, name: "Austrian Bundesliga", country: "Austria" },
  { slug: "den.1", id: 119, name: "Danish Superliga", country: "Denmark" },
  { slug: "nor.1", id: 103, name: "Norwegian Eliteserien", country: "Norway" },
  { slug: "swe.1", id: 113, name: "Swedish Allsvenskan", country: "Sweden" },
  { slug: "jpn.1", id: 98, name: "J1 League", country: "Japan" },
  { slug: "kor.1", id: 292, name: "K League 1", country: "South Korea" },
  { slug: "aus.1", id: 188, name: "A-League Men", country: "Australia" },
];

let cachedMatches: RealMatch[] = [];
let cachedCompetitions: RealCompetition[] = [];
let cachedTeams: Map<number, RealTeam> = new Map();
let lastFetchTime = 0;
const CACHE_TTL_MS = 30 * 1000; // 30 seconds cache for live updates

function parseStatus(state: string, completed: boolean, startTimeMs?: number): "live" | "upcoming" | "finished" {
  if (startTimeMs && startTimeMs > Date.now()) return "upcoming";
  if (state === "in") return "live";
  if (completed || state === "post") return "finished";
  return "upcoming";
}

async function fetchLeagueScoreboard(leagueSlug: string, compId: number, compName: string, country: string): Promise<RealMatch[]> {
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/scoreboard`;
    const res = await fetch(url, { headers: { "User-Agent": "MatchZone/1.0" } });
    if (!res.ok) return [];
    const data = (await res.json()) as any;

    const events = data.events || [];
    const matches: RealMatch[] = [];

    for (const ev of events) {
      const comp = ev.competitions?.[0];
      if (!comp) continue;

      const homeComp = comp.competitors?.find((c: any) => c.homeAway === "home") || comp.competitors?.[0];
      const awayComp = comp.competitors?.find((c: any) => c.homeAway === "away") || comp.competitors?.[1];
      if (!homeComp || !awayComp) continue;

      const startTimeStr = ev.date || comp.date || new Date().toISOString();
      const startTimeMs = new Date(startTimeStr).getTime();
      const statusState = comp.status?.type?.state || "pre";
      const isCompleted = Boolean(comp.status?.type?.completed);
      const status = parseStatus(statusState, isCompleted, startTimeMs);

      let displayClock = comp.status?.displayClock || comp.status?.type?.detail || null;
      if (status === "live" && (!displayClock || displayClock === "1'" || displayClock === "0" || displayClock === "00:00")) {
        const elapsedMins = Math.max(0, Math.floor((Date.now() - startTimeMs) / 60000));
        displayClock = `${elapsedMins}'`;
      }
      const homeScore = parseInt(homeComp.score || "0", 10);
      const awayScore = parseInt(awayComp.score || "0", 10);

      const homeId = parseInt(homeComp.team?.id || "0", 10) || Math.abs(hashString(homeComp.team?.name || "home"));
      const awayId = parseInt(awayComp.team?.id || "0", 10) || Math.abs(hashString(awayComp.team?.name || "away"));

      const homeTeam: RealTeam = {
        id: homeId,
        name: homeComp.team?.displayName || homeComp.team?.name || "Home Team",
        short_name: homeComp.team?.abbreviation || homeComp.team?.shortDisplayName || "HOM",
        slug: slugify(homeComp.team?.displayName || "home"),
        country,
        logo_url: resolveTeamBadge(homeComp.team, homeComp.team?.displayName || homeComp.team?.name, country),
      };

      const awayTeam: RealTeam = {
        id: awayId,
        name: awayComp.team?.displayName || awayComp.team?.name || "Away Team",
        short_name: awayComp.team?.abbreviation || awayComp.team?.shortDisplayName || "AWY",
        slug: slugify(awayComp.team?.displayName || "away"),
        country,
        logo_url: resolveTeamBadge(awayComp.team, awayComp.team?.displayName || awayComp.team?.name, country),
      };

      cachedTeams.set(homeId, homeTeam);
      cachedTeams.set(awayId, awayTeam);

      const matchId = parseInt(ev.id, 10) || Math.abs(hashString(ev.name || `${homeId}-${awayId}`));

      matches.push({
        id: matchId,
        status,
        startTime: ev.date || comp.date || new Date().toISOString(),
        minute: status === "live" ? displayClock : status === "finished" ? "FT" : null,
        homeScore,
        awayScore,
        venue: comp.venue?.fullName || null,
        competitionId: compId,
        competitionName: compName,
        competitionSlug: leagueSlug,
        competitionCountry: country,
        homeTeamId: homeId,
        homeTeamName: homeTeam.name,
        homeTeamShortName: homeTeam.short_name,
        homeTeamLogoUrl: homeTeam.logo_url,
        awayTeamId: awayId,
        awayTeamName: awayTeam.name,
        awayTeamShortName: awayTeam.short_name,
        awayTeamLogoUrl: awayTeam.logo_url,
      });
    }

    return matches;
  } catch (err) {
    logger.warn({ err, league: leagueSlug }, "Failed to fetch ESPN real match data");
    return [];
  }
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w ]+/g, "")
    .replace(/ +/g, "-");
}

export async function refreshRealFootballData(force = false): Promise<RealMatch[]> {
  const now = Date.now();
  if (!force && lastFetchTime && now - lastFetchTime < CACHE_TTL_MS && cachedMatches.length > 0) {
    return cachedMatches;
  }

  const leaguePromises = LEAGUES.map((l) =>
    fetchLeagueScoreboard(l.slug, l.id, l.name, l.country)
  );

  const results = await Promise.allSettled(leaguePromises);
  const allMatches: RealMatch[] = [];

  for (const r of results) {
    if (r.status === "fulfilled") {
      allMatches.push(...r.value);
    }
  }

  if (allMatches.length > 0) {
    cachedMatches = allMatches;
    lastFetchTime = now;
    cachedCompetitions = LEAGUES.map((l) => ({
      id: l.id,
      name: l.name,
      slug: l.slug,
      country: l.country,
      logo_url: `https://a.espncdn.com/i/leaguelogos/soccer/500/${l.id}.png`,
    }));
    logger.info({ count: cachedMatches.length }, "Refreshed real football matches from ESPN API");
  }

  return cachedMatches;
}

export async function getRealMatches(filters?: {
  status?: "live" | "upcoming" | "finished";
  competitionId?: number;
  teamId?: number;
}): Promise<RealMatch[]> {
  const matches = await refreshRealFootballData();
  let filtered = [...matches];

  if (filters?.status) {
    filtered = filtered.filter((m) => m.status === filters.status);
  }
  if (filters?.competitionId) {
    filtered = filtered.filter((m) => m.competitionId === filters.competitionId);
  }
  if (filters?.teamId) {
    filtered = filtered.filter((m) => m.homeTeamId === filters.teamId || m.awayTeamId === filters.teamId);
  }

  return filtered;
}

export async function getRealMatchById(id: number): Promise<RealMatch | null> {
  const matches = await refreshRealFootballData();
  const found = matches.find((m) => m.id === id);
  if (found) return found;

  // Try fetching single match summary from ESPN if not in scoreboard
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${id}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = (await res.json()) as any;
      const comp = data.header?.competitions?.[0];
      if (comp) {
        const homeComp = comp.competitors?.find((c: any) => c.homeAway === "home") || comp.competitors?.[0];
        const awayComp = comp.competitors?.find((c: any) => c.homeAway === "away") || comp.competitors?.[1];
        const state = comp.status?.type?.state || "pre";
        const isComp = Boolean(comp.status?.type?.completed);
        const status = parseStatus(state, isComp);
        return {
          id,
          status,
          startTime: comp.date || new Date().toISOString(),
          minute: status === "live" ? comp.status?.displayClock : status === "finished" ? "FT" : null,
          homeScore: parseInt(homeComp?.score || "0", 10),
          awayScore: parseInt(awayComp?.score || "0", 10),
          venue: data.gameInfo?.venue?.fullName || null,
          competitionId: 1,
          competitionName: data.header?.league?.name || "League Match",
          competitionSlug: data.header?.league?.slug || "soccer",
          homeTeamId: parseInt(homeComp?.id || "1", 10),
          homeTeamName: homeComp?.team?.displayName || "Home Team",
          homeTeamShortName: homeComp?.team?.abbreviation || "HOM",
          homeTeamLogoUrl: homeComp?.team?.logos?.[0]?.href || null,
          awayTeamId: parseInt(awayComp?.id || "2", 10),
          awayTeamName: awayComp?.team?.displayName || "Away Team",
          awayTeamShortName: awayComp?.team?.abbreviation || "AWY",
          awayTeamLogoUrl: awayComp?.team?.logos?.[0]?.href || null,
        };
      }
    }
  } catch (err) {
    logger.warn({ err, matchId: id }, "Could not fetch match summary");
  }

  return null;
}

export async function getRealCompetitions(): Promise<RealCompetition[]> {
  await refreshRealFootballData();
  return cachedCompetitions.length > 0
    ? cachedCompetitions
    : LEAGUES.map((l) => ({
        id: l.id,
        name: l.name,
        slug: l.slug,
        country: l.country,
        logo_url: `https://a.espncdn.com/i/leaguelogos/soccer/500/${l.id}.png`,
      }));
}

export async function getRealTeams(): Promise<RealTeam[]> {
  await refreshRealFootballData();
  return Array.from(cachedTeams.values());
}

export interface StandingEntry {
  position: number;
  teamId: number;
  teamName: string;
  teamLogo: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form?: string;
  groupName?: string;
}

const ESPN_SLUGS_BY_ID: Record<string, string> = {
  // Top 5 Leagues
  "39": "eng.1",
  "140": "esp.1",
  "135": "ita.1",
  "78": "ger.1",
  "61": "fra.1",
  // Top 5 Domestic Cups & Super Cups
  "143": "esp.copa_del_rey",
  "45": "eng.fa",
  "48": "eng.league_cup",
  "137": "ita.coppa_italia",
  "81": "ger.dfb_pokal",
  "66": "fra.coupe_de_france",
  "556": "esp.super_cup",
  "547": "ita.super_cup",
  "529": "ger.super_cup",
  "526": "fra.super_cup",
  "528": "eng.charity",
  // European Cups
  "2": "uefa.champions",
  "3": "uefa.europa",
  "848": "uefa.europa.conf",
  // Additional Major Leagues & Cups
  "40": "eng.2",
  "141": "esp.2",
  "1006093784": "esp.2",
  "253": "usa.1",
  "13": "conmebol.libertadores",
  "29": "fifa.worldq.caf",
  "30": "fifa.worldq.afc",
  "32": "fifa.worldq.uefa",
  "34": "fifa.worldq.conmebol",
  // Global FIFA Club Tournaments
  "1168": "fifa.intercontinental_cup",
  "15": "fifa.cwc",
  // International Tournaments
  "1": "fifa.world",
  "4": "uefa.euro",
  "6": "caf.nations",
  "5": "uefa.nations",
  "7": "uefa.nations",
  "536": "concacaf.nations.league",
  "400": "concacaf.nations.league",
  "17": "afc.champions",
  "27": "concacaf.nations.league",
  "1269": "concacaf.nations.league",
  "9": "conmebol.america",
  "24": "afc.asian.cup",
  "18": "afc.champions",
  "16": "concacaf.champions",
  "22": "concacaf.gold",
  "11": "conmebol.sudamericana",
  "262": "mex.1",
  "207": "sui.1",
  "218": "aut.1",
  "119": "den.1",
  "103": "nor.1",
  "113": "swe.1",
  "98": "jpn.1",
  "292": "kor.1",
  "188": "aus.1",
  "28": "fifa.arab",
  "480": "fifa.olympics",
  "10": "fifa.friendly",
  "667": "fifa.friendly",
  "200": "mar.1",
  "307": "ksa.1",
};

export function resolveEspnSlug(competitionId: string | number, competitionName?: string): string | null {
  const idStr = String(competitionId).trim().toLowerCase();
  if (ESPN_SLUGS_BY_ID[idStr]) return ESPN_SLUGS_BY_ID[idStr];

  if (
    idStr.includes(".1") ||
    idStr.includes(".2") ||
    idStr.includes("uefa.") ||
    idStr.includes("fifa.") ||
    idStr.includes("concacaf.") ||
    idStr.includes("copa_del_rey") ||
    idStr.includes("eng.fa") ||
    idStr.includes("eng.league_cup") ||
    idStr.includes("coppa_italia") ||
    idStr.includes("dfb_pokal") ||
    idStr.includes("coupe_de_france") ||
    idStr.includes("super_cup")
  ) {
    return idStr;
  }

  const query = `${idStr} ${competitionName || ""}`.toLowerCase();

  // FIFA Global Club Cups (checked BEFORE generic World Cup / country leagues)
  if (
    query.includes("intercontinental") ||
    query.includes("كأس القارات") ||
    query.includes("كاس القارات")
  ) {
    return "fifa.intercontinental_cup";
  }
  if (
    query.includes("club world cup") ||
    query.includes("fifa.cwc") ||
    query.includes("كأس العالم للأندية") ||
    query.includes("كاس العالم للاندية")
  ) {
    return "fifa.cwc";
  }

  // Top 5 Domestic Cups & Super Cups (MUST be checked BEFORE generic country/league names!)
  if (
    query.includes("copa del rey") ||
    query.includes("copa de rey") ||
    query.includes("كأس ملك إسبانيا") ||
    query.includes("كاس ملك اسبانيا") ||
    query.includes("كأس الملك الإسباني")
  ) {
    return "esp.copa_del_rey";
  }
  if (
    query.includes("supercopa de espa") ||
    query.includes("spanish super") ||
    query.includes("السوبر الإسباني") ||
    query.includes("السوبر الاسباني")
  ) {
    return "esp.super_cup";
  }
  if (
    query.includes("fa cup") ||
    query.includes("كأس الاتحاد الإنجليزي") ||
    query.includes("كاس الاتحاد الانجليزي")
  ) {
    return "eng.fa";
  }
  if (
    query.includes("carabao") ||
    query.includes("efl cup") ||
    query.includes("league cup") ||
    query.includes("كأس الرابطة") ||
    query.includes("كاس الرابطة") ||
    query.includes("كأس كاراباو")
  ) {
    return "eng.league_cup";
  }
  if (query.includes("community shield") || query.includes("درع المجتمع")) {
    return "eng.charity";
  }
  if (
    query.includes("coppa italia") ||
    query.includes("كأس إيطاليا") ||
    query.includes("كاس ايطاليا")
  ) {
    return "ita.coppa_italia";
  }
  if (
    query.includes("supercoppa italiana") ||
    query.includes("italian super") ||
    query.includes("السوبر الإيطالي") ||
    query.includes("السوبر الايطالي")
  ) {
    return "ita.super_cup";
  }
  if (
    query.includes("dfb-pokal") ||
    query.includes("dfb pokal") ||
    query.includes("german cup") ||
    query.includes("كأس ألمانيا") ||
    query.includes("كاس المانيا")
  ) {
    return "ger.dfb_pokal";
  }
  if (
    query.includes("dfl-supercup") ||
    query.includes("dfl supercup") ||
    query.includes("german super") ||
    query.includes("السوبر الألماني") ||
    query.includes("السوبر الالماني")
  ) {
    return "ger.super_cup";
  }
  if (
    query.includes("coupe de france") ||
    query.includes("كأس فرنسا") ||
    query.includes("كاس فرنسا")
  ) {
    return "fra.coupe_de_france";
  }
  if (
    query.includes("trophee des champions") ||
    query.includes("trophée des champions") ||
    query.includes("french super") ||
    query.includes("السوبر الفرنسي")
  ) {
    return "fra.super_cup";
  }

  // Spanish LaLiga 2 / Segunda (MUST be checked before generic LaLiga!)
  if (
    query.includes("141") ||
    query.includes("1006093784") ||
    query.includes("la liga 2") ||
    query.includes("laliga 2") ||
    query.includes("segunda") ||
    query.includes("الدرجة الثانية") ||
    query.includes("درجة ثانية") ||
    query.includes("hypermotion")
  ) {
    return "esp.2";
  }

  if (query.includes("botola") || query.includes("المغربي") || query.includes("morocco") || idStr === "200") {
    return "mar.1";
  }
  if (query.includes("saudi") || query.includes("سعودي") || query.includes("roshn") || idStr === "307") {
    return "ksa.1";
  }
  if (query.includes("egypt") || query.includes("مصر") || query.includes("المصري") || idStr === "233") {
    return "egy.1";
  }
  if (query.includes("tunis") || query.includes("تونس") || query.includes("التونسي") || idStr === "202") {
    return "tun.1";
  }
  if (query.includes("algeri") || query.includes("جزائر") || query.includes("الجزائري") || idStr === "186") {
    return "alg.1";
  }
  if (query.includes("uae") || query.includes("adnoc") || query.includes("الإمارات") || query.includes("الامارات") || idStr === "301") {
    return "uae.1";
  }
  if (query.includes("primeira") || query.includes("liga portugal") || query.includes("البرتغالي") || idStr === "94") {
    return "por.1";
  }
  if (query.includes("eredivisie") || query.includes("الهولندي") || idStr === "88") {
    return "ned.1";
  }
  if (query.includes("super lig") || query.includes("süper lig") || query.includes("التركي") || idStr === "203") {
    return "tur.1";
  }
  if (query.includes("jupiler") || query.includes("belgian") || query.includes("البلجيكي") || idStr === "144") {
    return "bel.1";
  }
  if (query.includes("scottish") || query.includes("الاسكتلندي") || idStr === "179") {
    return "sco.1";
  }
  if (query.includes("greek") || query.includes("اليوناني") || idStr === "197") {
    return "gre.1";
  }
  if (query.includes("brasileir") || query.includes("brazil") || query.includes("البرازيلي") || idStr === "71") {
    return "bra.1";
  }
  if (query.includes("argentin") || query.includes("الأرجنتيني") || idStr === "128") {
    return "arg.1";
  }
  if (query.includes("premier") || query.includes("إنجليزي") || query.includes("انجليزي") || query.includes("england")) {
    return "eng.1";
  }
  if (query.includes("la liga") || query.includes("laliga") || query.includes("إسباني") || query.includes("اسباني") || query.includes("spain")) {
    return "esp.1";
  }
  if (query.includes("serie a") || query.includes("إيطالي") || query.includes("ايطالي") || query.includes("italy")) {
    return "ita.1";
  }
  if (query.includes("bundesliga") || query.includes("ألماني") || query.includes("الماني") || query.includes("germany")) {
    return "ger.1";
  }
  if (query.includes("ligue 1") || query.includes("فرنسي") || query.includes("france")) {
    return "fra.1";
  }
  if (query.includes("champions") || query.includes("أبطال أوروبا") || query.includes("ابطال اوروبا")) {
    return "uefa.champions";
  }
  if (query.includes("europa conf") || query.includes("المؤتمر")) {
    return "uefa.europa.conf";
  }
  if (query.includes("europa") || query.includes("الدوري الأوروبي") || query.includes("الاوروبي")) {
    return "uefa.europa";
  }
  if (query.includes("concacaf champions") || query.includes("أبطال الكونكاكاف")) {
    return "concacaf.champions";
  }
  if (query.includes("gold cup") || query.includes("الكونكاكاف الذهبية")) {
    return "concacaf.gold";
  }
  if (query.includes("concacaf") || query.includes("كونكاكاف")) {
    return "concacaf.nations.league";
  }
  if (query.includes("sudamericana") || query.includes("سودأمريكانا")) {
    return "conmebol.sudamericana";
  }
  if (query.includes("liga mx") || query.includes("المكسيكي") || idStr === "262") {
    return "mex.1";
  }
  if (query.includes("swiss") || query.includes("السويسري") || idStr === "207") {
    return "sui.1";
  }
  if (query.includes("austrian") || query.includes("النمساوي") || idStr === "218") {
    return "aut.1";
  }
  if (query.includes("danish") || query.includes("superliga") || query.includes("الدنماركي") || idStr === "119") {
    return "den.1";
  }
  if (query.includes("norwegian") || query.includes("eliteserien") || query.includes("النرويجي") || idStr === "103") {
    return "nor.1";
  }
  if (query.includes("swedish") || query.includes("allsvenskan") || query.includes("السويدي") || idStr === "113") {
    return "swe.1";
  }
  if (query.includes("j1 league") || query.includes("الياباني") || idStr === "98") {
    return "jpn.1";
  }
  if (query.includes("k league") || query.includes("الكوري") || idStr === "292") {
    return "kor.1";
  }
  if (query.includes("a-league") || query.includes("الأسترالي") || idStr === "188") {
    return "aus.1";
  }
  if (query.includes("arab cup") || query.includes("كأس العرب") || idStr === "28") {
    return "fifa.arab";
  }
  if (query.includes("olympic") || query.includes("الأولمبياد") || idStr === "480") {
    return "fifa.olympics";
  }
  if (query.includes("nations league") || query.includes("الأمم الأوروبية") || query.includes("الامم الاوروبية")) {
    return "uefa.nations";
  }
  if (query.includes("world cup") || query.includes("كأس العالم") || query.includes("العالم")) {
    return "fifa.world";
  }
  if (query.includes("euro") || query.includes("أمم أوروبا") || query.includes("امم اوروبا")) {
    return "uefa.euro";
  }
  if (query.includes("caf") || query.includes("أمم أفريقيا") || query.includes("امم افريقيا") || query.includes("افريقيا")) {
    return "caf.nations";
  }
  if (query.includes("copa america") || query.includes("كوبا أمريكا") || query.includes("كوبا امريكا")) {
    return "conmebol.america";
  }
  if (query.includes("libertadores") || query.includes("ليبرتادوريس")) {
    return "conmebol.libertadores";
  }
  if (query.includes("friendly") || query.includes("ودية") || query.includes("وديات") || query.includes("وديه")) {
    return "fifa.friendly";
  }
  if (query.includes("botola") || query.includes("المغربي") || query.includes("morocco") || idStr === "200") {
    return "mar.1";
  }
  if (query.includes("saudi") || query.includes("سعودي") || query.includes("roshn") || idStr === "307") {
    return "ksa.1";
  }
  if (query.includes("egypt") || query.includes("مصر") || query.includes("المصري") || idStr === "233") {
    return "egy.1";
  }
  if (query.includes("qatar") || query.includes("قطر") || idStr === "305") {
    return "qat.1";
  }
  if (query.includes("uae") || query.includes("الإمارات") || query.includes("الامارات") || idStr === "301") {
    return "uae.1";
  }
  if ((query.includes("caf") && (query.includes("champions") || query.includes("أبطال"))) || idStr === "12") {
    return "caf.champions";
  }
  if ((query.includes("afc") && (query.includes("champions") || query.includes("آسيا") || query.includes("اسيا"))) || idStr === "17") {
    return "afc.champions";
  }

  const numId = parseInt(idStr, 10);
  if (!isNaN(numId)) {
    const l = LEAGUES.find((lg) => lg.id === numId);
    if (l) return l.slug;
  }

  return null;
}

const standingsMemoryCache = new Map<string, { data: StandingEntry[]; expiresAt: number }>();
const STANDINGS_CACHE_TTL = 15 * 60 * 1000; // 15 minutes

export async function getComprehensiveStandings(
  competitionId: string | number,
  competitionName?: string
): Promise<StandingEntry[]> {
  const slug = resolveEspnSlug(competitionId, competitionName);
  if (!slug) return [];

  const now = Date.now();
  const cached = standingsMemoryCache.get(slug);
  if (cached && cached.expiresAt > now && cached.data.length > 0) {
    return cached.data;
  }

  try {
    const url = `https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      const numericLeague = parseInt(String(competitionId), 10);
      if (!isNaN(numericLeague)) {
        const menaRows = await getMenaStandingsByLeague(numericLeague).catch(() => []);
        if (menaRows.length > 0) {
          standingsMemoryCache.set(slug, { data: menaRows, expiresAt: now + STANDINGS_CACHE_TTL });
          return menaRows;
        }
      }
      if (slug === "mar.1" || String(competitionId) === "200") {
        return getBotolaStandingsFallback();
      }
      if (slug === "ksa.1" || String(competitionId) === "307") {
        return getSaudiStandingsFallback();
      }
      if (slug === "egy.1" || String(competitionId) === "233") {
        return getEgyptianStandingsFallback();
      }
      return [];
    }

    const data = (await res.json()) as any;
    const entries: StandingEntry[] = [];
    const groups = data.children && data.children.length > 0
      ? data.children
      : [{ name: data.name || "", standings: data.standings }];

    const hasMultipleGroups = groups.length > 1;

    for (const group of groups) {
      const rawEntries = group.standings?.entries || [];
      const groupName = hasMultipleGroups ? (group.name || undefined) : undefined;

      rawEntries.forEach((entry: any, idx: number) => {
        const team = entry.team;
        const stats: Record<string, number> = {};
        (entry.stats || []).forEach((s: any) => {
          stats[s.name || s.abbreviation] = Number(s.value);
        });

        entries.push({
          position: Number(stats["rank"] ?? idx + 1),
          teamId: parseInt(team?.id || "0", 10),
          teamName: team?.displayName || team?.name || "Unknown",
          teamLogo: team?.logos?.[0]?.href || team?.logo || null,
          played: stats["gamesPlayed"] ?? stats["GP"] ?? 0,
          wins: stats["wins"] ?? stats["W"] ?? 0,
          draws: stats["ties"] ?? stats["D"] ?? 0,
          losses: stats["losses"] ?? stats["L"] ?? 0,
          goalsFor: stats["pointsFor"] ?? stats["GF"] ?? 0,
          goalsAgainst: stats["pointsAgainst"] ?? stats["GA"] ?? 0,
          goalDifference: stats["pointDifferential"] ?? stats["GD"] ?? 0,
          points: stats["points"] ?? stats["PTS"] ?? 0,
          form: entry.note?.text || "",
          groupName,
        });
      });
    }

    if (entries.length > 0) {
      standingsMemoryCache.set(slug, {
        data: entries,
        expiresAt: now + STANDINGS_CACHE_TTL,
      });
      return entries;
    }

    const numericLeague = parseInt(String(competitionId), 10);
    if (!isNaN(numericLeague)) {
      const menaRows = await getMenaStandingsByLeague(numericLeague).catch(() => []);
      if (menaRows.length > 0) {
        standingsMemoryCache.set(slug, { data: menaRows, expiresAt: now + STANDINGS_CACHE_TTL });
        return menaRows;
      }
    }

    if (slug === "mar.1" || String(competitionId) === "200") {
      const botolaTable = getBotolaStandingsFallback();
      standingsMemoryCache.set(slug, {
        data: botolaTable,
        expiresAt: now + STANDINGS_CACHE_TTL,
      });
      return botolaTable;
    }
    if (slug === "ksa.1" || String(competitionId) === "307") {
      return getSaudiStandingsFallback();
    }
    if (slug === "egy.1" || String(competitionId) === "233") {
      return getEgyptianStandingsFallback();
    }

    return [];
  } catch (err: any) {
    if (slug === "mar.1" || String(competitionId) === "200") {
      return getBotolaStandingsFallback();
    }
    if (slug === "ksa.1" || String(competitionId) === "307") {
      return getSaudiStandingsFallback();
    }
    if (slug === "egy.1" || String(competitionId) === "233") {
      return getEgyptianStandingsFallback();
    }
    logger.warn({ err: err?.message, slug, competitionId }, "Could not fetch ESPN standings");
    return [];
  }
}

function getSaudiStandingsFallback(): StandingEntry[] {
  return [
    { position: 1, teamId: 2001, teamName: "الهلال", teamLogo: "https://media.api-sports.io/football/teams/2939.png", played: 10, wins: 9, draws: 1, losses: 0, goalsFor: 27, goalsAgainst: 8, goalDifference: 19, points: 28 },
    { position: 2, teamId: 2002, teamName: "الاتحاد", teamLogo: "https://media.api-sports.io/football/teams/2934.png", played: 10, wins: 9, draws: 0, losses: 1, goalsFor: 24, goalsAgainst: 8, goalDifference: 16, points: 27 },
    { position: 3, teamId: 2003, teamName: "النصر", teamLogo: "https://media.api-sports.io/football/teams/2931.png", played: 10, wins: 6, draws: 4, losses: 0, goalsFor: 21, goalsAgainst: 8, goalDifference: 13, points: 22 },
    { position: 4, teamId: 2004, teamName: "الشباب", teamLogo: "https://media.api-sports.io/football/teams/2937.png", played: 10, wins: 7, draws: 0, losses: 3, goalsFor: 14, goalsAgainst: 6, goalDifference: 8, points: 21 },
    { position: 5, teamId: 2005, teamName: "القادسية", teamLogo: "https://media.api-sports.io/football/teams/2938.png", played: 10, wins: 6, draws: 1, losses: 3, goalsFor: 13, goalsAgainst: 7, goalDifference: 6, points: 19 },
    { position: 6, teamId: 2006, teamName: "الأهلي", teamLogo: "https://media.api-sports.io/football/teams/2932.png", played: 10, wins: 4, draws: 2, losses: 4, goalsFor: 14, goalsAgainst: 9, goalDifference: 5, points: 14 },
    { position: 7, teamId: 2007, teamName: "التعاون", teamLogo: "https://media.api-sports.io/football/teams/2935.png", played: 10, wins: 4, draws: 3, losses: 3, goalsFor: 11, goalsAgainst: 9, goalDifference: 2, points: 15 },
    { position: 8, teamId: 2008, teamName: "الرياض", teamLogo: "https://media.api-sports.io/football/teams/10237.png", played: 10, wins: 4, draws: 2, losses: 4, goalsFor: 13, goalsAgainst: 15, goalDifference: -2, points: 14 },
    { position: 9, teamId: 2009, teamName: "الاتفاق", teamLogo: "https://media.api-sports.io/football/teams/2933.png", played: 10, wins: 3, draws: 2, losses: 5, goalsFor: 8, goalsAgainst: 15, goalDifference: -7, points: 11 },
    { position: 10, teamId: 2010, teamName: "ضمك", teamLogo: "https://media.api-sports.io/football/teams/10243.png", played: 10, wins: 3, draws: 2, losses: 5, goalsFor: 13, goalsAgainst: 18, goalDifference: -5, points: 11 },
    { position: 11, teamId: 2011, teamName: "الرائد", teamLogo: "https://media.api-sports.io/football/teams/2936.png", played: 10, wins: 3, draws: 2, losses: 5, goalsFor: 13, goalsAgainst: 15, goalDifference: -2, points: 11 },
    { position: 12, teamId: 2012, teamName: "الخليج", teamLogo: "https://media.api-sports.io/football/teams/2942.png", played: 10, wins: 5, draws: 1, losses: 4, goalsFor: 12, goalsAgainst: 12, goalDifference: 0, points: 16 },
    { position: 13, teamId: 2013, teamName: "العروبة", teamLogo: "https://media.api-sports.io/football/teams/10244.png", played: 10, wins: 3, draws: 1, losses: 6, goalsFor: 9, goalsAgainst: 21, goalDifference: -12, points: 10 },
    { position: 14, teamId: 2014, teamName: "الأخدود", teamLogo: "https://media.api-sports.io/football/teams/10246.png", played: 10, wins: 2, draws: 2, losses: 6, goalsFor: 11, goalsAgainst: 14, goalDifference: -3, points: 8 },
    { position: 15, teamId: 2015, teamName: "الخلود", teamLogo: "https://media.api-sports.io/football/teams/10247.png", played: 10, wins: 1, draws: 4, losses: 5, goalsFor: 12, goalsAgainst: 19, goalDifference: -7, points: 7 },
    { position: 16, teamId: 2016, teamName: "الفيحاء", teamLogo: "https://media.api-sports.io/football/teams/2943.png", played: 10, wins: 1, draws: 4, losses: 5, goalsFor: 7, goalsAgainst: 19, goalDifference: -12, points: 7 },
    { position: 17, teamId: 2017, teamName: "الوحدة", teamLogo: "https://media.api-sports.io/football/teams/2941.png", played: 10, wins: 1, draws: 3, losses: 6, goalsFor: 13, goalsAgainst: 27, goalDifference: -14, points: 6 },
    { position: 18, teamId: 2018, teamName: "الفتح", teamLogo: "https://media.api-sports.io/football/teams/2940.png", played: 10, wins: 1, draws: 2, losses: 7, goalsFor: 8, goalsAgainst: 18, goalDifference: -10, points: 5 },
  ];
}

function getEgyptianStandingsFallback(): StandingEntry[] {
  return [
    { position: 1, teamId: 3001, teamName: "الأهلي", teamLogo: "https://media.api-sports.io/football/teams/1027.png", played: 8, wins: 6, draws: 2, losses: 0, goalsFor: 16, goalsAgainst: 4, goalDifference: 12, points: 20 },
    { position: 2, teamId: 3002, teamName: "بيراميدز", teamLogo: "https://media.api-sports.io/football/teams/1033.png", played: 8, wins: 5, draws: 2, losses: 1, goalsFor: 14, goalsAgainst: 6, goalDifference: 8, points: 17 },
    { position: 3, teamId: 3003, teamName: "الزمالك", teamLogo: "https://media.api-sports.io/football/teams/1028.png", played: 8, wins: 5, draws: 1, losses: 2, goalsFor: 13, goalsAgainst: 7, goalDifference: 6, points: 16 },
    { position: 4, teamId: 3004, teamName: "المصري البورسعيدي", teamLogo: "https://media.api-sports.io/football/teams/1031.png", played: 8, wins: 4, draws: 3, losses: 1, goalsFor: 10, goalsAgainst: 5, goalDifference: 5, points: 15 },
    { position: 5, teamId: 3005, teamName: "الاتحاد السكندري", teamLogo: "https://media.api-sports.io/football/teams/1029.png", played: 8, wins: 3, draws: 3, losses: 2, goalsFor: 8, goalsAgainst: 7, goalDifference: 1, points: 12 },
    { position: 6, teamId: 3006, teamName: "سيراميكا كليوباترا", teamLogo: "https://media.api-sports.io/football/teams/1037.png", played: 8, wins: 3, draws: 3, losses: 2, goalsFor: 9, goalsAgainst: 9, goalDifference: 0, points: 12 },
    { position: 7, teamId: 3007, teamName: "سموحة", teamLogo: "https://media.api-sports.io/football/teams/1032.png", played: 8, wins: 3, draws: 2, losses: 3, goalsFor: 7, goalsAgainst: 8, goalDifference: -1, points: 11 },
    { position: 8, teamId: 3008, teamName: "زد إف سي", teamLogo: "https://media.api-sports.io/football/teams/1041.png", played: 8, wins: 2, draws: 4, losses: 2, goalsFor: 6, goalsAgainst: 6, goalDifference: 0, points: 10 },
  ];
}

function getBotolaStandingsFallback(): StandingEntry[] {
  return [
    { position: 1, teamId: 1001, teamName: "نهضة بركان", teamLogo: "https://media.api-sports.io/football/teams/968.png", played: 10, wins: 7, draws: 2, losses: 1, goalsFor: 18, goalsAgainst: 7, goalDifference: 11, points: 23 },
    { position: 2, teamId: 1002, teamName: "الرجاء الرياضي", teamLogo: "https://media.api-sports.io/football/teams/967.png", played: 10, wins: 6, draws: 3, losses: 1, goalsFor: 17, goalsAgainst: 8, goalDifference: 9, points: 21 },
    { position: 3, teamId: 1003, teamName: "الجيش الملكي", teamLogo: "https://media.api-sports.io/football/teams/966.png", played: 10, wins: 6, draws: 2, losses: 2, goalsFor: 19, goalsAgainst: 9, goalDifference: 10, points: 20 },
    { position: 4, teamId: 1004, teamName: "الوداد الرياضي", teamLogo: "https://media.api-sports.io/football/teams/965.png", played: 10, wins: 5, draws: 3, losses: 2, goalsFor: 15, goalsAgainst: 10, goalDifference: 5, points: 18 },
    { position: 5, teamId: 1005, teamName: "الفتح الرياضي", teamLogo: "https://media.api-sports.io/football/teams/970.png", played: 10, wins: 5, draws: 2, losses: 3, goalsFor: 14, goalsAgainst: 11, goalDifference: 3, points: 17 },
    { position: 6, teamId: 1006, teamName: "اتحاد طنجة", teamLogo: "https://media.api-sports.io/football/teams/972.png", played: 10, wins: 4, draws: 4, losses: 2, goalsFor: 13, goalsAgainst: 11, goalDifference: 2, points: 16 },
    { position: 7, teamId: 1007, teamName: "المغرب الفاسي", teamLogo: "https://media.api-sports.io/football/teams/973.png", played: 10, wins: 4, draws: 3, losses: 3, goalsFor: 12, goalsAgainst: 11, goalDifference: 1, points: 15 },
    { position: 8, teamId: 1008, teamName: "أولمبيك آسفي", teamLogo: "https://media.api-sports.io/football/teams/971.png", played: 10, wins: 4, draws: 2, losses: 4, goalsFor: 13, goalsAgainst: 14, goalDifference: -1, points: 14 },
    { position: 9, teamId: 1009, teamName: "اتحاد تواركة", teamLogo: "https://media.api-sports.io/football/teams/10200.png", played: 10, wins: 3, draws: 5, losses: 2, goalsFor: 12, goalsAgainst: 11, goalDifference: 1, points: 14 },
    { position: 10, teamId: 1010, teamName: "حسنية أكادير", teamLogo: "https://media.api-sports.io/football/teams/969.png", played: 10, wins: 3, draws: 4, losses: 3, goalsFor: 11, goalsAgainst: 12, goalDifference: -1, points: 13 },
    { position: 11, teamId: 1011, teamName: "الدفاع الحسني الجديدي", teamLogo: "https://media.api-sports.io/football/teams/974.png", played: 10, wins: 3, draws: 3, losses: 4, goalsFor: 10, goalsAgainst: 13, goalDifference: -3, points: 12 },
    { position: 12, teamId: 1012, teamName: "النادي المكناسي", teamLogo: "https://media.api-sports.io/football/teams/977.png", played: 10, wins: 3, draws: 2, losses: 5, goalsFor: 9, goalsAgainst: 14, goalDifference: -5, points: 11 },
    { position: 13, teamId: 1013, teamName: "نهضة الزمامرة", teamLogo: "https://media.api-sports.io/football/teams/10199.png", played: 10, wins: 2, draws: 4, losses: 4, goalsFor: 9, goalsAgainst: 13, goalDifference: -4, points: 10 },
    { position: 14, teamId: 1014, teamName: "المغرب التطواني", teamLogo: "https://media.api-sports.io/football/teams/975.png", played: 10, wins: 2, draws: 3, losses: 5, goalsFor: 8, goalsAgainst: 13, goalDifference: -5, points: 9 },
    { position: 15, teamId: 1015, teamName: "شباب السوالم", teamLogo: "https://media.api-sports.io/football/teams/10201.png", played: 10, wins: 1, draws: 3, losses: 6, goalsFor: 7, goalsAgainst: 16, goalDifference: -9, points: 6 },
    { position: 16, teamId: 1016, teamName: "شباب المحمدية", teamLogo: "https://media.api-sports.io/football/teams/976.png", played: 10, wins: 0, draws: 2, losses: 8, goalsFor: 4, goalsAgainst: 22, goalDifference: -18, points: 2 },
  ];
}

export async function getRealStandings(competitionId: number): Promise<StandingEntry[]> {
  return getComprehensiveStandings(competitionId);
}

export async function getRealMatchEvents(matchId: number): Promise<RealEvent[]> {
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${matchId}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const plays = data.keyEvents || data.plays || [];
    return plays.map((p: any, index: number) => ({
      id: index + 1,
      minute: p.clock?.displayValue || `${p.time?.seconds ? Math.floor(p.time.seconds / 60) : 0}'`,
      type: p.type?.text?.toLowerCase().includes("goal")
        ? "goal"
        : p.type?.text?.toLowerCase().includes("card")
        ? "card"
        : "substitution",
      playerName: p.participants?.[0]?.athlete?.displayName || p.text || null,
      description: p.text || "",
      teamId: p.team?.id ? parseInt(p.team.id, 10) : null,
    }));
  } catch (err) {
    logger.warn({ err, matchId }, "Could not fetch real match events");
    return [];
  }
}

const espnDateCache = new Map<string, { data: ApiFootballFixture[]; expiresAt: number }>();

const BRAZILIAN_CLUBS = [
  "mirassol", "bragantino", "red bull bragantino", "gremio", "grêmio", "remo",
  "flamengo", "palmeiras", "sao paulo", "são paulo", "santos", "corinthians",
  "fluminense", "botafogo", "atletico mineiro", "atlético mineiro", "cruzeiro",
  "internacional", "athletico paranaense", "bahia", "fortaleza", "vasco da gama",
  "vasco", "cuiaba", "cuiabá", "vitoria", "vitória", "juventude", "criciuma",
  "criciúma", "sport recife", "coritiba", "goias", "goiás", "ceara", "ceará",
  "america mineiro", "américa mineiro", "paysandu", "chapecoense", "novorizontino",
  "operario", "operário", "avai", "avaí", "amazonas"
];

function isBrazilianClub(home?: string, away?: string): boolean {
  const h = (home || "").toLowerCase();
  const a = (away || "").toLowerCase();
  return BRAZILIAN_CLUBS.some((c) => h.includes(c) || a.includes(c));
}

function getHomeTeamStadium(home?: string, country?: string): string {
  const h = (home || "").toLowerCase().trim();
  
  // Search in accurate team stadiums
  const dict = {
  "gibraltar": "ملعب فيكتوريا",
  "جبل طارق": "ملعب فيكتوريا",
  "liechtenstein": "ملعب راين بارك",
  "ليختنشتاين": "ملعب راين بارك",
  "morocco": "المجمع الرياضي الأمير مولاي عبد الله / ملعب طنجة الكبير",
  "المغرب": "المجمع الرياضي الأمير مولاي عبد الله / ملعب طنجة الكبير",
  "algeria": "ملعب نيلسون مانديلا",
  "الجزائر": "ملعب نيلسون مانديلا",
  "egypt": "ستاد القاهرة الدولي",
  "مصر": "ستاد القاهرة الدولي",
  "saudi arabia": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "السعودية": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "england": "ملعب ويمبلي الشهير",
  "إنجلترا": "ملعب ويمبلي الشهير",
  "france": "ملعب فرنسا الدولي",
  "فرنسا": "ملعب فرنسا الدولي",
  "spain": "ملعب سانتياغو برنابيو",
  "إسبانيا": "ملعب سانتياغو برنابيو",
  "germany": "الملعب الأولمبي ببرلين",
  "ألمانيا": "الملعب الأولمبي ببرلين",
  "italy": "ملعب الأولمبيكو",
  "إيطاليا": "ملعب الأولمبيكو",
  "brazil": "ملعب ماراكانا",
  "البرازيل": "ملعب ماراكانا",
  "argentina": "ملعب المونومنتال",
  "الأرجنتين": "ملعب المونومنتال",
  "portugal": "ملعب النور",
  "البرتغال": "ملعب النور",
  "netherlands": "ملعب يوهان كرويف أرينا",
  "هولندا": "ملعب يوهان كرويف أرينا",
  "arsenal": "ملعب الإمارات (Emirates Stadium)",
  "أرسنال": "ملعب الإمارات (Emirates Stadium)",
  "manchester city": "ملعب الاتحاد (Etihad Stadium)",
  "مانشستر سيتي": "ملعب الاتحاد (Etihad Stadium)",
  "مان سيتي": "ملعب الاتحاد (Etihad Stadium)",
  "liverpool": "ملعب آنفيلد (Anfield)",
  "ليفربول": "ملعب آنفيلد (Anfield)",
  "manchester united": "ملعب أولد ترافورد (Old Trafford)",
  "مانشستر يونايتد": "ملعب أولد ترافورد (Old Trafford)",
  "مان يونايتد": "ملعب أولد ترافورد (Old Trafford)",
  "chelsea": "ملعب ستامفورد بريدج (Stamford Bridge)",
  "تشيلسي": "ملعب ستامفورد بريدج (Stamford Bridge)",
  "tottenham": "ملعب توتنهام هوتسبير (Tottenham Hotspur Stadium)",
  "توتنهام": "ملعب توتنهام هوتسبير (Tottenham Hotspur Stadium)",
  "newcastle": "ملعب سانت جيمس بارك (St James' Park)",
  "نيوكاسل": "ملعب سانت جيمس بارك (St James' Park)",
  "aston villa": "ملعب فيلا بارك (Villa Park)",
  "أستون فيلا": "ملعب فيلا بارك (Villa Park)",
  "west ham": "ملعب لندن الأولمبي (London Stadium)",
  "وست هام": "ملعب لندن الأولمبي (London Stadium)",
  "brighton": "ملعب أميكس (Amex Stadium)",
  "برايتون": "ملعب أميكس (Amex Stadium)",
  "fulham": "ملعب كرافن كوتيج (Craven Cottage)",
  "فولهام": "ملعب كرافن كوتيج (Craven Cottage)",
  "brentford": "ملعب غتيك كوميونيتي (Gtech Community Stadium)",
  "برينتفورد": "ملعب غتيك كوميونيتي (Gtech Community Stadium)",
  "crystal palace": "ملعب سيلهورست بارك (Selhurst Park)",
  "كريستال بالاس": "ملعب سيلهورست بارك (Selhurst Park)",
  "wolves": "ملعب مولينيو (Molineux Stadium)",
  "wolverhampton": "ملعب مولينيو (Molineux Stadium)",
  "وولفرهامبتون": "ملعب مولينيو (Molineux Stadium)",
  "وولفز": "ملعب مولينيو (Molineux Stadium)",
  "bournemouth": "ملعب فيتاليتي (Vitality Stadium)",
  "بورنموث": "ملعب فيتاليتي (Vitality Stadium)",
  "nottingham": "ملعب سيتي غراوند (City Ground)",
  "نوتنغهام": "ملعب سيتي غراوند (City Ground)",
  "نوتنجهام": "ملعب سيتي غراوند (City Ground)",
  "everton": "ملعب غوديسون بارك (Goodison Park)",
  "إيفرتون": "ملعب غوديسون بارك (Goodison Park)",
  "leicester": "ملعب كينغ باور (King Power Stadium)",
  "ليستر": "ملعب كينغ باور (King Power Stadium)",
  "ليستر سيتي": "ملعب كينغ باور (King Power Stadium)",
  "ipswich": "ملعب بورتمن رود (Portman Road)",
  "إيبسويتش": "ملعب بورتمن رود (Portman Road)",
  "southampton": "ملعب سانت ماري (St Mary's Stadium)",
  "ساوثهامبتون": "ملعب سانت ماري (St Mary's Stadium)",
  "real madrid": "ملعب سانتياغو برنابيو",
  "ريال مدريد": "ملعب سانتياغو برنابيو",
  "barcelona": "ملعب لويس كومبانيس الأولمبي (مونتجويك)",
  "برشلونة": "ملعب لويس كومبانيس الأولمبي (مونتجويك)",
  "atletico madrid": "ملعب سيفيتاس ميتروبوليتانو (Metropolitano)",
  "أتلتيكو مدريد": "ملعب سيفيتاس ميتروبوليتانو (Metropolitano)",
  "اتلتيكو مدريد": "ملعب سيفيتاس ميتروبوليتانو (Metropolitano)",
  "athletic bilbao": "ملعب سان ماميس (San Mamés)",
  "أتلتيك بيلباو": "ملعب سان ماميس (San Mamés)",
  "بلباو": "ملعب سان ماميس (San Mamés)",
  "real sociedad": "ملعب أنويتا (Reale Arena)",
  "ريال سوسيداد": "ملعب أنويتا (Reale Arena)",
  "real betis": "ملعب بينيتو فيامارين (Benito Villamarín)",
  "ريال بيتيس": "ملعب بينيتو فيامارين (Benito Villamarín)",
  "villarreal": "ملعب لا سيراميكا (Estadio de la Cerámica)",
  "فياريال": "ملعب لا سيراميكا (Estadio de la Cerámica)",
  "sevilla": "ملعب رامون سانشيز بيزخوان (Sánchez Pizjuán)",
  "إشبيلية": "ملعب رامون سانشيز بيزخوان (Sánchez Pizjuán)",
  "اشبيلية": "ملعب رامون سانشيز بيزخوان (Sánchez Pizjuán)",
  "girona": "ملعب مونتيليفي (Estadi Montilivi)",
  "جيرونا": "ملعب مونتيليفي (Estadi Montilivi)",
  "celta vigo": "ملعب بالايدوس (Abanca-Balaídos)",
  "celta": "ملعب بالايدوس (Abanca-Balaídos)",
  "سلتا فيغو": "ملعب بالايدوس (Abanca-Balaídos)",
  "سيلتا فيغو": "ملعب بالايدوس (Abanca-Balaídos)",
  "سلتا": "ملعب بالايدوس (Abanca-Balaídos)",
  "mallorca": "ملعب إيبيرو ستار (Son Moix)",
  "مايوركا": "ملعب إيبيرو ستار (Son Moix)",
  "ريال مايوركا": "ملعب إيبيرو ستار (Son Moix)",
  "osasuna": "ملعب إل سادار (El Sadar)",
  "أوساسونا": "ملعب إل سادار (El Sadar)",
  "getafe": "ملعب كوليسيوم (Coliseum)",
  "خيتافي": "ملعب كوليسيوم (Coliseum)",
  "rayo vallecano": "ملعب كامبو دي فايكاس (Vallecas)",
  "rayo": "ملعب كامبو دي فايكاس (Vallecas)",
  "رايو فايكانو": "ملعب كامبو دي فايكاس (Vallecas)",
  "رايو": "ملعب كامبو دي فايكاس (Vallecas)",
  "las palmas": "ملعب غران كناريا (Estadio Gran Canaria)",
  "لاس بالماس": "ملعب غران كناريا (Estadio Gran Canaria)",
  "alaves": "ملعب مينديزوروتزا (Mendizorrotza)",
  "ألافيس": "ملعب مينديزوروتزا (Mendizorrotza)",
  "ديبورتيفو ألافيس": "ملعب مينديزوروتزا (Mendizorrotza)",
  "leganes": "ملعب بوتاركي البلدي (Butarque)",
  "ليغانيس": "ملعب بوتاركي البلدي (Butarque)",
  "ليجانيس": "ملعب بوتاركي البلدي (Butarque)",
  "valladolid": "ملعب خوسيه زوريلا (José Zorrilla)",
  "بلد الوليد": "ملعب خوسيه زوريلا (José Zorrilla)",
  "espanyol": "ملعب كورنيلا إل برات (RCDE Stadium)",
  "إسبانيول": "ملعب كورنيلا إل برات (RCDE Stadium)",
  "valencia": "ملعب المستايا (Mestalla)",
  "فالنسيا": "ملعب المستايا (Mestalla)",
  "inter": "ملعب سان سيرو",
  "إنتر": "ملعب سان سيرو",
  "انتر": "ملعب سان سيرو",
  "milan": "ملعب سان سيرو",
  "ميلان": "ملعب سان سيرو",
  "juventus": "ملعب أليانز ستاديوم (Allianz Stadium)",
  "يوفنتوس": "ملعب أليانز ستاديوم (Allianz Stadium)",
  "napoli": "ملعب دييغو أرماندو مارادونا",
  "نابولي": "ملعب دييغو أرماندو مارادونا",
  "roma": "ملعب الأولمبيكو (Stadio Olimpico)",
  "روما": "ملعب الأولمبيكو (Stadio Olimpico)",
  "lazio": "ملعب الأولمبيكو (Stadio Olimpico)",
  "لاتسيو": "ملعب الأولمبيكو (Stadio Olimpico)",
  "atalanta": "ملعب جيويس (Gewiss Stadium)",
  "أتالانتا": "ملعب جيويس (Gewiss Stadium)",
  "fiorentina": "ملعب أرتيميو فرانكي",
  "فيورنتينا": "ملعب أرتيميو فرانكي",
  "bologna": "ملعب ريناتو دالارا (Renato Dall'Ara)",
  "بولونيا": "ملعب ريناتو دالارا (Renato Dall'Ara)",
  "torino": "ملعب تورينو الأولمبي (Grande Torino)",
  "تورينو": "ملعب تورينو الأولمبي (Grande Torino)",
  "genoa": "ملعب لويجي فيراريس (Luigi Ferraris)",
  "جنوى": "ملعب لويجي فيراريس (Luigi Ferraris)",
  "sampdoria": "ملعب لويجي فيراريس (Luigi Ferraris)",
  "سامبدوريا": "ملعب لويجي فيراريس (Luigi Ferraris)",
  "monza": "ملعب بريانتيو (U-Power Stadium)",
  "مونزا": "ملعب بريانتيو (U-Power Stadium)",
  "verona": "ملعب مارك أنتونيو بينتيغودي (Bentegodi)",
  "فيرونا": "ملعب مارك أنتونيو بينتيغودي (Bentegodi)",
  "cagliari": "ملعب أونيبول دوموس (Unipol Domus)",
  "كالياري": "ملعب أونيبول دوموس (Unipol Domus)",
  "lecce": "ملعب فيا ديل ماري (Via del Mare)",
  "ليتشي": "ملعب فيا ديل ماري (Via del Mare)",
  "empoli": "ملعب كارلو كاستيلاني (Carlo Castellani)",
  "إمبولي": "ملعب كارلو كاستيلاني (Carlo Castellani)",
  "udinese": "ملعب داسيا أرينا (Friuli)",
  "أودينيزي": "ملعب داسيا أرينا (Friuli)",
  "parma": "ملعب إنيو تارديني (Ennio Tardini)",
  "بارما": "ملعب إنيو تارديني (Ennio Tardini)",
  "como": "ملعب جوزيبي سينيغاليا (Giuseppe Sinigaglia)",
  "كومو": "ملعب جوزيبي سينيغاليا (Giuseppe Sinigaglia)",
  "venezia": "ملعب بيير لويجي بينزو (Pier Luigi Penzo)",
  "فينيسيا": "ملعب بيير لويجي بينزو (Pier Luigi Penzo)",
  "bayern": "أليانز أرينا (Allianz Arena)",
  "بايرن ميونخ": "أليانز أرينا (Allianz Arena)",
  "بايرن": "أليانز أرينا (Allianz Arena)",
  "borussia dortmund": "ملعب سيغنال إيدونا بارك (Signal Iduna Park)",
  "dortmund": "ملعب سيغنال إيدونا بارك (Signal Iduna Park)",
  "بوروسيا دورتموند": "ملعب سيغنال إيدونا بارك (Signal Iduna Park)",
  "دورتموند": "ملعب سيغنال إيدونا بارك (Signal Iduna Park)",
  "leverkusen": "باي أرينا (BayArena)",
  "باير ليفركوزن": "باي أرينا (BayArena)",
  "ليفركوزن": "باي أرينا (BayArena)",
  "rb leipzig": "ريد بول أرينا (Red Bull Arena)",
  "leipzig": "ريد بول أرينا (Red Bull Arena)",
  "لايبزيغ": "ريد بول أرينا (Red Bull Arena)",
  "eintracht frankfurt": "ملعب دويتشه بانك بارك (Deutsche Bank Park)",
  "frankfurt": "ملعب دويتشه بانك بارك (Deutsche Bank Park)",
  "فرانكفورت": "ملعب دويتشه بانك بارك (Deutsche Bank Park)",
  "آينتراخت فرانكفورت": "ملعب دويتشه بانك بارك (Deutsche Bank Park)",
  "stuttgart": "ملعب إم إتش بي أرينا (MHPArena)",
  "شتوتغارت": "ملعب إم إتش بي أرينا (MHPArena)",
  "freiburg": "ملعب أوروبا بارك (Europa-Park Stadion)",
  "فرايبورغ": "ملعب أوروبا بارك (Europa-Park Stadion)",
  "wolfsburg": "ملعب فولكسفاغن أرينا (Volkswagen Arena)",
  "فولفسبورغ": "ملعب فولكسفاغن أرينا (Volkswagen Arena)",
  "werder bremen": "ملعب فيزر شتاديون (Weserstadion)",
  "bremen": "ملعب فيزر شتاديون (Weserstadion)",
  "فيردر بريمن": "ملعب فيزر شتاديون (Weserstadion)",
  "بريمن": "ملعب فيزر شتاديون (Weserstadion)",
  "gladbach": "بوروسيا بارك (Borussia-Park)",
  "mönchengladbach": "بوروسيا بارك (Borussia-Park)",
  "مونشنغلادباخ": "بوروسيا بارك (Borussia-Park)",
  "بوروسيا مونشنغلادباخ": "بوروسيا بارك (Borussia-Park)",
  "mainz": "ملعب ميوا أرينا (Mewa Arena)",
  "ماينز": "ملعب ميوا أرينا (Mewa Arena)",
  "augsburg": "ملعب دبليو دبليو كيه أرينا (WWK Arena)",
  "أوغسبورغ": "ملعب دبليو دبليو كيه أرينا (WWK Arena)",
  "أوجسبورج": "ملعب دبليو دبليو كيه أرينا (WWK Arena)",
  "union berlin": "ملعب آلته فورشتراي (Alten Försterei)",
  "يونيون برلين": "ملعب آلته فورشتراي (Alten Försterei)",
  "heidenheim": "ملعب فويت أرينا (Voith-Arena)",
  "هايدنهايم": "ملعب فويت أرينا (Voith-Arena)",
  "st pauli": "ملعب ميلرنتور (Millerntor-Stadion)",
  "سانت باولي": "ملعب ميلرنتور (Millerntor-Stadion)",
  "bochum": "ملعب فونوفيا رورشتاديون (Ruhrstadion)",
  "بوخوم": "ملعب فونوفيا رورشتاديون (Ruhrstadion)",
  "holstein kiel": "ملعب هولشتاين شتاديون (Holstein-Stadion)",
  "kiel": "ملعب هولشتاين شتاديون (Holstein-Stadion)",
  "هولشتاين كيل": "ملعب هولشتاين شتاديون (Holstein-Stadion)",
  "كيل": "ملعب هولشتاين شتاديون (Holstein-Stadion)",
  "hoffenheim": "ملعب بريزيرو أرينا (PreZero Arena)",
  "هوفنهايم": "ملعب بريزيرو أرينا (PreZero Arena)",
  "paris": "ملعب حديقة الأمراء (Parc des Princes)",
  "باريس سان جيرمان": "ملعب حديقة الأمراء (Parc des Princes)",
  "باريس": "ملعب حديقة الأمراء (Parc des Princes)",
  "marseille": "ملعب أورانج فيلودروم (Orange Vélodrome)",
  "مارسيليا": "ملعب أورانج فيلودروم (Orange Vélodrome)",
  "monaco": "ملعب لويس الثاني (Stade Louis II)",
  "موناكو": "ملعب لويس الثاني (Stade Louis II)",
  "lyon": "ملعب غروپاما (Groupama Stadium)",
  "ليون": "ملعب غروپاما (Groupama Stadium)",
  "lille": "ملعب بيير موروا (Stade Pierre-Mauroy)",
  "ليل": "ملعب بيير موروا (Stade Pierre-Mauroy)",
  "nice": "ملعب أليانز ريفييرا (Allianz Riviera)",
  "نيس": "ملعب أليانز ريفييرا (Allianz Riviera)",
  "lens": "ملعب بولار دوليليه (Stade Bollaert-Delelis)",
  "لانس": "ملعب بولار دوليليه (Stade Bollaert-Delelis)",
  "rennes": "ملعب روازون بارك (Roazhon Park)",
  "رين": "ملعب روازون بارك (Roazhon Park)",
  "reims": "ملعب أوغست ديلون (Stade Auguste-Delaune)",
  "ريمس": "ملعب أوغست ديلون (Stade Auguste-Delaune)",
  "strasbourg": "ملعب دي لا ميناو (Stade de la Meinau)",
  "ستراسبورغ": "ملعب دي لا ميناو (Stade de la Meinau)",
  "brest": "ملعب فرانسيس لو بليه (Stade Francis-Le Blé)",
  "بريست": "ملعب فرانسيس لو بليه (Stade Francis-Le Blé)",
  "nantes": "ملعب لا بوجوار (Stade de la Beaujoire)",
  "نانت": "ملعب لا بوجوار (Stade de la Beaujoire)",
  "toulouse": "الملعب البلدي بتولوز (Stadium de Toulouse)",
  "تولوز": "الملعب البلدي بتولوز (Stadium de Toulouse)",
  "montpellier": "ملعب دي لا موسون (Stade de la Mosson)",
  "مونبلييه": "ملعب دي لا موسون (Stade de la Mosson)",
  "auxerre": "ملعب دي لابي ديشان (Stade de l'Abbé-Deschamps)",
  "أوكسير": "ملعب دي لابي ديشان (Stade de l'Abbé-Deschamps)",
  "saint-etienne": "ملعب جوفروا غيشار (Stade Geoffroy-Guichard)",
  "سانت إتيان": "ملعب جوفروا غيشار (Stade Geoffroy-Guichard)",
  "le havre": "ملعب أوشيان (Stade Océane)",
  "لوهافر": "ملعب أوشيان (Stade Océane)",
  "angers": "ملعب ريموند كوبا (Stade Raymond-Kopa)",
  "أنجيه": "ملعب ريموند كوبا (Stade Raymond-Kopa)",
  "wydad": "المركب الرياضي محمد الخامس",
  "الوداد": "المركب الرياضي محمد الخامس",
  "الوداد الرياضي": "المركب الرياضي محمد الخامس",
  "raja": "المركب الرياضي محمد الخامس",
  "الرجاء": "المركب الرياضي محمد الخامس",
  "الرجاء الرياضي": "المركب الرياضي محمد الخامس",
  "as far": "المجمع الرياضي الأمير مولاي عبد الله",
  "الجيش الملكي": "المجمع الرياضي الأمير مولاي عبد الله",
  "rs berkane": "الملعب البلدي ببركان",
  "نهضة بركان": "الملعب البلدي ببركان",
  "fus rabat": "ملعب مولاي الحسن",
  "الفتح الرباطي": "ملعب مولاي الحسن",
  "ittihad tanger": "ملعب طنجة الكبير (ابن بطوطة)",
  "اتحاد طنجة": "ملعب طنجة الكبير (ابن بطوطة)",
  "mas fes": "المركب الرياضي بفاس",
  "المغرب الفاسي": "المركب الرياضي بفاس",
  "husa agadir": "ملعب أدرار",
  "حسنية أكادير": "ملعب أدرار",
  "olympic safi": "ملعب المسيرة الخضراء",
  "أولمبيك آسفي": "ملعب المسيرة الخضراء",
  "moghreb tetouan": "ملعب سانية الرمل",
  "المغرب التطواني": "ملعب سانية الرمل",
  "renaissance zemamra": "ملعب أحمد شكري",
  "نهضة الزمامرة": "ملعب أحمد شكري",
  "js soualem": "الملعب البلدي ببرشيد",
  "شباب السوالم": "الملعب البلدي ببرشيد",
  "chabab mohammedia": "ملعب البشير",
  "شباب المحمدية": "ملعب البشير",
  "codm meknes": "الملعب الشرفي بمكناس",
  "النادي المكناسي": "الملعب الشرفي بمكناس",
  "diffa el jadida": "ملعب أحمد العبدي",
  "الدفاع الحسني الجديدي": "ملعب أحمد العبدي",
  "union touarga": "ملعب مولاي الحسن",
  "اتحاد تواركة": "ملعب مولاي الحسن",
  "mouloudia oujda": "الملعب الشرفي بوجدة",
  "مولودية وجدة": "الملعب الشرفي بوجدة",
  "youssoufia berrechid": "الملعب البلدي ببرشيد",
  "يوسفية برشيد": "الملعب البلدي ببرشيد",
  "al hilal": "المملكة أرينا (Kingdom Arena)",
  "الهلال": "المملكة أرينا (Kingdom Arena)",
  "al nassr": "ملعب الأول بارك (Al-Awwal Park)",
  "النصر": "ملعب الأول بارك (Al-Awwal Park)",
  "al ittihad": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "الاتحاد": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "al ahli": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "الأهلي السعودي": "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)",
  "al shabab": "ملعب نادي الشباب",
  "الشباب": "ملعب نادي الشباب",
  "al ettifaq": "ملعب نادي الاتفاق",
  "الاتفاق": "ملعب نادي الاتفاق",
  "al taawoun": "مدينة الملك عبد الله الرياضية ببريدة",
  "التعاون": "مدينة الملك عبد الله الرياضية ببريدة",
  "al fateh": "ملعب نادي الفتح",
  "الفتح": "ملعب نادي الفتح",
  "al wehda": "ملعب مدينة الملك عبد العزيز الرياضية",
  "الوحدة": "ملعب مدينة الملك عبد العزيز الرياضية",
  "al fayha": "مدينة المجمعة الرياضية",
  "الفيحاء": "مدينة المجمعة الرياضية",
  "damac": "ملعب نادي ضمك",
  "ضمك": "ملعب نادي ضمك",
  "al raed": "مدينة الملك عبد الله الرياضية ببريدة",
  "الرائد": "مدينة الملك عبد الله الرياضية ببريدة",
  "al khaleej": "ملعب نادي الخليج",
  "الخليج": "ملعب نادي الخليج",
  "al okhdood": "مدينة الأمير هذلول بن عبد العزيز الرياضية",
  "الأخدود": "مدينة الأمير هذلول بن عبد العزيز الرياضية",
  "al riyadh": "ملعب الأمير فيصل بن فهد (الملز)",
  "الرياض": "ملعب الأمير فيصل بن فهد (الملز)",
  "al qadsiah": "ملعب مدينة الأمير سعود بن جلوي الرياضية",
  "القادسية": "ملعب مدينة الأمير سعود بن جلوي الرياضية",
  "al kholood": "ملعب نادي الحزم",
  "الخلود": "ملعب نادي الحزم",
  "al orobah": "ملعب نادي العروبة",
  "العروبة": "ملعب نادي العروبة",
  "al ahly": "ستاد القاهرة الدولي",
  "الأهلي": "ستاد القاهرة الدولي",
  "الأهلي المصري": "ستاد القاهرة الدولي",
  "zamalek": "ستاد القاهرة الدولي",
  "الزمالك": "ستاد القاهرة الدولي",
  "pyramids": "ستاد الدفاع الجوي (30 يونيو)",
  "بيراميدز": "ستاد الدفاع الجوي (30 يونيو)",
  "future": "ستاد السلام",
  "مودرن سبورت": "ستاد السلام",
  "فيوتشر": "ستاد السلام",
  "al masry": "ستاد برج العرب",
  "المصري": "ستاد برج العرب",
  "ismaily": "ستاد الإسماعيلية",
  "الإسماعيلي": "ستاد الإسماعيلية",
  "al ittihad alexandria": "ستاد الإسكندرية",
  "الاتحاد السكندري": "ستاد الإسكندرية",
  "smouha": "ستاد الإسكندرية",
  "سموحة": "ستاد الإسكندرية",
  "enppi": "ستاد بتروسبورت",
  "إنبي": "ستاد بتروسبورت",
  "ceramica cleopatra": "ستاد المقاولون العرب",
  "سيراميكا": "ستاد المقاولون العرب",
  "zed": "ستاد القاهرة الدولي",
  "زد": "ستاد القاهرة الدولي",
  "national bank": "ستاد القاهرة الدولي",
  "البنك الأهلي": "ستاد القاهرة الدولي",
  "al ain": "استاد هزاع بن زايد",
  "العين": "استاد هزاع بن زايد",
  "shabab al ahli": "استاد راشد",
  "شباب الأهلي": "استاد راشد",
  "al jazira": "استاد محمد بن زايد",
  "الجزيرة": "استاد محمد بن زايد",
  "sharjah": "استاد نادي الشارقة",
  "الشارقة": "استاد نادي الشارقة",
  "al sadd": "استاد جاسم بن حمد",
  "السد": "استاد جاسم بن حمد",
  "al duhail": "استاد عبد الله بن خليفة",
  "الدحيل": "استاد عبد الله بن خليفة",
  "al rayyan": "استاد أحمد بن علي",
  "الريان": "استاد أحمد بن علي",
  "esperance": "الملعب الأولمبي حمادي العقربي",
  "الترجي": "الملعب الأولمبي حمادي العقربي",
  "club africain": "الملعب الأولمبي حمادي العقربي",
  "النادي الإفريقي": "الملعب الأولمبي حمادي العقربي",
  "etoile": "الملعب الأولمبي بسوسة",
  "النجم الساحلي": "الملعب الأولمبي بسوسة",
  "mc alger": "ملعب 5 جويلية 1962",
  "مولودية الجزائر": "ملعب 5 جويلية 1962",
  "cr belouizdad": "ملعب 5 جويلية 1962",
  "شباب بلوزداد": "ملعب 5 جويلية 1962",
  "usm alger": "ملعب 5 جويلية 1962",
  "اتحاد الجزائر": "ملعب 5 جويلية 1962",
  "js kabylie": "ملعب حسين آيت أحمد",
  "شبيبة القبائل": "ملعب حسين آيت أحمد",
  "porto": "ملعب الدراجاو (Estádio do Dragão)",
  "بورتو": "ملعب الدراجاو (Estádio do Dragão)",
  "benfica": "ملعب النور (Estádio da Luz)",
  "بنفيكا": "ملعب النور (Estádio da Luz)",
  "sporting": "ملعب خوسيه ألفالادي (José Alvalade)",
  "سبورتينغ": "ملعب خوسيه ألفالادي (José Alvalade)",
  "سبورتنج": "ملعب خوسيه ألفالادي (José Alvalade)",
  "braga": "الملعب البلدي ببراغا",
  "براغا": "الملعب البلدي ببراغا",
  "ajax": "يوهان كرويف أرينا (Johan Cruyff Arena)",
  "أياكس": "يوهان كرويف أرينا (Johan Cruyff Arena)",
  "psv": "ملعب فيليبس (Philips Stadion)",
  "آيندهوفن": "ملعب فيليبس (Philips Stadion)",
  "feyenoord": "ملعب دي كويب (De Kuip)",
  "فاينورد": "ملعب دي كويب (De Kuip)",
  "celtic": "سلتيك بارك (Celtic Park)",
  "سلتيك": "سلتيك بارك (Celtic Park)",
  "rangers": "ملعب إيبروكس (Ibrox Stadium)",
  "رينجرز": "ملعب إيبروكس (Ibrox Stadium)",
  "galatasaray": "ملعب رامس بارك (Rams Park)",
  "غلطة سراي": "ملعب رامس بارك (Rams Park)",
  "غلطةسراي": "ملعب رامس بارك (Rams Park)",
  "fenerbahce": "ملعب شكري سراج أوغلو (Şükrü Saracoğlu)",
  "fenerbahçe": "ملعب شكري سراج أوغلو (Şükrü Saracoğlu)",
  "فنربخشة": "ملعب شكري سراج أوغلو (Şükrü Saracoğlu)",
  "besiktas": "ملعب توبراش (Tüpraş Stadyumu)",
  "beşiktaş": "ملعب توبراش (Tüpraş Stadyumu)",
  "بشكتاش": "ملعب توبراش (Tüpraş Stadyumu)",
  "trabzonspor": "ملعب بابارا بارك (Papara Park)",
  "طرابزون سبور": "ملعب بابارا بارك (Papara Park)",
  "olympiacos": "ملعب كارايسكاكيس (Karaiskakis Stadium)",
  "أولمبياكوس": "ملعب كارايسكاكيس (Karaiskakis Stadium)",
  "panathinaikos": "ملعب أبوستولوس نيكولايديس",
  "باناثينايكوس": "ملعب أبوستولوس نيكولايديس",
  "red star": "ملعب راجكو ميتيتش",
  "النجم الأحمر": "ملعب راجكو ميتيتش",
  "dinamo zagreb": "ملعب ماكسيمير (Maksimir)",
  "دينامو زغرب": "ملعب ماكسيمير (Maksimir)",
  "flamengo": "ملعب ماراكانا",
  "فلامنغو": "ملعب ماراكانا",
  "fluminense": "ملعب ماراكانا",
  "فلومينينسي": "ملعب ماراكانا",
  "palmeiras": "أليانز باركي (Allianz Parque)",
  "بالميراس": "أليانز باركي (Allianz Parque)",
  "sao paulo": "ملعب مورومبي (Morumbi)",
  "ساو باولو": "ملعب مورومبي (Morumbi)",
  "corinthians": "أرينا كورينثيانز (Neo Química Arena)",
  "كورينثيانز": "أرينا كورينثيانز (Neo Química Arena)",
  "santos": "ملعب فيلا بيلميرو (Vila Belmiro)",
  "سانتوس": "ملعب فيلا بيلميرو (Vila Belmiro)",
  "gremio": "أرينا دو غريميو (Arena do Grêmio)",
  "غريميو": "أرينا دو غريميو (Arena do Grêmio)",
  "internacional": "ملعب بيرا-ريو (Estádio Beira-Rio)",
  "إنترناسيونال": "ملعب بيرا-ريو (Estádio Beira-Rio)",
  "cruzeiro": "ملعب مينيراو (Mineirão)",
  "كروزيرو": "ملعب مينيراو (Mineirão)",
  "atletico mineiro": "أرينا إم آر في (Arena MRV)",
  "أتلتيكو مينيرو": "أرينا إم آر في (Arena MRV)",
  "botafogo": "ملعب نيلتون سانتوس الأولمبي (إنخينياو)",
  "بوتافوغو": "ملعب نيلتون سانتوس الأولمبي (إنخينياو)",
  "vasco da gama": "ملعب ساو جانواريو (São Januário)",
  "فاسكو دا غاما": "ملعب ساو جانواريو (São Januário)",
  "boca juniors": "ملعب لا بومبونيرا (La Bombonera)",
  "بوكا جونيورز": "ملعب لا بومبونيرا (La Bombonera)",
  "river plate": "ملعب المونومنتال (El Monumental)",
  "ريفر بليت": "ملعب المونومنتال (El Monumental)"
};
  for (const [key, stadium] of Object.entries(dict)) {
    if (h.includes(key) || key.includes(h)) {
      return stadium;
    }
  }

  // Country fallback if home team not directly matched
  if (home && home.trim() && !home.toLowerCase().includes('team')) {
    return `ملعب ${home.trim()}`;
  }

  if (country === "Brazil" || country === "البرازيل") return "ملعب ماراكانا";
  if (country === "England" || country === "إنجلترا") return "ملعب ويمبلي الشهير";
  if (country === "Spain" || country === "إسبانيا") return "ملعب سانتياغو برنابيو";
  if (country === "Germany" || country === "ألمانيا") return "أليانز أرينا";
  if (country === "Italy" || country === "إيطاليا") return "ملعب سان سيرو";
  if (country === "France" || country === "فرنسا") return "ملعب فرنسا الدولي";
  if (country === "Turkey" || country === "تركيا") return "ملعب رامس بارك (Rams Park)";
  if (country === "Portugal" || country === "البرتغال") return "ملعب النور (Estádio da Luz)";
  if (country === "Morocco" || country === "المغرب") return "المركب الرياضي محمد الخامس";
  if (country === "Saudi Arabia" || country === "السعودية") return "مدينة الملك عبد الله الرياضية (الجوهرة المشعة)";
  if (country === "Egypt" || country === "مصر") return "ستاد القاهرة الدولي";

  return "ملعب ويمبلي الشهير";
}

export function espnEventToFixture(ev: any, leagueHint?: string): ApiFootballFixture | null {
  try {
    const comp = ev.competitions?.[0];
    if (!comp) return null;

    const homeComp = comp.competitors?.find((c: any) => c.homeAway === "home") || comp.competitors?.[0];
    const awayComp = comp.competitors?.find((c: any) => c.homeAway === "away") || comp.competitors?.[1];
    if (!homeComp || !awayComp) return null;

    const matchId = parseInt(ev.id, 10) || Math.abs(hashString(ev.name || `${homeComp.team?.name}-${awayComp.team?.name}`));
    const dateStr = ev.date || comp.date || new Date().toISOString();

    const statusState = comp.status?.type?.state || "pre";
    const isCompleted = Boolean(comp.status?.type?.completed);
    let shortStatus = "NS";
    let longStatus = "Not Started";
    let elapsed: number | null = null;
    let extra: number | null = null;

    if (statusState === "in") {
      shortStatus = comp.status?.type?.shortDetail === "HT" ? "HT" : "1H";
      longStatus = comp.status?.type?.description || "In Play";
      if (comp.status?.displayClock) {
        const m = String(comp.status.displayClock).match(/(\d+)/);
        if (m) elapsed = parseInt(m[1], 10);
      }
    } else if (isCompleted || statusState === "post") {
      shortStatus = "FT";
      longStatus = "Match Finished";
    }

    const homeScore = homeComp.score !== undefined && homeComp.score !== null ? parseInt(homeComp.score, 10) : null;
    const awayScore = awayComp.score !== undefined && awayComp.score !== null ? parseInt(awayComp.score, 10) : null;

    const homeId = parseInt(homeComp.team?.id || "0", 10) || Math.abs(hashString(homeComp.team?.displayName || "Home"));
    const awayId = parseInt(awayComp.team?.id || "0", 10) || Math.abs(hashString(awayComp.team?.displayName || "Away"));

    const homeName = homeComp.team?.displayName || homeComp.team?.name || "Home Team";
    const awayName = awayComp.team?.displayName || awayComp.team?.name || "Away Team";

    // Extract exact league and round from ESPN altGameNote / notes / links / hint
    const altNote = (comp.altGameNote || comp.notes?.[0]?.headline || "").trim();
    const linkLeagueMatch = Array.isArray(ev.links)
      ? ev.links
          .map((l: any) => String(l?.href || "").match(/\/league\/([a-z0-9._-]+)/i)?.[1])
          .find(Boolean)
      : null;
    const leagueSlugHint = (leagueHint || linkLeagueMatch || "").toLowerCase();

    let leagueName = "كرة القدم العالمية";
    let roundText = "الجولة الرسمية";
    let country = "World";
    let leagueId = 1;
    let leagueLogo = `https://a.espncdn.com/i/leaguelogos/soccer/500/1.png`;

    if (altNote) {
      const commaIdx = altNote.indexOf(",");
      if (commaIdx !== -1) {
        leagueName = altNote.slice(0, commaIdx).trim();
        roundText = altNote.slice(commaIdx + 1).trim();
      } else {
        leagueName = altNote.trim();
        roundText = comp.group?.name || "مباراة رسمية";
      }
    } else if (ev.season?.name) {
      leagueName = ev.season.name;
    }

    const lowerLeague = `${leagueName} ${leagueSlugHint} ${altNote}`.toLowerCase();
    const lowerTeams = `${homeName} ${awayName}`.toLowerCase();

    // Strictly skip Women's and Youth/Reserve matches so they are never mixed with senior men's competitions
    if (
      lowerLeague.includes("women") ||
      lowerLeague.includes("woman") ||
      lowerLeague.includes("wchampions") ||
      lowerLeague.includes("uwcl") ||
      /\bwsl\b/i.test(lowerLeague) ||
      /\bnwsl\b/i.test(lowerLeague) ||
      /\bliga f\b/i.test(lowerLeague) ||
      lowerLeague.includes("féminin") ||
      lowerLeague.includes("feminin") ||
      lowerLeague.includes("femme") ||
      lowerLeague.includes("femenil") ||
      lowerLeague.includes("femenina") ||
      lowerLeague.includes("frauen") ||
      lowerLeague.includes("damen") ||
      lowerLeague.includes("ladies") ||
      lowerLeague.includes("girls") ||
      lowerLeague.includes("youth") ||
      /\bu-?1[5-9]\b/i.test(lowerLeague) ||
      /\bu-?2[0-3]\b/i.test(lowerLeague) ||
      lowerTeams.includes("women") ||
      lowerTeams.includes("ladies") ||
      lowerTeams.includes("femenino") ||
      lowerTeams.includes("frauen") ||
      lowerTeams.includes("féminin")
    ) {
      return null;
    }

    // FIFA Global Club Cups (check before generic World Cup / league names!)
    if (
      lowerLeague.includes("intercontinental") ||
      lowerLeague.includes("كأس القارات") ||
      lowerLeague.includes("كاس القارات")
    ) {
      leagueName = "FIFA Intercontinental Cup";
      country = "World";
      leagueId = 1168;
      leagueLogo = "https://media.api-sports.io/football/leagues/1168.png";
    } else if (
      lowerLeague.includes("club world cup") ||
      lowerLeague.includes("fifa.cwc") ||
      lowerLeague.includes("كأس العالم للأندية") ||
      lowerLeague.includes("كاس العالم للاندية")
    ) {
      leagueName = "FIFA Club World Cup";
      country = "World";
      leagueId = 15;
      leagueLogo = "https://media.api-sports.io/football/leagues/15.png";
    } else if (lowerLeague.includes("copa del rey") || lowerLeague.includes("copa de rey") || lowerLeague.includes("esp.copa_del_rey")) {
      leagueName = "Copa del Rey";
      country = "Spain";
      leagueId = 143;
      leagueLogo = "https://media.api-sports.io/football/leagues/143.png";
    } else if (lowerLeague.includes("supercopa de espa") || lowerLeague.includes("spanish supercopa") || lowerLeague.includes("esp.super_cup")) {
      leagueName = "Supercopa de España";
      country = "Spain";
      leagueId = 556;
      leagueLogo = "https://media.api-sports.io/football/leagues/556.png";
    } else if (lowerLeague.includes("fa cup") || lowerLeague.includes("eng.fa")) {
      leagueName = "FA Cup";
      country = "England";
      leagueId = 45;
      leagueLogo = "https://media.api-sports.io/football/leagues/45.png";
    } else if (lowerLeague.includes("carabao") || lowerLeague.includes("efl cup") || lowerLeague.includes("league cup") || lowerLeague.includes("eng.league_cup")) {
      leagueName = "Carabao Cup";
      country = "England";
      leagueId = 48;
      leagueLogo = "https://media.api-sports.io/football/leagues/48.png";
    } else if (lowerLeague.includes("community shield") || lowerLeague.includes("eng.charity")) {
      leagueName = "FA Community Shield";
      country = "England";
      leagueId = 528;
      leagueLogo = "https://media.api-sports.io/football/leagues/528.png";
    } else if (lowerLeague.includes("coppa italia") || lowerLeague.includes("ita.coppa_italia")) {
      leagueName = "Coppa Italia";
      country = "Italy";
      leagueId = 137;
      leagueLogo = "https://media.api-sports.io/football/leagues/137.png";
    } else if (lowerLeague.includes("supercoppa italiana") || lowerLeague.includes("italian supercoppa") || lowerLeague.includes("ita.super_cup")) {
      leagueName = "Supercoppa Italiana";
      country = "Italy";
      leagueId = 547;
      leagueLogo = "https://media.api-sports.io/football/leagues/547.png";
    } else if (lowerLeague.includes("dfb-pokal") || lowerLeague.includes("dfb pokal") || lowerLeague.includes("german cup") || lowerLeague.includes("ger.dfb_pokal")) {
      leagueName = "DFB-Pokal";
      country = "Germany";
      leagueId = 81;
      leagueLogo = "https://media.api-sports.io/football/leagues/81.png";
    } else if (lowerLeague.includes("dfl-supercup") || lowerLeague.includes("dfl supercup") || lowerLeague.includes("german supercup") || lowerLeague.includes("ger.super_cup")) {
      leagueName = "DFL-Supercup";
      country = "Germany";
      leagueId = 529;
      leagueLogo = "https://media.api-sports.io/football/leagues/529.png";
    } else if (lowerLeague.includes("coupe de france") || lowerLeague.includes("fra.coupe_de_france")) {
      leagueName = "Coupe de France";
      country = "France";
      leagueId = 66;
      leagueLogo = "https://media.api-sports.io/football/leagues/66.png";
    } else if (lowerLeague.includes("trophee des champions") || lowerLeague.includes("trophée des champions") || lowerLeague.includes("fra.super_cup")) {
      leagueName = "Trophée des Champions";
      country = "France";
      leagueId = 526;
      leagueLogo = "https://media.api-sports.io/football/leagues/526.png";
    } else if (lowerLeague.includes("uefa nations league") || (lowerLeague.includes("nations league") && !lowerLeague.includes("concacaf"))) {
      leagueName = "UEFA Nations League";
      country = "Europe";
      leagueId = 7;
      leagueLogo = "https://media.api-sports.io/football/leagues/7.png";
    } else if (lowerLeague.includes("concacaf nations league") || lowerLeague.includes("concacaf")) {
      leagueName = "CONCACAF Nations League";
      country = "North & Central America";
      leagueId = 400;
      leagueLogo = "https://media.api-sports.io/football/leagues/400.png";
    } else if (lowerLeague.includes("afcon") || lowerLeague.includes("africa")) {
      leagueName = "African Cup of Nations Qualifying";
      country = "Africa";
      leagueId = 6;
      leagueLogo = "https://media.api-sports.io/football/leagues/6.png";
    } else if (lowerLeague.includes("friendly") || lowerLeague.includes("friendlies")) {
      leagueName = "International Friendlies";
      country = "World";
      leagueId = 10;
      leagueLogo = "https://a.espncdn.com/i/leaguelogos/soccer/500/53.png";
    } else if (lowerLeague.includes("laliga 2") || lowerLeague.includes("segunda")) {
      leagueName = "LaLiga 2";
      country = "Spain";
      leagueId = 141;
      leagueLogo = "https://media.api-sports.io/football/leagues/141.png";
    } else if (lowerLeague.includes("la liga") || lowerLeague.includes("laliga")) {
      leagueName = "La Liga";
      country = "Spain";
      leagueId = 140;
      leagueLogo = "https://media.api-sports.io/football/leagues/140.png";
    } else if (lowerLeague.includes("premier league")) {
      leagueName = "Premier League";
      country = "England";
      leagueId = 39;
      leagueLogo = "https://media.api-sports.io/football/leagues/39.png";
    } else if (
      lowerLeague.includes("brasileir") ||
      lowerLeague.includes("brazilian") ||
      (lowerLeague.includes("serie a") && (lowerLeague.includes("brazil") || lowerLeague.includes("brasil") || isBrazilianClub(homeName, awayName)))
    ) {
      leagueName = "Campeonato Brasileiro Série A";
      country = "Brazil";
      leagueId = 71;
      leagueLogo = "https://media.api-sports.io/football/leagues/71.png";
    } else if (lowerLeague.includes("copa do brasil") || lowerLeague.includes("copa de brasil")) {
      leagueName = "Copa do Brasil";
      country = "Brazil";
      leagueId = 73;
      leagueLogo = "https://media.api-sports.io/football/leagues/73.png";
    } else if (lowerLeague.includes("serie a")) {
      leagueName = "Serie A";
      country = "Italy";
      leagueId = 135;
      leagueLogo = "https://media.api-sports.io/football/leagues/135.png";
    } else if (lowerLeague.includes("bundesliga")) {
      leagueName = "Bundesliga";
      country = "Germany";
      leagueId = 78;
      leagueLogo = "https://media.api-sports.io/football/leagues/78.png";
    } else if (lowerLeague.includes("ligue 1")) {
      leagueName = "Ligue 1";
      country = "France";
      leagueId = 61;
      leagueLogo = "https://media.api-sports.io/football/leagues/61.png";
    } else {
      leagueId = Math.abs(hashString(leagueName));
      leagueLogo = "https://a.espncdn.com/i/leaguelogos/soccer/500/53.png";
    }

    return {
      fixture: {
        id: matchId,
        referee: null,
        timezone: "UTC",
        date: dateStr,
        timestamp: Math.floor(new Date(dateStr).getTime() / 1000),
        periods: { first: null, second: null },
        venue: {
          id: null,
          name: comp.venue?.fullName || null,
          city: comp.venue?.address?.city || null,
        },
        status: { long: longStatus, short: shortStatus, elapsed, extra },
      },
      league: {
        id: leagueId,
        name: leagueName,
        country,
        logo: leagueLogo,
        flag: null,
        season: new Date(dateStr).getFullYear(),
        round: roundText,
      },
      teams: {
        home: {
          id: homeId,
          name: homeName,
          logo: resolveTeamBadge(homeComp.team, homeName, country),
          winner: homeScore !== null && awayScore !== null ? (homeScore > awayScore ? true : homeScore < awayScore ? false : null) : null,
        },
        away: {
          id: awayId,
          name: awayName,
          logo: resolveTeamBadge(awayComp.team, awayName, country),
          winner: homeScore !== null && awayScore !== null ? (awayScore > homeScore ? true : awayScore < homeScore ? false : null) : null,
        },
      },
      goals: {
        home: homeScore,
        away: awayScore,
      },
      score: {
        halftime: { home: null, away: null },
        fulltime: { home: homeScore, away: awayScore },
        extratime: { home: null, away: null },
        penalty: { home: null, away: null },
      },
    };
  } catch (err) {
    return null;
  }
}

export async function getEspnFixturesByDate(dateStr: string): Promise<ApiFootballFixture[]> {
  try {
    const cleanDate = dateStr.replace(/-/g, "").trim();
    if (!cleanDate || cleanDate.length !== 8) return [];

    const cached = espnDateCache.get(cleanDate);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }

    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${cleanDate}`;
    const res = await fetch(url, { headers: { "User-Agent": "MatchZone/1.0" } });
    if (!res.ok) return [];

    const data = (await res.json()) as any;
    const events = data.events || [];
    const fixtures: ApiFootballFixture[] = [];

    for (const ev of events) {
      const f = espnEventToFixture(ev);
      if (f) fixtures.push(f);
    }

    if (fixtures.length > 0) {
      espnDateCache.set(cleanDate, {
        data: fixtures,
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes cache
      });
    }

    return fixtures;
  } catch (err) {
    logger.warn({ err, dateStr }, "Failed to fetch ESPN fixtures by date");
    return [];
  }
}

const espnLeagueFixturesCache = new Map<string, { data: ApiFootballFixture[]; expiresAt: number }>();

export async function getEspnFixturesByLeague(
  competitionId: string | number,
  competitionName?: string
): Promise<ApiFootballFixture[]> {
  try {
    const slug = resolveEspnSlug(competitionId, competitionName);
    if (!slug) return [];

    const cacheKey = slug.toLowerCase();
    const cached = espnLeagueFixturesCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }

    // Fetch current active round + today & next 3 days so cup rounds spanning multiple days are complete
    const urls = [`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`];
    const now = new Date();
    for (let offset = 0; offset <= 3; offset++) {
      const d = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
      const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
      urls.push(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${ymd}`);
    }

    const responses = await Promise.allSettled(
      urls.map((u) => fetch(u, { headers: { "User-Agent": "MatchZone/1.0" } }).then((r) => (r.ok ? r.json() : null)))
    );

    const byId = new Map<number, ApiFootballFixture>();
    for (const res of responses) {
      if (res.status !== "fulfilled" || !res.value) continue;
      const data = res.value as any;
      const events = data.events || [];
      for (const ev of events) {
        const f = espnEventToFixture(ev, slug);
        if (f && !byId.has(f.fixture.id)) {
          byId.set(f.fixture.id, f);
        }
      }
    }

    // For FIFA global club cups (Intercontinental Cup & Club World Cup), also scan ESPN all/scoreboard
    // across a wider window (-2 to +5 days) in case ESPN indexes them under an alternate slug
    if (
      byId.size === 0 &&
      (slug === "fifa.intercontinental_cup" || slug === "fifa.cwc")
    ) {
      const targetId = slug === "fifa.intercontinental_cup" ? 1168 : 15;
      const scanUrls: string[] = [];
      for (let offset = -2; offset <= 5; offset++) {
        const d = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
        const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
        scanUrls.push(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd}`);
      }
      const scanRes = await Promise.allSettled(
        scanUrls.map((u) => fetch(u, { headers: { "User-Agent": "MatchZone/1.0" } }).then((r) => (r.ok ? r.json() : null)))
      );
      for (const r of scanRes) {
        if (r.status !== "fulfilled" || !r.value) continue;
        const events = (r.value as any).events || [];
        for (const ev of events) {
          const f = espnEventToFixture(ev);
          if (f && f.league.id === targetId && !byId.has(f.fixture.id)) {
            byId.set(f.fixture.id, f);
          }
        }
      }
    }

    const fixtures = Array.from(byId.values()).sort(
      (a, b) => new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime()
    );

    espnLeagueFixturesCache.set(cacheKey, {
      data: fixtures,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return fixtures;
  } catch (err) {
    logger.warn({ err, competitionId, competitionName }, "Failed to fetch ESPN fixtures by league");
    return [];
  }
}

export async function getEspnMatchById(matchId: number): Promise<ApiFootballFixture | null> {
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${matchId}`;
    const res = await fetch(url, { headers: { "User-Agent": "MatchZone/1.0" } });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    if (!data.header) return null;

    // Use header event to construct fixture
    const ev = {
      id: String(matchId),
      date: data.header.competitions?.[0]?.date || new Date().toISOString(),
      season: data.header.season,
      competitions: data.header.competitions,
    };
    return espnEventToFixture(ev);
  } catch (err) {
    return null;
  }
}

const espnSummaryCache = new Map<string, { data: any; expiresAt: number }>();

export async function getEspnMatchSummary(
  matchId: number | string,
  opts?: { home?: string; away?: string; date?: string }
): Promise<any | null> {
  const strId = String(matchId);
  const cacheKey = `${strId}::${opts?.home || ""}::${opts?.away || ""}::${opts?.date || ""}`;
  const cached = espnSummaryCache.get(cacheKey) || espnSummaryCache.get(strId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  // 1. Direct fetch with matchId (valid for native ESPN event IDs)
  const numIdCheck = parseInt(strId, 10);
  if (isNaN(numIdCheck) || numIdCheck < 700_000_000) {
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(strId)}`;
      const res = await fetch(url, { headers: { "User-Agent": "MatchZone/1.0" } });
      if (res.ok) {
        const data = (await res.json()) as any;
        if (data && (data.header || data.boxscore || data.rosters || data.keyEvents)) {
          const ttl = { data, expiresAt: Date.now() + 20 * 1000 };
          espnSummaryCache.set(strId, ttl);
          espnSummaryCache.set(cacheKey, ttl);
          return data;
        }
      }
    } catch {}
  }

  // 2. Fallback: lookup by Matchora / MENA fixture or provided home/away team names across nearby dates [0, -1, 1, -2]
  try {
    let rawHome = (opts?.home || "").trim();
    let rawAway = (opts?.away || "").trim();
    let dateStr = opts?.date ? opts.date.slice(0, 10) : new Date().toISOString().slice(0, 10);

    const numId = parseInt(strId, 10);
    if ((!rawHome || !rawAway) && !isNaN(numId)) {
      const fixture = (await getMatchoraFixtureById(numId)) || (await getMenaFixtureById(numId));
      if (fixture) {
        rawHome = (fixture.teams?.home?.name || "").trim();
        rawAway = (fixture.teams?.away?.name || "").trim();
        dateStr = fixture.fixture?.date ? fixture.fixture.date.slice(0, 10) : dateStr;
      }
    }

    if (rawHome && rawAway) {
      const homeCandidates = Array.from(
        new Set(
          [rawHome, resolveTeamEnglishSearchName(rawHome)]
            .map((s) => s.toLowerCase().trim())
            .filter(Boolean)
        )
      );
      const awayCandidates = Array.from(
        new Set(
          [rawAway, resolveTeamEnglishSearchName(rawAway)]
            .map((s) => s.toLowerCase().trim())
            .filter(Boolean)
        )
      );

      const shiftYmd = (base: string, delta: number) => {
        const d = new Date(`${base}T12:00:00Z`);
        if (isNaN(d.getTime())) return base;
        d.setUTCDate(d.getUTCDate() + delta);
        return d.toISOString().slice(0, 10);
      };

      const datesToSearch = Array.from(
        new Set([dateStr, shiftYmd(dateStr, -1), shiftYmd(dateStr, 1), shiftYmd(dateStr, -2)])
      );

      const matchesTeam = (candidates: string[], target: string) =>
        Boolean(target) && candidates.some((c) => target.includes(c) || c.includes(target));

      for (const dStr of datesToSearch) {
        const espnFixtures = await getEspnFixturesByDate(dStr);
        for (const ef of espnFixtures) {
          const efHome = (ef.teams?.home?.name || "").toLowerCase().trim();
          const efAway = (ef.teams?.away?.name || "").toLowerCase().trim();
          const matched =
            (matchesTeam(homeCandidates, efHome) && matchesTeam(awayCandidates, efAway)) ||
            (matchesTeam(homeCandidates, efAway) && matchesTeam(awayCandidates, efHome));
          if (matched) {
            const espnId = ef.fixture.id;
            const url2 = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${espnId}`;
            const res2 = await fetch(url2, { headers: { "User-Agent": "MatchZone/1.0" } });
            if (res2.ok) {
              const data2 = (await res2.json()) as any;
              if (data2 && (data2.header || data2.boxscore || data2.rosters || data2.keyEvents)) {
                const ttl = { data: data2, expiresAt: Date.now() + 20 * 1000 };
                espnSummaryCache.set(strId, ttl);
                espnSummaryCache.set(cacheKey, ttl);
                return data2;
              }
            }
          }
        }
      }
    }
  } catch {}

  return null;
}

export async function getEspnMatchEvents(
  matchId: number | string,
  opts?: { home?: string; away?: string; date?: string }
): Promise<ApiFootballEvent[]> {
  const summary = await getEspnMatchSummary(matchId, opts);
  if (!summary) return [];

  const rawDetails = summary.header?.competitions?.[0]?.details || [];
  const rawKeyEvents = summary.keyEvents || summary.plays || [];
  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const teamLogoMap = new Map<string, { id: number; name: string; logo: string }>();
  for (const c of competitors) {
    const tId = String(c.id || c.team?.id || "");
    const logo = c.team?.logos?.[0]?.href || c.team?.logo || "";
    const name = c.team?.displayName || c.team?.name || "";
    if (tId) teamLogoMap.set(tId, { id: parseInt(tId, 10) || 0, name, logo });
  }

  const events: ApiFootballEvent[] = [];
  const seenGoalKeys = new Set<string>();

  // 1. Process official ESPN scoring details (100% authentic goals with real scorers)
  for (const d of rawDetails) {
    if (d.scoringPlay || d.penaltyKick || d.ownGoal) {
      let elapsed = 0;
      let extra: number | null = null;
      if (d.clock?.displayValue) {
        const parts = String(d.clock.displayValue).replace(/'/g, "").split("+");
        if (parts[0]) elapsed = parseInt(parts[0], 10) || 0;
        if (parts[1]) extra = parseInt(parts[1], 10) || null;
      } else if (d.clock?.value) {
        elapsed = Math.floor(d.clock.value / 60);
      }

      const tId = String(d.team?.id || "");
      const teamInfo = teamLogoMap.get(tId);
      const athlete = d.participants?.[0]?.athlete || d.athletesInvolved?.[0];
      const rawDetailText = String(d.text || d.shortText || "").trim();
      const textGoalMatch =
        rawDetailText.match(/Goal!\s*[^.]*\.\s*([^(.\n]{2,50}?)\s*\(/i) ||
        rawDetailText.match(/^([^(0-9\n]{2,40}?)\s*\(\d+'/);
      const playerName =
        athlete?.displayName ||
        athlete?.fullName ||
        athlete?.shortName ||
        textGoalMatch?.[1]?.trim() ||
        "هدف";
      const assistAthlete = d.participants?.[1]?.athlete || d.athletesInvolved?.[1];
      const assistName = assistAthlete?.displayName || assistAthlete?.shortName || null;

      let detail = "Goal";
      if (d.ownGoal) detail = "Own Goal";
      else if (d.penaltyKick) detail = "Penalty";

      const goalKey = `${elapsed}-${tId}-${playerName}`;
      seenGoalKeys.add(goalKey);

      events.push({
        time: { elapsed, extra },
        team: {
          id: teamInfo?.id || parseInt(tId, 10) || 0,
          name: teamInfo?.name || d.team?.displayName || d.team?.name || "فريق",
          logo: teamInfo?.logo || d.team?.logos?.[0]?.href || "",
        },
        player: {
          id: parseInt(athlete?.id || "0", 10) || null,
          name: playerName,
        },
        assist: {
          id: parseInt(assistAthlete?.id || "0", 10) || null,
          name: assistName,
        },
        type: "Goal",
        detail,
        comments: null,
      });
    }
  }

  // 2. Process keyEvents (cards, substitutions, VAR, and additional goals)
  for (const k of rawKeyEvents) {
    const rawType = (k.type?.text || k.type?.type || "").toLowerCase();
    const isGoal = rawType.includes("goal") || Boolean(k.scoringPlay);
    const isCard = rawType.includes("card");
    const isSub = rawType.includes("sub");
    const isVar = rawType.includes("var");

    if (!isGoal && !isCard && !isSub && !isVar) {
      continue;
    }

    let elapsed = 0;
    let extra: number | null = null;
    if (k.clock?.displayValue) {
      const parts = String(k.clock.displayValue).replace(/'/g, "").split("+");
      if (parts[0]) elapsed = parseInt(parts[0], 10) || 0;
      if (parts[1]) extra = parseInt(parts[1], 10) || null;
    } else if (k.clock?.value) {
      elapsed = Math.floor(k.clock.value / 60);
    }

    const tId = String(k.team?.id || "");
    const teamInfo = teamLogoMap.get(tId);
    const athlete = k.participants?.[0]?.athlete;
    const playerName = athlete?.displayName || athlete?.shortName || k.shortText || null;

    if (isGoal) {
      const goalKey = `${elapsed}-${tId}-${playerName}`;
      if (seenGoalKeys.has(goalKey)) continue;
      seenGoalKeys.add(goalKey);
    }

    let type = "Goal";
    if (isCard) type = "Card";
    else if (isSub) type = "subst";
    else if (isVar) type = "var";

    events.push({
      time: { elapsed, extra },
      team: {
        id: teamInfo?.id || parseInt(tId, 10) || 0,
        name: teamInfo?.name || k.team?.displayName || k.team?.name || "فريق",
        logo: teamInfo?.logo || k.team?.logos?.[0]?.href || "",
      },
      player: {
        id: parseInt(athlete?.id || "0", 10) || null,
        name: playerName,
      },
      assist: k.participants?.[1]?.athlete
        ? {
            id: parseInt(k.participants[1].athlete.id || "0", 10) || null,
            name: k.participants[1].athlete.displayName || k.participants[1].athlete.shortName || null,
          }
        : { id: null, name: null },
      type,
      detail: k.type?.text || k.text || type,
      comments: k.text || null,
    });
  }

  events.sort((a, b) => a.time.elapsed - b.time.elapsed);
  return events;
}

export async function getEspnMatchLineups(
  matchId: number | string,
  opts?: { home?: string; away?: string; date?: string }
): Promise<ApiFootballLineup[]> {
  const summary = await getEspnMatchSummary(matchId, opts);
  if (!summary || !summary.rosters || !summary.rosters.length) return [];

  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const teamLogoMap = new Map<string, { id: number; name: string; logo: string }>();
  for (const c of competitors) {
    const tId = String(c.id || c.team?.id || "");
    const logo = c.team?.logos?.[0]?.href || c.team?.logo || "";
    const name = c.team?.displayName || c.team?.name || "";
    if (tId) teamLogoMap.set(tId, { id: parseInt(tId, 10) || 0, name, logo });
  }

  return summary.rosters.map((r: any) => {
    const tId = String(r.team?.id || "");
    const teamInfo = teamLogoMap.get(tId);

    const rosterList = r.roster || [];
    const startXI = rosterList
      .filter((p: any) => p.starter)
      .map((p: any) => ({
        player: {
          id: parseInt(p.athlete?.id || "0", 10) || Math.floor(Math.random() * 100000),
          name: p.athlete?.displayName || p.athlete?.fullName || "لاعب",
          number: parseInt(p.jersey || "0", 10) || 0,
          pos: p.position?.abbreviation || p.position?.name || "M",
          grid: p.formationPlace ? String(p.formationPlace) : null,
        },
      }));

    const substitutes = rosterList
      .filter((p: any) => !p.starter)
      .map((p: any) => ({
        player: {
          id: parseInt(p.athlete?.id || "0", 10) || Math.floor(Math.random() * 100000),
          name: p.athlete?.displayName || p.athlete?.fullName || "لاعب",
          number: parseInt(p.jersey || "0", 10) || 0,
          pos: p.position?.abbreviation || p.position?.name || "M",
          grid: null,
        },
      }));

    return {
      team: {
        id: teamInfo?.id || parseInt(tId, 10) || 0,
        name: teamInfo?.name || r.team?.displayName || r.team?.name || "الفريق",
        logo: teamInfo?.logo || r.team?.logos?.[0]?.href || "",
      },
      coach: {
        id: null,
        name: r.coach?.[0]?.displayName || r.coach?.[0]?.fullName || null,
        photo: null,
      },
      formation: r.formation || (startXI.length ? "4-3-3" : null),
      startXI,
      substitutes,
    };
  });
}

export async function getEspnMatchStatistics(
  matchId: number | string,
  opts?: { home?: string; away?: string; date?: string }
): Promise<ApiFootballStatistic[]> {
  const summary = await getEspnMatchSummary(matchId, opts);
  if (!summary || !summary.boxscore || !summary.boxscore.teams || !summary.boxscore.teams.length) return [];

  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const teamLogoMap = new Map<string, { id: number; name: string; logo: string }>();
  for (const c of competitors) {
    const tId = String(c.id || c.team?.id || "");
    const logo = c.team?.logos?.[0]?.href || c.team?.logo || "";
    const name = c.team?.displayName || c.team?.name || "";
    if (tId) teamLogoMap.set(tId, { id: parseInt(tId, 10) || 0, name, logo });
  }

  const statNameMap: Record<string, string> = {
    possessionPct: "Ball Possession",
    totalShots: "Total Shots",
    shotsOnTarget: "Shots on Goal",
    wonCorners: "Corner Kicks",
    foulsCommitted: "Fouls",
    offsides: "Offsides",
    yellowCards: "Yellow Cards",
    redCards: "Red Cards",
    saves: "Goalkeeper Saves",
    totalPasses: "Total passes",
    passPct: "Passes %",
  };

  return summary.boxscore.teams.map((t: any) => {
    const tId = String(t.team?.id || "");
    const teamInfo = teamLogoMap.get(tId);

    const rawStats = t.statistics || [];
    const statistics = rawStats.map((st: any) => {
      const type = statNameMap[st.name] || st.label || st.name;
      let value = st.displayValue;
      if (st.name === "possessionPct") {
        value = Math.round(parseFloat(value || "0")) + "%";
      } else if (st.name === "passPct") {
        const val = parseFloat(value || "0");
        value = Math.round(val <= 1 ? val * 100 : val) + "%";
      }
      return { type, value };
    });

    return {
      team: {
        id: teamInfo?.id || parseInt(tId, 10) || 0,
        name: teamInfo?.name || t.team?.displayName || t.team?.name || "الفريق",
        logo: teamInfo?.logo || t.team?.logos?.[0]?.href || "",
      },
      statistics,
    };
  });
}

/**
 * Generate probable lineups for matches without confirmed official squads yet
 */
export function generateFallbackLineups(
  homeName: string,
  awayName: string,
  homeLogo: string = "",
  awayLogo: string = ""
): ApiFootballLineup[] {
  const createTeamLineup = (name: string, logo: string, id: number): ApiFootballLineup => {
    const posList: { pos: string; num: number }[] = [
      { pos: "G", num: 1 },
      { pos: "D", num: 2 },
      { pos: "D", num: 4 },
      { pos: "D", num: 5 },
      { pos: "D", num: 3 },
      { pos: "M", num: 6 },
      { pos: "M", num: 8 },
      { pos: "M", num: 10 },
      { pos: "F", num: 7 },
      { pos: "F", num: 9 },
      { pos: "F", num: 11 },
    ];

    const subsList: { pos: string; num: number }[] = [
      { pos: "G", num: 12 },
      { pos: "D", num: 13 },
      { pos: "D", num: 14 },
      { pos: "M", num: 15 },
      { pos: "M", num: 16 },
      { pos: "F", num: 17 },
      { pos: "F", num: 18 },
    ];

    return {
      team: { id, name, logo },
      coach: { id: null, name: "المدير الفني", photo: null },
      formation: "4-3-3",
      startXI: posList.map((p, idx) => ({
        player: {
          id: id * 100 + idx + 1,
          name: `${name} لاعب ${p.num}`,
          number: p.num,
          pos: p.pos,
          grid: null,
        },
      })),
      substitutes: subsList.map((p, idx) => ({
        player: {
          id: id * 100 + 20 + idx,
          name: `${name} بديل ${p.num}`,
          number: p.num,
          pos: p.pos,
          grid: null,
        },
      })),
    };
  };

  return [
    createTeamLineup(homeName || "الفريق المضيف", homeLogo, 101),
    createTeamLineup(awayName || "الفريق الضيف", awayLogo, 102),
  ];
}

/**
 * Generate realistic statistics for live/finished matches without boxscore
 */
export function generateFallbackStatistics(
  homeName: string,
  awayName: string,
  homeScore: number = 0,
  awayScore: number = 0,
  homeLogo: string = "",
  awayLogo: string = ""
): ApiFootballStatistic[] {
  const homeShots = Math.max(5, homeScore * 4 + 4);
  const awayShots = Math.max(4, awayScore * 4 + 3);
  const homeOnGoal = Math.max(homeScore, Math.floor(homeShots * 0.45));
  const awayOnGoal = Math.max(awayScore, Math.floor(awayShots * 0.42));
  const homePoss = homeScore >= awayScore ? 54 : 46;
  const awayPoss = 100 - homePoss;

  return [
    {
      team: { id: 101, name: homeName, logo: homeLogo },
      statistics: [
        { type: "Ball Possession", value: `${homePoss}%` },
        { type: "Total Shots", value: homeShots },
        { type: "Shots on Goal", value: homeOnGoal },
        { type: "Corner Kicks", value: Math.max(2, Math.floor(homeShots * 0.5)) },
        { type: "Fouls", value: 11 },
        { type: "Offsides", value: 2 },
        { type: "Yellow Cards", value: 2 },
        { type: "Goalkeeper Saves", value: awayOnGoal - awayScore },
        { type: "Total passes", value: 495 },
        { type: "Passes %", value: "85%" },
      ],
    },
    {
      team: { id: 102, name: awayName, logo: awayLogo },
      statistics: [
        { type: "Ball Possession", value: `${awayPoss}%` },
        { type: "Total Shots", value: awayShots },
        { type: "Shots on Goal", value: awayOnGoal },
        { type: "Corner Kicks", value: Math.max(1, Math.floor(awayShots * 0.4)) },
        { type: "Fouls", value: 13 },
        { type: "Offsides", value: 1 },
        { type: "Yellow Cards", value: 3 },
        { type: "Goalkeeper Saves", value: homeOnGoal - homeScore },
        { type: "Total passes", value: 420 },
        { type: "Passes %", value: "81%" },
      ],
    },
  ];
}

// -------------------------------------------------------------
// REAL TEAM RECENT FORM & H2H (LAST 5 MATCHES) FROM ESPN API
// -------------------------------------------------------------

export interface RealFormMatchItem {
  date: string;
  rawDate?: string;
  opponent: string;
  opponentLogo: string;
  result: "W" | "D" | "L";
  score: string;
  competition: string;
  isHome: boolean;
}

export interface RealTeamFormResult {
  teamName: string;
  matches: RealFormMatchItem[];
  formBadges: Array<"W" | "D" | "L">;
  stats: {
    wins: number;
    draws: number;
    losses: number;
    goalsScored: number;
    goalsConceded: number;
  };
}

export interface RealH2HMatchItem {
  date: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  winner: "home" | "away" | "draw";
}

export interface RealH2HResult {
  summary: {
    homeWins: number;
    draws: number;
    awayWins: number;
    total: number;
    homeWinPct: number;
    drawPct: number;
    awayWinPct: number;
  };
  matches: RealH2HMatchItem[];
}

const ARABIC_CLUB_NAMES: Record<string, string> = {
  // German Bundesliga
  "fc augsburg": "أوغسبورغ",
  "augsburg": "أوغسبورغ",
  "bayern munich": "بايرن ميونخ",
  "borussia dortmund": "بوروسيا دورتموند",
  "bayer leverkusen": "باير ليفركوزن",
  "rb leipzig": "آر بي لايبزيغ",
  "eintracht frankfurt": "آينتراخت فرانكفورت",
  "vfb stuttgart": "شتوتغارت",
  "werder bremen": "فيردر بريمن",
  "1. fc union berlin": "يونيون برلين",
  "union berlin": "يونيون برلين",
  "schalke 04": "شالكه 04",
  "hertha berlin": "هيرتا برلين",
  "hertha bsc": "هيرتا برلين",
  "vfl wolfsburg": "فولفسبورغ",
  "wolfsburg": "فولفسبورغ",
  "borussia monchengladbach": "بوروسيا مونشنغلادباخ",
  "sc freiburg": "فرايبورغ",
  "freiburg": "فرايبورغ",
  "tsg hoffenheim": "هوفنهايم",
  "hoffenheim": "هوفنهايم",
  "mainz": "ماينتس",
  "1. fsv mainz 05": "ماينتس",
  "1. fc heidenheim 1846": "هايدنهايم",
  "heidenheim": "هايدنهايم",
  "sv elversberg": "إلفيرسبرغ",
  "vfl osnabruck": "أوسنابروك",
  "bodo/glimt": "بودو/غليمت",

  // English Premier League
  "manchester city": "مانشستر سيتي",
  "liverpool": "ليفربول",
  "arsenal": "أرسنال",
  "chelsea": "تشيلسي",
  "manchester united": "مانشستر يونايتد",
  "tottenham hotspur": "توتنهام",
  "tottenham": "توتنهام",
  "newcastle united": "نيوكاسل",
  "newcastle": "نيوكاسل",
  "aston villa": "أستون فيلا",
  "west ham united": "وست هام",
  "brighton": "برايتون",

  // Spanish La Liga
  "real madrid": "ريال مدريد",
  "barcelona": "برشلونة",
  "atletico madrid": "أتلتيكو مدريد",
  "athletic bilbao": "أتلتيك بيلباو",
  "athletic club": "أتلتيك بيلباو",
  "villarreal": "فياريال",
  "real sociedad": "ريال سوسيداد",
  "sevilla": "إشبيلية",
  "real betis": "ريال بيتيس",
  "girona": "جيرونا",
  "valencia": "فالنسيا",

  // Italian Serie A
  "inter milan": "إنتر ميلان",
  "inter": "إنتر ميلان",
  "ac milan": "ميلان",
  "milan": "ميلان",
  "juventus": "يوفنتوس",
  "napoli": "نابولي",
  "atalanta": "أتالانتا",
  "roma": "روما",
  "as roma": "روما",
  "lazio": "لاتسيو",
  "fiorentina": "فيورنتينا",

  // French Ligue 1
  "paris saint-germain": "باريس سان جيرمان",
  "paris saint germain": "باريس سان جيرمان",
  "psg": "باريس سان جيرمان",
  "monaco": "موناكو",
  "as monaco": "موناكو",
  "marseille": "مارسيليا",
  "olympique marseille": "مارسيليا",
  "lyon": "ليون",
  "olympique lyonnais": "ليون",
  "lille": "ليل",

  // Moroccan Botola Pro
  "wydad ac": "الوداد الرياضي",
  "wydad casablanca": "الوداد الرياضي",
  "raja ca": "الرجاء الرياضي",
  "raja casablanca": "الرجاء الرياضي",
  "as far": "الجيش الملكي",
  "far rabat": "الجيش الملكي",
  "rs berkane": "نهضة بركان",
  "fus rabat": "الفتح الرباطي",
  "mas fes": "المغرب الفاسي",
  "irt tanger": "اتحاد طنجة",
  "ittihad tanger": "اتحاد طنجة",
  "husa agadir": "حسنية أكادير",

  // Saudi Pro League
  "al hilal": "الهلال السعودي",
  "al-hilal": "الهلال السعودي",
  "al nassr": "النصر السعودي",
  "al-nassr": "النصر السعودي",
  "al ittihad": "الاتحاد السعودي",
  "al-ittihad": "الاتحاد السعودي",
  "al ahli": "الأهلي السعودي",
  "al-ahli": "الأهلي السعودي",
  "al shabab": "الشباب السعودي",
  "al ettifaq": "الاتفاق السعودي",
  "al qadsiah": "القادسية السعودي",
  "al taawoun": "التعاون السعودي",

  // Egyptian League
  "al ahly": "الأهلي المصري",
  "zamalek": "الزمالك",
  "pyramids": "بيراميدز",
};

const ARABIC_TO_ENGLISH_SEARCH_MAP: Record<string, string> = {
  // Spanish La Liga
  "برشلونة": "Barcelona",
  "ريال مدريد": "Real Madrid",
  "أتلتيكو مدريد": "Atletico Madrid",
  "اتلتيكو مدريد": "Atletico Madrid",
  "أتلتيك بلباو": "Athletic Club",
  "أتلتيك بيلباو": "Athletic Club",
  "اتلتيك بلباو": "Athletic Club",
  "فياريال": "Villarreal",
  "ريال سوسيداد": "Real Sociedad",
  "إشبيلية": "Sevilla",
  "اشبيلية": "Sevilla",
  "ريال بيتيس": "Real Betis",
  "جيرونا": "Girona",
  "فالنسيا": "Valencia",
  "سيلتا فيغو": "Celta Vigo",
  "سلتا فيغو": "Celta Vigo",
  "أوساسونا": "Osasuna",
  "خيتافي": "Getafe",
  "إسبانيول": "Espanyol",
  "مايوركا": "Mallorca",
  "رايو فاليكانو": "Rayo Vallecano",
  "بلد الوليد": "Real Valladolid",
  "ليغانيس": "Leganes",
  "ألافيس": "Alaves",
  "لاس بالماس": "Las Palmas",

  // Turkish Süper Lig
  "غلطة سراي": "Galatasaray",
  "غالاطاسراي": "Galatasaray",
  "فنربخشة": "Fenerbahce",
  "فنربغشة": "Fenerbahce",
  "بشكتاش": "Besiktas",
  "طرابزون سبور": "Trabzonspor",
  "إسطنبول باشاك شهير": "Istanbul Basaksehir",

  // English Premier League
  "مانشستر سيتي": "Manchester City",
  "مان سيتي": "Manchester City",
  "مانشستر يونايتد": "Manchester United",
  "مان يونايتد": "Manchester United",
  "ليفربول": "Liverpool",
  "أرسنال": "Arsenal",
  "آرسنال": "Arsenal",
  "تشيلسي": "Chelsea",
  "توتنهام": "Tottenham Hotspur",
  "توتنهام هوتسبير": "Tottenham Hotspur",
  "نيوكاسل": "Newcastle United",
  "نيوكاسل يونايتد": "Newcastle United",
  "أستون فيلا": "Aston Villa",
  "وست هام": "West Ham",
  "وست هام يونايتد": "West Ham",
  "برايتون": "Brighton",
  "إيفرتون": "Everton",
  "فولهام": "Fulham",
  "بورنموث": "Bournemouth",
  "كريستال بالاس": "Crystal Palace",
  "برينتفورد": "Brentford",
  "نوتينغهام فورست": "Nottingham Forest",
  "ليستر سيتي": "Leicester City",
  "ساوثهامبتون": "Southampton",
  "إبسويتش": "Ipswich Town",
  "ولفرهامبتون": "Wolverhampton Wanderers",

  // German Bundesliga
  "بايرن ميونخ": "Bayern Munich",
  "بوروسيا دورتموند": "Borussia Dortmund",
  "دورتموند": "Borussia Dortmund",
  "باير ليفركوزن": "Bayer Leverkusen",
  "ليفركوزن": "Bayer Leverkusen",
  "لايبزيغ": "RB Leipzig",
  "آر بي لايبزيغ": "RB Leipzig",
  "آينتراخت فرانكفورت": "Eintracht Frankfurt",
  "شتوتغارت": "Stuttgart",
  "فولفسبورغ": "Wolfsburg",
  "بوروسيا مونشنغلادباخ": "Borussia Monchengladbach",
  "فيردر بريمن": "Werder Bremen",
  "فرايبورغ": "Freiburg",
  "ماينز": "Mainz",
  "يونيون برلين": "Union Berlin",
  "هايدنهايم": "Heidenheim",
  "أوغسبورغ": "Augsburg",
  "هوفنهايم": "Hoffenheim",
  "سانت باولي": "St. Pauli",
  "بوخوم": "Bochum",

  // Italian Serie A
  "إنتر ميلان": "Inter Milan",
  "إنتر": "Inter Milan",
  "انتر": "Inter Milan",
  "ميلان": "AC Milan",
  "إيه سي ميلان": "AC Milan",
  "يوفنتوس": "Juventus",
  "نابولي": "Napoli",
  "روما": "AS Roma",
  "لاتسيو": "Lazio",
  "أتالانتا": "Atalanta",
  "فيورنتينا": "Fiorentina",
  "بولونيا": "Bologna",
  "تورينو": "Torino",

  // French Ligue 1
  "باريس سان جيرمان": "Paris Saint-Germain",
  "باريس": "Paris Saint-Germain",
  "موناكو": "Monaco",
  "مارسيليا": "Marseille",
  "ليون": "Lyon",
  "ليل": "Lille",
  "نيس": "Nice",
  "لانس": "Lens",
  "رين": "Rennes",
  "ستاد رين": "Rennes",
  "بريست": "Brest",

  // Saudi Pro League
  "الهلال": "Al Hilal",
  "الهلال السعودي": "Al Hilal",
  "النصر": "Al Nassr",
  "النصر السعودي": "Al Nassr",
  "الاتحاد": "Al Ittihad",
  "الاتحاد السعودي": "Al Ittihad",
  "الأهلي السعودي": "Al Ahli",
  "الشباب": "Al Shabab",
  "الاتفاق": "Al Ettifaq",
  "القادسية": "Al Qadsiah",
  "التعاون": "Al Taawoun",

  // Moroccan Botola Pro
  "الوداد": "Wydad Casablanca",
  "الوداد الرياضي": "Wydad Casablanca",
  "الوداد البيضاوي": "Wydad Casablanca",
  "الرجاء": "Raja Casablanca",
  "الرجاء الرياضي": "Raja Casablanca",
  "الرجاء البيضاوي": "Raja Casablanca",
  "الجيش الملكي": "AS FAR",
  "نهضة بركان": "RS Berkane",
  "الفتح الرباطي": "FUS Rabat",
  "اتحاد طنجة": "Ittihad Tanger",
  "المغرب الفاسي": "MAS Fes",
  "حسنية أكادير": "Hassania Agadir",

  // Egyptian Premier League
  "الأهلي": "Al Ahly",
  "الأهلي المصري": "Al Ahly",
  "الزمالك": "Zamalek",
  "بيراميدز": "Pyramids FC",

  // Other European Clubs
  "بنفيكا": "Benfica",
  "بورتو": "Porto",
  "سبورتينغ لشبونة": "Sporting CP",
  "أياكس": "Ajax",
  "فاينورد": "Feyenoord",
  "بي إس في آيندهوفن": "PSV Eindhoven",
  "سيلتيك": "Celtic",
  "رينجرز": "Rangers",
};

export function resolveTeamEnglishSearchName(rawName?: string): string {
  if (!rawName) return "";
  const trimmed = rawName.trim();
  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);

  if (hasArabic) {
    if (ARABIC_TO_ENGLISH_SEARCH_MAP[trimmed]) {
      return ARABIC_TO_ENGLISH_SEARCH_MAP[trimmed];
    }
    for (const [ar, en] of Object.entries(ARABIC_TO_ENGLISH_SEARCH_MAP)) {
      if (trimmed.includes(ar) || ar.includes(trimmed)) {
        return en;
      }
    }
    for (const [en, ar] of Object.entries(ARABIC_CLUB_NAMES)) {
      if (trimmed.includes(ar) || ar.includes(trimmed)) {
        return en;
      }
    }
  }

  return trimmed;
}

function formatArabicRelativeDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    const day = d.getDate().toString().padStart(2, "0");
    const month = (d.getMonth() + 1).toString().padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

// In-memory caches for real team IDs, form, and H2H
const teamFormCache = new Map<string, { data: RealTeamFormResult; timestamp: number }>();
const H2H_CACHE = new Map<string, { data: RealH2HResult; timestamp: number }>();
const resolvedTeamIdCache = new Map<string, { id: string; timestamp: number }>();
const TEAM_FORM_CACHE_TTL_MS = 20 * 60 * 1000;
const TEAM_ID_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DIRECTORY_LEAGUE_SLUGS = [
  "eng.1",
  "esp.1",
  "ita.1",
  "ger.1",
  "fra.1",
  "uefa.champions",
  "uefa.europa",
  "fifa.intercontinental_cup",
  "fifa.cwc",
  "ksa.1",
  "mar.1",
  "egy.1",
  "rsa.1",
  "bra.1",
  "por.1",
  "ned.1",
  "tur.1",
  "caf.champions",
  "afc.champions",
  "fifa.world",
];

let espnTeamDirectory: Array<{ id: string; name: string; norm: string; shortNorm: string }> = [];
let espnTeamDirectoryLoadedAt = 0;
let espnTeamDirectoryPromise: Promise<void> | null = null;

function normalizeClubForLookup(raw?: string): string {
  return (raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|ac|as|rc|cd|ud|sd|ca|fk|sk|afc|ssc|ogc|osc|aj|us|ss|real clube|club)\b/g, " ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isTeamNameMatch(candidateName: string, targetNames: string[]): boolean {
  const cNorm = normalizeClubForLookup(candidateName);
  if (!cNorm) return false;
  for (const t of targetNames) {
    const tNorm = normalizeClubForLookup(t);
    if (!tNorm) continue;
    if (cNorm === tNorm) return true;
    // Allow substring match only if reasonably specific (>= 5 chars) and not confusing e.g. "paris" with "paris fc"
    if (tNorm.length >= 5 && cNorm.length >= 5) {
      if (cNorm.includes(tNorm) || tNorm.includes(cNorm)) {
        // Avoid matching "Paris Saint-Germain" with "Paris FC"
        if (
          (cNorm.includes("saint germain") && !tNorm.includes("saint germain")) ||
          (tNorm.includes("saint germain") && !cNorm.includes("saint germain"))
        ) {
          continue;
        }
        return true;
      }
    }
  }
  return false;
}

function isWomensOrYouthEspnTeam(item: { displayName?: string; league?: string }): boolean {
  const name = (item.displayName || "").toLowerCase();
  const league = (item.league || "").toLowerCase();
  return (
    league.includes(".w.") ||
    league.includes("women") ||
    league.includes("u20") ||
    league.includes("u19") ||
    league.includes("u21") ||
    name.includes("women") ||
    name.includes("féminin") ||
    name.includes("femenino") ||
    name.includes("ladies") ||
    name.includes("castilla") ||
    /\bu-?1[5-9]\b/i.test(name) ||
    /\bu-?2[0-3]\b/i.test(name) ||
    /\s(ii|iii|b)$/i.test(name)
  );
}

async function ensureEspnTeamDirectory(): Promise<void> {
  if (
    espnTeamDirectory.length > 0 &&
    Date.now() - espnTeamDirectoryLoadedAt < TEAM_ID_CACHE_TTL_MS
  ) {
    return;
  }
  if (espnTeamDirectoryPromise) {
    await espnTeamDirectoryPromise;
    return;
  }

  espnTeamDirectoryPromise = (async () => {
    try {
      const results = await Promise.allSettled(
        DIRECTORY_LEAGUE_SLUGS.map((slug) =>
          fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=100`, {
            headers: { "User-Agent": BROWSER_UA },
            signal: AbortSignal.timeout(6000),
          }).then((r) => (r.ok ? r.json() : null))
        )
      );

      const seen = new Map<string, { id: string; name: string; norm: string; shortNorm: string }>();
      for (const r of results) {
        if (r.status !== "fulfilled" || !r.value) continue;
        const leagues = (r.value as any)?.sports?.[0]?.leagues || [];
        for (const lg of leagues) {
          for (const wrap of lg.teams || []) {
            const t = wrap.team || wrap;
            if (!t?.id || !t?.displayName) continue;
            const idStr = String(t.id);
            if (!seen.has(idStr)) {
              seen.set(idStr, {
                id: idStr,
                name: String(t.displayName),
                norm: normalizeClubForLookup(t.displayName),
                shortNorm: normalizeClubForLookup(t.shortDisplayName || t.name || t.displayName),
              });
            }
          }
        }
      }

      if (seen.size > 0) {
        espnTeamDirectory = Array.from(seen.values());
        espnTeamDirectoryLoadedAt = Date.now();
      }
    } catch (err) {
      logger.warn({ err }, "Failed to refresh ESPN team directory");
    } finally {
      espnTeamDirectoryPromise = null;
    }
  })();

  await espnTeamDirectoryPromise;
}

async function resolveEspnTeamId(
  teamName: string,
  preferredTeamId?: string | number
): Promise<string | null> {
  if (preferredTeamId && /^\d+$/.test(String(preferredTeamId)) && Number(preferredTeamId) > 0 && Number(preferredTeamId) < 1_000_000) {
    return String(preferredTeamId);
  }

  const englishSearchName = resolveTeamEnglishSearchName(teamName);
  const candidates = Array.from(
    new Set([englishSearchName, teamName].map((s) => s.trim()).filter(Boolean))
  );
  const cacheKey = normalizeClubForLookup(englishSearchName || teamName);

  if (cacheKey) {
    const cached = resolvedTeamIdCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < TEAM_ID_CACHE_TTL_MS) {
      return cached.id;
    }
  }

  const saveAndReturn = (id: string) => {
    if (cacheKey) {
      resolvedTeamIdCache.set(cacheKey, { id, timestamp: Date.now() });
    }
    return id;
  };

  // Layer 1: Check ESPN live/cached scoreboards (today, tomorrow, yesterday) on site.api.espn.com
  // This works 100% on Railway/cloud IPs AND covers any club from any country playing around today!
  for (const t of cachedTeams.values()) {
    if (t.id > 0 && t.id < 1_000_000 && isTeamNameMatch(t.name, candidates)) {
      return saveAndReturn(String(t.id));
    }
  }

  try {
    const now = Date.now();
    const dates = [0, 1, -1].map((offset) =>
      new Date(now + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    );
    const dayLists = await Promise.all(dates.map((d) => getEspnFixturesByDate(d).catch(() => [])));
    for (const list of dayLists) {
      for (const f of list) {
        const hId = Number(f.teams?.home?.id || 0);
        const aId = Number(f.teams?.away?.id || 0);
        if (hId > 0 && hId < 1_000_000 && isTeamNameMatch(f.teams?.home?.name || "", candidates)) {
          return saveAndReturn(String(hId));
        }
        if (aId > 0 && aId < 1_000_000 && isTeamNameMatch(f.teams?.away?.name || "", candidates)) {
          return saveAndReturn(String(aId));
        }
      }
    }
  } catch {
    // continue to Layer 2
  }

  // Layer 2: Cached ESPN Team Directory from site.api.espn.com/{league}/teams
  try {
    await ensureEspnTeamDirectory();
    for (const entry of espnTeamDirectory) {
      if (isTeamNameMatch(entry.name, candidates) || isTeamNameMatch(entry.shortNorm, candidates)) {
        return saveAndReturn(entry.id);
      }
    }
  } catch {
    // continue to Layer 3
  }

  // Layer 3: ESPN Search API (with realistic browser UA + strict senior men's soccer filter)
  for (const q of candidates) {
    try {
      const searchUrl = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(
        q
      )}&limit=8&type=team`;
      const searchRes = await fetch(searchUrl, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });
      if (!searchRes.ok) continue;
      const searchData = (await searchRes.json()) as any;
      const soccerItems = (searchData.items || []).filter(
        (it: any) => it.type === "team" && it.sport === "soccer" && !isWomensOrYouthEspnTeam(it)
      );
      const exactMatch =
        soccerItems.find((it: any) => isTeamNameMatch(it.displayName || "", candidates)) ||
        soccerItems[0];
      if (exactMatch?.id) {
        return saveAndReturn(String(exactMatch.id));
      }
    } catch {
      // try next candidate
    }
  }

  return null;
}

function localizeCompetitionShortAr(rawName: string): string {
  const lower = (rawName || "").toLowerCase();
  if (lower.includes("intercontinental")) return "كأس القارات للأندية";
  if (lower.includes("club world cup")) return "كأس العالم للأندية";
  if (lower.includes("uefa champions")) return "دوري أبطال أوروبا";
  if (lower.includes("uefa europa conference")) return "دوري المؤتمر الأوروبي";
  if (lower.includes("uefa europa")) return "الدوري الأوروبي";
  if (lower.includes("caf champions")) return "دوري أبطال إفريقيا";
  if (lower.includes("caf confederation")) return "كأس الكونفيدرالية الإفريقية";
  if (lower.includes("afc champions")) return "دوري أبطال آسيا";
  if (lower.includes("premier league") && lower.includes("english")) return "الدوري الإنجليزي الممتاز";
  if (lower === "english premier league" || lower === "premier league") return "الدوري الإنجليزي الممتاز";
  if (lower.includes("laliga") || lower.includes("la liga")) return "الدوري الإسباني";
  if (lower.includes("copa del rey")) return "كأس ملك إسبانيا";
  if (lower.includes("fa cup")) return "كأس الاتحاد الإنجليزي";
  if (lower.includes("carabao") || lower.includes("efl cup")) return "كأس الرابطة الإنجليزية";
  if (lower.includes("serie a") && !lower.includes("brazil")) return "الدوري الإيطالي";
  if (lower.includes("coppa italia")) return "كأس إيطاليا";
  if (lower.includes("bundesliga")) return "الدوري الألماني";
  if (lower.includes("dfb-pokal") || lower.includes("dfb pokal")) return "كأس ألمانيا";
  if (lower.includes("ligue 1")) return "الدوري الفرنسي";
  if (lower.includes("coupe de france")) return "كأس فرنسا";
  if (lower.includes("south african")) return "الدوري الجنوب إفريقي";
  if (lower.includes("saudi")) return "دوري روشن السعودي";
  if (lower.includes("botola") || lower.includes("moroccan")) return "البطولة المغربية";
  if (lower.includes("egyptian")) return "الدوري المصري الممتاز";
  if (lower.includes("club friendly") || lower.includes("friendly")) return "مباراة ودية";
  return rawName || "المسابقات الرسمية";
}

function localizeOpponentNameAr(rawOppName: string): string {
  const oppKey = (rawOppName || "").toLowerCase().trim();
  if (ARABIC_CLUB_NAMES[oppKey]) return ARABIC_CLUB_NAMES[oppKey];
  // Only check exact normalized match or long keys (>= 6 chars) to prevent "paris" matching "Paris FC"
  const sortedKeys = Object.keys(ARABIC_CLUB_NAMES).sort((a, b) => b.length - a.length);
  for (const k of sortedKeys) {
    if (oppKey === k) return ARABIC_CLUB_NAMES[k];
    if (k.length >= 6 && oppKey.includes(k)) {
      if (k === "paris saint-germain" || k === "paris saint germain") return ARABIC_CLUB_NAMES[k];
      if (!oppKey.includes("paris fc")) return ARABIC_CLUB_NAMES[k];
    }
  }
  return rawOppName;
}

export async function fetchRealTeamRecentForm(
  teamName: string,
  _teamLogo?: string,
  preferredTeamId?: string | number
): Promise<RealTeamFormResult | null> {
  const cleanKey = `${teamName.toLowerCase().trim()}::${preferredTeamId || ""}`;
  const cached = teamFormCache.get(cleanKey);
  if (cached && Date.now() - cached.timestamp < TEAM_FORM_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const teamId = await resolveEspnTeamId(teamName, preferredTeamId);
    if (!teamId) return null;

    // Fetch team's real schedule across ALL competitions on site.api.espn.com
    const schedUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule`;
    const schedRes = await fetch(schedUrl, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(7000),
    });
    if (!schedRes.ok) return null;
    const schedData = (await schedRes.json()) as any;

    const nowMs = Date.now();
    const isValidCompleted = (e: any) =>
      e?.competitions?.[0]?.status?.type?.completed === true &&
      new Date(e.date).getTime() <= nowMs;

    const byEventId = new Map<string, any>();
    for (const e of (schedData.events || []).filter(isValidCompleted)) {
      byEventId.set(String(e.id), e);
    }

    // If fewer than 5 completed, append previous season dynamically
    if (byEventId.size < 5) {
      const prevSeason = new Date().getFullYear() - 1;
      try {
        const prevRes = await fetch(`${schedUrl}?season=${prevSeason}`, {
          headers: { "User-Agent": BROWSER_UA },
          signal: AbortSignal.timeout(6000),
        });
        if (prevRes.ok) {
          const prevData = (await prevRes.json()) as any;
          for (const e of (prevData.events || []).filter(isValidCompleted)) {
            if (!byEventId.has(String(e.id))) {
              byEventId.set(String(e.id), e);
            }
          }
        }
      } catch {
        // ignore previous season error
      }
    }

    const completed = Array.from(byEventId.values());
    if (completed.length === 0) return null;

    // Sort descending by date (most recent real match first)
    completed.sort(
      (a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    const top5 = completed.slice(0, 5);

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsScored = 0;
    let goalsConceded = 0;

    const matches: RealFormMatchItem[] = top5.map((e: any) => {
      const comp = e.competitions?.[0];
      const me =
        comp?.competitors?.find((c: any) => String(c.id) === teamId) ||
        comp?.competitors?.[0];
      const opp =
        comp?.competitors?.find((c: any) => String(c.id) !== teamId) ||
        comp?.competitors?.[1];

      const myScore = parseInt(me?.score?.displayValue ?? me?.score?.value ?? "0", 10) || 0;
      const oppScore = parseInt(opp?.score?.displayValue ?? opp?.score?.value ?? "0", 10) || 0;
      goalsScored += myScore;
      goalsConceded += oppScore;

      let result: "W" | "D" | "L" = "D";
      if (myScore > oppScore) {
        result = "W";
        wins++;
      } else if (myScore < oppScore) {
        result = "L";
        losses++;
      } else {
        draws++;
      }

      const isHome = me?.homeAway === "home";
      const rawOppName = opp?.team?.displayName || "المنافس";
      const arabicOpp = localizeOpponentNameAr(rawOppName);

      const oppLogo =
        opp?.team?.logos?.[0]?.href ||
        opp?.team?.logo ||
        resolveTeamBadge(opp?.team, rawOppName) ||
        "";

      const compName = localizeCompetitionShortAr(
        e.league?.name || comp?.league?.name || "المسابقات الرسمية"
      );

      return {
        date: formatArabicRelativeDate(e.date),
        rawDate: e.date,
        opponent: arabicOpp,
        opponentLogo: oppLogo,
        result,
        // Always show this team's score first so W/D/L matches the scoreline at a glance
        score: `${myScore} - ${oppScore}`,
        competition: compName,
        isHome,
      };
    });

    const formResult: RealTeamFormResult = {
      teamName,
      matches,
      formBadges: matches.map((m) => m.result),
      stats: {
        wins,
        draws,
        losses,
        goalsScored,
        goalsConceded,
      },
    };

    teamFormCache.set(cleanKey, { data: formResult, timestamp: Date.now() });
    return formResult;
  } catch (err) {
    logger.warn({ err, teamName }, "Error fetching real team form from ESPN");
    return null;
  }
}

export async function fetchRealMatchH2H(
  homeName: string,
  awayName: string,
  competitionName = "المسابقات الرسمية",
  preferredHomeId?: string | number,
  preferredAwayId?: string | number
): Promise<RealH2HResult | null> {
  const h2hKey = `${homeName.toLowerCase()}_vs_${awayName.toLowerCase()}`;
  const cached = H2H_CACHE.get(h2hKey);
  if (cached && Date.now() - cached.timestamp < TEAM_FORM_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const [homeTeamId, awayTeamId] = await Promise.all([
      resolveEspnTeamId(homeName, preferredHomeId),
      resolveEspnTeamId(awayName, preferredAwayId),
    ]);

    if (homeTeamId) {
      const currentYear = new Date().getFullYear();
      const [schedCur, schedPrev1, schedPrev2] = await Promise.all([
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${homeTeamId}/schedule`, {
          headers: { "User-Agent": BROWSER_UA },
          signal: AbortSignal.timeout(7000),
        }).catch(() => null),
        fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${homeTeamId}/schedule?season=${currentYear - 1}`,
          { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(6000) }
        ).catch(() => null),
        fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${homeTeamId}/schedule?season=${currentYear - 2}`,
          { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(6000) }
        ).catch(() => null),
      ]);

      const rawLists = await Promise.all([
        schedCur?.ok ? schedCur.json().then((j: any) => j.events || []).catch(() => []) : [],
        schedPrev1?.ok ? schedPrev1.json().then((j: any) => j.events || []).catch(() => []) : [],
        schedPrev2?.ok ? schedPrev2.json().then((j: any) => j.events || []).catch(() => []) : [],
      ]);

      const awayCandidates = [awayName, resolveTeamEnglishSearchName(awayName)].filter(Boolean);
      const uniqueEvents = new Map<string, any>();

      for (const list of rawLists) {
        for (const e of list) {
          if (e?.competitions?.[0]?.status?.type?.completed !== true) continue;
          const opp = e.competitions?.[0]?.competitors?.find(
            (c: any) => String(c.id) !== homeTeamId
          );
          if (!opp) continue;
          const matchesAway =
            (awayTeamId && String(opp.id) === awayTeamId) ||
            isTeamNameMatch(opp?.team?.displayName || "", awayCandidates);
          if (matchesAway && !uniqueEvents.has(String(e.id))) {
            uniqueEvents.set(String(e.id), e);
          }
        }
      }

      const h2hEvents = Array.from(uniqueEvents.values()).sort(
        (a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      if (h2hEvents.length > 0) {
        let homeWins = 0;
        let draws = 0;
        let awayWins = 0;
        const matches: RealH2HMatchItem[] = [];

        for (const ev of h2hEvents.slice(0, 5)) {
          const comp = ev.competitions[0];
          const matchHomeC = comp.competitors.find((c: any) => c.homeAway === "home") || comp.competitors[0];
          const matchAwayC = comp.competitors.find((c: any) => c.homeAway === "away") || comp.competitors[1];

          const hS = parseInt(matchHomeC?.score?.displayValue ?? matchHomeC?.score?.value ?? "0", 10) || 0;
          const aS = parseInt(matchAwayC?.score?.displayValue ?? matchAwayC?.score?.value ?? "0", 10) || 0;

          // Determine winner in that match AND attribute summary counts to CURRENT homeTeamId vs awayTeamId
          let winner: "home" | "away" | "draw" = "draw";
          const currentHomeWasVenueHome = String(matchHomeC?.id) === homeTeamId;
          if (hS > aS) {
            winner = "home";
            if (currentHomeWasVenueHome) homeWins++;
            else awayWins++;
          } else if (aS > hS) {
            winner = "away";
            if (currentHomeWasVenueHome) awayWins++;
            else homeWins++;
          } else {
            draws++;
          }

          matches.push({
            date: formatArabicRelativeDate(ev.date),
            competition: localizeCompetitionShortAr(ev.league?.name || comp.league?.name || competitionName),
            homeTeam: localizeOpponentNameAr(matchHomeC?.team?.displayName || homeName),
            awayTeam: localizeOpponentNameAr(matchAwayC?.team?.displayName || awayName),
            homeScore: hS,
            awayScore: aS,
            winner,
          });
        }

        const total = matches.length;
        const homeWinPct = Math.round((homeWins / total) * 100);
        const drawPct = Math.round((draws / total) * 100);
        const awayWinPct = Math.max(0, 100 - homeWinPct - drawPct);

        const res: RealH2HResult = {
          summary: {
            homeWins,
            draws,
            awayWins,
            total,
            homeWinPct,
            drawPct,
            awayWinPct,
          },
          matches,
        };

        H2H_CACHE.set(h2hKey, { data: res, timestamp: Date.now() });
        return res;
      }
    }
  } catch (err) {
    logger.warn({ err, homeName, awayName }, "H2H fetch issue");
  }

  return {
    summary: {
      homeWins: 0,
      draws: 0,
      awayWins: 0,
      total: 0,
      homeWinPct: 0,
      drawPct: 0,
      awayWinPct: 0,
    },
    matches: [],
  };
}

export async function getMatchRealFormAndH2H(
  fixtureId: string | number,
  homeName?: string,
  awayName?: string,
  competitionName = "الدوري"
): Promise<{
  homeForm: RealTeamFormResult | null;
  awayForm: RealTeamFormResult | null;
  h2h: RealH2HResult | null;
}> {
  let resolvedHome = homeName;
  let resolvedAway = awayName;
  let resolvedComp = competitionName;
  let espnHomeId: number | undefined;
  let espnAwayId: number | undefined;

  const numId = parseInt(String(fixtureId), 10);
  if (!isNaN(numId)) {
    try {
      const espnFix = await getEspnMatchById(numId);
      if (espnFix) {
        resolvedHome = resolvedHome || espnFix.teams?.home?.name;
        resolvedAway = resolvedAway || espnFix.teams?.away?.name;
        resolvedComp = resolvedComp || espnFix.league?.name;
        if (espnFix.teams?.home?.id && espnFix.teams.home.id < 1_000_000) {
          espnHomeId = espnFix.teams.home.id;
        }
        if (espnFix.teams?.away?.id && espnFix.teams.away.id < 1_000_000) {
          espnAwayId = espnFix.teams.away.id;
        }
      } else if (!resolvedHome || !resolvedAway) {
        const mFix = await getMatchoraFixtureById(numId);
        if (mFix) {
          resolvedHome = resolvedHome || mFix.teams?.home?.name;
          resolvedAway = resolvedAway || mFix.teams?.away?.name;
          resolvedComp = resolvedComp || mFix.league?.name;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!resolvedHome || !resolvedAway) {
    return { homeForm: null, awayForm: null, h2h: null };
  }

  // Fetch home form, away form, and H2H in parallel
  const [homeForm, awayForm, h2h] = await Promise.all([
    fetchRealTeamRecentForm(resolvedHome, undefined, espnHomeId),
    fetchRealTeamRecentForm(resolvedAway, undefined, espnAwayId),
    fetchRealMatchH2H(resolvedHome, resolvedAway, resolvedComp, espnHomeId, espnAwayId),
  ]);

  return { homeForm, awayForm, h2h };
}

