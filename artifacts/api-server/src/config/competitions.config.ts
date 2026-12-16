export interface SupportedCompetition {
  id: number;
  name: string;
  arabicName: string;
  slug: string;
  country: string;
  type: "league" | "cup" | "international";
  active: boolean;
}

/**
 * Centralized configuration for all supported competitions in MatchZone.
 * Add, remove, or toggle leagues easily here anytime.
 */
export const SUPPORTED_COMPETITIONS: SupportedCompetition[] = [
  // Big 5 European Leagues
  {
    id: 39,
    name: "Premier League",
    arabicName: "الدوري الإنجليزي الممتاز",
    slug: "premier-league",
    country: "England",
    type: "league",
    active: true,
  },
  {
    id: 140,
    name: "La Liga",
    arabicName: "الدوري الإسباني",
    slug: "la-liga",
    country: "Spain",
    type: "league",
    active: true,
  },
  {
    id: 135,
    name: "Serie A",
    arabicName: "الدوري الإيطالي",
    slug: "serie-a",
    country: "Italy",
    type: "league",
    active: true,
  },
  {
    id: 78,
    name: "Bundesliga",
    arabicName: "الدوري الألماني",
    slug: "bundesliga",
    country: "Germany",
    type: "league",
    active: true,
  },
  {
    id: 61,
    name: "Ligue 1",
    arabicName: "الدوري الفرنسي",
    slug: "ligue-1",
    country: "France",
    type: "league",
    active: true,
  },

  // Big 5 European Domestic Cups (كؤوس الدوريات الأوروبية الكبرى)
  {
    id: 143,
    name: "Copa del Rey",
    arabicName: "كأس ملك إسبانيا",
    slug: "copa-del-rey",
    country: "Spain",
    type: "cup",
    active: true,
  },
  {
    id: 45,
    name: "FA Cup",
    arabicName: "كأس الاتحاد الإنجليزي",
    slug: "fa-cup",
    country: "England",
    type: "cup",
    active: true,
  },
  {
    id: 48,
    name: "Carabao Cup",
    arabicName: "كأس الرابطة الإنجليزية",
    slug: "carabao-cup",
    country: "England",
    type: "cup",
    active: true,
  },
  {
    id: 137,
    name: "Coppa Italia",
    arabicName: "كأس إيطاليا",
    slug: "coppa-italia",
    country: "Italy",
    type: "cup",
    active: true,
  },
  {
    id: 81,
    name: "DFB-Pokal",
    arabicName: "كأس ألمانيا",
    slug: "dfb-pokal",
    country: "Germany",
    type: "cup",
    active: true,
  },
  {
    id: 66,
    name: "Coupe de France",
    arabicName: "كأس فرنسا",
    slug: "coupe-de-france",
    country: "France",
    type: "cup",
    active: true,
  },

  // Continental Club Tournaments
  {
    id: 2,
    name: "UEFA Champions League",
    arabicName: "دوري أبطال أوروبا",
    slug: "champions-league",
    country: "Europe",
    type: "cup",
    active: true,
  },
  {
    id: 3,
    name: "UEFA Europa League",
    arabicName: "الدوري الأوروبي",
    slug: "europa-league",
    country: "Europe",
    type: "cup",
    active: true,
  },
  {
    id: 12,
    name: "CAF Champions League",
    arabicName: "دوري أبطال إفريقيا",
    slug: "caf-champions-league",
    country: "Africa",
    type: "cup",
    active: true,
  },
  {
    id: 20,
    name: "CAF Confederation Cup",
    arabicName: "كأس الكونفيدرالية الإفريقية",
    slug: "caf-confederation-cup",
    country: "Africa",
    type: "cup",
    active: true,
  },
  {
    id: 17,
    name: "AFC Champions League Elite",
    arabicName: "دوري أبطال آسيا للنخبة",
    slug: "afc-champions-league-elite",
    country: "Asia",
    type: "cup",
    active: true,
  },
  {
    id: 18,
    name: "AFC Champions League Two",
    arabicName: "دوري أبطال آسيا 2",
    slug: "afc-champions-league-two",
    country: "Asia",
    type: "cup",
    active: true,
  },

  // Major International / National Teams Tournaments
  {
    id: 1,
    name: "FIFA World Cup",
    arabicName: "كأس العالم",
    slug: "world-cup",
    country: "World",
    type: "international",
    active: true,
  },
  {
    id: 4,
    name: "UEFA Euro",
    arabicName: "كأس أمم أوروبا",
    slug: "uefa-euro",
    country: "Europe",
    type: "international",
    active: true,
  },
  {
    id: 6,
    name: "Africa Cup of Nations",
    arabicName: "كأس أمم أفريقيا",
    slug: "africa-cup-of-nations",
    country: "Africa",
    type: "international",
    active: true,
  },

  // Major Arab Leagues & Tournaments
  {
    id: 200,
    name: "Botola Pro",
    arabicName: "الدوري المغربي الاحترافي (البطولة إنوي)",
    slug: "botola-pro",
    country: "المغرب",
    type: "league",
    active: true,
  },
  {
    id: 307,
    name: "Saudi Pro League",
    arabicName: "دوري روشن السعودي",
    slug: "saudi-pro-league",
    country: "السعودية",
    type: "league",
    active: true,
  },
  {
    id: 233,
    name: "Egyptian Premier League",
    arabicName: "الدوري المصري الممتاز",
    slug: "egyptian-premier-league",
    country: "مصر",
    type: "league",
    active: true,
  },
  {
    id: 305,
    name: "Qatar Stars League",
    arabicName: "دوري نجوم قطر",
    slug: "qatar-stars-league",
    country: "قطر",
    type: "league",
    active: true,
  },
  {
    id: 301,
    name: "UAE Pro League",
    arabicName: "دوري أدنوك للمحترفين",
    slug: "uae-pro-league",
    country: "الإمارات",
    type: "league",
    active: true,
  },
  {
    id: 202,
    name: "Tunisian Ligue 1",
    arabicName: "الرابطة التونسية المحترفة الأولى",
    slug: "tunisian-ligue-1",
    country: "تونس",
    type: "league",
    active: true,
  },
  {
    id: 186,
    name: "Algerian Ligue 1",
    arabicName: "الرابطة الجزائرية المحترفة الأولى",
    slug: "algerian-ligue-1",
    country: "الجزائر",
    type: "league",
    active: true,
  },
  {
    id: 201,
    name: "Moroccan Throne Cup",
    arabicName: "كأس العرش المغربي",
    slug: "throne-cup",
    country: "المغرب",
    type: "cup",
    active: true,
  },
  {
    id: 308,
    name: "King Cup",
    arabicName: "كأس خادم الحرمين الشريفين",
    slug: "kings-cup",
    country: "السعودية",
    type: "cup",
    active: true,
  },
];

export const ACTIVE_COMPETITION_IDS = new Set(
  SUPPORTED_COMPETITIONS.filter((c) => c.active).map((c) => c.id)
);
