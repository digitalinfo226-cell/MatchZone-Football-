import type { Competition, Match, Team } from './mock-data';
import { SUPPORTED_COMPETITIONS } from './competitions.config';
import { getArabicTeamName } from './arabic-helpers';
import { formatCompetitionInfo, isSupportedScheduleCompetition, normalizeCompetitionName } from './competitions-map';
import { resolveMatchStadium, isBrazilianMatch, type TeamFormResult, type H2HResult } from './match-details-helpers';
import {
  fetchCompetitionProfileDirectFromEspn,
  fetchCompetitionMatchesDirectFromEspn,
  fetchFixturesByDateDirectFromEspn,
  fetchLiveClockDirectFromEspn,
  fetchMatchDetailsDirectFromEspn,
  fetchMatchEventsDirectFromEspn,
  fetchMatchFormAndH2HDirectFromEspn,
  fetchMatchLineupsDirectFromEspn,
  fetchMatchStatisticsDirectFromEspn,
  fetchNewsDirectFromEspn,
  fetchStandingsDirectFromEspn,
  fetchTeamProfileDirectFromEspn,
} from './espn-client';

const DEFAULT_HOSTING_BACKEND = 'https://matchzone-mu.vercel.app/api';

function resolveApiBase(): string {
  const configured = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL : undefined;
  if (configured && String(configured).trim()) {
    return String(configured).trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
      return DEFAULT_HOSTING_BACKEND;
    }
  }
  return '/api';
}

export const API_BASE = resolveApiBase();
const TOKEN_KEY = 'matchzone-token';
const USER_KEY = 'matchzone-user';

export type ApiUser = {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  avatarUrl: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export interface AuthorizedStream {
  id: number;
  match_id: number;
  provider: string;
  stream_url: string;
  stream_type: 'hls' | 'dash' | 'iframe';
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type ApiFavorite = {
  entity_type: 'match' | 'team' | 'competition';
  entity_id: number;
};

export interface ApiFootballFixtureRaw {
  fixture: {
    id: number;
    referee: string | null;
    date: string;
    venue: { id: number | null; name: string | null; city: string | null };
    status: { long: string; short: string; elapsed: number | null; extra?: number | null };
  };
  league: {
    id: number;
    name: string;
    country: string;
    logo: string;
    flag: string | null;
    round: string;
  };
  teams: {
    home: { id: number; name: string; logo: string; winner: boolean | null };
    away: { id: number; name: string; logo: string; winner: boolean | null };
  };
  goals: { home: number | null; away: number | null };
  score?: {
    halftime: { home: number | null; away: number | null };
    fulltime: { home: number | null; away: number | null };
  };
  events?: ApiMatchEvent[];
  lineups?: ApiMatchLineup[];
  statistics?: ApiMatchStatistic[];
}

export interface ApiMatchEvent {
  time: { elapsed: number; extra: number | null };
  team: { id: number; name: string; logo: string };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  type: string; // "Goal", "Card", "subst", "Var"
  detail: string;
  comments: string | null;
}

export interface ApiMatchLineup {
  team: { id: number; name: string; logo: string };
  coach: { id: number | null; name: string | null; photo: string | null };
  formation: string | null;
  startXI: Array<{
    player: { id: number; name: string; number: number; pos: string; grid: string | null };
  }>;
  substitutes: Array<{
    player: { id: number; name: string; number: number; pos: string; grid: string | null };
  }>;
}

export interface ApiMatchStatistic {
  team: { id: number; name: string; logo: string };
  statistics: Array<{ type: string; value: string | number | null }>;
}

export interface StandingEntry {
  position: number;
  teamId: number;
  teamName: string;
  teamLogo?: string;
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

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 0, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

function getToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function normalizeAvatarUrl(url?: string | null): string | null {
  if (!url) return url ?? null;
  if (!/googleusercontent\.com|ggpht\.com/i.test(url)) return url;
  if (/=s\d+(?:-[a-z0-9-]+)*/i.test(url)) {
    return url.replace(/=s\d+(?:-[a-z0-9-]+)*/i, '=s512-c');
  }
  if (/([?&])sz=\d+/i.test(url)) {
    return url.replace(/([?&])sz=\d+/i, '$1sz=512');
  }
  return url;
}

function normalizeUserAvatar(user: ApiUser): ApiUser {
  return {
    ...user,
    avatarUrl: normalizeAvatarUrl(user.avatarUrl),
  };
}

export function getStoredUser(): ApiUser | null {
  try {
    const value = window.localStorage.getItem(USER_KEY);
    return value ? normalizeUserAvatar(JSON.parse(value) as ApiUser) : null;
  } catch {
    return null;
  }
}

export function clearStoredAuth() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function saveAuth(token: string, user: ApiUser) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(normalizeUserAvatar(user)));
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getToken();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && !headers.has('X-Client-Timezone')) headers.set('X-Client-Timezone', tz);
  } catch {
    // ignore
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiRequestError('The MatchZone API is unavailable. Please check backend connection.');
  }

  const body = (await response.json().catch(() => null)) as
    | { message?: string; error?: string; code?: string }
    | null;

  if (!response.ok) {
    throw new ApiRequestError(
      body?.message ?? body?.error ?? `Request failed with status ${response.status}`,
      response.status,
      body?.code
    );
  }

  return body as T;
}

function colorForIndex(index: number) {
  return ['#dd274b', '#62b7e8', '#d7dbe5', '#e04563', '#d51f3f', '#4e8ed9', '#6e7dcc', '#d63e43', '#e5c82b', '#5b9bd7'][
    index % 10
  ];
}

export {
  formatMoroccoMatchDate as formatMatchDate,
  formatMoroccoTime as formatMatchTime,
  formatMoroccoKickoffExact as formatKickoffExact,
  getMoroccoDateOnly,
  getMoroccoLocalDate,
  getMoroccoDaysList,
  isMatchToday,
} from './morocco-time';

import {
  formatMoroccoMatchDate as formatMatchDate,
  formatMoroccoTime as formatMatchTime,
  formatMoroccoKickoffExact as formatKickoffExact,
  getMoroccoDateOnly,
  isMatchToday,
} from './morocco-time';

/**
 * Safely format match minute, handling stoppage time like 90 + 1', 45 + 2',
 * fixing erroneous concatenated strings like "901" -> "90 + 1'",
 * and ensuring clean presentation without inverted RTL issues.
 */
export function formatMatchMinute(minuteOrElapsed?: string | number | null, extra?: number | null): string {
  if (minuteOrElapsed === null || minuteOrElapsed === undefined || minuteOrElapsed === '') {
    return '';
  }

  // If extra is provided explicitly
  if (extra !== null && extra !== undefined && extra > 0) {
    const base = String(minuteOrElapsed).replace(/\D/g, '') || String(minuteOrElapsed);
    return `${base} + ${extra}'`;
  }

  const str = String(minuteOrElapsed).trim();

  // If already like 90+1, 90 + 1, 90'+1', 45+3, etc.
  const plusMatch = str.match(/^(\d+)['’]?\s*\+\s*(\d+)['’]?/);
  if (plusMatch) {
    return `${plusMatch[1]} + ${plusMatch[2]}'`;
  }

  // Strip quotes and punctuation
  const clean = str.replace(/['’‘]/g, '').trim();

  // Fix concatenated stoppage time:
  // e.g. 901 -> 90 + 1', 902 -> 90 + 2', 9010 -> 90 + 10'
  const match90 = clean.match(/^90([1-9]\d?)$/);
  if (match90) {
    return `90 + ${match90[1]}'`;
  }

  // 451 -> 45 + 1', 452 -> 45 + 2'
  const match45 = clean.match(/^45([1-9]\d?)$/);
  if (match45) {
    return `45 + ${match45[1]}'`;
  }

  // 1051 -> 105 + 1', 1201 -> 120 + 1'
  const match105 = clean.match(/^105([1-9]\d?)$/);
  if (match105) {
    return `105 + ${match105[1]}'`;
  }
  const match120 = clean.match(/^120([1-9]\d?)$/);
  if (match120) {
    return `120 + ${match120[1]}'`;
  }

  // Pure digits: 15 -> 15'
  if (/^\d+$/.test(clean)) {
    return `${clean}'`;
  }

  // Non-minute statuses
  if (clean === 'HT' || clean === 'INT' || clean === 'إستراحة' || clean.toLowerCase() === 'half time' || clean.toLowerCase() === 'halftime') {
    return 'إستراحة';
  }

  if (['FT', 'ET', 'PST', 'انتهت'].includes(clean)) {
    return clean === 'FT' ? 'انتهت' : clean;
  }

  if (clean === '1H') {
    return "0'";
  }
  if (clean === '2H') {
    return "46'";
  }
  if (clean === 'LIVE' || clean === 'مباشر' || clean === 'جارية') {
    return "0'";
  }

  return clean.endsWith("'") ? clean : `${clean}'`;
}

export function normalizeApiFootballFixture(f: ApiFootballFixtureRaw): Match {
  let status: Match['status'] = 'upcoming';
  let short = f.fixture.status.short;

  // Auto-detect finished match if normal match duration has passed
  const kickoffMs = f.fixture.date ? new Date(f.fixture.date).getTime() : 0;
  const isFutureKickoff = kickoffMs > 0 && kickoffMs > Date.now();
  const elapsedMinutes = kickoffMs > 0 ? (Date.now() - kickoffMs) / 60000 : 0;
  const elapsedNum = f.fixture.status.elapsed ?? 0;
  if (short !== 'FT' && short !== 'AET' && short !== 'PEN' && short !== 'PST') {
    if (elapsedMinutes >= 140 || (elapsedMinutes >= 118 && elapsedNum >= 90)) {
      short = 'FT';
    }
  }

  // If kickoff is in the future, the starting whistle has NOT blown yet! Strictly upcoming.
  if (isFutureKickoff) {
    status = 'upcoming';
  } else if (['FT', 'AET', 'PEN', 'PST'].includes(short)) {
    status = 'finished';
  } else if (['1H', '2H', 'HT', 'INT', 'ET', 'P', 'LIVE', 'BT'].includes(short)) {
    status = 'live';
  }

  let minuteText: string | undefined = undefined;
  if (status === 'live') {
    const elapsed = f.fixture.status.elapsed;
    const extra = (f.fixture.status as any)?.extra;
    
    if (short === 'HT' || short === 'INT') {
      minuteText = 'إستراحة';
    } else if (elapsed !== null && elapsed !== undefined) {
      minuteText = formatMatchMinute(elapsed, extra);
    } else if (kickoffMs > 0) {
      // Calculate exact live minute from kickoff time starting from minute 0
      const diffMins = Math.max(0, Math.floor(elapsedMinutes));
      if (diffMins <= 45) {
        minuteText = `${diffMins}'`;
      } else if (diffMins <= 60) {
        minuteText = 'إستراحة';
      } else if (diffMins <= 105) {
        const calcMin = Math.min(90, Math.max(46, diffMins - 15));
        minuteText = `${calcMin}'`;
      } else if (diffMins < 125) {
        const calcExtra = Math.max(1, diffMins - 105);
        minuteText = `90 + ${calcExtra}'`;
      } else {
        minuteText = '90 + 5\'';
      }
    } else {
      minuteText = '0\'';
    }
  } else if (status === 'finished') {
    minuteText = 'انتهت';
  }

  let compId = String(f.league.id);
  let compName = f.league.name;
  let compCountry = f.league.country;
  let compLogo = f.league.logo;

  const isBr = isBrazilianMatch(f.teams.home.name, f.teams.away.name);
  if (
    isBr &&
    (compName.toLowerCase().includes('serie a') ||
      compId === '135' ||
      compId === '4' ||
      (compCountry || '').toLowerCase().includes('italy'))
  ) {
    compId = '71';
    compName = 'Campeonato Brasileiro Série A';
    compCountry = 'Brazil';
    compLogo = 'https://media.api-sports.io/football/leagues/71.png';
  }

  // Safety check: ensure Asian clubs are never assigned to UEFA Champions League
  const homeL = (f.teams.home.name || '').toLowerCase();
  const awayL = (f.teams.away.name || '').toLowerCase();
  const isAsianClubs =
    homeL.includes('hilal') || awayL.includes('hilal') || homeL.includes('الهلال') || awayL.includes('الهلال') ||
    homeL.includes('sadd') || awayL.includes('sadd') || homeL.includes('السد') || awayL.includes('السد') ||
    homeL.includes('ittihad') || awayL.includes('ittihad') || homeL.includes('الاتحاد') || awayL.includes('الاتحاد') ||
    homeL.includes('nassr') || awayL.includes('nassr') || homeL.includes('النصر') || awayL.includes('النصر') ||
    homeL.includes('gamba') || awayL.includes('gamba') ||
    homeL.includes('shanghai') || awayL.includes('shanghai') ||
    homeL.includes('buriram') || awayL.includes('buriram') ||
    homeL.includes('kashima') || awayL.includes('kashima') ||
    homeL.includes('ratchaburi') || awayL.includes('ratchaburi') ||
    homeL.includes('kyoto') || awayL.includes('kyoto') ||
    homeL.includes('daejeon') || awayL.includes('daejeon') ||
    homeL.includes('beijing') || awayL.includes('beijing') ||
    homeL.includes('shorta') || awayL.includes('shorta') ||
    homeL.includes('bengal') || awayL.includes('bengal') ||
    homeL.includes('seeb') || awayL.includes('seeb') ||
    homeL.includes('hussein') || awayL.includes('hussein') ||
    homeL.includes('shabab al-ahli') || awayL.includes('shabab al-ahli');

  if (isAsianClubs && (compName.includes('أوروبا') || compId === '2')) {
    const isTwo = homeL.includes('shorta') || awayL.includes('shorta') || homeL.includes('bengal') || awayL.includes('bengal') || homeL.includes('seeb') || awayL.includes('seeb') || homeL.includes('hussein') || awayL.includes('hussein');
    compId = isTwo ? '18' : '17';
    compName = isTwo ? 'دوري أبطال آسيا 2' : 'دوري أبطال آسيا للنخبة';
    compCountry = 'Asia';
    compLogo = `https://media.api-sports.io/football/leagues/${isTwo ? '18' : '17'}.png`;
  }

  const resolvedVenue = resolveMatchStadium({
    venue: f.fixture.venue?.name,
    homeName: f.teams.home.name,
    awayName: f.teams.away.name,
    country: compCountry,
    competitionName: compName,
  });

  return {
    id: String(f.fixture.id),
    competitionId: compId,
    competitionName: compName,
    competitionLogo: compLogo,
    competitionCountry: compCountry,
    round: f.league.round,
    home: String(f.teams.home.id),
    homeName: f.teams.home.name,
    homeLogo: f.teams.home.logo,
    away: String(f.teams.away.id),
    awayName: f.teams.away.name,
    awayLogo: f.teams.away.logo,
    homeScore: f.goals.home ?? 0,
    awayScore: f.goals.away ?? 0,
    status,
    time: formatMatchTime(f.fixture.date, status),
    kickoffTime: formatKickoffExact(f.fixture.date),
    rawDate: f.fixture.date,
    date: formatMatchDate(f.fixture.date),
    venue: resolvedVenue === 'غير معروف' ? '' : resolvedVenue,
    minute: minuteText,
  };
}

const MAJOR_LEAGUE_IDS = new Set([
  39, 140, 135, 78, 61, 2, 3, 848, 531, 1, 15, 1168, 29, 30, 31, 32, 33, 34, 35, 4, 5, 7, 6, 36, 9, 10, 667, 16, 17, 18, 20, 12, 22, 400, 28,
  143, 45, 48, 137, 81, 66, 556, 547, 529, 526, 528,
  94, 88, 203, 206, 144, 179, 197, 71, 128,
  200, 201, 307, 308, 309, 826, 233, 234, 305, 306, 301, 302, 202, 186, 533,
  2021, 2014, 2019, 2002, 2015, 2001, 2146, 2000, 2018,
]);

export function isMajorCompetitionRaw(f: ApiFootballFixtureRaw): boolean {
  if (!f || !f.league) return false;

  const name = (f.league.name || '').toLowerCase().trim();
  const country = (f.league.country || '').toLowerCase().trim();
  const home = (f.teams?.home?.name || '').toLowerCase().trim();
  const away = (f.teams?.away?.name || '').toLowerCase().trim();

  // 1. Strictly reject Women, Youth, U-teams, Club Friendlies, Lower divisions
  const isYouthOrLower =
    name.includes('women') || name.includes('woman') || name.includes('féminin') || name.includes('feminin') ||
    name.includes('femme') || name.includes('femenil') || name.includes('femenina') || name.includes('frauen') ||
    name.includes('damen') || name.includes('ladies') || name.includes('girls') || name.includes('uwcl') ||
    name.includes('wchampions') || /\bwsl\b/i.test(name) || /\bnwsl\b/i.test(name) || /\bliga f\b/i.test(name) ||
    home.endsWith(' w') || away.endsWith(' w') || home.includes('women') || away.includes('women') ||
    home.includes('ladies') || away.includes('ladies') || home.includes('frauen') || away.includes('frauen') ||
    (name.includes('club') && name.includes('friend')) || name.includes('friendlies clubs') || // Rejects "Friendlies Clubs" but allows FIFA Club World Cup
    /\bu-?1[5-9]\b/i.test(name) || /\bu-?2[0-3]\b/i.test(name) ||
    /\bu-?1[5-9]\b/i.test(home) || /\bu-?2[0-3]\b/i.test(home) ||
    /\bu-?1[5-9]\b/i.test(away) || /\bu-?2[0-3]\b/i.test(away) ||
    name.includes('youth') || name.includes('reserve') || name.includes('2nd') || name.includes('division 2') ||
    name.includes('serie b') || name.includes('serie c') || name.includes('segunda') || name.includes('championship') ||
    name.includes('league one') || name.includes('league two') || name.includes('ligue 2') || name.includes('2. bundesliga');

  if (isYouthOrLower) return false;

  const leagueId = Number(f.league.id);

  // Big 5 exact IDs & strict countries (rejection of Ghana, Bhutan, Peru, etc.)
  if ([39, 2021].includes(leagueId)) return country === 'england' || country === '';
  if ([140, 2014].includes(leagueId)) return country === 'spain' || country === '';
  if ([135, 2019].includes(leagueId)) return country === 'italy' || country === '';
  if ([78, 2002].includes(leagueId)) return country === 'germany' || country === '';
  if ([61, 2015].includes(leagueId)) return country === 'france' || country === '';

  // Big 5 by country AND name
  if (country === 'england' && (name === 'premier league' || name.includes('premier league'))) return true;
  if (country === 'spain' && (name === 'la liga' || name === 'primera división' || name.includes('la liga'))) return true;
  if (country === 'italy' && (name === 'serie a' || name.includes('serie a'))) return true;
  if (country === 'germany' && (name === 'bundesliga' || name.includes('bundesliga'))) return true;
  if (country === 'france' && (name === 'ligue 1' || name.includes('ligue 1'))) return true;

  // Big 5 Domestic Cups & Super Cups
  if ([143, 45, 48, 137, 81, 66, 556, 547, 529, 526, 528].includes(leagueId)) return true;
  if (
    name.includes('copa del rey') || name.includes('copa de rey') || name.includes('كأس ملك إسبانيا') ||
    name.includes('fa cup') || name.includes('كأس الاتحاد الإنجليزي') ||
    name.includes('carabao cup') || name.includes('efl cup') || name.includes('english league cup') || name.includes('كأس الرابطة') ||
    name.includes('coppa italia') || name.includes('كأس إيطاليا') ||
    name.includes('dfb-pokal') || name.includes('dfb pokal') || name.includes('german cup') || name.includes('كأس ألمانيا') ||
    name.includes('coupe de france') || name.includes('كأس فرنسا') ||
    name.includes('supercopa de espa') || name.includes('spanish super') || name.includes('السوبر الإسباني') ||
    name.includes('supercoppa italiana') || name.includes('italian super') || name.includes('السوبر الإيطالي') ||
    name.includes('dfl-supercup') || name.includes('dfl supercup') || name.includes('german super') || name.includes('السوبر الألماني') ||
    name.includes('trophee des champions') || name.includes('trophée des champions') || name.includes('french super') || name.includes('السوبر الفرنسي') ||
    name.includes('community shield') || name.includes('درع المجتمع')
  ) return true;

  // Major Arab Leagues & Tournaments
  // Moroccan Botola Pro & Throne Cup
  if (
    leagueId === 200 || leagueId === 201 ||
    country === 'morocco' || country === 'المغرب' ||
    name.includes('botola') || name.includes('المغربي') || name.includes('throne cup') || name.includes('كأس العرش')
  ) return true;

  // Saudi Pro League (Roshn), King's Cup & Saudi Super Cup
  if (
    leagueId === 307 || leagueId === 308 || leagueId === 309 || leagueId === 826 ||
    country === 'saudi arabia' || country === 'السعودية' ||
    name.includes('saudi') || name.includes('roshn') || name.includes('سعودي')
  ) return true;

  // Additional Major European & Americas Leagues
  if (leagueId === 94 || name.includes('primeira liga') || name.includes('liga portugal') || name.includes('البرتغالي')) return true;
  if (leagueId === 88 || name.includes('eredivisie') || name.includes('الهولندي')) return true;
  if (leagueId === 203 || leagueId === 206 || name.includes('super lig') || name.includes('süper lig') || name.includes('turkish cup') || name.includes('التركي') || name.includes('كأس تركيا')) return true;
  if (leagueId === 144 || name.includes('jupiler') || name.includes('belgian') || name.includes('البلجيكي')) return true;
  if (leagueId === 179 || name.includes('scottish premiership') || name.includes('الاسكتلندي الممتاز')) return true;
  if (leagueId === 197 || (name.includes('super league') && (country === 'greece' || country === 'اليونان' || name.includes('greek') || name.includes('اليوناني')))) return true;
  if (leagueId === 71 || ((country === 'brazil' || country === 'البرازيل') && name.includes('serie a')) || name.includes('البرازيلي')) return true;
  if (leagueId === 128 || ((country === 'argentina' || country === 'الأرجنتين') && (name.includes('liga profesional') || name.includes('primera'))) || name.includes('الأرجنتيني')) return true;

  // Egyptian Premier League & Egypt Cup
  if (
    leagueId === 233 || leagueId === 234 ||
    country === 'egypt' || country === 'مصر' ||
    name.includes('egypt') || name.includes('الدوري المصري')
  ) return true;

  // UAE Pro League (ADNOC) & President Cup
  if (
    leagueId === 301 || leagueId === 302 ||
    country === 'united arab emirates' || country === 'الإمارات' ||
    name.includes('uae') || name.includes('adnoc') || name.includes('الإمارات')
  ) return true;

  // Qatar Stars League & Emir Cup
  if (
    leagueId === 305 || leagueId === 306 ||
    country === 'qatar' || country === 'قطر' ||
    name.includes('qatar') || name.includes('نجوم قطر')
  ) return true;

  // Tunisian Ligue 1
  if (
    leagueId === 202 ||
    country === 'tunisia' || country === 'تونس' ||
    name.includes('tunis') || name.includes('التونسي')
  ) return true;

  // Algerian Ligue 1
  if (
    leagueId === 186 ||
    country === 'algeria' || country === 'الجزائر' ||
    name.includes('algeria') || name.includes('الجزائري')
  ) return true;

  // Champions League & European Cups
  if ([2, 2001].includes(leagueId) || name.includes('uefa champions league') || name.includes('champions league')) return true;
  if ([3, 2146].includes(leagueId) || name.includes('uefa europa league') || name.includes('europa league')) return true;
  if (leagueId === 848 || name.includes('uefa conference league') || name.includes('conference league')) return true;
  if (leagueId === 531 || name.includes('uefa super cup')) return true;

  // Continental Club Tournaments (Africa & Asia)
  if (
    leagueId === 12 || leagueId === 20 || leagueId === 533 ||
    name.includes('caf champions') || name.includes('caf confederation') || name.includes('دوري أبطال إفريقيا') || name.includes('الكونفدرالية')
  ) return true;

  if (
    leagueId === 17 || leagueId === 18 ||
    name.includes('afc champions') || name.includes('دوري أبطال آسيا')
  ) return true;

  // FIFA Global Club Tournaments (Intercontinental Cup & Club World Cup)
  if (
    leagueId === 1168 ||
    leagueId === 15 ||
    name.includes('intercontinental') ||
    name.includes('كأس القارات') ||
    name.includes('كاس القارات') ||
    name.includes('club world cup') ||
    name.includes('كأس العالم للأندية') ||
    name.includes('كاس العالم للاندية')
  ) return true;

  // National Teams / International
  // World Cup & Qualifiers
  if (leagueId === 1 || leagueId === 2000 || name.includes('world cup') || name.includes('fifa')) return true;
  // Euro & Qualifiers
  if (leagueId === 4 || leagueId === 5 || leagueId === 2018 || (name.includes('euro') && (name.includes('championship') || name.includes('qualification')))) return true;
  // UEFA Nations League
  if (leagueId === 7 || (name.includes('nations league') && !name.includes('concacaf'))) return true;
  // CONCACAF Nations League & Gold Cup
  if (leagueId === 400 || leagueId === 22 || name.includes('concacaf nations league') || name.includes('concacaf gold cup') || name.includes('concacaf')) return true;
  // AFCON / CAN
  if (leagueId === 6 || leagueId === 36 || name.includes('africa cup') || name.includes('afcon') || name.includes('coupe d\'afrique') || name.includes('can ') || name.startsWith('can')) return true;
  // Copa America
  if (leagueId === 9 || name.includes('copa america') || name.includes('copa américa')) return true;
  // Asian Cup
  if ([15, 16, 17].includes(leagueId) || name.includes('asian cup')) return true;
  // Senior International Friendlies
  if ((leagueId === 10 || leagueId === 667 || name.includes('friend')) && (country === 'world' || country === 'international')) {
    return true;
  }

  if (
    [262, 11, 24, 22, 400, 28, 480, 207, 218, 119, 103, 113, 98, 292, 188, 253, 13, 40, 141].includes(leagueId)
  ) {
    return true;
  }

  return false;
}

function toClientPhoneticSkeleton(raw: string): string {
  let s = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(^|\s)(al|el)[\s-]+/gi, '$1')
    .replace(/\b(الرياضي|الرياضية|البيضاوي|التونسي|المصري|المغربي|نادي|اتحاد|شباب|أمل|امل|مستقبل|سي|إس|اس|كي|في|fc|cf|sc|ac|as|afc|kv|kvc|rc|ud|sv|vk|st)\b/gi, ' ')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/(^|\s)ب(?=[أإآا])/g, '$1');

  const arMap: Record<string, string> = {
    ا: 'a', أ: 'a', إ: 'a', آ: 'a', ى: 'a', ة: 'a',
    ب: 'b', ت: 't', ث: 't', ط: 't',
    ج: 'j', ح: 'h', ه: 'h', خ: 'kh',
    د: 'd', ذ: 'z', ض: 'd', ظ: 'z',
    ر: 'r', ز: 'z',
    س: 's', ص: 's', ش: 'sh',
    ع: 'a', غ: 'g',
    ف: 'f', ق: 'k', ك: 'k',
    ل: 'l', م: 'm', ن: 'n',
    و: 'w', ي: 'y', ئ: 'y', ؤ: 'w',
  };

  let out = '';
  for (const ch of s) out += arMap[ch] ?? ch;
  return out
    .replace(/ph/g, 'f')
    .replace(/sh|ch/g, 's')
    .replace(/th/g, 't')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/[cqk]/g, 'k')
    .replace(/[vp]/g, (m) => (m === 'v' ? 'f' : 'b'))
    .replace(/[gj]/g, 'j')
    .replace(/[^a-z0-9]/g, '')
    .replace(/[aeiouyw]+/g, '')
    .replace(/(.)\1+/g, '$1');
}

function clientPhoneticMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b || (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)))) return true;
  const setA = new Set(a.split(''));
  const setB = new Set(b.split(''));
  let inter = 0;
  for (const c of setA) if (setB.has(c)) inter++;
  return (2 * inter) / (setA.size + setB.size) >= 0.78;
}

export function areClientMatchesSame(
  homeA?: string,
  awayA?: string,
  homeB?: string,
  awayB?: string,
  meta?: { dateA?: string; leagueA?: string | number; dateB?: string; leagueB?: string | number }
): boolean {
  const hA = normTeam(homeA || '');
  const aA = normTeam(awayA || '');
  const hB = normTeam(homeB || '');
  const aB = normTeam(awayB || '');
  if (hA && aA && hB && aB) {
    const direct = (hA === hB || hA.includes(hB) || hB.includes(hA)) && (aA === aB || aA.includes(aB) || aB.includes(aA));
    const rev = (hA === aB || hA.includes(aB) || aB.includes(hA)) && (aA === hB || aA.includes(hB) || hB.includes(aA));
    if (direct || rev) return true;
  }
  const skHA = toClientPhoneticSkeleton(homeA || '');
  const skAA = toClientPhoneticSkeleton(awayA || '');
  const skHB = toClientPhoneticSkeleton(homeB || '');
  const skAB = toClientPhoneticSkeleton(awayB || '');
  if (skHA.length >= 3 && skAA.length >= 3 && skHB.length >= 3 && skAB.length >= 3) {
    if (
      (clientPhoneticMatch(skHA, skHB) && clientPhoneticMatch(skAA, skAB)) ||
      (clientPhoneticMatch(skHA, skAB) && clientPhoneticMatch(skAA, skHB))
    ) {
      return true;
    }
  }
  if (meta?.dateA && meta?.dateB) {
    const tsA = new Date(meta.dateA).getTime();
    const tsB = new Date(meta.dateB).getTime();
    const sameKickoff = !isNaN(tsA) && !isNaN(tsB) && Math.abs(tsA - tsB) <= 20 * 60 * 1000;
    const sameLeague =
      meta.leagueA != null && meta.leagueB != null && String(meta.leagueA) === String(meta.leagueB);
    if (sameKickoff && sameLeague) {
      const sameOne = (x: string, y: string, sx: string, sy: string) =>
        (x && y && (x === y || (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))))) ||
        (sx.length >= 3 && sy.length >= 3 && clientPhoneticMatch(sx, sy));
      if (
        sameOne(hA, hB, skHA, skHB) ||
        sameOne(aA, aB, skAA, skAB) ||
        sameOne(hA, aB, skHA, skAB) ||
        sameOne(aA, hB, skAA, skHB)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function normTeam(s: string): string {
  const arabic = getArabicTeamName(s || '');
  let str = (arabic || s || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\u0600-\u06FF]/g, '')
    .replace(/^(fc|cf|sc|ac|fk|sk|cd|ca|as)/g, '')
    .replace(/(fc|cf|sc|ac|fk|sk|cd|ca|as)$/g, '')
    .trim();

  if (str === 'انتر' || str === 'انترميلان' || str === 'inter' || str === 'intermilan' || str === 'internazionale') return 'intermilan';
  if (str === 'لاتسيو' || str === 'lazio') return 'lazio';
  if (str === 'سبورتنجلشبونه' || str === 'سبورتينغلشبونه' || str === 'sporting' || str === 'sportingcp' || str === 'sportinglisbon') return 'sportingcp';
  if (str === 'استوريل' || str === 'ايستوريل' || str === 'استوريلبرايا' || str === 'estoril' || str === 'estorilpraia') return 'estoril';
  if (str === 'سبورتنجبراجا' || str === 'سبورتينغبراغا' || str === 'براجا' || str === 'براغا' || str === 'braga' || str === 'sportingbraga') return 'braga';
  if (str === 'فيسيو' || str === 'اكاديميكوفيسيو' || str === 'viseu' || str === 'academicoviseu') return 'academicoviseu';
  if (str === 'الترجي' || str === 'الترجيالرياضي' || str === 'esperance' || str === 'esperancetunis') return 'esperancetunis';
  if (str === 'شباببلوزداد' || str === 'belouizdad' || str === 'crbelouizdad') return 'crbelouizdad';
  if (str === 'شبيبهالقبائل' || str === 'kabylie' || str === 'jskabylie') return 'jskabylie';
  if (str === 'hearts' || str === 'heartofmidlothian' || str === 'هارتس' || str === 'هارتاوفميدلوثيان') return 'hearts';
  if (str === 'hibernian' || str === 'هيبرنيان') return 'hibernian';
  if (str === 'wolves' || str === 'wolverhamptonwanderers' || str === 'wolverhampton' || str === 'وولفرهامبتون') return 'wolves';
  if (str === 'brighton' || str === 'brightonhovealbion' || str === 'برايتون') return 'brighton';
  if (str === 'الودادالرياضي' || str === 'الودادالبيضاوي' || str === 'الوداد' || str === 'wydad' || str === 'wydadcasablanca') return 'wydad';
  if (str === 'حسنيهأغادير' || str === 'حسنيهأكادير' || str === 'حسنيهأغادير' || str === 'hassaniaagadir') return 'hassaniaagadir';
  if (str === 'الدفاعالحسنيالجديدي' || str === 'الدفاعالجديدي') return 'dhj';
  if (str === 'الناديالافريقي' || str === 'الافريقيالتونسي' || str === 'clubafricain') return 'clubafricain';
  if (str === 'سياسهامامليف' || str === 'حمامالانف' || str === 'cshammamlif') return 'hammamlif';
  if (str === 'النصر' || str === 'alnassr' || str === 'alnasr') return 'alnassr';
  if (str === 'الوصل' || str === 'alwasl') return 'alwasl';

  if (
    str === 'usa' ||
    str === 'unitedstates' ||
    str === 'usmnt' ||
    str === 'الولاياتالمتحدة' ||
    str === 'الولاياتالمتحدةالامريكية' ||
    str === 'امريكا'
  ) {
    return 'usa';
  }
  if (str.includes('papuanewguinea') || str.includes('بابوا')) return 'papuanewguinea';
  if (str.includes('solomonislands') || str.includes('جزرسليمان')) return 'solomonislands';
  if (str.includes('southkorea') || str.includes('korearepublic') || str.includes('كوريالجنوبية')) return 'southkorea';
  if (str.includes('northkorea') || str.includes('koreadpr') || str.includes('كوريالشمالية')) return 'northkorea';
  if (str.includes('ivorycoast') || str.includes('cotedivoire') || str.includes('ساحلالعاج')) return 'ivorycoast';
  if (str.includes('drcongo') || str.includes('congodr') || str.includes('جمهوريةالكونغو')) return 'drcongo';
  if (str.includes('capeverde') || str.includes('caboverde') || str.includes('الراسالاخضر')) return 'capeverde';
  if (str.includes('czech') || str.includes('التشيك')) return 'czechia';
  if (str.includes('uae') || str.includes('unitedarabemirates') || str.includes('الامارات')) return 'uae';
  if (str.includes('saudi') || str.includes('السعودية')) return 'saudiarabia';
  if (str.includes('chile') || str.includes('تشيلي')) return 'chile';
  if (str.includes('mexico') || str.includes('المكسيك')) return 'mexico';
  if (str.includes('peru') || str.includes('بيرو')) return 'peru';
  if (str.includes('argentina') || str.includes('الارجنتين')) return 'argentina';
  if (str.includes('brazil') || str.includes('البرازيل')) return 'brazil';
  if (str.includes('colombia') || str.includes('كولومبيا')) return 'colombia';
  if (str.includes('uruguay') || str.includes('اوروغواي')) return 'uruguay';
  if (str.includes('paraguay') || str.includes('باراغواي')) return 'paraguay';
  if (str.includes('bolivia') || str.includes('بوليفيا')) return 'bolivia';
  if (str.includes('venezuela') || str.includes('فنزويلا')) return 'venezuela';
  if (str.includes('ecuador') || str.includes('الاكوادور')) return 'ecuador';
  if (str.includes('morocco') || str.includes('المغرب')) return 'morocco';
  if (str.includes('egypt') || str.includes('مصر')) return 'egypt';
  if (str.includes('algeria') || str.includes('الجزائر')) return 'algeria';
  if (str.includes('tunisia') || str.includes('تونس')) return 'tunisia';
  if (str.includes('spain') || str.includes('اسبانيا')) return 'spain';
  if (str.includes('france') || str.includes('فرنسا')) return 'france';
  if (str.includes('germany') || str.includes('المانيا')) return 'germany';
  if (str.includes('italy') || str.includes('ايطاليا')) return 'italy';
  if (str.includes('england') || str.includes('انجلترا')) return 'england';
  if (str.includes('portugal') || str.includes('البرتغال')) return 'portugal';
  if (str.includes('netherlands') || str.includes('holland') || str.includes('هولندا')) return 'netherlands';
  if (str.includes('belgium') || str.includes('بلجيكا')) return 'belgium';
  if (str.includes('croatia') || str.includes('كرواتيا')) return 'croatia';
  if (str.includes('turkey') || str.includes('turkiye') || str.includes('türkiye') || str.includes('تركيا')) return 'turkey';
  if (str.includes('bosnia') || str.includes('البوسنة')) return 'bosnia';
  if (str.includes('ireland') || str.includes('ايرلندا') || str.includes('أيرلندا')) {
    if (str.includes('northern') || str.includes('الشمالية')) return 'northernireland';
    return 'ireland';
  }
  if (str.includes('slovakia') || str.includes('سلوفاكيا')) return 'slovakia';
  if (str.includes('slovenia') || str.includes('سلوفينيا')) return 'slovenia';
  if (str.includes('sweden') || str.includes('السويد')) return 'sweden';
  if (str.includes('poland') || str.includes('بولندا')) return 'poland';
  if (str.includes('ukraine') || str.includes('اوكرانيا') || str.includes('أوكرانيا')) return 'ukraine';
  if (str.includes('romania') || str.includes('رومانيا')) return 'romania';
  if (str.includes('moldova') || str.includes('مولدوفا')) return 'moldova';
  if (str.includes('kazakhstan') || str.includes('كازاخستان')) return 'kazakhstan';
  if (str.includes('cyprus') || str.includes('قبرص')) return 'cyprus';
  if (str.includes('armenia') || str.includes('ارمينيا') || str.includes('أرمينيا')) return 'armenia';
  if (str.includes('latvia') || str.includes('لاتفيا')) return 'latvia';
  if (str.includes('montenegro') || str.includes('الجبلالاسود') || str.includes('الجبلالأسود')) return 'montenegro';
  if (str.includes('faroe') || str.includes('فارو')) return 'faroe';
  if (str.includes('georgia') || str.includes('جورجيا')) return 'georgia';
  if (str.includes('azerbaijan') || str.includes('اذربيجان') || str.includes('أذربيجان')) return 'azerbaijan';
  if (str.includes('hungary') || str.includes('المجر')) return 'hungary';
  if (str.includes('bulgaria') || str.includes('بلغاريا')) return 'bulgaria';
  if (str.includes('finland') || str.includes('فنلندا')) return 'finland';
  if (str.includes('iceland') || str.includes('ايسلندا') || str.includes('آيسلندا')) return 'iceland';
  if (str.includes('albania') || str.includes('البانيا') || str.includes('ألبانيا')) return 'albania';
  if (str.includes('macedonia') || str.includes('مقدونيا')) return 'northmacedonia';
  if (str.includes('greece') || str.includes('اليونان')) return 'greece';
  if (str.includes('norway') || str.includes('النرويج')) return 'norway';
  if (str.includes('austria') || str.includes('النمسا')) return 'austria';
  if (str.includes('denmark') || str.includes('الدانمارك') || str.includes('الدنمارك')) return 'denmark';
  if (str.includes('scotland') || str.includes('اسكتلندا') || str.includes('إسكتلندا')) return 'scotland';
  if (str.includes('wales') || str.includes('ويلز')) return 'wales';
  if (str.includes('serbia') || str.includes('صربيا')) return 'serbia';
  if (str.includes('luxembourg') || str.includes('لوكسمبورغ') || str.includes('لوكسمبورج')) return 'luxembourg';
  if (str.includes('belarus') || str.includes('بيلاروسيا')) return 'belarus';
  if (str.includes('lithuania') || str.includes('ليتوانيا')) return 'lithuania';
  if (str.includes('estonia') || str.includes('استونيا') || str.includes('إستونيا')) return 'estonia';
  if (str.includes('kosovo') || str.includes('كوسوفو')) return 'kosovo';
  if (str.includes('malta') || str.includes('مالطا')) return 'malta';
  if (str.includes('andorra') || str.includes('اندورا') || str.includes('أندورا')) return 'andorra';
  if (str.includes('sanmarino') || str.includes('سانمارينو')) return 'sanmarino';
  if (str.includes('gibraltar') || str.includes('جبلطارق')) return 'gibraltar';
  return str;
}

/**
 * TASK 1, 2, 3: Load real data exclusively from API-Football backend
 */
export async function loadRemoteData(): Promise<{
  matches: Match[];
  teams: Team[];
  competitions: Competition[];
}> {
  // 1. Fetch live matches, today's fixtures, and direct browser ESPN live clock in parallel
  const todayStr = getMoroccoDateOnly(new Date());
  const espnTodayPromise = fetchFixturesByDateDirectFromEspn(todayStr).catch(() => [] as Match[]);
  let liveFixtures: ApiFootballFixtureRaw[] = [];
  let todayFixtures: ApiFootballFixtureRaw[] = [];
  let lastError: Error | null = null;

  try {
    const liveRes = await request<{ fixtures: ApiFootballFixtureRaw[] }>('/football/live');
    if (liveRes && Array.isArray(liveRes.fixtures)) {
      liveFixtures = liveRes.fixtures;
    }
  } catch (err: any) {
    lastError = err;
    // If API key is unconfigured, unauthorized, or rate limited, re-throw immediately
    if (err.status === 401 || err.status === 429) {
      throw err;
    }
  }

  try {
    const todayStr = getMoroccoDateOnly(new Date());
    const fixturesRes = await request<{ fixtures: ApiFootballFixtureRaw[] }>(`/football/fixtures?date=${todayStr}`);
    if (fixturesRes && Array.isArray(fixturesRes.fixtures)) {
      // Strictly keep only matches whose Moroccan kickoff date is today (before 00:00 midnight)
      todayFixtures = fixturesRes.fixtures.filter((f) => {
        if (!f.fixture?.date) return true;
        const fDateStr = getMoroccoDateOnly(f.fixture.date);
        return fDateStr === todayStr;
      });
    }
  } catch (err: any) {
    lastError = err;
    if (err.status === 401 || err.status === 429) {
      throw err;
    }
  }

  // If backend returned no fixtures, wait for direct ESPN browser fallback BEFORE failing
  let espnFallbackMatches: Match[] = [];
  if (liveFixtures.length === 0 && todayFixtures.length === 0) {
    espnFallbackMatches = await espnTodayPromise;
    if (espnFallbackMatches.length === 0 && lastError) {
      throw lastError;
    }
  }

  // Combine fixtures with no duplicates by team names and ID

  const combinedRaw: ApiFootballFixtureRaw[] = [];
  const rawList = [...liveFixtures, ...todayFixtures];

  for (const f of rawList) {
    const h = normTeam(f.teams?.home?.name || '');
    const a = normTeam(f.teams?.away?.name || '');
    const fId = f.fixture?.id;

    const existingIdx = combinedRaw.findIndex((ex) => {
      if (ex.fixture?.id === fId) return true;
      return areClientMatchesSame(
        f.teams?.home?.name || '',
        f.teams?.away?.name || '',
        ex.teams?.home?.name || '',
        ex.teams?.away?.name || '',
        {
          dateA: f.fixture?.date,
          leagueA: f.league?.id,
          dateB: ex.fixture?.date,
          leagueB: ex.league?.id,
        }
      );
    });

    if (existingIdx === -1) {
      combinedRaw.push(f);
    } else {
      const ex = combinedRaw[existingIdx];
      const isExLive =
        ex.fixture?.status?.short === '1H' ||
        ex.fixture?.status?.short === '2H' ||
        ex.fixture?.status?.short === 'HT' ||
        ex.fixture?.status?.short === 'LIVE';
      const isFLive =
        f.fixture?.status?.short === '1H' ||
        f.fixture?.status?.short === '2H' ||
        f.fixture?.status?.short === 'HT' ||
        f.fixture?.status?.short === 'LIVE';

      // Always prefer live match over scheduled
      if (isFLive && !isExLive) {
        if (!f.teams.home.logo && ex.teams.home.logo) f.teams.home.logo = ex.teams.home.logo;
        if (!f.teams.away.logo && ex.teams.away.logo) f.teams.away.logo = ex.teams.away.logo;
        combinedRaw[existingIdx] = f;
        continue;
      } else if (!isFLive && isExLive) {
        if (!ex.teams.home.logo && f.teams.home.logo) ex.teams.home.logo = f.teams.home.logo;
        if (!ex.teams.away.logo && f.teams.away.logo) ex.teams.away.logo = f.teams.away.logo;
        continue;
      }

      const isFMatchora = Number(f.fixture.id) < 10000000;
      const isExMatchora = Number(ex.fixture.id) < 10000000;
      if (isFMatchora && !isExMatchora) {
        if (!f.teams.home.logo && ex.teams.home.logo) f.teams.home.logo = ex.teams.home.logo;
        if (!f.teams.away.logo && ex.teams.away.logo) f.teams.away.logo = ex.teams.away.logo;
        combinedRaw[existingIdx] = f;
      } else if (!isFMatchora && isExMatchora) {
        if (!ex.teams.home.logo && f.teams.home.logo) ex.teams.home.logo = f.teams.home.logo;
        if (!ex.teams.away.logo && f.teams.away.logo) ex.teams.away.logo = f.teams.away.logo;
        if (isFLive && (!isExLive || f.fixture?.status?.elapsed)) {
          ex.fixture.status = f.fixture.status;
          ex.goals = f.goals;
        }
      } else if (isFLive && (!isExLive || f.fixture?.status?.elapsed)) {
        combinedRaw[existingIdx] = f;
      }
    }
  }

  let allFixtures = combinedRaw.filter(isMajorCompetitionRaw);
  if (allFixtures.length === 0 && combinedRaw.length > 0) {
    allFixtures = combinedRaw;
  }

  // 2. Fetch matches that have active authorized streams / iframes
  let activeMatchIds = new Set<string>();
  let hasGlobalServers = false;

  try {
    const meta = await request<{ activeMatchIds: (string | number)[]; hasGlobalServers?: boolean; hasExternalProvider?: boolean }>('/streams/active-matches');
    if (meta) {
      activeMatchIds = new Set((meta.activeMatchIds || []).map(String));
      hasGlobalServers = Boolean(meta.hasGlobalServers) || Boolean(meta.hasExternalProvider);
    }
  } catch {
    try {
      const { streams } = await request<{ streams: AuthorizedStream[] }>('/streams');
      activeMatchIds = new Set((streams || []).filter((s) => s.is_active).map((s) => String(s.match_id)));
    } catch {}
  }

  // Display all valid fixtures so users can browse all football matches from API-Football
  const streamFixtures = (hasGlobalServers || activeMatchIds.size === 0 || allFixtures.length > 0)
    ? allFixtures
    : allFixtures.filter((f) => activeMatchIds.has(String(f.fixture.id)));

  // Also include any matches registered in admin/streams that are not in today's fixture list
  if (!hasGlobalServers && activeMatchIds.size > 0) {
    for (const matchIdStr of Array.from(activeMatchIds)) {
      const numId = parseInt(matchIdStr, 10);
      if (!isNaN(numId) && !streamFixtures.some((f) => f.fixture.id === numId)) {
        try {
          const extra = await loadRealMatchDetails(numId);
          if (extra) {
            streamFixtures.push(extra);
          }
        } catch {}
      }
    }
  }

  const normalizedMatches: Match[] =
    streamFixtures.length > 0 ? streamFixtures.map(normalizeApiFootballFixture) : espnFallbackMatches;

  // Sync live minutes & scores directly with ESPN in the browser (bypasses Matchora clock lag)
  try {
    const espnToday = espnFallbackMatches.length > 0 ? espnFallbackMatches : await espnTodayPromise;
    if (espnToday.length > 0) {
      for (const m of normalizedMatches) {
        const mh = normTeam(m.homeName || m.home);
        const ma = normTeam(m.awayName || m.away);
        const espnMatch = espnToday.find((em) => {
          const eh = normTeam(em.homeName || em.home);
          const ea = normTeam(em.awayName || em.away);
          return Boolean(mh && ma && eh && ea && ((mh === eh && ma === ea) || (mh === ea && ma === eh)));
        });
        if (espnMatch && (espnMatch.status === 'live' || espnMatch.status === 'finished')) {
          const direct = normTeam(espnMatch.homeName || espnMatch.home) === mh;
          m.status = espnMatch.status;
          if (espnMatch.minute) m.minute = espnMatch.minute;
          m.homeScore = direct ? espnMatch.homeScore : espnMatch.awayScore;
          m.awayScore = direct ? espnMatch.awayScore : espnMatch.homeScore;
        }
      }
    }
  } catch {
    // non-fatal
  }

  // Extract unique teams (from raw backend fixtures or direct ESPN fallback matches)
  const teamsMap = new Map<string, Team>();
  normalizedMatches.forEach((m, idx) => {
    const homeId = String(m.home || m.homeName);
    if (homeId && !teamsMap.has(homeId)) {
      teamsMap.set(homeId, {
        id: homeId,
        name: m.homeName || m.home,
        short: (m.homeName || m.home).slice(0, 3).toUpperCase(),
        country: m.competitionCountry || 'International',
        color: colorForIndex(idx * 2),
        logoUrl: m.homeLogo || '',
      });
    }
    const awayId = String(m.away || m.awayName);
    if (awayId && !teamsMap.has(awayId)) {
      teamsMap.set(awayId, {
        id: awayId,
        name: m.awayName || m.away,
        short: (m.awayName || m.away).slice(0, 3).toUpperCase(),
        country: m.competitionCountry || 'International',
        color: colorForIndex(idx * 2 + 1),
        logoUrl: m.awayLogo || '',
      });
    }
  });

  // Extract unique competitions - seeded from centralized supported competitions
  const compsMap = new Map<string, Competition>();
  SUPPORTED_COMPETITIONS.forEach((sc) => {
    compsMap.set(String(sc.id), {
      id: String(sc.id),
      name: sc.arabicName || sc.name,
      short: sc.name.slice(0, 3).toUpperCase(),
      country: sc.country,
      matches: allFixtures.filter((item) => Number(item.league.id) === sc.id).length,
      accent: '#10b981',
      logoUrl: `https://media.api-sports.io/football/leagues/${sc.id}.png`,
    });
  });

  allFixtures.forEach((f) => {
    if (
      !isSupportedScheduleCompetition({
        id: f.league.id,
        name: f.league.name,
        country: f.league.country,
        homeName: f.teams?.home?.name,
        awayName: f.teams?.away?.name,
      })
    ) {
      return;
    }
    const compId = String(f.league.id);
    const existing = compsMap.get(compId);
    if (existing) {
      if (f.league.logo) existing.logoUrl = f.league.logo;
      existing.matches = allFixtures.filter((item) => String(item.league.id) === compId).length;
    }
  });

  // Deduplicate competitions by normalized Arabic name so no duplicates appear
  const uniqueCompsMap = new Map<string, Competition>();
  for (const comp of compsMap.values()) {
    const info = formatCompetitionInfo({
      id: comp.id,
      name: comp.name,
      country: comp.country,
      logo: comp.logoUrl,
    });
    const key = normalizeCompetitionName(info.competitionName);
    const existing = uniqueCompsMap.get(key);
    if (!existing) {
      uniqueCompsMap.set(key, {
        ...comp,
        name: info.competitionName,
        country: info.competitionCountry,
        logoUrl: info.competitionLogo || comp.logoUrl,
      });
    } else {
      existing.matches += comp.matches;
      if (!isNaN(Number(comp.id)) && isNaN(Number(existing.id))) {
        existing.id = comp.id;
      }
      if (info.competitionLogo && (!existing.logoUrl || existing.logoUrl.includes('placeholder'))) {
        existing.logoUrl = info.competitionLogo;
      }
    }
  }

  const priorityMap = new Map<number, number>();
  SUPPORTED_COMPETITIONS.forEach((sc, idx) => {
    priorityMap.set(sc.id, idx);
  });
  const sortedCompetitions = Array.from(uniqueCompsMap.values()).sort((a, b) => {
    const pA = priorityMap.has(Number(a.id)) ? priorityMap.get(Number(a.id))! : 999;
    const pB = priorityMap.has(Number(b.id)) ? priorityMap.get(Number(b.id))! : 999;
    return pA - pB;
  });

  return {
    matches: normalizedMatches,
    teams: Array.from(teamsMap.values()),
    competitions: sortedCompetitions,
  };
}

export async function loadFixturesByDate(date: string): Promise<Match[]> {
  try {
    const [backendMatches, directEspnMatches] = await Promise.all([
      request<{ fixtures: ApiFootballFixtureRaw[] }>(`/football/fixtures?date=${date}`)
        .then((res) => {
          const fixtures = res?.fixtures;
          if (!fixtures || !Array.isArray(fixtures)) return [] as Match[];
          return fixtures
            .map(normalizeApiFootballFixture)
            .filter((m) =>
              isSupportedScheduleCompetition({
                id: m.competitionId,
                name: m.competitionName,
                country: m.competitionCountry,
                homeName: m.homeName || m.home,
                awayName: m.awayName || m.away,
              })
            );
        })
        .catch(() => [] as Match[]),
      fetchFixturesByDateDirectFromEspn(date)
        .then((list) =>
          list.filter((m) =>
            isSupportedScheduleCompetition({
              id: m.competitionId,
              name: m.competitionName,
              country: m.competitionCountry,
              homeName: m.homeName || m.home,
              awayName: m.awayName || m.away,
            })
          )
        )
        .catch(() => [] as Match[]),
    ]);

    const merged: Match[] = [];
    for (const m of [...backendMatches, ...directEspnMatches]) {
      // Ensure strict date match for the requested calendar date
      const mDate = m.rawDate ? new Date(m.rawDate).toISOString().slice(0, 10) : date;
      if (mDate !== date) continue;

      const h = normTeam(m.homeName || m.home);
      const existing = merged.find((ex) => {
        if (String(ex.id) === String(m.id)) return true;
        return areClientMatchesSame(
          m.homeName || m.home,
          m.awayName || m.away,
          ex.homeName || ex.home,
          ex.awayName || ex.away,
          {
            dateA: m.rawDate,
            leagueA: m.competitionId,
            dateB: ex.rawDate,
            leagueB: ex.competitionId,
          }
        );
      });
      if (!existing) {
        merged.push(m);
      } else if (m.status === 'live' || m.status === 'finished') {
        const direct = normTeam(existing.homeName || existing.home) === h;
        existing.status = m.status;
        if (m.minute) existing.minute = m.minute;
        existing.homeScore = direct ? m.homeScore : m.awayScore;
        existing.awayScore = direct ? m.awayScore : m.homeScore;
      }
    }

    return merged;
  } catch {
    return [];
  }
}

/**
 * Load fixtures for a specific competition (especially useful for domestic knockout cups like Copa del Rey, FA Cup, etc.)
 */
export async function loadCompetitionMatches(
  competitionId: string | number,
  competitionName?: string
): Promise<Match[]> {
  try {
    const params = new URLSearchParams();
    params.set('league', String(competitionId));
    if (competitionName) params.set('name', competitionName);

    const [backendRes, directEspn] = await Promise.all([
      request<{ fixtures: ApiFootballFixtureRaw[] }>(`/football/fixtures?${params.toString()}`)
        .then((r) => (Array.isArray(r?.fixtures) ? r.fixtures.map(normalizeApiFootballFixture) : []))
        .catch(() => [] as Match[]),
      fetchCompetitionMatchesDirectFromEspn(competitionId, competitionName).catch(() => [] as Match[]),
    ]);

    if (backendRes.length === 0) return directEspn;
    if (directEspn.length === 0) return backendRes;

    const merged: Match[] = [...backendRes];
    for (const dm of directEspn) {
      const dmH = normTeam(dm.homeName || dm.home);
      const dmA = normTeam(dm.awayName || dm.away);
      const exists = merged.some((ex) => {
        if (String(ex.id) === String(dm.id)) return true;
        const exH = normTeam(ex.homeName || ex.home);
        const exA = normTeam(ex.awayName || ex.away);
        return Boolean(dmH && dmA && ((dmH === exH && dmA === exA) || (dmH === exA && dmA === exH)));
      });
      if (!exists) merged.push(dm);
    }
    return merged.sort(
      (a, b) => new Date(a.rawDate || 0).getTime() - new Date(b.rawDate || 0).getTime()
    );
  } catch {
    return [];
  }
}

/**
 * TASK 4: Real match details, events, lineups, and statistics
 */
export async function loadRealMatchDetails(matchId: string | number): Promise<ApiFootballFixtureRaw | null> {
  try {
    const { match } = await request<{ match: ApiFootballFixtureRaw }>(`/football/matches/${matchId}`);
    return match;
  } catch {
    return null;
  }
}

const MATCH_ARCHIVE_LS_KEY = 'mz_match_detail_archive_v1';

interface LocalMatchDetailCache {
  events?: ApiMatchEvent[];
  lineups?: ApiMatchLineup[];
  statistics?: ApiMatchStatistic[];
  updatedAt: number;
}

function readLocalMatchArchive(matchId: string | number): LocalMatchDetailCache | null {
  try {
    const raw = localStorage.getItem(MATCH_ARCHIVE_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, LocalMatchDetailCache>;
    return parsed[String(matchId)] || null;
  } catch {
    return null;
  }
}

function writeLocalMatchArchive(
  matchId: string | number,
  patch: Partial<Omit<LocalMatchDetailCache, 'updatedAt'>>
): void {
  try {
    const raw = localStorage.getItem(MATCH_ARCHIVE_LS_KEY);
    const store: Record<string, LocalMatchDetailCache> = raw ? JSON.parse(raw) : {};
    const key = String(matchId);
    const prev = store[key] || { updatedAt: Date.now() };
    store[key] = {
      ...prev,
      ...(patch.events && patch.events.length > 0 ? { events: patch.events } : {}),
      ...(patch.lineups && patch.lineups.length > 0 ? { lineups: patch.lineups } : {}),
      ...(patch.statistics && patch.statistics.length > 0 ? { statistics: patch.statistics } : {}),
      updatedAt: Date.now(),
    };
    const entries = Object.entries(store);
    if (entries.length > 60) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, 60));
      localStorage.setItem(MATCH_ARCHIVE_LS_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(MATCH_ARCHIVE_LS_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadRealMatchEvents(
  matchId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<ApiMatchEvent[]> {
  const numId = Number(matchId);
  const isMenaId = !Number.isNaN(numId) && numId >= 800_000_000;

  // 1. For European / ESPN matches, try direct browser ESPN events first
  let directEvents: ApiMatchEvent[] = [];
  if (!isMenaId) {
    try {
      directEvents = await fetchMatchEventsDirectFromEspn({
        matchId,
        homeName: opts?.homeName,
        awayName: opts?.awayName,
        rawDate: opts?.rawDate,
      });
      if (directEvents && directEvents.some((ev) => (ev.type || '').toLowerCase().includes('goal'))) {
        writeLocalMatchArchive(matchId, { events: directEvents });
        return directEvents;
      }
    } catch {
      // Fallback to backend
    }
  }

  // 2. Query backend (Kooora/Yallakora scorers + ESPN + API-Football + TiDB match_archives)
  try {
    const params = new URLSearchParams();
    if (opts?.homeName) params.set('home', opts.homeName);
    if (opts?.awayName) params.set('away', opts.awayName);
    if (opts?.rawDate) params.set('date', opts.rawDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const { events } = await request<{ events: ApiMatchEvent[] }>(`/football/matches/${matchId}/events${qs}`);
    if (events && events.length > 0) {
      writeLocalMatchArchive(matchId, { events });
      return events;
    }
  } catch {
    // ignore
  }

  if (directEvents && directEvents.length > 0) {
    writeLocalMatchArchive(matchId, { events: directEvents });
    return directEvents;
  }

  return readLocalMatchArchive(matchId)?.events || [];
}

export async function loadRealMatchLineups(
  matchId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<ApiMatchLineup[]> {
  try {
    const params = new URLSearchParams();
    if (opts?.homeName) params.set('home', opts.homeName);
    if (opts?.awayName) params.set('away', opts.awayName);
    if (opts?.rawDate) params.set('date', opts.rawDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const { lineups } = await request<{ lineups: ApiMatchLineup[] }>(`/football/matches/${matchId}/lineups${qs}`);
    if (lineups && lineups.length > 0) {
      writeLocalMatchArchive(matchId, { lineups });
      return lineups;
    }
  } catch {
    // fall through to direct ESPN
  }
  const direct = await fetchMatchLineupsDirectFromEspn(matchId, opts).catch(() => []);
  if (direct.length > 0) {
    writeLocalMatchArchive(matchId, { lineups: direct });
    return direct;
  }
  return readLocalMatchArchive(matchId)?.lineups || [];
}

export async function loadRealMatchStatistics(
  matchId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<ApiMatchStatistic[]> {
  try {
    const params = new URLSearchParams();
    if (opts?.homeName) params.set('home', opts.homeName);
    if (opts?.awayName) params.set('away', opts.awayName);
    if (opts?.rawDate) params.set('date', opts.rawDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const { statistics } = await request<{ statistics: ApiMatchStatistic[] }>(`/football/matches/${matchId}/statistics${qs}`);
    if (statistics && statistics.length > 0) {
      writeLocalMatchArchive(matchId, { statistics });
      return statistics;
    }
  } catch {
    // fall through to direct ESPN
  }
  const direct = await fetchMatchStatisticsDirectFromEspn(matchId, opts).catch(() => []);
  if (direct.length > 0) {
    writeLocalMatchArchive(matchId, { statistics: direct });
    return direct;
  }
  return readLocalMatchArchive(matchId)?.statistics || [];
}

/**
 * Loads a match from the backend, falling back to a direct browser ESPN lookup
 * (Railway IPs are blocked by ESPN, so ESPN-only matches would otherwise 404).
 */
export async function loadMatchDetailsWithFallback(
  matchId: string | number,
  hint?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<Match | null> {
  const raw = await loadRealMatchDetails(matchId);
  const baseMatch = raw
    ? normalizeApiFootballFixture(raw)
    : await fetchMatchDetailsDirectFromEspn(matchId).catch(() => null);

  if (!baseMatch) return null;

  const homeParam = hint?.homeName || baseMatch.homeName || baseMatch.home;
  const awayParam = hint?.awayName || baseMatch.awayName || baseMatch.away;
  const dateParam = hint?.rawDate || baseMatch.rawDate;

  if (homeParam && awayParam) {
    const liveClock = await fetchLiveClockDirectFromEspn({
      matchId,
      homeName: homeParam,
      awayName: awayParam,
      rawDate: dateParam,
    }).catch(() => null);

    if (liveClock && (liveClock.status === 'live' || liveClock.status === 'finished')) {
      return {
        ...baseMatch,
        status: liveClock.status,
        minute: liveClock.minute || baseMatch.minute,
        homeScore: liveClock.homeScore,
        awayScore: liveClock.awayScore,
      };
    }
  }

  return baseMatch;
}

export async function loadMatchCommentator(params: {
  matchId: string | number;
  homeName?: string;
  awayName?: string;
  rawDate?: string;
}): Promise<{ commentator: string | null; channel: string | null; source: string | null }> {
  try {
    if (!params.homeName || !params.awayName) {
      return { commentator: null, channel: null, source: null };
    }
    const qs = new URLSearchParams({
      home: params.homeName,
      away: params.awayName,
      ...(params.rawDate ? { date: params.rawDate } : {}),
    }).toString();
    const res = await request<{
      commentator: string | null;
      channel: string | null;
      source: string | null;
    }>(`/football/matches/${params.matchId}/commentator?${qs}`);
    return {
      commentator: res?.commentator || null,
      channel: res?.channel || null,
      source: res?.source || null,
    };
  } catch {
    return { commentator: null, channel: null, source: null };
  }
}

export async function loadMatchFormAndH2H(
  matchId: string | number,
  homeName?: string,
  awayName?: string,
  competitionName?: string
): Promise<{
  homeForm: TeamFormResult | null;
  awayForm: TeamFormResult | null;
  h2h: H2HResult | null;
}> {
  try {
    // 1. Try direct browser ESPN fetch first (fast, CORS-enabled, bypasses cloud IP blocks on Railway)
    if (homeName && awayName) {
      const direct = await fetchMatchFormAndH2HDirectFromEspn(
        homeName,
        awayName,
        competitionName
      ).catch(() => null);
      if (direct && (direct.homeForm?.matches?.length || direct.awayForm?.matches?.length)) {
        return direct;
      }
    }

    // 2. Fallback to backend API
    const params = new URLSearchParams();
    if (homeName) params.set('home', homeName);
    if (awayName) params.set('away', awayName);
    if (competitionName) params.set('competition', competitionName);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await request<{
      homeForm: TeamFormResult | null;
      awayForm: TeamFormResult | null;
      h2h: H2HResult | null;
    }>(`/football/matches/${matchId}/form${qs}`);
    return {
      homeForm: res?.homeForm || null,
      awayForm: res?.awayForm || null,
      h2h: res?.h2h || null,
    };
  } catch (err) {
    console.warn('[MatchZone] Failed to load real match form & H2H:', err);
    return { homeForm: null, awayForm: null, h2h: null };
  }
}

export async function loadCompetitionStandings(
  competitionId: string | number,
  competitionName?: string
): Promise<StandingEntry[]> {
  try {
    let targetId = String(competitionId).trim();
    let targetName = competitionName || '';
    if (
      targetId === '1006093784' ||
      targetName.includes('الدرجة الثانية') ||
      targetName.toLowerCase().includes('la liga 2') ||
      targetName.toLowerCase().includes('laliga 2')
    ) {
      targetId = '141';
      targetName = 'Spanish La Liga 2';
    }

    // 1. Try direct browser ESPN live standings first (fast ~250ms, CORS-enabled, 100% live even on Railway)
    const directStandings = await fetchStandingsDirectFromEspn(targetId, targetName);
    if (directStandings.length > 0) {
      return directStandings;
    }

    // 2. Fallback to backend standings (covers Botola Pro, Egyptian League, Football-Data, API-Football)
    const qName = targetName ? `?name=${encodeURIComponent(targetName)}` : '';
    const res = await request<{ standings: any[] }>(`/football/standings/${targetId}${qName}`);
    const raw = res?.standings;
    if (!raw || !Array.isArray(raw)) return [];

    // Format 1: Already an array of StandingEntry (ESPN or normalized)
    if (raw.length > 0 && typeof raw[0] === 'object' && ('position' in raw[0] || 'teamName' in raw[0])) {
      return raw.map((entry: any) => ({
        position: Number(entry.position || entry.rank || 1),
        teamId: Number(entry.teamId || entry.team?.id || 0),
        teamName: getArabicTeamName(entry.teamName || entry.team?.name || 'فريق'),
        teamLogo: entry.teamLogo || entry.team?.logo || entry.team?.logos?.[0]?.href || '',
        played: Number(entry.played ?? entry.all?.played ?? 0),
        wins: Number(entry.wins ?? entry.all?.win ?? 0),
        draws: Number(entry.draws ?? entry.all?.draw ?? 0),
        losses: Number(entry.losses ?? entry.all?.lose ?? 0),
        goalsFor: Number(entry.goalsFor ?? entry.all?.goals?.for ?? 0),
        goalsAgainst: Number(entry.goalsAgainst ?? entry.all?.goals?.against ?? 0),
        goalDifference: Number(entry.goalDifference ?? entry.goalsDiff ?? 0),
        points: Number(entry.points ?? 0),
        form: typeof entry.form === 'string' && /^[WDL,\s]+$/i.test(entry.form) ? entry.form : undefined,
        groupName: entry.groupName,
      }));
    }

    // Format 2: API-Football nested league.standings
    if (raw.length > 0 && raw[0].league?.standings) {
      const table = raw[0].league.standings[0] || [];
      return table.map((entry: any) => ({
        position: Number(entry.rank || 1),
        teamId: Number(entry.team?.id || 0),
        teamName: getArabicTeamName(entry.team?.name),
        teamLogo: entry.team?.logo || '',
        played: Number(entry.all?.played ?? 0),
        wins: Number(entry.all?.win ?? 0),
        draws: Number(entry.all?.draw ?? 0),
        losses: Number(entry.all?.lose ?? 0),
        goalsFor: Number(entry.all?.goals?.for ?? 0),
        goalsAgainst: Number(entry.all?.goals?.against ?? 0),
        goalDifference: Number(entry.goalsDiff ?? 0),
        points: Number(entry.points ?? 0),
        groupName: entry.group,
      }));
    }

    return [];
  } catch (err) {
    console.warn('[MatchZone] Failed to load standings for competition:', competitionId, err);
    return [];
  }
}

export async function loadMatchStandings(params: {
  matchId: string | number;
  competitionId?: string | number;
  competitionName?: string;
  homeName?: string;
  awayName?: string;
}): Promise<{ standings: StandingEntry[]; contextStandings: StandingEntry[] }> {
  const mapEntries = (raw: any[]): StandingEntry[] =>
    (Array.isArray(raw) ? raw : []).map((entry: any) => ({
      position: Number(entry.position || entry.rank || 1),
      teamId: Number(entry.teamId || entry.team?.id || 0),
      teamName: getArabicTeamName(entry.teamName || entry.team?.name || 'فريق'),
      teamLogo: entry.teamLogo || entry.team?.logo || '',
      played: Number(entry.played ?? 0),
      wins: Number(entry.wins ?? 0),
      draws: Number(entry.draws ?? 0),
      losses: Number(entry.losses ?? 0),
      goalsFor: Number(entry.goalsFor ?? 0),
      goalsAgainst: Number(entry.goalsAgainst ?? 0),
      goalDifference: Number(entry.goalDifference ?? 0),
      points: Number(entry.points ?? 0),
      form: typeof entry.form === 'string' && /^[WDL,\s]+$/i.test(entry.form) ? entry.form : undefined,
      groupName: entry.groupName,
    }));

  try {
    const qs = new URLSearchParams();
    if (params.competitionId != null) qs.set('leagueId', String(params.competitionId));
    if (params.competitionName) qs.set('leagueName', params.competitionName);
    if (params.homeName) qs.set('home', params.homeName);
    if (params.awayName) qs.set('away', params.awayName);

    const res = await request<{ standings: any[]; contextStandings: any[] }>(
      `/football/matches/${params.matchId}/standings?${qs.toString()}`
    );
    const standings = mapEntries(res?.standings || []);
    const contextStandings = mapEntries(res?.contextStandings || []);

    if (standings.length > 0 || contextStandings.length > 0) {
      return { standings, contextStandings };
    }
  } catch {
    // Fall back to direct/league standings below
  }

  if (params.competitionId || params.competitionName) {
    const fallback = await loadCompetitionStandings(
      params.competitionId || '',
      params.competitionName
    ).catch(() => []);
    return { standings: fallback, contextStandings: [] };
  }

  return { standings: [], contextStandings: [] };
}

export type LiveSourceType = 'embed' | 'hls' | 'dash';

export interface StreamServer {
  id: string;
  name: string;
  url: string;
  type: 'hls' | 'dash' | 'iframe' | string;
}

export interface LiveSource {
  id: string;
  name: string;
  type: LiveSourceType;
  embedUrl: string;
  status?: string;
  provider?: string;
  quality?: string;
  channel?: string;
  lang?: string;
  commentator?: string;
  isBein?: boolean;
  isArabic?: boolean;
}

export interface MatchChannelItem {
  id: string;
  name: string;
  lang?: string;
  quality?: string;
  type?: 'embed' | 'hls';
  embedUrl: string;
}

export interface LiveSourcesResponse {
  matchId: number | string;
  sources: LiveSource[];
  hasSources?: boolean;
  matchChannels?: MatchChannelItem[];
  stream?: AuthorizedStream | null;
  servers?: StreamServer[];
  message?: string | null;
}

/**
 * Loads canonical Live Sources for a match from the backend Live Sources service.
 * Supports provider-agnostic permitted embeds, HLS, or DASH streams.
 * If no source is permitted or available, sources will be empty.
 */
export async function loadLiveSources(
  matchId: string | number,
  opts?: {
    home?: string;
    away?: string;
    league?: string;
    status?: string;
    date?: string;
    kickoff?: string;
  }
): Promise<LiveSourcesResponse> {
  try {
    const params = new URLSearchParams();
    if (opts?.home) params.set('home', opts.home);
    if (opts?.away) params.set('away', opts.away);
    if (opts?.league) params.set('league', opts.league);
    if (opts?.status) params.set('status', opts.status);
    if (opts?.date) params.set('date', opts.date);
    if (opts?.kickoff) params.set('kickoff', opts.kickoff);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await request<LiveSourcesResponse>(`/streams/${matchId}${qs}`);

    const rawSources = (res.sources || []).filter(
      (s) =>
        s.embedUrl &&
        s.embedUrl.startsWith('https://') &&
        !s.embedUrl.includes('[') &&
        !String(s.id).startsWith('server-') &&
        !String(s.name).toLowerCase().includes('server 1') &&
        !String(s.name).toLowerCase().includes('server 2') &&
        !String(s.name).toLowerCase().includes('server 3')
    );
    const normalizedSources: LiveSource[] = rawSources.map((s) => ({
      id: String(s.id),
      name: s.name,
      type: s.type === ('iframe' as any) ? 'embed' : s.type,
      embedUrl: s.embedUrl,
      status: s.status || 'active',
      provider: s.provider,
      quality: s.quality,
      channel: s.channel || (s.name.toLowerCase().includes('bein') ? 'beIN Sports' : undefined),
      lang: s.lang,
      commentator: s.commentator,
      isBein: s.isBein ?? s.name.toLowerCase().includes('bein'),
      isArabic: s.isArabic ?? (s.name.includes('عربي') || s.lang?.toLowerCase() === 'arabic'),
    }));

    // Prioritize beIN Sports with Arabic commentary
    normalizedSources.sort((a, b) => {
      const isBeinA = a.isBein || a.name.toLowerCase().includes('bein');
      const isBeinB = b.isBein || b.name.toLowerCase().includes('bein');
      const isArA = a.isArabic || a.name.includes('عربي') || a.commentator?.includes('عربي') || a.lang?.toLowerCase() === 'arabic';
      const isArB = b.isArabic || b.name.includes('عربي') || b.commentator?.includes('عربي') || b.lang?.toLowerCase() === 'arabic';

      const aScore = (isBeinA && isArA ? 5000 : 0) + (isArA ? 3000 : 0) + (isBeinA ? 1500 : 0);
      const bScore = (isBeinB && isArB ? 5000 : 0) + (isArB ? 3000 : 0) + (isBeinB ? 1500 : 0);

      return bScore - aScore;
    });

    // User requested: "khali ghir wahda li na9la lmatch bel arbiya w tkoun HD"
    const arabicSources = normalizedSources.filter(
      (s) => s.isArabic || s.name.includes('عربي') || s.commentator?.includes('عربي') || s.lang?.toLowerCase() === 'arabic'
    );

    let finalSources: LiveSource[] = [];
    if (arabicSources.length > 0) {
      const best = { ...arabicSources[0], quality: 'HD' };
      finalSources = [best];
    } else if (normalizedSources.length > 0) {
      finalSources = [{ ...normalizedSources[0], quality: normalizedSources[0].quality || 'HD' }];
    }

    return {
      matchId,
      sources: finalSources,
      hasSources: finalSources.length > 0,
      matchChannels: res.matchChannels || [],
      stream: res.stream || null,
      servers: res.servers || [],
      message: finalSources.length === 0 ? 'البث المباشر غير متوفر حالياً' : null,
    };
  } catch {
    return {
      matchId,
      sources: [],
      hasSources: false,
      stream: null,
      servers: [],
      message: 'البث المباشر غير متوفر حالياً',
    };
  }
}

export interface MatchoraSourceResponse {
  available: boolean;
  provider: "Matchora";
  embedUrl?: string;
  eventId?: string;
  channels?: Array<{
    id: string;
    name: string;
    embedUrl: string;
    quality?: string;
    lang?: string;
  }>;
  reason?: string;
  message?: string;
}

/**
 * GET /api/streams/:matchId/matchora
 * Loads live embed source directly from official Matchora public API.
 */
export async function loadMatchoraSource(
  matchId: string | number,
  opts?: {
    home?: string;
    away?: string;
    league?: string;
    status?: string;
    date?: string;
    kickoff?: string;
  }
): Promise<MatchoraSourceResponse> {
  try {
    const params = new URLSearchParams();
    if (opts?.home) params.set('home', opts.home);
    if (opts?.away) params.set('away', opts.away);
    if (opts?.league) params.set('league', opts.league);
    if (opts?.status) params.set('status', opts.status);
    if (opts?.date) params.set('date', opts.date);
    if (opts?.kickoff) params.set('kickoff', opts.kickoff);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return await request<MatchoraSourceResponse>(`/streams/${matchId}/matchora${qs}`);
  } catch {
    return {
      available: false,
      provider: "Matchora",
      reason: "API_ERROR",
      message: "Le direct n'est pas disponible pour ce match.",
    };
  }
}

/**
 * GET /api/streams/:matchId
 * Returns authorized stream configuration and available servers.
 */
export async function loadAuthorizedStream(
  matchId: string | number,
  opts?: { home?: string; away?: string; league?: string }
): Promise<{
  stream: AuthorizedStream | null;
  servers?: StreamServer[];
  sources?: LiveSource[];
  message?: string | null;
}> {
  const result = await loadLiveSources(matchId, opts);
  return {
    stream: result.stream ?? null,
    servers: result.servers,
    sources: result.sources,
    message: result.message,
  };
}

/**
 * TASK 7: Admin stream management client API
 */
export async function listAllStreams(): Promise<AuthorizedStream[]> {
  const { streams } = await request<{ streams: AuthorizedStream[] }>('/streams');
  return streams || [];
}

export async function createAuthorizedStream(input: {
  match_id: number;
  provider: string;
  stream_url: string;
  stream_type: 'hls' | 'dash' | 'iframe';
  is_active?: boolean;
}): Promise<AuthorizedStream> {
  const { stream } = await request<{ stream: AuthorizedStream }>('/streams', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return stream;
}

export async function updateAuthorizedStream(
  id: number,
  input: {
    provider?: string;
    stream_url?: string;
    stream_type?: 'hls' | 'dash' | 'iframe';
    is_active?: boolean;
    match_id?: number;
  }
): Promise<AuthorizedStream> {
  const { stream } = await request<{ stream: AuthorizedStream }>(`/streams/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return stream;
}

export async function deleteAuthorizedStream(id: number): Promise<void> {
  await request(`/streams/${id}`, {
    method: 'DELETE',
  });
}

/**
 * Loads all today's fixtures and live matches to populate the match picker in Admin Streams,
 * regardless of whether they already have an iframe stream assigned.
 */
export async function loadAvailableFixturesForAdmin(): Promise<Match[]> {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const [liveRes, fixturesRes] = await Promise.allSettled([
      request<{ fixtures: ApiFootballFixtureRaw[] }>('/football/live'),
      request<{ fixtures: ApiFootballFixtureRaw[] }>(`/football/fixtures?date=${todayStr}`),
    ]);

    const fixtureMap = new Map<number, ApiFootballFixtureRaw>();
    if (liveRes.status === 'fulfilled' && Array.isArray(liveRes.value?.fixtures)) {
      liveRes.value.fixtures.forEach((f) => fixtureMap.set(f.fixture.id, f));
    }
    if (fixturesRes.status === 'fulfilled' && Array.isArray(fixturesRes.value?.fixtures)) {
      fixturesRes.value.fixtures.forEach((f) => {
        if (!fixtureMap.has(f.fixture.id)) {
          fixtureMap.set(f.fixture.id, f);
        }
      });
    }

    return Array.from(fixtureMap.values())
      .filter(isMajorCompetitionRaw)
      .map(normalizeApiFootballFixture);
  } catch {
    return [];
  }
}

// Authentication requests
export async function login(email: string, password: string) {
  return request<{ user: ApiUser; token: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function register(email: string, password: string, displayName: string) {
  return request<{ user: ApiUser; token: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName }),
  });
}

export async function sendVerificationCode(email: string, displayName?: string) {
  return request<{ success: boolean; message: string; devCode?: string }>('/auth/send-verification', {
    method: 'POST',
    body: JSON.stringify({ email, displayName }),
  });
}

export async function verifyAndRegister(email: string, code: string, password: string, displayName: string) {
  return request<{ user: ApiUser; token: string }>('/auth/verify-and-register', {
    method: 'POST',
    body: JSON.stringify({ email, code, password, displayName }),
  });
}

export async function forgotPasswordRequest(email: string) {
  return request<{ success: boolean; message: string; devCode?: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordWithCode(payload: { email: string; code: string; newPassword: string }) {
  return request<{ success: boolean; message: string; user?: ApiUser; token?: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function googleLogin(input: { credential?: string; email?: string; displayName?: string; avatarUrl?: string } | string, displayName?: string, avatarUrl?: string) {
  const payload = typeof input === 'string'
    ? { email: input, displayName, avatarUrl }
    : input;
  return request<{ user: ApiUser; token: string }>('/auth/google', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getCurrentUser() {
  return request<{ user: ApiUser; token?: string }>('/auth/me');
}

export async function updateCurrentUser(data: { displayName?: string; avatarUrl?: string | null } | string) {
  const body = typeof data === 'string' ? { displayName: data } : data;
  return request<{ user: ApiUser; token?: string }>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export interface SavedFavoriteEntityMeta {
  id: string;
  name: string;
  logo?: string;
  league?: string;
  country?: string;
}

function stablePositiveIntId(raw: string): number {
  const num = Number(raw);
  if (Number.isInteger(num) && num > 0) return num;
  let hash = 5381;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) + hash + raw.charCodeAt(i)) >>> 0;
  }
  return (hash % 899999999) + 100000000;
}

export function parseFavoriteKey(favKey: string): {
  entityType: 'match' | 'team' | 'competition';
  entityId: number;
} {
  if (favKey.startsWith('comp:')) {
    return { entityType: 'competition', entityId: stablePositiveIntId(favKey.slice(5)) };
  }
  if (favKey.startsWith('team:')) {
    return { entityType: 'team', entityId: stablePositiveIntId(favKey.slice(5)) };
  }
  return { entityType: 'match', entityId: stablePositiveIntId(favKey) };
}

export function saveFavoriteEntityMeta(kind: 'team' | 'comp', meta: SavedFavoriteEntityMeta) {
  try {
    const key = kind === 'team' ? 'mz_fav_teams_meta' : 'mz_fav_comps_meta';
    const cur = JSON.parse(window.localStorage.getItem(key) || '{}') as Record<string, SavedFavoriteEntityMeta>;
    const numKey = String(stablePositiveIntId(meta.id));
    cur[meta.id] = meta;
    cur[numKey] = { ...meta, id: numKey };
    window.localStorage.setItem(key, JSON.stringify(cur));
  } catch {
    // ignore storage errors
  }
}

export function getFavoriteEntityMetaMap(kind: 'team' | 'comp'): Record<string, SavedFavoriteEntityMeta> {
  try {
    const key = kind === 'team' ? 'mz_fav_teams_meta' : 'mz_fav_comps_meta';
    return JSON.parse(window.localStorage.getItem(key) || '{}') as Record<string, SavedFavoriteEntityMeta>;
  } catch {
    return {};
  }
}

export async function loadFavoriteMatchIds() {
  const { favorites } = await request<{ favorites: ApiFavorite[] }>('/favorites');
  return favorites.map((favorite) => {
    if (favorite.entity_type === 'competition') return `comp:${favorite.entity_id}`;
    if (favorite.entity_type === 'team') return `team:${favorite.entity_id}`;
    return String(favorite.entity_id);
  });
}

export async function addFavoriteMatch(favKey: string) {
  const { entityType, entityId } = parseFavoriteKey(favKey);
  await request('/favorites', {
    method: 'POST',
    body: JSON.stringify({ entityType, entityId }),
  });
}

export async function removeFavoriteMatch(favKey: string) {
  const { entityType, entityId } = parseFavoriteKey(favKey);
  await request(`/favorites/${entityType}/${entityId}`, {
    method: 'DELETE',
  });
}

export interface LiveNewsArticle {
  id: string;
  title: string;
  category: string;
  categorySlug: string;
  excerpt: string;
  content: string[];
  imageUrl: string;
  source: string;
  sourceUrl: string;
  pubDate: string;
  timeAgo: string;
  readTime: string;
  tags: string[];
  isFeatured?: boolean;
}

export async function loadLiveFootballNews(category = 'all'): Promise<LiveNewsArticle[]> {
  try {
    const res = await request<{ success: boolean; data: LiveNewsArticle[] }>(
      `/news?category=${encodeURIComponent(category)}`
    );
    if (res.data && res.data.length > 0) return res.data;
  } catch (err) {
    console.warn('Backend news unavailable, using ESPN direct fallback:', err);
  }
  return fetchNewsDirectFromEspn().catch(() => []);
}

export async function loadSingleNewsArticle(id: string): Promise<LiveNewsArticle | null> {
  try {
    const res = await request<{ success: boolean; data: LiveNewsArticle }>(
      `/news/${encodeURIComponent(id)}`
    );
    if (res.data) return res.data;
  } catch {
    // ignore
  }
  const direct = await fetchNewsDirectFromEspn().catch((): LiveNewsArticle[] => []);
  return direct.find((a) => a.id === id) || null;
}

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
  status: 'upcoming' | 'live' | 'finished';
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
  result?: 'W' | 'D' | 'L';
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

export interface TeamProfileData {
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
    form: Array<'W' | 'D' | 'L'>;
  };
  topScorers: TeamPlayerProfile[];
  squad: TeamPlayerProfile[];
  upcomingMatches: TeamScheduleMatchItem[];
  recentMatches: TeamScheduleMatchItem[];
  standings?: StandingEntry[];
  news: TeamNewsItem[];
}

export async function loadTeamProfile(params: {
  name: string;
  id?: string;
  league?: string;
  logo?: string;
}): Promise<TeamProfileData | null> {
  const qs = new URLSearchParams();
  if (params.name) qs.set('name', params.name);
  if (params.id) qs.set('id', params.id);
  if (params.league) qs.set('league', params.league);
  if (params.logo) qs.set('logo', params.logo);

  try {
    const data = await request<TeamProfileData>(`/football/team-profile?${qs.toString()}`);
    if (data && data.team) return data;
  } catch (err) {
    console.warn('Backend team-profile unavailable, using direct ESPN+Wikipedia fallback:', err);
  }
  return fetchTeamProfileDirectFromEspn(params).catch(() => null);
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
  status: 'upcoming' | 'live' | 'finished';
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

export interface CompetitionProfileData {
  competition: {
    id: string;
    name: string;
    arabicName: string;
    country: string;
    type: 'league' | 'cup' | 'international';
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
  news: TeamNewsItem[];
}

export async function loadCompetitionProfile(params: {
  id: string;
  name?: string;
  country?: string;
  logo?: string;
}): Promise<CompetitionProfileData | null> {
  const qs = new URLSearchParams();
  qs.set('id', params.id);
  if (params.name) qs.set('name', params.name);
  if (params.country) qs.set('country', params.country);
  if (params.logo) qs.set('logo', params.logo);

  try {
    const data = await request<CompetitionProfileData>(`/football/competition-profile?${qs.toString()}`);
    if (data && data.competition) return data;
  } catch (err) {
    console.warn('Backend competition-profile unavailable, using direct ESPN fallback:', err);
  }
  return fetchCompetitionProfileDirectFromEspn(params).catch(() => null);
}

// ============================================================
// ADMIN ANALYTICS & SITE TRACKING
// ============================================================

const ADMIN_TOKEN_KEY = 'matchzone-admin-token';

export function getAdminToken(): string | null {
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveAdminToken(token: string) {
  try {
    window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function clearAdminToken() {
  try {
    window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export type DeviceType = 'mobile' | 'desktop' | 'tablet';

export interface CountryStat {
  code: string;
  name: string;
  visitors: number;
  visits: number;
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

export interface TrackedUserAccount {
  id: string | number;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: 'google' | 'email';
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

export interface AdminAnalyticsOverview {
  summary: {
    totalVisitors: number;
    totalPageViews: number;
    onlineNow: number;
    todayVisitors: number;
    todayPageViews: number;
    totalAccounts: number;
    gmailAccounts: number;
    emailAccounts: number;
    loginsToday: number;
  };
  devices: Record<DeviceType, number>;
  operatingSystems: Array<{ name: string; count: number }>;
  browsers: Array<{ name: string; count: number }>;
  countries: CountryStat[];
  dailyTrend: Array<{ date: string; visitors: number; pageViews: number }>;
  topPages: Array<{ path: string; views: number }>;
  recentVisits: RecentVisitEvent[];
  accounts: TrackedUserAccount[];
}

export function trackSiteVisit(payload: {
  visitorId: string;
  path: string;
  screenWidth?: number;
  timezone?: string;
  heartbeatOnly?: boolean;
  deviceModel?: string;
  userEmail?: string | null;
  userName?: string | null;
}) {
  try {
    void fetch(`${API_BASE}/analytics/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Fire-and-forget analytics
  }
}

export async function adminLogin(password: string): Promise<{ success: boolean; token: string }> {
  return request<{ success: boolean; token: string }>('/analytics/admin/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loadAdminAnalytics(adminToken: string): Promise<AdminAnalyticsOverview> {
  return request<AdminAnalyticsOverview>('/analytics/admin/overview', {
    headers: {
      Authorization: `Bearer ${adminToken}`,
    },
  });
}

export async function adminGetSecurity(adminToken: string): Promise<{ recoveryEmail: string }> {
  return request<{ recoveryEmail: string }>('/analytics/admin/security', {
    headers: {
      Authorization: `Bearer ${adminToken}`,
    },
  });
}

export async function adminChangePassword(
  adminToken: string,
  payload: { currentPassword: string; newPassword: string; recoveryEmail?: string }
): Promise<{ success: boolean; message: string; recoveryEmail?: string }> {
  return request<{ success: boolean; message: string; recoveryEmail?: string }>('/analytics/admin/change-password', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
}

export async function adminUpdatePasswordPublic(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ success: boolean; message: string }> {
  return request<{ success: boolean; message: string }>('/analytics/admin/update-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminForgotPassword(email: string): Promise<{ success: boolean; message: string }> {
  return request<{ success: boolean; message: string }>('/analytics/admin/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function adminResetPassword(payload: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ success: boolean; token: string; message: string }> {
  return request<{ success: boolean; token: string; message: string }>('/analytics/admin/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}