import type { ApiFootballFixture } from "./api-football.service";
import { logger } from "../lib/logger";
import { resolveTeamBadge } from "./team-logos";

const YALLAKORA_CACHE_TTL_TODAY_MS = 20 * 1000;
const YALLAKORA_CACHE_TTL_OTHER_MS = 3 * 60 * 1000;
const KOOORA_CACHE_TTL_MS = 20 * 1000;

const yallakoraCache = new Map<string, { data: ApiFootballFixture[]; timestamp: number }>();
let koooraTodayCache: { data: ApiFootballFixture[]; timestamp: number; dateKey: string } | null = null;
const menaFixtureById = new Map<number, { fixture: ApiFootballFixture; timestamp: number }>();
const ID_INDEX_TTL_MS = 10 * 60 * 1000;
const LIVE_ID_INDEX_TTL_MS = 20 * 1000;

function extractNumericMinute(raw: any): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 130) {
    return Math.floor(raw);
  }
  if (typeof raw === "string") {
    const m = raw.match(/(\d{1,3})/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n >= 0 && n <= 130) return n;
    }
  }
  return null;
}

function resolveLiveMatchClockFromKickoff(
  utcDate: Date,
  periodHint?: "1H" | "2H" | "HT",
  explicitMinute?: number | null
): { shortStatus: string; longStatus: string; elapsed: number } {
  const minsSinceKickoff = Math.max(1, Math.floor((Date.now() - utcDate.getTime()) / 60000));

  if (periodHint === "HT") {
    return { shortStatus: "HT", longStatus: "Halftime", elapsed: 45 };
  }

  if (explicitMinute !== null && explicitMinute !== undefined) {
    const is2H = periodHint === "2H" || (periodHint !== "1H" && explicitMinute > 45);
    return {
      shortStatus: is2H ? "2H" : "1H",
      longStatus: is2H ? "Second Half" : "First Half",
      elapsed: explicitMinute,
    };
  }

  if (periodHint === "1H") {
    return { shortStatus: "1H", longStatus: "First Half", elapsed: Math.min(45, Math.max(1, minsSinceKickoff)) };
  }

  if (periodHint === "2H") {
    const calc2H = Math.min(90, Math.max(46, minsSinceKickoff - 17));
    return { shortStatus: "2H", longStatus: "Second Half", elapsed: calc2H };
  }

  if (minsSinceKickoff <= 47) {
    return { shortStatus: "1H", longStatus: "First Half", elapsed: Math.min(45, Math.max(1, minsSinceKickoff)) };
  }
  if (minsSinceKickoff <= 67) {
    return { shortStatus: "HT", longStatus: "Halftime", elapsed: 45 };
  }
  const calc2H = Math.min(90, Math.max(46, minsSinceKickoff - 17));
  return { shortStatus: "2H", longStatus: "Second Half", elapsed: calc2H };
}

export interface MenaStandingEntry {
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

const YALLAKORA_STANDINGS_URLS = new Map<number, string>([
  [233, "https://www.yallakora.com/group-standing/160/%d8%aa%d8%b1%d8%aa%d9%8a%d8%a8-%d8%a7%d9%84%d9%85%d8%ac%d9%85%d9%88%d8%b9%d8%a7%d8%aa-%d8%a7%d9%84%d8%af%d9%88%d8%b1%d9%8a-%d8%a7%d9%84%d9%85%d8%b5%d8%b1%d9%8a"],
  [200, "https://www.yallakora.com/morrocan-league/3043/group-standing"],
  [202, "https://www.yallakora.com/tour/210/%d8%a7%d9%84%d8%af%d9%88%d8%b1%d9%8a-%d8%a7%d9%84%d8%aa%d9%88%d9%86%d8%b3%d9%8a"],
  [301, "https://www.yallakora.com/tour/104/%d8%a7%d9%84%d8%af%d9%88%d8%b1%d9%8a-%d8%a7%d9%84%d8%a5%d9%85%d8%a7%d8%b1%d8%a7%d8%aa%d9%8a"],
]);

const KOOORA_COMP_IDS = new Map<number, { id: string; slug: string }>([
  [233, { id: "8k1xcsyvxapl4jlsluh3eomre", slug: "الدوري-المصري-الممتاز" }],
  [202, { id: "f4jc2cc5nq7flaoptpi5ua4k4", slug: "الرابطة-التونسية-المحترفة-الأولى" }],
  [186, { id: "57nu0wygurzkp6fuy5hhrtaa2", slug: "الرابطة-الجزائرية-المحترفة-الأولى" }],
  [94, { id: "8yi6ejjd1zudcqtbn07haahg6", slug: "الدوري-البرتغالي-الممتاز" }],
]);

const koooraMatchLinksById = new Map<number, { slug: string; id: string }>();
const koooraMatchLinksByTeams = new Map<string, { slug: string; id: string }>();
const koooraScoreEnrichCache = new Map<string, { homeScore: number; awayScore: number; status: string; expiresAt: number }>();
const yallakoraMatchLinksById = new Map<number, string>();
const yallakoraMatchLinksByTeams = new Map<string, string>();
const menaChannelById = new Map<number, string>();
const menaChannelByTeams = new Map<string, string>();
const menaEventsCache = new Map<string, { data: any[]; timestamp: number }>();
const yallakoraStandingsCache = new Map<number, { data: MenaStandingEntry[]; timestamp: number }>();
const koooraContextStandingsCache = new Map<string, { data: MenaStandingEntry[]; timestamp: number }>();
const STANDINGS_TTL_MS = 10 * 60 * 1000;
const MENA_EVENTS_TTL_MS = 25 * 1000;

function normalizeArabicLookupKey(name?: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[^\w\u0600-\u06FF]/g, "")
    .trim();
}

interface CompetitionMapping {
  id: number;
  name: string;
  country: string;
  logo: string;
}

const COMPETITION_RULES: Array<{
  match: (raw: string, en: string, country: string) => boolean;
  meta: CompetitionMapping;
}> = [
  // Italian Super Cup
  {
    match: (raw, en) =>
      en.includes("italian-super-cup") ||
      raw.includes("السوبر الإيطالي") ||
      raw.includes("السوبر الايطالي") ||
      raw.includes("supercoppa italiana"),
    meta: {
      id: 547,
      name: "كأس السوبر الإيطالي",
      country: "Italy",
      logo: "https://media.api-sports.io/football/leagues/547.png",
    },
  },
  // Spanish Super Cup
  {
    match: (raw, en) =>
      en.includes("spanish-super-cup") ||
      raw.includes("السوبر الإسباني") ||
      raw.includes("السوبر الاسباني") ||
      raw.includes("supercopa de espa"),
    meta: {
      id: 556,
      name: "كأس السوبر الإسباني",
      country: "Spain",
      logo: "https://media.api-sports.io/football/leagues/556.png",
    },
  },
  // Saudi Super Cup
  {
    match: (raw, en) =>
      en.includes("saudi super cup") ||
      en.includes("saudi-super-cup") ||
      raw.includes("السوبر السعودي") ||
      raw.includes("كأس السوبر السعودي"),
    meta: {
      id: 826,
      name: "كأس السوبر السعودي",
      country: "Saudi Arabia",
      logo: "https://media.api-sports.io/football/leagues/826.png",
    },
  },
  // Saudi King Cup
  {
    match: (raw, en) =>
      en.includes("king cup") ||
      raw.includes("خادم الحرمين") ||
      raw.includes("كأس الملك السعودي"),
    meta: {
      id: 308,
      name: "كأس خادم الحرمين الشريفين",
      country: "Saudi Arabia",
      logo: "https://media.api-sports.io/football/leagues/308.png",
    },
  },
  // Saudi Pro League
  {
    match: (raw, en) =>
      en.includes("ksa-league") ||
      en.includes("saudi") ||
      raw.includes("دوري روشن") ||
      raw.includes("الدوري السعودي"),
    meta: {
      id: 307,
      name: "دوري روشن السعودي",
      country: "Saudi Arabia",
      logo: "https://media.api-sports.io/football/leagues/307.png",
    },
  },
  // Egyptian Cup
  {
    match: (raw, en) =>
      (en.includes("egypt-cup") || en.includes("egypt cup") || raw.includes("كأس مصر")) &&
      !raw.includes("عاصمة") &&
      !raw.includes("الرابطة"),
    meta: {
      id: 234,
      name: "كأس مصر",
      country: "Egypt",
      logo: "https://media.api-sports.io/football/leagues/234.png",
    },
  },
  // Egyptian Capital / League Cup -> skip? Or map as Egyptian Premier League? Keep rejected via filter below unless needed.
  // Egyptian Premier League
  {
    match: (raw, en) =>
      en.includes("egyptian-league") ||
      en.includes("egyptian premier") ||
      raw.includes("الدوري المصري") ||
      raw.includes("دوري نايل"),
    meta: {
      id: 233,
      name: "الدوري المصري الممتاز",
      country: "Egypt",
      logo: "https://media.api-sports.io/football/leagues/233.png",
    },
  },
  // Tunisian Cup
  {
    match: (raw, en) =>
      en.includes("tunisian cup") ||
      raw.includes("كأس تونس"),
    meta: {
      id: 204,
      name: "كأس تونس",
      country: "Tunisia",
      logo: "https://media.api-sports.io/football/leagues/204.png",
    },
  },
  // Tunisian League
  {
    match: (raw, en) =>
      en.includes("tunisian") ||
      en.includes("tunisia") ||
      raw.includes("الدوري التونسي") ||
      raw.includes("الرابطة التونسية"),
    meta: {
      id: 202,
      name: "الرابطة التونسية المحترفة الأولى",
      country: "Tunisia",
      logo: "https://media.api-sports.io/football/leagues/202.png",
    },
  },
  // Algerian Cup
  {
    match: (raw, en) =>
      en.includes("algerian cup") ||
      raw.includes("كأس الجزائر"),
    meta: {
      id: 187,
      name: "كأس الجزائر",
      country: "Algeria",
      logo: "https://media.api-sports.io/football/leagues/187.png",
    },
  },
  // Moroccan Throne Cup
  {
    match: (raw, en) =>
      en.includes("throne cup") ||
      raw.includes("كأس العرش"),
    meta: {
      id: 201,
      name: "كأس العرش المغربي",
      country: "Morocco",
      logo: "https://media.api-sports.io/football/leagues/201.png",
    },
  },
  // Moroccan Botola Pro
  {
    match: (raw, en) =>
      en.includes("morrocan-league") ||
      en.includes("moroccan-league") ||
      en.includes("botola") ||
      raw.includes("الدوري المغربي") ||
      raw.includes("البطولة الاحترافية") ||
      raw.includes("البطولة الوطنية"),
    meta: {
      id: 200,
      name: "البطولة الوطنية الاحترافية",
      country: "Morocco",
      logo: "https://media.api-sports.io/football/leagues/200.png",
    },
  },
  // Algerian Ligue 1
  {
    match: (raw, en) =>
      en.includes("algeria") ||
      raw.includes("الرابطة المحترفة الجزائرية") ||
      raw.includes("الدوري الجزائري") ||
      raw.includes("الرابطة الجزائرية"),
    meta: {
      id: 186,
      name: "الرابطة الجزائرية المحترفة الأولى",
      country: "Algeria",
      logo: "https://media.api-sports.io/football/leagues/186.png",
    },
  },
  // UAE Pro League
  {
    match: (raw, en) =>
      en.includes("uael-league") ||
      en.includes("uae-pro-league") ||
      en.includes("adnoc") ||
      raw.includes("الدوري الإماراتي") ||
      raw.includes("دوري أدنوك"),
    meta: {
      id: 301,
      name: "دوري أدنوك للمحترفين",
      country: "United Arab Emirates",
      logo: "https://media.api-sports.io/football/leagues/301.png",
    },
  },
  // Qatar Amir Cup
  {
    match: (raw, en) =>
      en.includes("amir cup") ||
      en.includes("emir cup") ||
      raw.includes("كأس أمير قطر"),
    meta: {
      id: 306,
      name: "كأس أمير قطر",
      country: "Qatar",
      logo: "https://media.api-sports.io/football/leagues/306.png",
    },
  },
  // Qatar Stars League
  {
    match: (raw, en) =>
      en.includes("qatar") ||
      raw.includes("الدوري القطري") ||
      raw.includes("دوري نجوم قطر"),
    meta: {
      id: 305,
      name: "دوري نجوم قطر",
      country: "Qatar",
      logo: "https://media.api-sports.io/football/leagues/305.png",
    },
  },
  // UAE President Cup
  {
    match: (raw, en) =>
      en.includes("president") ||
      raw.includes("كأس رئيس الدولة"),
    meta: {
      id: 302,
      name: "كأس رئيس الدولة الإماراتي",
      country: "United Arab Emirates",
      logo: "https://media.api-sports.io/football/leagues/302.png",
    },
  },
  // Jordanian Pro League
  {
    match: (raw, en) =>
      en.includes("jordan") ||
      raw.includes("الدوري الأردني") ||
      raw.includes("المحترفين الأردني"),
    meta: {
      id: 297,
      name: "دوري المحترفين الأردني",
      country: "Jordan",
      logo: "https://media.api-sports.io/football/leagues/297.png",
    },
  },
  // Iraq Stars League
  {
    match: (raw, en) =>
      en.includes("iraq") ||
      raw.includes("الدوري العراقي") ||
      raw.includes("دوري نجوم العراق"),
    meta: {
      id: 542,
      name: "دوري نجوم العراق",
      country: "Iraq",
      logo: "https://media.api-sports.io/football/leagues/542.png",
    },
  },
  // Kuwait Premier League
  {
    match: (raw, en) =>
      en.includes("kuwait") ||
      raw.includes("الدوري الكويتي"),
    meta: {
      id: 316,
      name: "الدوري الكويتي الممتاز",
      country: "Kuwait",
      logo: "https://media.api-sports.io/football/leagues/316.png",
    },
  },
  // MLS
  {
    match: (raw, en) =>
      en.includes("mls") ||
      en.includes("major league soccer") ||
      raw.includes("الدوري الأمريكي"),
    meta: {
      id: 253,
      name: "الدوري الأمريكي (MLS)",
      country: "USA",
      logo: "https://media.api-sports.io/football/leagues/253.png",
    },
  },
  // Copa Libertadores
  {
    match: (raw, en) =>
      en.includes("libertadores") ||
      raw.includes("ليبرتادوريس"),
    meta: {
      id: 13,
      name: "كوبا ليبرتادوريس",
      country: "South America",
      logo: "https://media.api-sports.io/football/leagues/13.png",
    },
  },
  // EFL Championship & LaLiga 2
  {
    match: (raw, en) =>
      en.includes("championship") ||
      raw.includes("دوري البطولة الإنجليزية") ||
      raw.includes("التشامبيونشيب"),
    meta: {
      id: 40,
      name: "دوري البطولة الإنجليزية (تشامبيونشيب)",
      country: "England",
      logo: "https://media.api-sports.io/football/leagues/40.png",
    },
  },
  {
    match: (raw, en) =>
      en.includes("laliga2") ||
      en.includes("la-liga-2") ||
      raw.includes("الدوري الإسباني الدرجة الثانية"),
    meta: {
      id: 141,
      name: "الدوري الإسباني الدرجة الثانية",
      country: "Spain",
      logo: "https://a.espncdn.com/i/leaguelogos/soccer/500/107.png",
    },
  },
  // Portuguese Primeira Liga
  {
    match: (raw, en) =>
      en.includes("primeira-liga") ||
      en.includes("primeira liga") ||
      en.includes("liga portugal") ||
      raw.includes("الدوري البرتغالي"),
    meta: {
      id: 94,
      name: "الدوري البرتغالي الممتاز",
      country: "Portugal",
      logo: "https://media.api-sports.io/football/leagues/94.png",
    },
  },
  // Dutch Eredivisie
  {
    match: (raw, en) =>
      en.includes("eredivisie") ||
      raw.includes("الدوري الهولندي"),
    meta: {
      id: 88,
      name: "الدوري الهولندي الممتاز",
      country: "Netherlands",
      logo: "https://media.api-sports.io/football/leagues/88.png",
    },
  },
  // Turkish Cup
  {
    match: (raw, en) =>
      en.includes("turkish cup") ||
      en.includes("turkiye kupasi") ||
      raw.includes("كأس تركيا"),
    meta: {
      id: 206,
      name: "كأس تركيا",
      country: "Turkey",
      logo: "https://media.api-sports.io/football/leagues/206.png",
    },
  },
  // Turkish Super Lig
  {
    match: (raw, en) =>
      en.includes("turkish") ||
      en.includes("super lig") ||
      en.includes("süper lig") ||
      raw.includes("الدوري التركي"),
    meta: {
      id: 203,
      name: "الدوري التركي الممتاز",
      country: "Turkey",
      logo: "https://media.api-sports.io/football/leagues/203.png",
    },
  },
  // Belgian Pro League
  {
    match: (raw, en) =>
      en.includes("jupiler") ||
      en.includes("belgian") ||
      raw.includes("الدوري البلجيكي"),
    meta: {
      id: 144,
      name: "الدوري البلجيكي الممتاز",
      country: "Belgium",
      logo: "https://media.api-sports.io/football/leagues/144.png",
    },
  },
  // Scottish Premiership
  {
    match: (raw, en) =>
      en.includes("scottish premiership") ||
      raw.includes("الدوري الاسكتلندي الممتاز"),
    meta: {
      id: 179,
      name: "الدوري الاسكتلندي الممتاز",
      country: "Scotland",
      logo: "https://media.api-sports.io/football/leagues/179.png",
    },
  },
  // Greek Super League
  {
    match: (raw, en) =>
      en.includes("greek") ||
      en.includes("super league greece") ||
      raw.includes("الدوري اليوناني"),
    meta: {
      id: 197,
      name: "الدوري اليوناني الممتاز",
      country: "Greece",
      logo: "https://media.api-sports.io/football/leagues/197.png",
    },
  },
  // Brazilian Serie A
  {
    match: (raw, en) =>
      (en.includes("brazil") || raw.includes("الدوري البرازيلي")) &&
      !raw.includes("الدرجة الثانية"),
    meta: {
      id: 71,
      name: "الدوري البرازيلي",
      country: "Brazil",
      logo: "https://media.api-sports.io/football/leagues/71.png",
    },
  },
  // Argentine Liga Profesional
  {
    match: (raw, en) =>
      en.includes("argentin") ||
      raw.includes("الدوري الأرجنتيني"),
    meta: {
      id: 128,
      name: "الدوري الأرجنتيني",
      country: "Argentina",
      logo: "https://media.api-sports.io/football/leagues/128.png",
    },
  },
  // Big 5 & Domestic Cups
  {
    match: (raw, en) => en.includes("epl") || raw.includes("الدوري الإنجليزي الممتاز"),
    meta: {
      id: 39,
      name: "الدوري الإنجليزي الممتاز",
      country: "England",
      logo: "https://media.api-sports.io/football/leagues/39.png",
    },
  },
  {
    match: (raw, en) => en.includes("fa-cup") || raw.includes("كأس الاتحاد الإنجليزي"),
    meta: {
      id: 45,
      name: "كأس الاتحاد الإنجليزي",
      country: "England",
      logo: "https://media.api-sports.io/football/leagues/45.png",
    },
  },
  {
    match: (raw, en) => en.includes("carabao") || raw.includes("كأس الرابطة الإنجليزية"),
    meta: {
      id: 48,
      name: "كأس الرابطة الإنجليزية",
      country: "England",
      logo: "https://media.api-sports.io/football/leagues/48.png",
    },
  },
  {
    match: (raw, en) => en.includes("la-liga") || raw.includes("الدوري الإسباني"),
    meta: {
      id: 140,
      name: "الدوري الإسباني",
      country: "Spain",
      logo: "https://media.api-sports.io/football/leagues/140.png",
    },
  },
  {
    match: (raw, en) => en.includes("copa-del-rey") || raw.includes("كأس ملك إسبانيا"),
    meta: {
      id: 143,
      name: "كأس ملك إسبانيا",
      country: "Spain",
      logo: "https://media.api-sports.io/football/leagues/143.png",
    },
  },
  {
    match: (raw, en) =>
      (en.includes("serie-a") || (raw.includes("الدوري الإيطالي") && !raw.includes("الثاني") && !raw.includes("ب"))) &&
      !raw.includes("برازيلي") &&
      !en.includes("serie-b") &&
      !raw.includes("serie b"),
    meta: {
      id: 135,
      name: "الدوري الإيطالي",
      country: "Italy",
      logo: "https://media.api-sports.io/football/leagues/135.png",
    },
  },
  {
    match: (raw, en) => en.includes("coppa-italia") || raw.includes("كأس إيطاليا"),
    meta: {
      id: 137,
      name: "كأس إيطاليا",
      country: "Italy",
      logo: "https://media.api-sports.io/football/leagues/137.png",
    },
  },
  {
    match: (raw, en) => en.includes("bundesliga") || raw.includes("الدوري الألماني"),
    meta: {
      id: 78,
      name: "الدوري الألماني",
      country: "Germany",
      logo: "https://media.api-sports.io/football/leagues/78.png",
    },
  },
  {
    match: (raw, en) => en.includes("dfb") || raw.includes("كأس ألمانيا"),
    meta: {
      id: 81,
      name: "كأس ألمانيا",
      country: "Germany",
      logo: "https://media.api-sports.io/football/leagues/81.png",
    },
  },
  {
    match: (raw, en) => en.includes("ligue-1") || raw.includes("الدوري الفرنسي"),
    meta: {
      id: 61,
      name: "الدوري الفرنسي",
      country: "France",
      logo: "https://media.api-sports.io/football/leagues/61.png",
    },
  },
  {
    match: (raw, en) => en.includes("coupe-de-france") || raw.includes("كأس فرنسا"),
    meta: {
      id: 66,
      name: "كأس فرنسا",
      country: "France",
      logo: "https://media.api-sports.io/football/leagues/66.png",
    },
  },
  // Continental & FIFA
  {
    match: (raw, en) => en.includes("uefa-champions") || raw.includes("دوري أبطال أوروبا"),
    meta: {
      id: 2,
      name: "دوري أبطال أوروبا",
      country: "Europe",
      logo: "https://media.api-sports.io/football/leagues/2.png",
    },
  },
  {
    match: (raw, en) => en.includes("europa-league") || raw.includes("الدوري الأوروبي"),
    meta: {
      id: 3,
      name: "الدوري الأوروبي",
      country: "Europe",
      logo: "https://media.api-sports.io/football/leagues/3.png",
    },
  },
  {
    match: (raw, en) => en.includes("conference") || raw.includes("دوري المؤتمر الأوروبي"),
    meta: {
      id: 848,
      name: "دوري المؤتمر الأوروبي",
      country: "Europe",
      logo: "https://media.api-sports.io/football/leagues/848.png",
    },
  },
  {
    match: (raw, en) => en.includes("caf-champions") || raw.includes("أبطال أفريقيا") || raw.includes("أبطال إفريقيا"),
    meta: {
      id: 12,
      name: "دوري أبطال إفريقيا",
      country: "Africa",
      logo: "https://media.api-sports.io/football/leagues/12.png",
    },
  },
  {
    match: (raw, en) => en.includes("caf-confederation") || raw.includes("الكونفيدرالية") || raw.includes("الكونفدرالية"),
    meta: {
      id: 20,
      name: "كأس الكونفيدرالية الإفريقية",
      country: "Africa",
      logo: "https://media.api-sports.io/football/leagues/20.png",
    },
  },
  {
    match: (raw, en) =>
      (en.includes("afc-champions") || raw.includes("أبطال آسيا")) &&
      (raw.includes("2") || raw.includes("الثاني")),
    meta: {
      id: 18,
      name: "دوري أبطال آسيا 2",
      country: "Asia",
      logo: "https://media.api-sports.io/football/leagues/18.png",
    },
  },
  {
    match: (raw, en) => en.includes("afc-champions") || raw.includes("أبطال آسيا"),
    meta: {
      id: 17,
      name: "دوري أبطال آسيا للنخبة",
      country: "Asia",
      logo: "https://media.api-sports.io/football/leagues/17.png",
    },
  },
  {
    match: (raw, en) => en.includes("sudamericana") || raw.includes("سودأمريكانا") || raw.includes("سود أمريكانا"),
    meta: {
      id: 11,
      name: "كوبا سودأمريكانا",
      country: "South America",
      logo: "https://media.api-sports.io/football/leagues/11.png",
    },
  },
  {
    match: (raw, en) => en.includes("liga-mx") || en.includes("liga mx") || raw.includes("الدوري المكسيكي"),
    meta: {
      id: 262,
      name: "الدوري المكسيكي (Liga MX)",
      country: "Mexico",
      logo: "https://media.api-sports.io/football/leagues/262.png",
    },
  },
  {
    match: (raw, en) => en.includes("concacaf-champions") || raw.includes("أبطال الكونكاكاف"),
    meta: {
      id: 16,
      name: "كأس أبطال الكونكاكاف",
      country: "North America",
      logo: "https://media.api-sports.io/football/leagues/16.png",
    },
  },
  {
    match: (raw, en) => en.includes("gold-cup") || raw.includes("الكونكاكاف الذهبية"),
    meta: {
      id: 22,
      name: "كأس الكونكاكاف الذهبية",
      country: "North America",
      logo: "https://media.api-sports.io/football/leagues/22.png",
    },
  },
  {
    match: (raw, en) => en.includes("arab-cup") || raw.includes("كأس العرب للمنتخبات"),
    meta: {
      id: 28,
      name: "كأس العرب للمنتخبات",
      country: "Arab World",
      logo: "https://media.api-sports.io/football/leagues/28.png",
    },
  },
  {
    match: (raw, en) => en.includes("swiss") || raw.includes("الدوري السويسري"),
    meta: {
      id: 207,
      name: "الدوري السويسري الممتاز",
      country: "Switzerland",
      logo: "https://media.api-sports.io/football/leagues/207.png",
    },
  },
  {
    match: (raw, en) => en.includes("austrian") || raw.includes("الدوري النمساوي"),
    meta: {
      id: 218,
      name: "الدوري النمساوي الممتاز",
      country: "Austria",
      logo: "https://media.api-sports.io/football/leagues/218.png",
    },
  },
  {
    match: (raw, en) => en.includes("danish") || raw.includes("superliga") || raw.includes("الدوري الدنماركي"),
    meta: {
      id: 119,
      name: "الدوري الدنماركي الممتاز",
      country: "Denmark",
      logo: "https://media.api-sports.io/football/leagues/119.png",
    },
  },
  {
    match: (raw, en) => en.includes("eliteserien") || en.includes("norwegian") || raw.includes("الدوري النرويجي"),
    meta: {
      id: 103,
      name: "الدوري النرويجي الممتاز",
      country: "Norway",
      logo: "https://media.api-sports.io/football/leagues/103.png",
    },
  },
  {
    match: (raw, en) => en.includes("allsvenskan") || en.includes("swedish") || raw.includes("الدوري السويدي"),
    meta: {
      id: 113,
      name: "الدوري السويدي الممتاز",
      country: "Sweden",
      logo: "https://media.api-sports.io/football/leagues/113.png",
    },
  },
  {
    match: (raw, en) => en.includes("j1-league") || en.includes("j1 league") || raw.includes("الدوري الياباني"),
    meta: {
      id: 98,
      name: "الدوري الياباني الممتاز",
      country: "Japan",
      logo: "https://media.api-sports.io/football/leagues/98.png",
    },
  },
  {
    match: (raw, en) => en.includes("k-league") || en.includes("k league") || raw.includes("الدوري الكوري"),
    meta: {
      id: 292,
      name: "الدوري الكوري الجنوبي",
      country: "South Korea",
      logo: "https://media.api-sports.io/football/leagues/292.png",
    },
  },
  {
    match: (raw, en) => en.includes("a-league") || raw.includes("الدوري الأسترالي"),
    meta: {
      id: 188,
      name: "الدوري الأسترالي الممتاز",
      country: "Australia",
      logo: "https://media.api-sports.io/football/leagues/188.png",
    },
  },
];

function isRejectedMenaCompetition(raw: string, en: string): boolean {
  const txt = `${raw} ${en}`.toLowerCase();
  return (
    txt.includes("سيدات") ||
    txt.includes("نسائي") ||
    txt.includes("women") ||
    txt.includes("ladies") ||
    txt.includes("femen") ||
    txt.includes("الناشئين") ||
    txt.includes("الشباب") ||
    txt.includes("تحت ") ||
    txt.includes("u-1") ||
    txt.includes("u-2") ||
    txt.includes("u1") ||
    txt.includes("u2") ||
    (txt.includes("ودية") && !txt.includes("دولية")) ||
    (txt.includes("friendly") && !txt.includes("international")) ||
    (txt.includes("friendlies") && !txt.includes("international")) ||
    txt.includes("المحترفين المصري") || // Egyptian 2nd division ("دوري المحترفين المصري")
    txt.includes("القسم الثاني") ||
    txt.includes("الدرجة الثانية") && !txt.includes("الإسباني") && !txt.includes("la-liga-2") ||
    txt.includes("serie b") ||
    txt.includes("serie-b") ||
    txt.includes("scottish championship") ||
    txt.includes("spfl championship") ||
    txt.includes("league one") ||
    txt.includes("league 1") ||
    txt.includes("league two") ||
    txt.includes("league 2") ||
    txt.includes("national league") ||
    txt.includes("serie b") ||
    txt.includes("ligue 2") ||
    txt.includes("فوتسال") ||
    txt.includes("شاطئية")
  );
}

function resolveCompetition(rawTitle: string, enName = "", country = ""): CompetitionMapping | null {
  const raw = rawTitle.toLowerCase().trim();
  const en = enName.toLowerCase().trim();
  if (isRejectedMenaCompetition(raw, en)) return null;

  for (const rule of COMPETITION_RULES) {
    if (rule.match(raw, en, country.toLowerCase())) {
      return rule.meta;
    }
  }
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeImageUrl(url?: string | null): string {
  if (!url) return "";
  const fixed = url.trim().replace(/\\/g, "/");
  if (
    !fixed ||
    fixed.includes("YK-Generic-team-logo") ||
    fixed.includes("generic-team") ||
    fixed.includes("rocket-loader") ||
    fixed.includes("/cdn-cgi/") ||
    /\.(js|css)(\?|$)/i.test(fixed)
  ) {
    return "";
  }
  if (fixed.startsWith("//")) return `https:${fixed}`;
  if (fixed.startsWith("/")) return `https://www.yallakora.com${fixed}`;
  return fixed;
}

function extractImgUrl(htmlSnippet: string): string {
  const imgTag = htmlSnippet.match(/<img\b[^>]*>/i)?.[0];
  if (!imgTag) return "";
  const srcMatch =
    imgTag.match(/\bdata-src=["']([^"']+)["']/i) ||
    imgTag.match(/\bsrc=["']([^"']+)["']/i);
  return normalizeImageUrl(srcMatch?.[1]);
}

/**
 * Converts a local date & HH:mm in Africa/Cairo into an exact UTC Date.
 */
function cairoDateTimeToUtc(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const timeMatch = (timeStr || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  const hh = timeMatch ? parseInt(timeMatch[1], 10) : 18;
  const mm = timeMatch ? parseInt(timeMatch[2], 10) : 0;

  // Initial UTC guess (Cairo is UTC+2 or UTC+3)
  const utcGuess = new Date(Date.UTC(y, m - 1, d, hh - 2, mm, 0));
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(utcGuess);
    const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
    const cairoHour = get("hour") === 24 ? 0 : get("hour");
    const cairoAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), cairoHour, get("minute"), 0);
    const desiredAsUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
    const diffMs = desiredAsUtc - cairoAsUtc;
    return new Date(utcGuess.getTime() + diffMs);
  } catch {
    return utcGuess;
  }
}

function stableHashNumber(str: string, mod: number): number {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) ^ str.charCodeAt(i);
  }
  return Math.abs(h) % mod;
}

function recordFixture(fixture: ApiFootballFixture): void {
  if (fixture?.fixture?.id) {
    menaFixtureById.set(Number(fixture.fixture.id), {
      fixture,
      timestamp: Date.now(),
    });
  }
}

export async function getYallakoraFixturesByDate(dateStr: string): Promise<ApiFootballFixture[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return [];

  const todayStr = new Date().toISOString().slice(0, 10);
  const ttl = dateStr === todayStr ? YALLAKORA_CACHE_TTL_TODAY_MS : YALLAKORA_CACHE_TTL_OTHER_MS;
  const cached = yallakoraCache.get(dateStr);
  if (cached && Date.now() - cached.timestamp < ttl) {
    return cached.data;
  }

  const [y, m, d] = dateStr.split("-");
  const url = `https://www.yallakora.com/match-center?date=${encodeURIComponent(`${m}/${d}/${y}`)}`;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status, dateStr }, "Yallakora non-OK status");
      return cached?.data || [];
    }

    const html = await res.text();
    const tourBlocks = html.split(/<div class="(\d+)\s+matchCard\s+matchesList">/g);
    const fixtures: ApiFootballFixture[] = [];

    // tourBlocks structure: [prefix, tourId1, content1, tourId2, content2, ...]
    for (let i = 1; i + 1 < tourBlocks.length; i += 2) {
      const tourContent = tourBlocks[i + 1];

      const enNameMatch = tourContent.match(/<a[^>]*class="tourTitle"[\s\S]*?<img[^>]*enName="([^"]*)"/i);
      const tourHrefMatch = tourContent.match(/<a[^>]*class="tourTitle"[^>]*href="([^"#]+)/i);
      const tourNameMatch = tourContent.match(/<a[^>]*class="tourTitle"[\s\S]*?<h2>([\s\S]*?)<\/h2>/i);
      const tourLogoMatch = tourContent.match(/<a[^>]*class="tourTitle"[\s\S]*?<img[^>]*src="([^"]*)"/i);

      const rawTitle = decodeHtmlEntities(tourNameMatch?.[1] || "");
      const enName = decodeHtmlEntities(enNameMatch?.[1] || "");
      const comp = resolveCompetition(rawTitle, enName);
      if (!comp) continue;

      if (tourHrefMatch?.[1] && !YALLAKORA_STANDINGS_URLS.has(comp.id)) {
        const href = tourHrefMatch[1].trim();
        YALLAKORA_STANDINGS_URLS.set(
          comp.id,
          href.startsWith("http") ? href : `https://www.yallakora.com${href}`
        );
      }

      const matchParts = tourContent.split(/<div\s+liveScoreMatchId="(\d+)"\s+class="item\s+(future|now|finish)[^"]*"[^>]*>/gi);
      for (let j = 1; j + 2 < matchParts.length; j += 3) {
        const ykMatchId = parseInt(matchParts[j], 10);
        const stateClass = (matchParts[j + 1] || "future").toLowerCase();
        const block = matchParts[j + 2];

        const teamAMatch = block.match(/<div class="teams teamA">([\s\S]*?)<\/div>/i);
        const teamBMatch = block.match(/<div class="teams teamB">([\s\S]*?)<\/div>/i);
        if (!teamAMatch || !teamBMatch) continue;

        const homeName = decodeHtmlEntities(teamAMatch[1].match(/<p>([\s\S]*?)<\/p>/i)?.[1] || "");
        const awayName = decodeHtmlEntities(teamBMatch[1].match(/<p>([\s\S]*?)<\/p>/i)?.[1] || "");
        if (!homeName || !awayName) continue;

        const rawHomeLogo = extractImgUrl(teamAMatch[1]);
        const rawAwayLogo = extractImgUrl(teamBMatch[1]);
        const homeLogo = resolveTeamBadge({ logo: rawHomeLogo }, homeName);
        const awayLogo = resolveTeamBadge({ logo: rawAwayLogo }, awayName);

        const roundText = decodeHtmlEntities(block.match(/<div class="date">([\s\S]*?)<\/div>/i)?.[1] || "");
        const statusText = decodeHtmlEntities(
          block.match(/<div class="matchStatus">\s*<span>([\s\S]*?)<\/span>/i)?.[1] || ""
        );
        const timeText = decodeHtmlEntities(block.match(/<span class="time">([\s\S]*?)<\/span>/i)?.[1] || "");
        const scoreMatches = [...block.matchAll(/<span class="score">([\s\S]*?)<\/span>/gi)].map((m) =>
          decodeHtmlEntities(m[1])
        );

        const utcDate = cairoDateTimeToUtc(dateStr, timeText);
        if (utcDate.toISOString().slice(0, 10) !== dateStr) {
          // Skip edge-case midnight overflow if shifted out of requested UTC date
          continue;
        }

        let shortStatus = "NS";
        let longStatus = "Not Started";
        let elapsed: number | null = null;

        if (stateClass === "finish" || statusText.includes("انتهت")) {
          shortStatus = "FT";
          longStatus = "Match Finished";
          elapsed = 90;
        } else if (stateClass === "now") {
          const minMatch = statusText.match(/(\d+)/);
          const explicitMin = minMatch ? parseInt(minMatch[1], 10) : null;
          const periodHint: "1H" | "2H" | "HT" | undefined =
            statusText.includes("استراحة") || statusText.includes("بين الشوطين")
              ? "HT"
              : statusText.includes("الثاني")
                ? "2H"
                : statusText.includes("الأول") || statusText.includes("الاول")
                  ? "1H"
                  : undefined;
          const liveClock = resolveLiveMatchClockFromKickoff(utcDate, periodHint, explicitMin);
          shortStatus = liveClock.shortStatus;
          longStatus = liveClock.longStatus;
          elapsed = liveClock.elapsed;
        } else if (statusText.includes("تأجلت") || statusText.includes("مؤجلة")) {
          shortStatus = "PST";
          longStatus = "Match Postponed";
        }

        const homeScoreNum =
          shortStatus !== "NS" && /^\d+$/.test(scoreMatches[0] || "")
            ? parseInt(scoreMatches[0], 10)
            : null;
        const awayScoreNum =
          shortStatus !== "NS" && /^\d+$/.test(scoreMatches[1] || "")
            ? parseInt(scoreMatches[1], 10)
            : null;

        const syntheticId = 800000000 + (ykMatchId % 90000000);
        const fixture: ApiFootballFixture = {
          fixture: {
            id: syntheticId,
            referee: null,
            timezone: "UTC",
            date: utcDate.toISOString(),
            timestamp: Math.floor(utcDate.getTime() / 1000),
            periods: { first: null, second: null },
            venue: { id: null, name: null, city: null },
            status: {
              long: longStatus,
              short: shortStatus,
              elapsed,
              extra: null,
            },
          },
          league: {
            id: comp.id,
            name: comp.name,
            country: comp.country,
            logo: comp.logo || normalizeImageUrl(tourLogoMatch?.[1]),
            flag: null,
            season: utcDate.getUTCFullYear(),
            round: roundText || "Regular Season",
          },
          teams: {
            home: {
              id: 80000000 + stableHashNumber(homeName, 9000000),
              name: homeName,
              logo: homeLogo,
              winner:
                shortStatus === "FT" && homeScoreNum !== null && awayScoreNum !== null
                  ? homeScoreNum > awayScoreNum
                  : null,
            },
            away: {
              id: 80000000 + stableHashNumber(awayName, 9000000),
              name: awayName,
              logo: awayLogo,
              winner:
                shortStatus === "FT" && homeScoreNum !== null && awayScoreNum !== null
                  ? awayScoreNum > homeScoreNum
                  : null,
            },
          },
          goals: {
            home: homeScoreNum,
            away: awayScoreNum,
          },
          score: {
            halftime: { home: null, away: null },
            fulltime: { home: homeScoreNum, away: awayScoreNum },
            extratime: { home: null, away: null },
            penalty: { home: null, away: null },
          },
        };

        const ykMatchHref = block.match(/<a[^>]*href="([^"]*\/match\/\d+[^"#]*)/i)?.[1] || "";
        const ykChannelText = decodeHtmlEntities(
          block.match(/<div class="channel[^"]*">([\s\S]*?)<\/div>/i)?.[1] || ""
        );

        recordFixture(fixture);
        if (ykChannelText) {
          menaChannelById.set(syntheticId, ykChannelText);
          const hkCh = normalizeArabicLookupKey(homeName);
          const akCh = normalizeArabicLookupKey(awayName);
          if (hkCh && akCh) {
            menaChannelByTeams.set(`${hkCh}|${akCh}`, ykChannelText);
            menaChannelByTeams.set(`${akCh}|${hkCh}`, ykChannelText);
          }
        }
        if (ykMatchHref) {
          const cleanHref = ykMatchHref.startsWith("http")
            ? ykMatchHref
            : `https://www.yallakora.com${ykMatchHref.startsWith("/") ? ykMatchHref : `/${ykMatchHref}`}`;
          yallakoraMatchLinksById.set(syntheticId, cleanHref);
          const hk = normalizeArabicLookupKey(homeName);
          const ak = normalizeArabicLookupKey(awayName);
          if (hk && ak) {
            yallakoraMatchLinksByTeams.set(`${hk}|${ak}`, cleanHref);
            yallakoraMatchLinksByTeams.set(`${ak}|${hk}`, cleanHref);
          }
        }
        fixtures.push(fixture);
      }
    }

    yallakoraCache.set(dateStr, { data: fixtures, timestamp: Date.now() });
    return fixtures;
  } catch (err: any) {
    logger.warn({ err: err?.message, dateStr }, "Failed to fetch Yallakora fixtures");
    return cached?.data || [];
  }
}

export async function getKoooraTodayFixtures(dateStr?: string): Promise<ApiFootballFixture[]> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const targetDate = dateStr || todayStr;
  // Kooora's /مباريات-اليوم endpoint strictly represents today's matches
  if (targetDate !== todayStr) return [];

  if (
    koooraTodayCache &&
    koooraTodayCache.dateKey === todayStr &&
    Date.now() - koooraTodayCache.timestamp < KOOORA_CACHE_TTL_MS
  ) {
    return koooraTodayCache.data;
  }

  const url =
    "https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D8%A7%D9%84%D9%82%D8%AF%D9%85/%D9%85%D8%A8%D8%A7%D8%B1%D9%8A%D8%A7%D8%AA-%D8%A7%D9%84%D9%8A%D9%88%D9%85";

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "Kooora non-OK status");
      return koooraTodayCache?.data || [];
    }

    const html = await res.text();
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!nextDataMatch?.[1]) return koooraTodayCache?.data || [];

    const parsed = JSON.parse(nextDataMatch[1]);
    const pageData = parsed?.props?.pageProps?.data;
    if (!pageData || typeof pageData !== "object") return [];

    const groups = Object.values(pageData).filter(
      (g: any) => g && typeof g === "object" && g.competition
    ) as any[];

    const fixtures: ApiFootballFixture[] = [];

    for (const group of groups) {
      const compName = String(group.competition?.name || "");
      const compCountry = String(group.competition?.country?.name || "");
      const comp = resolveCompetition(compName, compName, compCountry);
      if (!comp) continue;

      if (group.competition?.id) {
        KOOORA_COMP_IDS.set(comp.id, {
          id: String(group.competition.id),
          slug: compName.replace(/\s+/g, "-"),
        });
      }

      const list: any[] = Array.isArray(group.matches)
        ? group.matches
        : Array.isArray(group.fixtures)
          ? group.fixtures
          : [];

      for (const m of list) {
        const homeName = String(m?.teamA?.name || "").trim();
        const awayName = String(m?.teamB?.name || "").trim();
        if (!homeName || !awayName) continue;

        const startDateRaw = String(m?.startDate || "");
        if (!startDateRaw) continue;
        const utcDate = new Date(startDateRaw);
        if (isNaN(utcDate.getTime())) continue;
        if (utcDate.toISOString().slice(0, 10) !== targetDate) continue;

        const rawStatus = String(m?.status || "FIXTURE").toUpperCase();
        const rawPeriod = String(
          m?.period?.type || (typeof m?.period === "string" ? m.period : "") || ""
        ).toUpperCase();
        let shortStatus = "NS";
        let longStatus = "Not Started";
        let elapsed: number | null = null;
        let extraMin: number | null = null;

        if (rawStatus === "PLAYED" || rawStatus === "FINISHED") {
          shortStatus = "FT";
          longStatus = "Match Finished";
          elapsed = 90;
        } else if (rawStatus === "POSTPONED") {
          shortStatus = "PST";
          longStatus = "Match Postponed";
        } else if (
          rawStatus === "LIVE" ||
          rawStatus === "PLAYING" ||
          rawStatus === "IN_PLAY" ||
          rawStatus === "HALF_TIME" ||
          rawStatus === "HT"
        ) {
          if (Date.now() - utcDate.getTime() > 160 * 60 * 1000) {
            shortStatus = "FT";
            longStatus = "Match Finished";
            elapsed = 90;
          } else {
          const explicitMin =
            extractNumericMinute(m?.minute) ??
            extractNumericMinute(m?.clock?.minute) ??
            extractNumericMinute(m?.clock) ??
            extractNumericMinute(m?.period?.minute) ??
            extractNumericMinute(m?.gameTime);
          const periodHint: "1H" | "2H" | "HT" | undefined =
            rawPeriod.includes("HALF_TIME") ||
            rawPeriod === "HT" ||
            rawPeriod.includes("BREAK") ||
            rawPeriod.includes("INTERVAL") ||
            rawStatus === "HALF_TIME" ||
            rawStatus === "HT"
              ? "HT"
              : rawPeriod.includes("SECOND") || rawPeriod === "2H" || rawPeriod.includes("EXTRA")
                ? "2H"
                : rawPeriod.includes("FIRST") || rawPeriod === "1H"
                  ? "1H"
                  : undefined;
          const liveClock = resolveLiveMatchClockFromKickoff(utcDate, periodHint, explicitMin);
          shortStatus = liveClock.shortStatus;
          longStatus = liveClock.longStatus;
          elapsed = liveClock.elapsed;
          const rawExtra = extractNumericMinute(m?.period?.extra);
          if (shortStatus !== "HT" && rawExtra && rawExtra > 0) {
            extraMin = rawExtra;
          }
          }
        } else if (Date.now() - utcDate.getTime() > 160 * 60 * 1000) {
          shortStatus = "FT";
          longStatus = "Match Finished";
          elapsed = 90;
        }

        const homeScore =
          shortStatus !== "NS" && typeof m?.score?.teamA === "number"
            ? m.score.teamA
            : typeof m?.score?.home === "number" && shortStatus !== "NS"
              ? m.score.home
              : null;
        const awayScore =
          shortStatus !== "NS" && typeof m?.score?.teamB === "number"
            ? m.score.teamB
            : typeof m?.score?.away === "number" && shortStatus !== "NS"
              ? m.score.away
              : null;

        const syntheticId = 900000000 + stableHashNumber(`${m.id || `${homeName}-${awayName}-${startDateRaw}`}`, 90000000);
        const fixture: ApiFootballFixture = {
          fixture: {
            id: syntheticId,
            referee: null,
            timezone: "UTC",
            date: utcDate.toISOString(),
            timestamp: Math.floor(utcDate.getTime() / 1000),
            periods: { first: null, second: null },
            venue: {
              id: null,
              name: m?.stadium?.name ? String(m.stadium.name) : null,
              city: null,
            },
            status: {
              long: longStatus,
              short: shortStatus,
              elapsed,
              extra: extraMin,
            },
          },
          league: {
            id: comp.id,
            name: comp.name,
            country: comp.country,
            logo: comp.logo || normalizeImageUrl(group.competition?.image?.url),
            flag: null,
            season: utcDate.getUTCFullYear(),
            round: m?.round?.name ? String(m.round.name) : "Regular Season",
          },
          teams: {
            home: {
              id: 90000000 + stableHashNumber(homeName, 9000000),
              name: homeName,
              logo: normalizeImageUrl(m?.teamA?.image?.url),
              winner:
                shortStatus === "FT" && homeScore !== null && awayScore !== null
                  ? homeScore > awayScore
                  : null,
            },
            away: {
              id: 90000000 + stableHashNumber(awayName, 9000000),
              name: awayName,
              logo: normalizeImageUrl(m?.teamB?.image?.url),
              winner:
                shortStatus === "FT" && homeScore !== null && awayScore !== null
                  ? awayScore > homeScore
                  : null,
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

        recordFixture(fixture);
        const koooraChannels = Array.isArray(m?.tvChannels)
          ? m.tvChannels.map((c: any) => String(c?.name || "").trim()).filter(Boolean).join(" / ")
          : "";
        if (koooraChannels) {
          if (!menaChannelById.has(syntheticId)) menaChannelById.set(syntheticId, koooraChannels);
          const hkCh = normalizeArabicLookupKey(homeName);
          const akCh = normalizeArabicLookupKey(awayName);
          if (hkCh && akCh && !menaChannelByTeams.has(`${hkCh}|${akCh}`)) {
            menaChannelByTeams.set(`${hkCh}|${akCh}`, koooraChannels);
            menaChannelByTeams.set(`${akCh}|${hkCh}`, koooraChannels);
          }
        }
        if (m?.link?.slug && m?.link?.id) {
          const linkObj = { slug: String(m.link.slug), id: String(m.link.id) };
          koooraMatchLinksById.set(syntheticId, linkObj);
          const hk = normalizeArabicLookupKey(homeName);
          const ak = normalizeArabicLookupKey(awayName);
          if (hk && ak) {
            koooraMatchLinksByTeams.set(`${hk}|${ak}`, linkObj);
            koooraMatchLinksByTeams.set(`${ak}|${hk}`, linkObj);
          }
        }
        fixtures.push(fixture);
      }
    }

    // Enrich started/finished Kooora matches whose SSR score is still 0-0 or null from their match detail page
    const candidates = fixtures
      .filter((fx) => {
        const ko = fx.fixture?.date ? new Date(fx.fixture.date).getTime() : 0;
        const st = fx.fixture?.status?.short || "NS";
        const h = fx.goals?.home;
        const a = fx.goals?.away;
        return (
          ko > 0 &&
          Date.now() > ko + 10 * 60 * 1000 &&
          (st === "NS" || ((h === null || h === 0) && (a === null || a === 0))) &&
          koooraMatchLinksById.has(fx.fixture.id)
        );
      })
      .slice(0, 24);

    if (candidates.length > 0) {
      await Promise.allSettled(
        candidates.map(async (fx) => {
          const link = koooraMatchLinksById.get(fx.fixture.id);
          if (!link) return;
          const cachedScore = koooraScoreEnrichCache.get(link.id);
          if (cachedScore && Date.now() < cachedScore.expiresAt) {
            fx.goals.home = cachedScore.homeScore;
            fx.goals.away = cachedScore.awayScore;
            fx.score.fulltime = { home: cachedScore.homeScore, away: cachedScore.awayScore };
            if (cachedScore.status === "FT") {
              fx.fixture.status = { long: "Match Finished", short: "FT", elapsed: 90, extra: null };
            }
            return;
          }
          try {
            const kUrl = `https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D8%A7%D9%84%D9%82%D8%AF%D9%85/%D9%85%D8%A8%D8%A7%D8%B1%D8%A7%D8%A9/${encodeURIComponent(link.slug)}/${link.id}`;
            const r = await fetch(kUrl, {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              },
              signal: AbortSignal.timeout(3500),
            });
            if (!r.ok) return;
            const mHtml = await r.text();
            const nm = mHtml.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
            if (!nm?.[1]) return;
            const mj = JSON.parse(nm[1]);
            const mm = mj?.props?.pageProps?.data?.match;
            if (!mm) return;
            let sA = typeof mm?.score?.teamA === "number" ? mm.score.teamA : typeof mm?.score?.home === "number" ? mm.score.home : null;
            let sB = typeof mm?.score?.teamB === "number" ? mm.score.teamB : typeof mm?.score?.away === "number" ? mm.score.away : null;
            if ((sA === null || sA === 0) && Array.isArray(mm?.scorers?.teamA) && mm.scorers.teamA.length > 0) {
              sA = mm.scorers.teamA.reduce((acc: number, e: any) => acc + (Array.isArray(e?.events) && e.events.length > 0 ? e.events.length : 1), 0);
            }
            if ((sB === null || sB === 0) && Array.isArray(mm?.scorers?.teamB) && mm.scorers.teamB.length > 0) {
              sB = mm.scorers.teamB.reduce((acc: number, e: any) => acc + (Array.isArray(e?.events) && e.events.length > 0 ? e.events.length : 1), 0);
            }
            const mSt = String(mm?.status || "").toUpperCase();
            const isFin = mSt === "PLAYED" || mSt === "FINISHED" || Date.now() - new Date(fx.fixture.date).getTime() > 160 * 60 * 1000;
            if (sA !== null && sB !== null) {
              fx.goals.home = sA;
              fx.goals.away = sB;
              fx.score.fulltime = { home: sA, away: sB };
              if (isFin) {
                fx.fixture.status = { long: "Match Finished", short: "FT", elapsed: 90, extra: null };
              }
              koooraScoreEnrichCache.set(link.id, {
                homeScore: sA,
                awayScore: sB,
                status: isFin ? "FT" : fx.fixture.status.short,
                expiresAt: Date.now() + (isFin ? 120_000 : 25_000),
              });
            }
          } catch {}
        })
      );
    }

    koooraTodayCache = { data: fixtures, timestamp: Date.now(), dateKey: todayStr };
    return fixtures;
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Failed to fetch Kooora today fixtures");
    return koooraTodayCache?.data || [];
  }
}

export async function getMenaAndScheduleFixtures(dateStr: string): Promise<ApiFootballFixture[]> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [yallakora, kooora] = await Promise.all([
    getYallakoraFixturesByDate(dateStr),
    dateStr === todayStr ? getKoooraTodayFixtures(dateStr) : Promise.resolve([]),
  ]);
  // Prioritize Kooora crisp transparent PNG crests for today's matches while Yallakora fills in any extra matches & all other dates
  return [...kooora, ...yallakora];
}

export async function getMenaLiveFixtures(): Promise<ApiFootballFixture[]> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const all = await getMenaAndScheduleFixtures(todayStr);
  return all.filter((f) => {
    const s = f.fixture?.status?.short;
    return s === "1H" || s === "2H" || s === "HT" || s === "LIVE";
  });
}

export async function getMenaFixtureById(id: number): Promise<ApiFootballFixture | null> {
  const cached = menaFixtureById.get(id);
  if (cached) {
    const st = cached.fixture.fixture?.status?.short || "";
    const kickoffMs = cached.fixture.fixture?.date ? new Date(cached.fixture.fixture.date).getTime() : 0;
    const isLikelyLive =
      ["1H", "2H", "HT", "LIVE", "ET", "P"].includes(st) ||
      (kickoffMs > 0 && Date.now() >= kickoffMs && Date.now() - kickoffMs <= 140 * 60 * 1000);
    const ttl = isLikelyLive ? LIVE_ID_INDEX_TTL_MS : ID_INDEX_TTL_MS;
    if (Date.now() - cached.timestamp < ttl) {
      return cached.fixture;
    }
    if (isLikelyLive) {
      const todayStr = new Date().toISOString().slice(0, 10);
      await getMenaAndScheduleFixtures(todayStr).catch(() => []);
      return menaFixtureById.get(id)?.fixture || cached.fixture;
    }
  }

  // Lazy warm-up across yesterday, today, and tomorrow if cache hasn't been populated on this worker
  const now = new Date();
  const dates = [-1, 0, 1].map((offset) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  });

  await Promise.all(dates.map((d) => getMenaAndScheduleFixtures(d).catch(() => [])));
  return menaFixtureById.get(id)?.fixture || null;
}

function mapKoooraRankings(rankings: any[], groupName?: string): MenaStandingEntry[] {
  if (!Array.isArray(rankings)) return [];
  return rankings
    .map((r: any, idx: number) => {
      const teamName = String(r?.team?.name || r?.team?.longName || "").trim();
      if (!teamName) return null;
      const formStr = Array.isArray(r?.form)
        ? r.form
            .map((f: any) => {
              const w = String(f?.wdl || "").toUpperCase();
              if (w === "WIN") return "W";
              if (w === "DRAW") return "D";
              if (w === "LOSE" || w === "LOSS") return "L";
              return "";
            })
            .filter(Boolean)
            .join(",")
        : "";
      return {
        position: Number(r?.position || idx + 1),
        teamId: 90000000 + stableHashNumber(teamName, 9000000),
        teamName,
        teamLogo: normalizeImageUrl(r?.team?.image?.url) || null,
        played: Number(r?.played ?? 0),
        wins: Number(r?.win ?? 0),
        draws: Number(r?.draw ?? 0),
        losses: Number(r?.lose ?? 0),
        goalsFor: Number(r?.goalsFor ?? 0),
        goalsAgainst: Number(r?.goalsAgainst ?? 0),
        goalDifference: Number(r?.goalsDifference ?? 0),
        points: Number(r?.points ?? 0),
        form: formStr || undefined,
        groupName,
      } as MenaStandingEntry;
    })
    .filter((x): x is MenaStandingEntry => Boolean(x));
}

export async function getMenaStandingsByLeague(leagueId: number): Promise<MenaStandingEntry[]> {
  const cached = yallakoraStandingsCache.get(leagueId);
  if (cached && Date.now() - cached.timestamp < STANDINGS_TTL_MS && cached.data.length > 0) {
    return cached.data;
  }

  let result: MenaStandingEntry[] = [];

  // 1. Try Yallakora full standing table when URL is available (e.g. Egypt 20 teams, Botola, Tunisia, UAE)
  const ykUrl = YALLAKORA_STANDINGS_URLS.get(leagueId);
  if (ykUrl) {
    try {
      const res = await fetch(ykUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        let html = await res.text();
        // If tour landing page only embeds a 4-row preview, jump to /{slug}/{seasonId}/group-standing when available
        if (ykUrl.includes("/tour/")) {
          const seasonPrefix = html.match(/href="(\/[a-z0-9-]+\/\d+)\/team\//i)?.[1];
          if (seasonPrefix) {
            const fullRes = await fetch(`https://www.yallakora.com${seasonPrefix}/group-standing`, {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              },
              signal: AbortSignal.timeout(7000),
            }).catch(() => null);
            if (fullRes?.ok) {
              const fullHtml = await fullRes.text();
              if ((fullHtml.match(/class="wRow/gi) || []).length >= 5) {
                html = fullHtml;
              }
            }
          }
        }

        const blocks = html.split(/<div[^>]*class="wRow[^"]*"[^>]*>/i).slice(1);
        const rows: MenaStandingEntry[] = [];
        blocks.forEach((b, idx) => {
          const posStr = b.match(/<div class="item arrng">\s*(\d+)/i)?.[1];
          const teamSection = b.match(/<div class="item team">([\s\S]*?)<\/div>/i)?.[1] || "";
          const teamName = decodeHtmlEntities(
            teamSection.match(/<p>([\s\S]*?)<\/p>/i)?.[1] ||
              teamSection.match(/title="([^"]+)"/i)?.[1] ||
              teamSection.match(/alt="([^"]+)"/i)?.[1] ||
              ""
          );
          if (!teamName) return;
          const teamLogo = extractImgUrl(teamSection) || null;
          const dtls = [...b.matchAll(/<div class="item dtls">\s*([^<]+)/gi)].map((m) =>
            parseInt(m[1].trim(), 10)
          );
          const hasDiffCol = dtls.length >= 8;
          const gf = Number.isFinite(dtls[4]) ? dtls[4] : 0;
          const ga = Number.isFinite(dtls[5]) ? dtls[5] : 0;
          const gd = hasDiffCol ? (Number.isFinite(dtls[6]) ? dtls[6] : gf - ga) : gf - ga;
          const pts = hasDiffCol ? (Number.isFinite(dtls[7]) ? dtls[7] : 0) : (Number.isFinite(dtls[6]) ? dtls[6] : 0);
          rows.push({
            position: posStr ? parseInt(posStr, 10) : idx + 1,
            teamId: 80000000 + stableHashNumber(teamName, 9000000),
            teamName,
            teamLogo,
            played: Number.isFinite(dtls[0]) ? dtls[0] : 0,
            wins: Number.isFinite(dtls[1]) ? dtls[1] : 0,
            draws: Number.isFinite(dtls[2]) ? dtls[2] : 0,
            losses: Number.isFinite(dtls[3]) ? dtls[3] : 0,
            goalsFor: gf,
            goalsAgainst: ga,
            goalDifference: gd,
            points: pts,
          });
        });

        // Deduplicate by position+teamName in case page renders multiple sub-tabs
        const seen = new Set<string>();
        result = rows.filter((r) => {
          const k = `${r.position}:${normalizeArabicLookupKey(r.teamName)}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, leagueId }, "Yallakora standings fetch failed");
    }
  }

  // 2. Also check Kooora competition summaryStandings (covers Algeria / Tunisia / Egypt with WDL form dots!)
  const koooraComp = KOOORA_COMP_IDS.get(leagueId);
  if (koooraComp) {
    try {
      const kUrl = `https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D8%A7%D9%84%D9%82%D8%AF%D9%85/%D9%85%D8%B3%D8%A7%D8%A8%D9%82%D8%A9/${encodeURIComponent(koooraComp.slug)}/${koooraComp.id}`;
      const res = await fetch(kUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const html = await res.text();
        const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
        if (nextMatch?.[1]) {
          const json = JSON.parse(nextMatch[1]);
          const tables = json?.props?.pageProps?.data?.summaryStandings?.tables || [];
          const koooraRows = mapKoooraRankings(tables[0]?.rankings || []);
          if (result.length === 0 && koooraRows.length > 0) {
            result = koooraRows;
          } else if (koooraRows.length > 0) {
            // Merge form & clean PNG logos from Kooora onto Yallakora rows
            for (const kr of koooraRows) {
              const kk = normalizeArabicLookupKey(kr.teamName);
              const match = result.find((r) => {
                const rk = normalizeArabicLookupKey(r.teamName);
                return rk === kk || rk.includes(kk) || kk.includes(rk);
              });
              if (match) {
                if (kr.form) match.form = kr.form;
                if (kr.teamLogo) match.teamLogo = kr.teamLogo;
              }
            }
          }
        }
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, leagueId }, "Kooora competition standings fetch failed");
    }
  }

  if (result.length > 0) {
    yallakoraStandingsCache.set(leagueId, { data: result, timestamp: Date.now() });
  }
  return result;
}

export async function getKoooraMatchStandingsContext(
  matchId?: number,
  homeName?: string,
  awayName?: string
): Promise<MenaStandingEntry[]> {
  if (koooraMatchLinksByTeams.size === 0) {
    await getKoooraTodayFixtures().catch(() => []);
  }

  let link = matchId ? koooraMatchLinksById.get(matchId) : undefined;
  if (!link && homeName && awayName) {
    const hk = normalizeArabicLookupKey(homeName);
    const ak = normalizeArabicLookupKey(awayName);
    link = koooraMatchLinksByTeams.get(`${hk}|${ak}`);
    if (!link) {
      for (const [pairKey, val] of koooraMatchLinksByTeams.entries()) {
        const [kA, kB] = pairKey.split("|");
        if (
          kA && kB &&
          ((hk.includes(kA) || kA.includes(hk)) && (ak.includes(kB) || kB.includes(ak)))
        ) {
          link = val;
          break;
        }
      }
    }
  }

  if (!link) return [];

  const cached = koooraContextStandingsCache.get(link.id);
  if (cached && Date.now() - cached.timestamp < STANDINGS_TTL_MS) {
    return cached.data;
  }

  try {
    const url = `https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D8%A7%D9%84%D9%82%D8%AF%D9%85/%D9%85%D8%A8%D8%A7%D8%B1%D8%A7%D8%A9/${encodeURIComponent(link.slug)}/${link.id}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];

    const html = await res.text();
    const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!nextMatch?.[1]) return [];

    const parsed = JSON.parse(nextMatch[1]);
    const ss = parsed?.props?.pageProps?.data?.summaryStandings;
    const rows = mapKoooraRankings(ss?.table?.rankings || [], ss?.table?.name || undefined);
    if (rows.length > 0) {
      koooraContextStandingsCache.set(link.id, { data: rows, timestamp: Date.now() });
    }
    return rows;
  } catch (err: any) {
    logger.warn({ err: err?.message, matchId }, "Kooora match context standings fetch failed");
    return [];
  }
}

function findTeamPairMatch<T>(
  map: Map<string, T>,
  homeName?: string,
  awayName?: string
): T | undefined {
  if (!homeName || !awayName) return undefined;
  const hk = normalizeArabicLookupKey(homeName);
  const ak = normalizeArabicLookupKey(awayName);
  if (!hk || !ak) return undefined;
  const direct = map.get(`${hk}|${ak}`);
  if (direct) return direct;
  for (const [pairKey, val] of map.entries()) {
    const [kA, kB] = pairKey.split("|");
    if (
      kA && kB &&
      ((hk.includes(kA) || kA.includes(hk)) && (ak.includes(kB) || kB.includes(ak)))
    ) {
      return val;
    }
  }
  return undefined;
}

/**
 * Extracts real goal scorers (Arabic & international names) from Kooora / Yallakora
 * match pages for Arab & domestic leagues where ESPN does not provide goal timelines.
 */
export async function getMenaMatchEvents(
  matchId?: number | string,
  opts?: { home?: string; away?: string; date?: string }
): Promise<any[]> {
  const numId = typeof matchId === "number" ? matchId : parseInt(String(matchId || ""), 10);
  const validId = !Number.isNaN(numId) ? numId : undefined;
  const dateKey = opts?.date ? String(opts.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const cacheKey = `${validId || ""}::${normalizeArabicLookupKey(opts?.home)}::${normalizeArabicLookupKey(opts?.away)}::${dateKey}`;

  const cached = menaEventsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < MENA_EVENTS_TTL_MS) {
    return cached.data;
  }

  // Ensure match links are warmed up for the match date
  if (
    (validId && !koooraMatchLinksById.has(validId) && !yallakoraMatchLinksById.has(validId)) ||
    (koooraMatchLinksByTeams.size === 0 && yallakoraMatchLinksByTeams.size === 0)
  ) {
    const todayStr = new Date().toISOString().slice(0, 10);
    await Promise.all([
      getMenaAndScheduleFixtures(dateKey).catch(() => []),
      dateKey !== todayStr ? getMenaAndScheduleFixtures(todayStr).catch(() => []) : Promise.resolve([]),
    ]);
  }

  const events: any[] = [];

  // 1. Try Kooora match __NEXT_DATA__ scorers
  const kLink =
    (validId ? koooraMatchLinksById.get(validId) : undefined) ||
    findTeamPairMatch(koooraMatchLinksByTeams, opts?.home, opts?.away);

  if (kLink) {
    try {
      const kUrl = `https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D8%A7%D9%84%D9%82%D8%AF%D9%85/%D9%85%D8%A8%D8%A7%D8%B1%D8%A7%D8%A9/${encodeURIComponent(kLink.slug)}/${kLink.id}`;
      const res = await fetch(kUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(6500),
      });
      if (res.ok) {
        const html = await res.text();
        const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
        if (nextMatch?.[1]) {
          const parsed = JSON.parse(nextMatch[1]);
          const m = parsed?.props?.pageProps?.data?.match;
          if (m && validId) {
            const cachedEntry = menaFixtureById.get(validId);
            if (cachedEntry) {
              const fix = cachedEntry.fixture;
              const sA = typeof m?.score?.teamA === "number" ? m.score.teamA : typeof m?.score?.home === "number" ? m.score.home : null;
              const sB = typeof m?.score?.teamB === "number" ? m.score.teamB : typeof m?.score?.away === "number" ? m.score.away : null;
              if (sA !== null && sB !== null) {
                fix.goals.home = sA;
                fix.goals.away = sB;
                fix.score.fulltime = { home: sA, away: sB };
              }
              const st = String(m?.status || "").toUpperCase();
              if (st === "PLAYED" || st === "FINISHED") {
                fix.fixture.status = { long: "Match Finished", short: "FT", elapsed: 90, extra: null };
              }
            }
          }
          if (m?.scorers) {
            const teamAName = String(m?.teamA?.name || opts?.home || "الفريق المضيف").trim();
            const teamBName = String(m?.teamB?.name || opts?.away || "الفريق الضيف").trim();
            const teamALogo = normalizeImageUrl(m?.teamA?.image?.url);
            const teamBLogo = normalizeImageUrl(m?.teamB?.image?.url);
            const teamAId = 90000000 + stableHashNumber(teamAName, 9000000);
            const teamBId = 90000000 + stableHashNumber(teamBName, 9000000);

            const pushSideScorers = (sideList: any[], sideTeam: { id: number; name: string; logo: string }) => {
              if (!Array.isArray(sideList)) return;
              for (const entry of sideList) {
                const playerName = String(entry?.player?.name || "").trim();
                if (!playerName) continue;
                const evList = Array.isArray(entry?.events) && entry.events.length > 0
                  ? entry.events
                  : [{ type: "GOAL", period: { minute: 0, extra: 0 } }];
                for (const ev of evList) {
                  const rawType = String(ev?.type || "GOAL").toUpperCase();
                  const detail = rawType.includes("OWN")
                    ? "Own Goal"
                    : rawType.includes("PEN")
                      ? "Penalty"
                      : "Goal";
                  events.push({
                    time: {
                      elapsed: Number(ev?.period?.minute || 0),
                      extra: ev?.period?.extra ? Number(ev.period.extra) : null,
                    },
                    team: sideTeam,
                    player: { id: null, name: playerName },
                    assist: { id: null, name: null },
                    type: "Goal",
                    detail,
                    comments: null,
                  });
                }
              }
            };

            pushSideScorers(m.scorers.teamA, { id: teamAId, name: teamAName, logo: teamALogo });
            pushSideScorers(m.scorers.teamB, { id: teamBId, name: teamBName, logo: teamBLogo });
          }
        }
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, matchId }, "Kooora match scorers fetch failed");
    }
  }

  // 2. Fallback to Yallakora match page scorers HTML (.teamA.playerScorers & .teamB.playerScorers)
  if (events.length === 0) {
    const yUrl =
      (validId ? yallakoraMatchLinksById.get(validId) : undefined) ||
      findTeamPairMatch(yallakoraMatchLinksByTeams, opts?.home, opts?.away);

    if (yUrl) {
      try {
        const res = await fetch(yUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
          signal: AbortSignal.timeout(6500),
        });
        if (res.ok) {
          const html = await res.text();
          const teamAName = decodeHtmlEntities(
            html.match(/<div class="team teamA[^"]*">[\s\S]*?<p>([\s\S]*?)<\/p>/i)?.[1] ||
              opts?.home ||
              "الفريق المضيف"
          );
          const teamBName = decodeHtmlEntities(
            html.match(/<div class="team teamB[^"]*">[\s\S]*?<p>([\s\S]*?)<\/p>/i)?.[1] ||
              opts?.away ||
              "الفريق الضيف"
          );
          const teamAId = 80000000 + stableHashNumber(teamAName, 9000000);
          const teamBId = 80000000 + stableHashNumber(teamBName, 9000000);

          const extractYKSide = (sideClass: "teamA" | "teamB", teamObj: { id: number; name: string; logo: string }) => {
            const sec = html.match(
              new RegExp(`<div class="team ${sideClass} playerScorers">([\\s\\S]*?)<\\/div>\\s*(?:<div class="resultDiv|<div class="team|<section|<\\/div>\\s*<div class="match)`, "i")
            )?.[1];
            if (!sec) return;
            const goalBlocks = [...sec.matchAll(/<div class="goal[^"]*">([\s\S]*?)<\/div>/gi)];
            for (const gb of goalBlocks) {
              const blockHtml = gb[1];
              const pName = decodeHtmlEntities(
                blockHtml.match(/<span class="playerName">([\s\S]*?)<\/span>/i)?.[1] || ""
              );
              if (!pName) continue;
              const rawTime = decodeHtmlEntities(
                blockHtml.match(/<span class="time">([\s\S]*?)<\/span>/i)?.[1] || ""
              );
              const plusMatch = rawTime.match(/(\d+)\s*\+\s*(\d+)/);
              const elapsed = plusMatch
                ? parseInt(plusMatch[1], 10)
                : parseInt(rawTime.replace(/\D/g, ""), 10) || 0;
              const extra = plusMatch ? parseInt(plusMatch[2], 10) : null;
              const isPen = /ضربة جزاء|ركلة جزاء|pen/i.test(blockHtml);
              const isOwn = /بالخطأ|عكسي|own/i.test(blockHtml);

              events.push({
                time: { elapsed, extra },
                team: teamObj,
                player: { id: null, name: pName },
                assist: { id: null, name: null },
                type: "Goal",
                detail: isOwn ? "Own Goal" : isPen ? "Penalty" : "Goal",
                comments: null,
              });
            }
          };

          extractYKSide("teamA", { id: teamAId, name: teamAName, logo: "" });
          extractYKSide("teamB", { id: teamBId, name: teamBName, logo: "" });
        }
      } catch (err: any) {
        logger.warn({ err: err?.message, matchId }, "Yallakora match scorers fetch failed");
      }
    }
  }

  events.sort(
    (a, b) =>
      (a.time?.elapsed || 0) * 100 +
      (a.time?.extra || 0) -
      ((b.time?.elapsed || 0) * 100 + (b.time?.extra || 0))
  );

  menaEventsCache.set(cacheKey, { data: events, timestamp: Date.now() });
  return events;
}

export async function getMenaMatchChannelHint(
  matchId?: number | null,
  homeTeam?: string,
  awayTeam?: string,
  dateStr?: string
): Promise<string | null> {
  const validId = typeof matchId === "number" && Number.isFinite(matchId) ? matchId : 0;
  const isGenericChannel = (ch?: string | null) =>
    !ch || /^snrt(\s+live)?$/i.test(ch.trim());

  const pickBestChannel = () => {
    const byTeams = findTeamPairMatch(menaChannelByTeams, homeTeam, awayTeam);
    const byId = validId ? menaChannelById.get(validId) : undefined;
    if (byTeams && !isGenericChannel(byTeams)) return byTeams;
    if (byId && !isGenericChannel(byId)) return byId;
    return byTeams || byId || null;
  };

  const initialBest = pickBestChannel();
  if (initialBest && !isGenericChannel(initialBest)) return initialBest;

  // Warm Yallakora (which carries exact domestic TV channel names like قناة تمازيغت 8)
  const targetDate = (dateStr && dateStr.slice(0, 10)) || new Date().toISOString().slice(0, 10);
  try {
    await Promise.race([
      Promise.allSettled([getYallakoraFixturesByDate(targetDate), getKoooraTodayFixtures(targetDate)]),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    // Non-fatal
  }

  return pickBestChannel();
}
