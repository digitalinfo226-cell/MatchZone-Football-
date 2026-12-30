import type { Match } from './mock-data';
import type {
  ApiMatchEvent,
  ApiMatchLineup,
  ApiMatchStatistic,
  CompetitionClubChip,
  CompetitionLeaderItem,
  CompetitionMatchItem,
  CompetitionProfileData,
  LiveNewsArticle,
  StandingEntry,
  TeamProfileData,
  TeamPlayerProfile,
  TeamScheduleMatchItem,
  TeamNewsItem,
} from './api';
import type { TeamFormResult, H2HResult, FormMatchItem } from './match-details-helpers';
import { getArabicCompetitionName, getArabicTeamName } from './arabic-helpers';
import { formatCompetitionInfo, resolveTeamLogo } from './competitions-map';

const ESPN_STANDINGS_CACHE = new Map<string, { data: StandingEntry[]; expiresAt: number }>();
const ESPN_FORM_CACHE = new Map<string, { data: TeamFormResult; expiresAt: number }>();
const ESPN_H2H_CACHE = new Map<string, { data: H2HResult; expiresAt: number }>();
const ESPN_TEAM_ID_CACHE = new Map<string, { id: string; expiresAt: number }>();
const ESPN_CUP_MATCHES_CACHE = new Map<string, { data: Match[]; expiresAt: number }>();

const CACHE_10M = 10 * 60 * 1000;
const CACHE_20M = 20 * 60 * 1000;

const ESPN_SLUG_BY_ID: Record<string, string> = {
  // Big 5 Leagues & 2nd Tiers
  '39': 'eng.1',
  '2021': 'eng.1',
  '40': 'eng.2',
  '140': 'esp.1',
  '2014': 'esp.1',
  '141': 'esp.2',
  '1006093784': 'esp.2',
  '135': 'ita.1',
  '2019': 'ita.1',
  '78': 'ger.1',
  '2002': 'ger.1',
  '61': 'fra.1',
  '2015': 'fra.1',
  // Big 5 Domestic Cups & Super Cups
  '143': 'esp.copa_del_rey',
  '45': 'eng.fa',
  '48': 'eng.league_cup',
  '137': 'ita.coppa_italia',
  '81': 'ger.dfb_pokal',
  '66': 'fra.coupe_de_france',
  '556': 'esp.super_cup',
  '547': 'ita.super_cup',
  '529': 'ger.super_cup',
  '526': 'fra.super_cup',
  '528': 'eng.charity',
  // European Club Competitions
  '2': 'uefa.champions',
  '2001': 'uefa.champions',
  '3': 'uefa.europa',
  '2146': 'uefa.europa',
  '848': 'uefa.europa.conf',
  // FIFA Global Club Cups
  '1168': 'fifa.intercontinental_cup',
  '15': 'fifa.cwc',
  // Continental & International
  '1': 'fifa.world',
  '2000': 'fifa.world',
  '4': 'uefa.euro',
  '2018': 'uefa.euro',
  '6': 'caf.nations',
  '7': 'uefa.nations',
  '9': 'conmebol.america',
  '12': 'caf.champions',
  '20': 'caf.confed',
  '17': 'afc.champions',
  '18': 'afc.champions',
  '24': 'afc.asian.cup',
  '16': 'concacaf.champions',
  '22': 'concacaf.gold',
  '400': 'concacaf.nations.league',
  '28': 'fifa.arab',
  '480': 'fifa.olympics',
  // Arab & Other Leagues
  '307': 'ksa.1',
  '200': 'mar.1',
  '233': 'egy.1',
  '202': 'tun.1',
  '186': 'alg.1',
  '305': 'qat.1',
  '301': 'uae.1',
  '94': 'por.1',
  '88': 'ned.1',
  '203': 'tur.1',
  '144': 'bel.1',
  '179': 'sco.1',
  '197': 'gre.1',
  '207': 'sui.1',
  '218': 'aut.1',
  '119': 'den.1',
  '103': 'nor.1',
  '113': 'swe.1',
  '98': 'jpn.1',
  '292': 'kor.1',
  '188': 'aus.1',
  '71': 'bra.1',
  '128': 'arg.1',
  '253': 'usa.1',
  '262': 'mex.1',
  '13': 'conmebol.libertadores',
  '11': 'conmebol.sudamericana',
  '29': 'fifa.worldq.caf',
  '30': 'fifa.worldq.afc',
  '32': 'fifa.worldq.uefa',
  '34': 'fifa.worldq.conmebol',
  '10': 'fifa.friendly',
};

export function resolveClientEspnSlug(
  competitionId: string | number,
  competitionName?: string
): string | null {
  const idStr = String(competitionId || '').trim().toLowerCase();
  if (ESPN_SLUG_BY_ID[idStr]) return ESPN_SLUG_BY_ID[idStr];
  if (
    idStr.includes('.1') ||
    idStr.includes('.2') ||
    idStr.startsWith('uefa.') ||
    idStr.startsWith('fifa.') ||
    idStr.startsWith('caf.') ||
    idStr.startsWith('afc.') ||
    idStr.startsWith('conmebol.') ||
    idStr.startsWith('concacaf.')
  ) {
    return idStr;
  }

  const q = `${idStr} ${competitionName || ''}`.toLowerCase();
  if (q.includes('intercontinental') || q.includes('كأس القارات') || q.includes('كاس القارات')) return 'fifa.intercontinental_cup';
  if (q.includes('club world cup') || q.includes('كأس العالم للأندية') || q.includes('كاس العالم للاندية')) return 'fifa.cwc';
  if (q.includes('copa del rey') || q.includes('copa de rey') || q.includes('كأس ملك إسبانيا')) return 'esp.copa_del_rey';
  if (q.includes('fa cup') || q.includes('كأس الاتحاد الإنجليزي')) return 'eng.fa';
  if (q.includes('carabao') || q.includes('efl cup') || q.includes('كأس الرابطة')) return 'eng.league_cup';
  if (q.includes('coppa italia') || q.includes('كأس إيطاليا')) return 'ita.coppa_italia';
  if (q.includes('dfb-pokal') || q.includes('dfb pokal') || q.includes('كأس ألمانيا')) return 'ger.dfb_pokal';
  if (q.includes('coupe de france') || q.includes('كأس فرنسا')) return 'fra.coupe_de_france';
  if (q.includes('egypt') || q.includes('المصري')) return 'egy.1';
  if (q.includes('tunis') || q.includes('التونسي')) return 'tun.1';
  if (q.includes('algeri') || q.includes('الجزائري')) return 'alg.1';
  if (q.includes('botola') || q.includes('المغربي')) return 'mar.1';
  if (q.includes('saudi') || q.includes('روشن') || q.includes('السعودي')) return 'ksa.1';
  if (q.includes('primeira') || q.includes('liga portugal') || q.includes('البرتغالي')) return 'por.1';
  if (q.includes('eredivisie') || q.includes('الهولندي')) return 'ned.1';
  if (q.includes('super lig') || q.includes('süper lig') || q.includes('التركي')) return 'tur.1';
  if (q.includes('jupiler') || q.includes('belgian') || q.includes('البلجيكي')) return 'bel.1';
  if (q.includes('scottish') || q.includes('الاسكتلندي')) return 'sco.1';
  if (q.includes('greek') || q.includes('اليوناني')) return 'gre.1';
  if (q.includes('premier') || q.includes('الإنجليزي') || q.includes('الانجليزي')) return 'eng.1';
  if (q.includes('la liga 2') || q.includes('الدرجة الثانية')) return 'esp.2';
  if (q.includes('la liga') || q.includes('laliga') || q.includes('الإسباني') || q.includes('الاسباني')) return 'esp.1';
  if (q.includes('serie a') || q.includes('الإيطالي') || q.includes('الايطالي')) return 'ita.1';
  if (q.includes('bundesliga') || q.includes('الألماني') || q.includes('الالماني')) return 'ger.1';
  if (q.includes('ligue 1') || q.includes('الفرنسي')) return 'fra.1';
  if (q.includes('caf champions') || q.includes('أبطال إفريقيا') || q.includes('أبطال أفريقيا')) return 'caf.champions';
  if (q.includes('afc champions') || q.includes('أبطال آسيا')) return 'afc.champions';
  if (q.includes('champions') || q.includes('أبطال أوروبا')) return 'uefa.champions';
  if (q.includes('conference') || q.includes('المؤتمر')) return 'uefa.europa.conf';
  if (q.includes('europa') || q.includes('الدوري الأوروبي')) return 'uefa.europa';
  if (q.includes('nations league') || q.includes('الأمم الأوروبية')) return 'uefa.nations';
  if (q.includes('saudi') || q.includes('روشن') || q.includes('السعودي')) return 'ksa.1';
  if (q.includes('libertadores') || q.includes('ليبرتادوريس')) return 'conmebol.libertadores';
  if (q.includes('sudamericana') || q.includes('سودأمريكانا')) return 'conmebol.sudamericana';
  if (q.includes('liga mx') || q.includes('المكسيكي')) return 'mex.1';
  if (q.includes('concacaf champions') || q.includes('أبطال الكونكاكاف')) return 'concacaf.champions';
  if (q.includes('gold cup') || q.includes('الكونكاكاف الذهبية')) return 'concacaf.gold';
  if (q.includes('concacaf nations') || q.includes('أمم الكونكاكاف')) return 'concacaf.nations.league';
  if (q.includes('swiss') || q.includes('السويسري')) return 'sui.1';
  if (q.includes('austrian bundesliga') || q.includes('النمساوي')) return 'aut.1';
  if (q.includes('superliga') || q.includes('danish') || q.includes('الدنماركي')) return 'den.1';
  if (q.includes('eliteserien') || q.includes('norwegian') || q.includes('النرويجي')) return 'nor.1';
  if (q.includes('allsvenskan') || q.includes('swedish') || q.includes('السويدي')) return 'swe.1';
  if (q.includes('j1 league') || q.includes('الياباني')) return 'jpn.1';
  if (q.includes('k league') || q.includes('الكوري')) return 'kor.1';
  if (q.includes('a-league') || q.includes('الأسترالي')) return 'aus.1';
  if (q.includes('arab cup') || q.includes('كأس العرب')) return 'fifa.arab';
  if (q.includes('olympic') || q.includes('الأولمبياد')) return 'fifa.olympics';
  if (q.includes('mls') || q.includes('major league soccer') || q.includes('الأمريكي')) return 'usa.1';
  if (q.includes('efl championship') || q.includes('التشامبيونشيب') || q.includes('دوري البطولة الإنجليزية')) return 'eng.2';
  if (q.includes('world cup') || q.includes('كأس العالم')) return 'fifa.world';
  if (q.includes('afcon') || q.includes('أمم إفريقيا') || q.includes('أمم أفريقيا')) return 'caf.nations';
  if (q.includes('euro') || q.includes('أمم أوروبا')) return 'uefa.euro';
  return null;
}

/**
 * Direct browser fetch to ESPN standings API (supports Access-Control-Allow-Origin: *).
 * Guarantees real live standings even when cloud hosting IPs (e.g. Railway) are rate-limited by ESPN.
 */
export async function fetchStandingsDirectFromEspn(
  competitionId: string | number,
  competitionName?: string
): Promise<StandingEntry[]> {
  const slug = resolveClientEspnSlug(competitionId, competitionName);
  if (!slug) return [];

  const cached = ESPN_STANDINGS_CACHE.get(slug);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`);
    if (!res.ok) return [];
    const data = (await res.json()) as any;

    const groups =
      Array.isArray(data.children) && data.children.length > 0
        ? data.children
        : [{ name: data.name || '', standings: data.standings }];

    const hasMultipleGroups = groups.length > 1;
    const entries: StandingEntry[] = [];

    for (const group of groups) {
      const rawEntries = group?.standings?.entries || [];
      const groupName = hasMultipleGroups ? group.name || undefined : undefined;

      rawEntries.forEach((entry: any, idx: number) => {
        const team = entry.team;
        const stats: Record<string, number> = {};
        (entry.stats || []).forEach((s: any) => {
          const val = Number(s.value);
          if (!Number.isNaN(val)) {
            if (s.name) stats[s.name] = val;
            if (s.abbreviation) stats[s.abbreviation] = val;
          }
        });

        entries.push({
          position: Number(stats['rank'] ?? idx + 1),
          teamId: parseInt(team?.id || '0', 10) || idx + 1,
          teamName: getArabicTeamName(team?.displayName || team?.name || 'فريق'),
          teamLogo: team?.logos?.[0]?.href || team?.logo || '',
          played: stats['gamesPlayed'] ?? stats['GP'] ?? 0,
          wins: stats['wins'] ?? stats['W'] ?? 0,
          draws: stats['ties'] ?? stats['D'] ?? 0,
          losses: stats['losses'] ?? stats['L'] ?? 0,
          goalsFor: stats['pointsFor'] ?? stats['GF'] ?? 0,
          goalsAgainst: stats['pointsAgainst'] ?? stats['GA'] ?? 0,
          goalDifference: stats['pointDifferential'] ?? stats['GD'] ?? 0,
          points: stats['points'] ?? stats['PTS'] ?? 0,
          groupName,
        });
      });
    }

    if (entries.length > 0) {
      ESPN_STANDINGS_CACHE.set(slug, { data: entries, expiresAt: Date.now() + CACHE_10M });
    }
    return entries;
  } catch {
    return [];
  }
}

// ============================================================
// DIRECT BROWSER ESPN RECENT FORM (LAST 5 REAL MATCHES) & H2H
// ============================================================

const ARABIC_TO_EN_CLUB_HINTS: Record<string, string> = {
  'ريال مدريد': 'Real Madrid',
  'برشلونة': 'Barcelona',
  'أتلتيكو مدريد': 'Atletico Madrid',
  'أتلتيك بلباو': 'Athletic Club',
  'إشبيلية': 'Sevilla',
  'ريال بيتيس': 'Real Betis',
  'ريال سوسيداد': 'Real Sociedad',
  'فياريال': 'Villarreal',
  'فالنسيا': 'Valencia',
  'جيرونا': 'Girona',
  'آرسنال': 'Arsenal',
  'أرسنال': 'Arsenal',
  'مانشستر سيتي': 'Manchester City',
  'ليفربول': 'Liverpool',
  'تشيلسي': 'Chelsea',
  'مانشستر يونايتد': 'Manchester United',
  'توتنهام': 'Tottenham Hotspur',
  'نيوكاسل': 'Newcastle United',
  'أستون فيلا': 'Aston Villa',
  'برايتون': 'Brighton',
  'بايرن ميونخ': 'Bayern Munich',
  'بوروسيا دورتموند': 'Borussia Dortmund',
  'باير ليفركوزن': 'Bayer Leverkusen',
  'لايبزيغ': 'RB Leipzig',
  'باريس سان جيرمان': 'Paris Saint-Germain',
  'مارسيليا': 'Marseille',
  'موناكو': 'Monaco',
  'ليون': 'Lyon',
  'ليل': 'Lille',
  'يوفنتوس': 'Juventus',
  'إنتر ميلان': 'Inter Milan',
  'ميلان': 'AC Milan',
  'نابولي': 'Napoli',
  'روما': 'AS Roma',
  'لاتسيو': 'Lazio',
  'أتالانتا': 'Atalanta',
  'فيورنتينا': 'Fiorentina',
  'الهلال': 'Al Hilal',
  'النصر': 'Al Nassr',
  'الاتحاد': 'Al Ittihad',
  'الأهلي السعودي': 'Al Ahli',
  'الأهلي المصري': 'Al Ahly',
  'الزمالك': 'Zamalek',
  'الوداد الرياضي': 'Wydad Casablanca',
  'الرجاء الرياضي': 'Raja Casablanca',
  'الجيش الملكي': 'AS FAR',
  'نهضة بركان': 'RS Berkane',
  'الترجي التونسي': 'Esperance Tunis',
  'النادي الإفريقي': 'Club Africain',
  'النجم الساحلي': 'Etoile du Sahel',
  'الصفاقسي': 'CS Sfaxien',
  'مولودية الجزائر': 'MC Alger',
  'شباب بلوزداد': 'CR Belouizdad',
  'اتحاد العاصمة': 'USM Alger',
  'شبيبة القبائل': 'JS Kabylie',
  'بيراميدز': 'Pyramids',
  'المصري': 'Al Masry',
  'الإسماعيلي': 'Ismaily',
  'الاتحاد السكندري': 'Al Ittihad',
  'السد': 'Al Sadd',
  'الدحيل': 'Al Duhail',
  'الريان': 'Al Rayyan',
  'العين': 'Al Ain',
  'شباب الأهلي': 'Shabab Al Ahli',
  'الوصل': 'Al Wasl',
  'الجزيرة': 'Al Jazira',
  'بورتو': 'FC Porto',
  'بنفيكا': 'Benfica',
  'سبورتينغ لشبونة': 'Sporting CP',
  'أياكس': 'Ajax',
  'آيندهوفن': 'PSV',
  'فينورد': 'Feyenoord',
  'غلطة سراي': 'Galatasaray',
  'فنربخشة': 'Fenerbahce',
  'بشكتاش': 'Besiktas',
  'طرابزون سبور': 'Trabzonspor',
  'سلتيك': 'Celtic',
  'رينجرز': 'Rangers',
  'كلوب بروج': 'Club Brugge',
  'أندرلخت': 'Anderlecht',
  'إنتر ميامي': 'Inter Miami',
  'بوكا جونيورز': 'Boca Juniors',
  'ريفر بليت': 'River Plate',
  'فلامنغو': 'Flamengo',
  'بالميراس': 'Palmeiras',
  'فلومينينسي': 'Fluminense',
  'بوتافوغو': 'Botafogo',
  // National Teams
  'المغرب': 'Morocco',
  'المنتخب المغربي': 'Morocco',
  'مصر': 'Egypt',
  'المنتخب المصري': 'Egypt',
  'الجزائر': 'Algeria',
  'المنتخب الجزائري': 'Algeria',
  'تونس': 'Tunisia',
  'المنتخب التونسي': 'Tunisia',
  'السعودية': 'Saudi Arabia',
  'المنتخب السعودي': 'Saudi Arabia',
  'الأردن': 'Jordan',
  'العراق': 'Iraq',
  'قطر': 'Qatar',
  'الإمارات': 'United Arab Emirates',
  'البرازيل': 'Brazil',
  'الأرجنتين': 'Argentina',
  'فرنسا': 'France',
  'إسبانيا': 'Spain',
  'اسبانيا': 'Spain',
  'ألمانيا': 'Germany',
  'المانيا': 'Germany',
  'إنجلترا': 'England',
  'انجلترا': 'England',
  'البرتغال': 'Portugal',
  'إيطاليا': 'Italy',
  'ايطاليا': 'Italy',
  'هولندا': 'Netherlands',
  'بلجيكا': 'Belgium',
  'كرواتيا': 'Croatia',
  'السنغال': 'Senegal',
  'نيجيريا': 'Nigeria',
  'ساحل العاج': 'Ivory Coast',
  'كوت ديفوار': 'Ivory Coast',
  'اليابان': 'Japan',
  'كوريا الجنوبية': 'South Korea',
  'الولايات المتحدة': 'United States',
  'المكسيك': 'Mexico',
  'كولومبيا': 'Colombia',
  'أوروغواي': 'Uruguay',
  'أوروجواي': 'Uruguay',
  // Extra Arab Club Aliases
  'الوداد': 'Wydad Casablanca',
  'الرجاء': 'Raja Casablanca',
  'الأهلي': 'Al Ahly',
  'الترجي': 'Esperance Tunis',
  'أهلي جدة': 'Al Ahli',
};

function toSearchableClubName(raw: string): string {
  const t = (raw || '').trim();
  if (ARABIC_TO_EN_CLUB_HINTS[t]) return ARABIC_TO_EN_CLUB_HINTS[t];
  for (const [ar, en] of Object.entries(ARABIC_TO_EN_CLUB_HINTS)) {
    if (t.includes(ar)) return en;
  }
  return t;
}

function normClub(s?: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|as|rc|cd|ud|sd|ca|fk|sk|afc|ssc|ogc|osc)\b/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isWomensOrYouth(item: any): boolean {
  const name = (item?.displayName || '').toLowerCase();
  const league = (item?.league || '').toLowerCase();
  return (
    league.includes('.w.') ||
    league.includes('women') ||
    league.includes('u20') ||
    league.includes('u19') ||
    league.includes('u21') ||
    name.includes('women') ||
    name.includes('féminin') ||
    name.includes('femenino') ||
    name.includes('ladies') ||
    name.includes('castilla') ||
    /\bu-?1[5-9]\b/i.test(name) ||
    /\bu-?2[0-3]\b/i.test(name) ||
    /\s(ii|iii|b)$/i.test(name)
  );
}

function formatDateDMY(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

async function resolveClientEspnTeamId(teamName: string): Promise<string | null> {
  const searchName = toSearchableClubName(teamName);
  const key = normClub(searchName || teamName);
  if (!key) return null;

  const cached = ESPN_TEAM_ID_CACHE.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.id;

  try {
    const res = await fetch(
      `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(searchName)}&limit=8&type=team`
    );
    if (res.ok) {
      const data = (await res.json()) as any;
      const items = (data.items || []).filter(
        (it: any) => it.type === 'team' && it.sport === 'soccer' && !isWomensOrYouth(it)
      );
      const exact =
        items.find((it: any) => normClub(it.displayName) === key) ||
        items.find((it: any) => {
          const n = normClub(it.displayName);
          return n.includes(key) || key.includes(n);
        }) ||
        items[0];
      if (exact?.id) {
        const id = String(exact.id);
        ESPN_TEAM_ID_CACHE.set(key, { id, expiresAt: Date.now() + CACHE_20M });
        return id;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

async function fetchClientTeamSchedule(teamId: string, includePrevSeasons = 1): Promise<any[]> {
  const year = new Date().getFullYear();
  const urls = [`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule`];
  for (let i = 1; i <= includePrevSeasons; i++) {
    urls.push(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule?season=${year - i}`
    );
  }

  const results = await Promise.allSettled(
    urls.map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)))
  );

  const nowMs = Date.now();
  const map = new Map<string, any>();
  for (const r of results) {
    if (r.status !== 'fulfilled' || !r.value) continue;
    for (const ev of (r.value as any).events || []) {
      const done = ev?.competitions?.[0]?.status?.type?.completed === true;
      const ts = new Date(ev.date).getTime();
      if (done && !Number.isNaN(ts) && ts <= nowMs && !map.has(String(ev.id))) {
        map.set(String(ev.id), ev);
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

async function fetchSingleTeamFormDirect(teamName: string): Promise<{ teamId: string | null; form: TeamFormResult | null }> {
  const key = normClub(teamName);
  const cached = ESPN_FORM_CACHE.get(key);
  const teamId = await resolveClientEspnTeamId(teamName);
  if (cached && Date.now() < cached.expiresAt) {
    return { teamId, form: cached.data };
  }
  if (!teamId) return { teamId: null, form: null };

  try {
    const events = await fetchClientTeamSchedule(teamId, 1);
    if (events.length === 0) return { teamId, form: null };

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsScored = 0;
    let goalsConceded = 0;

    const matches: FormMatchItem[] = events.slice(0, 5).map((ev) => {
      const comp = ev.competitions?.[0];
      const me =
        comp?.competitors?.find((c: any) => String(c.id) === teamId) || comp?.competitors?.[0];
      const opp =
        comp?.competitors?.find((c: any) => String(c.id) !== teamId) || comp?.competitors?.[1];

      const myScore = parseInt(me?.score?.displayValue ?? me?.score?.value ?? '0', 10) || 0;
      const oppScore = parseInt(opp?.score?.displayValue ?? opp?.score?.value ?? '0', 10) || 0;
      goalsScored += myScore;
      goalsConceded += oppScore;

      let result: 'W' | 'D' | 'L' = 'D';
      if (myScore > oppScore) {
        result = 'W';
        wins++;
      } else if (myScore < oppScore) {
        result = 'L';
        losses++;
      } else {
        draws++;
      }

      const rawOpp = opp?.team?.displayName || 'المنافس';
      const oppName = rawOpp.toLowerCase().includes('paris fc') ? 'Paris FC' : getArabicTeamName(rawOpp);
      const oppLogo = opp?.team?.logos?.[0]?.href || opp?.team?.logo || '';
      const rawComp = ev.league?.name || comp?.league?.name || 'المسابقات الرسمية';

      return {
        date: formatDateDMY(ev.date),
        opponent: oppName,
        opponentLogo: oppLogo,
        result,
        score: `${myScore} - ${oppScore}`,
        competition: getArabicCompetitionName(rawComp),
        isHome: me?.homeAway === 'home',
      };
    });

    const form: TeamFormResult = {
      teamName: getArabicTeamName(teamName),
      matches,
      formBadges: matches.map((m) => m.result),
      stats: { wins, draws, losses, goalsScored, goalsConceded },
    };

    ESPN_FORM_CACHE.set(key, { data: form, expiresAt: Date.now() + CACHE_20M });
    return { teamId, form };
  } catch {
    return { teamId, form: null };
  }
}

export async function fetchMatchFormAndH2HDirectFromEspn(
  homeName: string,
  awayName: string,
  competitionName = 'المسابقات الرسمية'
): Promise<{
  homeForm: TeamFormResult | null;
  awayForm: TeamFormResult | null;
  h2h: H2HResult | null;
}> {
  const [homeRes, awayRes] = await Promise.all([
    fetchSingleTeamFormDirect(homeName),
    fetchSingleTeamFormDirect(awayName),
  ]);

  let h2h: H2HResult = {
    summary: { homeWins: 0, draws: 0, awayWins: 0, total: 0, homeWinPct: 0, drawPct: 0, awayWinPct: 0 },
    matches: [],
  };

  const h2hKey = `${normClub(homeName)}_vs_${normClub(awayName)}`;
  const cachedH2H = ESPN_H2H_CACHE.get(h2hKey);
  if (cachedH2H && Date.now() < cachedH2H.expiresAt) {
    h2h = cachedH2H.data;
  } else if (homeRes.teamId) {
    try {
      const allHomeEvents = await fetchClientTeamSchedule(homeRes.teamId, 2);
      const awayNorm = normClub(toSearchableClubName(awayName));
      const h2hEvents = allHomeEvents.filter((ev) => {
        const opp = ev.competitions?.[0]?.competitors?.find(
          (c: any) => String(c.id) !== homeRes.teamId
        );
        if (!opp) return false;
        if (awayRes.teamId && String(opp.id) === awayRes.teamId) return true;
        const oppNorm = normClub(opp?.team?.displayName || '');
        return Boolean(awayNorm && oppNorm && (oppNorm === awayNorm || (awayNorm.length >= 5 && oppNorm.includes(awayNorm))));
      });

      if (h2hEvents.length > 0) {
        let homeWins = 0;
        let draws = 0;
        let awayWins = 0;
        const matches = h2hEvents.slice(0, 5).map((ev) => {
          const comp = ev.competitions[0];
          const mHome = comp.competitors.find((c: any) => c.homeAway === 'home') || comp.competitors[0];
          const mAway = comp.competitors.find((c: any) => c.homeAway === 'away') || comp.competitors[1];
          const hS = parseInt(mHome?.score?.displayValue ?? mHome?.score?.value ?? '0', 10) || 0;
          const aS = parseInt(mAway?.score?.displayValue ?? mAway?.score?.value ?? '0', 10) || 0;

          let winner: 'home' | 'away' | 'draw' = 'draw';
          const currentHomeWasVenueHome = String(mHome?.id) === homeRes.teamId;
          if (hS > aS) {
            winner = 'home';
            if (currentHomeWasVenueHome) homeWins++;
            else awayWins++;
          } else if (aS > hS) {
            winner = 'away';
            if (currentHomeWasVenueHome) awayWins++;
            else homeWins++;
          } else {
            draws++;
          }

          return {
            date: formatDateDMY(ev.date),
            competition: getArabicCompetitionName(ev.league?.name || comp?.league?.name || competitionName),
            homeTeam: getArabicTeamName(mHome?.team?.displayName || homeName),
            awayTeam: getArabicTeamName(mAway?.team?.displayName || awayName),
            homeScore: hS,
            awayScore: aS,
            winner,
          };
        });

        const total = matches.length;
        const homeWinPct = Math.round((homeWins / total) * 100);
        const drawPct = Math.round((draws / total) * 100);
        const awayWinPct = Math.max(0, 100 - homeWinPct - drawPct);
        h2h = {
          summary: { homeWins, draws, awayWins, total, homeWinPct, drawPct, awayWinPct },
          matches,
        };
      }
      ESPN_H2H_CACHE.set(h2hKey, { data: h2h, expiresAt: Date.now() + CACHE_20M });
    } catch {
      // keep empty H2H
    }
  }

  return {
    homeForm: homeRes.form,
    awayForm: awayRes.form,
    h2h,
  };
}

/**
 * Direct browser fetch for Cup / Competition fixtures when backend ESPN call is blocked.
 */
const ESPN_DATE_MATCHES_CACHE = new Map<string, { data: Match[]; expiresAt: number }>();

function isWomensOrYouthEvent(ev: any, homeName: string, awayName: string): boolean {
  const comp = ev.competitions?.[0];
  const altNote = (comp?.altGameNote || comp?.notes?.[0]?.headline || '').trim();
  const linkSlug = Array.isArray(ev.links)
    ? ev.links.map((l: any) => String(l?.href || '').match(/\/league\/([a-z0-9._-]+)/i)?.[1]).find(Boolean) || ''
    : '';
  const lowerLeague = `${altNote} ${ev.season?.name || ''} ${linkSlug}`.toLowerCase();
  const lowerTeams = `${homeName} ${awayName}`.toLowerCase();
  return (
    lowerLeague.includes('women') ||
    lowerLeague.includes('woman') ||
    lowerLeague.includes('wchampions') ||
    lowerLeague.includes('uwcl') ||
    lowerLeague.includes('.w.') ||
    /\bwsl\b/i.test(lowerLeague) ||
    /\bnwsl\b/i.test(lowerLeague) ||
    /\bliga f\b/i.test(lowerLeague) ||
    lowerLeague.includes('féminin') ||
    lowerLeague.includes('feminin') ||
    lowerLeague.includes('femenil') ||
    lowerLeague.includes('femenina') ||
    lowerLeague.includes('frauen') ||
    lowerLeague.includes('ladies') ||
    lowerLeague.includes('youth') ||
    /\bu-?1[5-9]\b/i.test(lowerLeague) ||
    /\bu-?2[0-3]\b/i.test(lowerLeague) ||
    lowerTeams.includes('women') ||
    lowerTeams.includes('ladies') ||
    lowerTeams.includes('femenino') ||
    lowerTeams.includes('frauen') ||
    lowerTeams.includes('féminin')
  );
}

function resolveEventCompetitionMeta(ev: any): { id: string; name: string; country?: string } {
  const comp = ev.competitions?.[0];
  const altNote = (comp?.altGameNote || comp?.notes?.[0]?.headline || '').trim();
  const linkSlug = Array.isArray(ev.links)
    ? ev.links.map((l: any) => String(l?.href || '').match(/\/league\/([a-z0-9._-]+)/i)?.[1]).find(Boolean) || ''
    : '';
  const rawName = altNote.includes(',') ? altNote.split(',')[0].trim() : altNote || ev.season?.name || '';
  const q = `${rawName} ${linkSlug}`.toLowerCase();

  if (q.includes('intercontinental')) return { id: '1168', name: 'FIFA Intercontinental Cup', country: 'World' };
  if (q.includes('club world cup') || q.includes('fifa.cwc')) return { id: '15', name: 'FIFA Club World Cup', country: 'World' };
  if (q.includes('world cup') || q.includes('fifa.world')) return { id: '1', name: 'FIFA World Cup', country: 'World' };
  if (q.includes('uefa euro') || q.includes('uefa.euro') || q.includes('european championship')) return { id: '4', name: 'UEFA Euro', country: 'Europe' };
  if (q.includes('africa cup') || q.includes('afcon') || q.includes('caf.nations')) return { id: '6', name: 'Africa Cup of Nations', country: 'Africa' };
  if (q.includes('nations league') || q.includes('uefa.nations')) return { id: '7', name: 'UEFA Nations League', country: 'Europe' };
  if (q.includes('copa del rey') || q.includes('esp.copa_del_rey')) return { id: '143', name: 'Copa del Rey', country: 'Spain' };
  if (q.includes('supercopa de espa') || q.includes('esp.super_cup')) return { id: '556', name: 'Supercopa de España', country: 'Spain' };
  if (q.includes('fa cup') || q.includes('eng.fa')) return { id: '45', name: 'FA Cup', country: 'England' };
  if (q.includes('carabao') || q.includes('efl cup') || q.includes('league cup') || q.includes('eng.league_cup')) return { id: '48', name: 'Carabao Cup', country: 'England' };
  if (q.includes('coppa italia') || q.includes('ita.coppa_italia')) return { id: '137', name: 'Coppa Italia', country: 'Italy' };
  if (q.includes('dfb-pokal') || q.includes('dfb pokal') || q.includes('ger.dfb_pokal')) return { id: '81', name: 'DFB-Pokal', country: 'Germany' };
  if (q.includes('coupe de france') || q.includes('fra.coupe_de_france')) return { id: '66', name: 'Coupe de France', country: 'France' };
  if (q.includes('caf champions') || q.includes('caf.champions')) return { id: '12', name: 'CAF Champions League', country: 'Africa' };
  if (q.includes('caf confederation') || q.includes('caf.confederation')) return { id: '20', name: 'CAF Confederation Cup', country: 'Africa' };
  if (q.includes('afc champions league two') || q.includes('afc champions league 2')) return { id: '18', name: 'AFC Champions League Two', country: 'Asia' };
  if (q.includes('afc champions') || q.includes('afc.champions')) return { id: '17', name: 'AFC Champions League Elite', country: 'Asia' };
  if (q.includes('champions league') || q.includes('uefa.champions')) return { id: '2', name: 'UEFA Champions League', country: 'Europe' };
  if (q.includes('europa league') || q.includes('uefa.europa')) return { id: '3', name: 'UEFA Europa League', country: 'Europe' };
  if (q.includes('conference league') || q.includes('uefa.europa.conf')) return { id: '848', name: 'UEFA Europa Conference League', country: 'Europe' };
  if (q.includes('uefa super cup') || q.includes('uefa.super')) return { id: '531', name: 'UEFA Super Cup', country: 'Europe' };
  if (q.includes('supercoppa italiana') || q.includes('ita.super_cup')) return { id: '547', name: 'Supercoppa Italiana', country: 'Italy' };
  if (q.includes('dfl-supercup') || q.includes('ger.super_cup')) return { id: '529', name: 'DFL-Supercup', country: 'Germany' };
  if (q.includes('trophee des champions') || q.includes('fra.super_cup')) return { id: '526', name: 'Trophée des Champions', country: 'France' };
  if (q.includes('community shield') || q.includes('eng.charity')) return { id: '528', name: 'FA Community Shield', country: 'England' };
  if (q.includes('primeira liga') || q.includes('liga portugal') || q.includes('por.1')) return { id: '94', name: 'Primeira Liga', country: 'Portugal' };
  if (q.includes('eredivisie') || q.includes('ned.1')) return { id: '88', name: 'Eredivisie', country: 'Netherlands' };
  if (q.includes('super lig') || q.includes('süper lig') || q.includes('tur.1')) return { id: '203', name: 'Süper Lig', country: 'Turkey' };
  if (q.includes('jupiler') || q.includes('belgian pro') || q.includes('bel.1')) return { id: '144', name: 'Belgian Pro League', country: 'Belgium' };
  if (q.includes('scottish premiership') || q.includes('sco.1')) return { id: '179', name: 'Scottish Premiership', country: 'Scotland' };
  if (q.includes('greek super league') || q.includes('super league greece') || q.includes('gre.1')) return { id: '197', name: 'Super League Greece', country: 'Greece' };
  if (q.includes('brasileiro') || q.includes('bra.1')) return { id: '71', name: 'Brasileirão Série A', country: 'Brazil' };
  if (q.includes('argentina') && (q.includes('liga profesional') || q.includes('primera') || q.includes('arg.1'))) return { id: '128', name: 'Liga Profesional Argentina', country: 'Argentina' };
  if (q.includes('copa america') || q.includes('conmebol.america')) return { id: '9', name: 'Copa América', country: 'South America' };
  if (q.includes('egypt') || q.includes('egy.1')) return { id: '233', name: 'Egyptian Premier League', country: 'Egypt' };
  if (q.includes('qatar') || q.includes('qat.1')) return { id: '305', name: 'Qatar Stars League', country: 'Qatar' };
  if (q.includes('uae') || q.includes('adnoc') || q.includes('uae.1')) return { id: '301', name: 'UAE Pro League', country: 'United Arab Emirates' };
  if (q.includes('tunis') || q.includes('tun.1')) return { id: '202', name: 'Tunisian Ligue 1', country: 'Tunisia' };
  if (q.includes('algeria') || q.includes('alg.1')) return { id: '186', name: 'Algerian Ligue 1', country: 'Algeria' };
  if (q.includes('king cup') || q.includes('kings cup')) return { id: '308', name: 'King Cup', country: 'Saudi Arabia' };
  if (q.includes('throne cup')) return { id: '201', name: 'Moroccan Throne Cup', country: 'Morocco' };
  if (q.includes('libertadores') || q.includes('conmebol.libertadores')) return { id: '13', name: 'CONMEBOL Libertadores', country: 'South America' };
  if (q.includes('sudamericana') || q.includes('conmebol.sudamericana')) return { id: '11', name: 'CONMEBOL Sudamericana', country: 'South America' };
  if (q.includes('concacaf champions') || q.includes('concacaf.champions')) return { id: '16', name: 'CONCACAF Champions Cup', country: 'North America' };
  if (q.includes('gold cup') || q.includes('concacaf.gold')) return { id: '22', name: 'CONCACAF Gold Cup', country: 'North America' };
  if (q.includes('concacaf nations') || q.includes('concacaf.nations')) return { id: '400', name: 'CONCACAF Nations League', country: 'North America' };
  if (q.includes('arab cup') || q.includes('fifa.arab')) return { id: '28', name: 'FIFA Arab Cup', country: 'Arab World' };
  if (q.includes('olympic') || q.includes('fifa.olympics')) return { id: '480', name: 'Olympic Football Tournament', country: 'World' };
  if (q.includes('liga mx') || q.includes('mex.1')) return { id: '262', name: 'Liga MX', country: 'Mexico' };
  if (q.includes('swiss') || q.includes('sui.1')) return { id: '207', name: 'Swiss Super League', country: 'Switzerland' };
  if (q.includes('austrian') || q.includes('aut.1')) return { id: '218', name: 'Austrian Bundesliga', country: 'Austria' };
  if (q.includes('superliga') || q.includes('den.1')) return { id: '119', name: 'Danish Superliga', country: 'Denmark' };
  if (q.includes('eliteserien') || q.includes('nor.1')) return { id: '103', name: 'Norwegian Eliteserien', country: 'Norway' };
  if (q.includes('allsvenskan') || q.includes('swe.1')) return { id: '113', name: 'Swedish Allsvenskan', country: 'Sweden' };
  if (q.includes('j1 league') || q.includes('jpn.1')) return { id: '98', name: 'J1 League', country: 'Japan' };
  if (q.includes('k league') || q.includes('kor.1')) return { id: '292', name: 'K League 1', country: 'South Korea' };
  if (q.includes('a-league') || q.includes('aus.1')) return { id: '188', name: 'A-League Men', country: 'Australia' };
  if (q.includes('major league soccer') || q.includes('usa.1')) return { id: '253', name: 'Major League Soccer', country: 'USA' };
  if (q.includes('efl championship') || q.includes('eng.2')) return { id: '40', name: 'EFL Championship', country: 'England' };
  if (q.includes('laliga 2') || q.includes('esp.2')) return { id: '141', name: 'LaLiga 2', country: 'Spain' };
  if (q.includes('premier league') || q.includes('eng.1')) return { id: '39', name: 'Premier League', country: 'England' };
  if (q.includes('laliga') || q.includes('la liga') || q.includes('esp.1')) return { id: '140', name: 'La Liga', country: 'Spain' };
  if (q.includes('serie a') || q.includes('ita.1')) return { id: '135', name: 'Serie A', country: 'Italy' };
  if (q.includes('bundesliga') || q.includes('ger.1')) return { id: '78', name: 'Bundesliga', country: 'Germany' };
  if (q.includes('ligue 1') || q.includes('fra.1')) return { id: '61', name: 'Ligue 1', country: 'France' };
  if (q.includes('saudi') || q.includes('ksa.1')) return { id: '307', name: 'Saudi Pro League', country: 'Saudi Arabia' };
  if (q.includes('botola') || q.includes('mar.1')) return { id: '200', name: 'Botola Pro', country: 'Morocco' };

  const fallbackId = linkSlug || (rawName ? rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '') || 'other';
  return { id: fallbackId, name: rawName || 'كرة القدم العالمية' };
}

function mapEspnEventToMatch(
  ev: any,
  overrideComp?: { id: string; name: string; country?: string; logo?: string }
): Match | null {
  const comp = ev.competitions?.[0];
  if (!comp) return null;
  const homeC = comp.competitors?.find((c: any) => c.homeAway === 'home') || comp.competitors?.[0];
  const awayC = comp.competitors?.find((c: any) => c.homeAway === 'away') || comp.competitors?.[1];
  if (!homeC || !awayC) return null;

  const homeRaw = homeC.team?.displayName || homeC.team?.name || 'Home';
  const awayRaw = awayC.team?.displayName || awayC.team?.name || 'Away';
  if (!overrideComp && isWomensOrYouthEvent(ev, homeRaw, awayRaw)) return null;

  const meta = overrideComp || resolveEventCompetitionMeta(ev);
  const compInfo = formatCompetitionInfo({
    id: meta.id,
    name: meta.name,
    country: meta.country,
    logo: overrideComp?.logo,
  });

  const state = comp.status?.type?.state || 'pre';
  const completed = Boolean(comp.status?.type?.completed);
  const typeName = comp.status?.type?.name || '';
  const shortDetail = comp.status?.type?.shortDetail || '';
  const isHalftime =
    typeName === 'STATUS_HALFTIME' ||
    shortDetail.toUpperCase() === 'HT' ||
    comp.status?.displayClock === 'HT';
  const startIso = ev.date || comp.date || new Date().toISOString();
  const startMs = new Date(startIso).getTime();
  const status: 'live' | 'upcoming' | 'finished' =
    startMs > Date.now() ? 'upcoming' : state === 'in' ? 'live' : completed || state === 'post' ? 'finished' : 'upcoming';

  const kickoffDate = new Date(startIso);
  const kickoffTime = kickoffDate.toLocaleTimeString('en-GB', {
    timeZone: 'Africa/Casablanca',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return {
    id: String(ev.id),
    competitionId: String(meta.id),
    competitionName: compInfo.competitionName,
    competitionCountry: compInfo.competitionCountry,
    competitionLogo: compInfo.competitionLogo || '',
    home: homeRaw,
    away: awayRaw,
    homeName: homeRaw,
    awayName: awayRaw,
    homeLogo: homeC.team?.logo || homeC.team?.logos?.[0]?.href || '',
    awayLogo: awayC.team?.logo || awayC.team?.logos?.[0]?.href || '',
    homeScore: status === 'upcoming' ? 0 : parseInt(homeC.score || '0', 10) || 0,
    awayScore: status === 'upcoming' ? 0 : parseInt(awayC.score || '0', 10) || 0,
    status,
    minute: status === 'live' ? (isHalftime ? 'إستراحة' : comp.status?.displayClock || 'LIVE') : status === 'finished' ? 'FT' : '',
    time: kickoffTime,
    kickoffTime,
    rawDate: startIso,
    date: startIso.slice(0, 10),
    venue: comp.venue?.fullName || '',
    round: comp.type?.text || ev.season?.slug || '',
  };
}

/**
 * Direct browser fetch to ESPN all/scoreboard by date (CORS-enabled).
 * Guarantees yesterday/today/tomorrow fixtures even when Railway cloud IP is rate-limited by ESPN.
 */
export async function fetchFixturesByDateDirectFromEspn(dateStr: string): Promise<Match[]> {
  const cleanDate = (dateStr || '').replace(/-/g, '').trim();
  if (cleanDate.length !== 8) return [];

  const cached = ESPN_DATE_MATCHES_CACHE.get(dateStr);
  const todayStr = new Date().toISOString().slice(0, 10);
  const ttl = dateStr === todayStr ? 12 * 1000 : CACHE_10M;
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${cleanDate}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as any;
    const events = Array.isArray(json?.events) ? json.events : [];

    const byId = new Map<string, Match>();
    for (const ev of events) {
      const m = mapEspnEventToMatch(ev);
      if (!m) continue;
      // Strict calendar date match in UTC/GMT+0 (Moroccan time)
      const mDate = m.rawDate ? new Date(m.rawDate).toISOString().slice(0, 10) : '';
      if (mDate === dateStr && !byId.has(m.id)) {
        byId.set(m.id, m);
      }
    }

    const list = Array.from(byId.values()).sort(
      (a, b) => new Date(a.rawDate || 0).getTime() - new Date(b.rawDate || 0).getTime()
    );
    if (list.length > 0) {
      ESPN_DATE_MATCHES_CACHE.set(dateStr, { data: list, expiresAt: Date.now() + ttl });
    }
    return list;
  } catch {
    return [];
  }
}

export async function fetchCompetitionMatchesDirectFromEspn(
  competitionId: string | number,
  competitionName?: string
): Promise<Match[]> {
  const slug = resolveClientEspnSlug(competitionId, competitionName);
  if (!slug) return [];

  const cached = ESPN_CUP_MATCHES_CACHE.get(slug);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  try {
    const urls = [`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`];
    const now = Date.now();
    for (let offset = 0; offset <= 3; offset++) {
      const ymd = new Date(now + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
      urls.push(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${ymd}`);
    }

    const resList = await Promise.allSettled(
      urls.map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)))
    );

    const compInfo = formatCompetitionInfo({
      id: competitionId,
      name: competitionName || slug,
    });

    const byId = new Map<string, Match>();
    for (const r of resList) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      for (const ev of (r.value as any).events || []) {
        const m = mapEspnEventToMatch(ev, {
          id: String(competitionId),
          name: compInfo.competitionName,
          country: compInfo.competitionCountry,
          logo: compInfo.competitionLogo || '',
        });
        if (m && !byId.has(m.id)) {
          byId.set(m.id, m);
        }
      }
    }

    const list = Array.from(byId.values()).sort(
      (a, b) => new Date(a.rawDate || 0).getTime() - new Date(b.rawDate || 0).getTime()
    );

    if (list.length > 0) {
      ESPN_CUP_MATCHES_CACHE.set(slug, { data: list, expiresAt: Date.now() + CACHE_10M });
    }
    return list;
  } catch {
    return [];
  }
}


// ============================================================
// DIRECT BROWSER ESPN EXACT VENUE & BROADCASTER LOOKUP
// ============================================================

export interface RealMatchMeta {
  venue: string | null;
  broadcaster: string | null;
}

const ESPN_MATCH_META_CACHE = new Map<string, { data: RealMatchMeta; expiresAt: number }>();

function extractBroadcastString(comp: any): string | null {
  if (!comp) return null;
  const names = new Set<string>();

  if (Array.isArray(comp.broadcasts)) {
    for (const b of comp.broadcasts) {
      if (Array.isArray(b?.names)) {
        for (const n of b.names) {
          if (typeof n === 'string' && n.trim()) names.add(n.trim());
        }
      } else if (typeof b?.media?.shortName === 'string' && b.media.shortName.trim()) {
        names.add(b.media.shortName.trim());
      }
    }
  }

  if (names.size === 0 && Array.isArray(comp.geoBroadcasts)) {
    for (const b of comp.geoBroadcasts) {
      if (typeof b?.media?.shortName === 'string' && b.media.shortName.trim()) {
        names.add(b.media.shortName.trim());
      }
    }
  }

  if (names.size === 0) return null;
  // Normalize capitalization of well-known networks like "beIn Sports" -> "beIN Sports"
  const formatted = Array.from(names).map((n) =>
    n.replace(/\bbein\s+sports\b/i, 'beIN Sports')
  );
  return formatted.slice(0, 3).join(' / ');
}

function teamsRoughlyMatch(a: string, b: string): boolean {
  const na = normClub(toSearchableClubName(a));
  const nb = normClub(toSearchableClubName(b));
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4) {
    if (
      (na.includes('saint germain') && !nb.includes('saint germain')) ||
      (nb.includes('saint germain') && !na.includes('saint germain'))
    ) {
      return false;
    }
    return na.includes(nb) || nb.includes(na);
  }
  return false;
}

/**
 * Fetches exact real stadium & official broadcaster directly from ESPN (CORS-enabled).
 * Never guesses or fabricates — returns null fields if ESPN doesn't list them.
 */
export async function fetchMatchRealMetaDirectFromEspn(params: {
  matchId?: string | number;
  homeName?: string;
  awayName?: string;
  rawDate?: string;
}): Promise<RealMatchMeta> {
  const cacheKey = `${params.matchId || ''}::${normClub(params.homeName)}::${normClub(params.awayName)}`;
  const cached = ESPN_MATCH_META_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const result: RealMatchMeta = { venue: null, broadcaster: null };

  // 1. Match by team names on ESPN all/scoreboard around match date (fast ~500ms, works for BOTH Matchora & ESPN IDs!)
  if (params.homeName && params.awayName) {
    const baseMs = params.rawDate ? new Date(params.rawDate).getTime() : Date.now();
    const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
    const dates = Array.from(
      new Set(
        [0, -1, 1].map((offset) =>
          new Date(safeBase + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, '')
        )
      )
    );

    const responses = await Promise.allSettled(
      dates.map((ymd) =>
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd}`, {
          signal: AbortSignal.timeout(5000),
        }).then((r) => (r.ok ? r.json() : null))
      )
    );

    for (const r of responses) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      for (const ev of (r.value as any).events || []) {
        const comp = ev.competitions?.[0];
        const competitors = comp?.competitors || [];
        if (competitors.length < 2) continue;

        const c0 = competitors[0]?.team?.displayName || competitors[0]?.team?.name || '';
        const c1 = competitors[1]?.team?.displayName || competitors[1]?.team?.name || '';

        const directMatch =
          (teamsRoughlyMatch(c0, params.homeName) && teamsRoughlyMatch(c1, params.awayName)) ||
          (teamsRoughlyMatch(c0, params.awayName) && teamsRoughlyMatch(c1, params.homeName));

        if (directMatch) {
          result.venue = comp?.venue?.fullName || null;
          result.broadcaster = extractBroadcastString(comp);
          ESPN_MATCH_META_CACHE.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_20M });
          return result;
        }
      }
    }
  }

  // 2. Direct summary lookup ONLY for real ESPN event IDs (>= 400000000) with team verification
  const numId = Number(params.matchId);
  if (!Number.isNaN(numId) && numId >= 400_000_000) {
    try {
      const res = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(String(numId))}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = (await res.json()) as any;
        const headerComp = data?.header?.competitions?.[0];
        const competitors = headerComp?.competitors || [];
        const c0 = competitors[0]?.team?.displayName || competitors[0]?.team?.name || '';
        const c1 = competitors[1]?.team?.displayName || competitors[1]?.team?.name || '';
        const matchesTeams =
          !params.homeName ||
          !params.awayName ||
          (teamsRoughlyMatch(c0, params.homeName) && teamsRoughlyMatch(c1, params.awayName)) ||
          (teamsRoughlyMatch(c0, params.awayName) && teamsRoughlyMatch(c1, params.homeName));

        if (matchesTeams) {
          result.venue = data?.gameInfo?.venue?.fullName || headerComp?.venue?.fullName || null;
          result.broadcaster = extractBroadcastString(headerComp);
        }
      }
    } catch {
      // ignore
    }
  }

  ESPN_MATCH_META_CACHE.set(cacheKey, { data: result, expiresAt: Date.now() + 5 * 60 * 1000 });
  return result;
}

export interface LiveClockSnapshot {
  status: 'live' | 'upcoming' | 'finished';
  minute: string;
  homeScore: number;
  awayScore: number;
}

const ESPN_LIVE_CLOCK_CACHE = new Map<string, { data: LiveClockSnapshot; expiresAt: number }>();

/**
 * Fetches exact real-time match minute, status, and score directly from ESPN (10s TTL).
 * Ensures the minute badge matches the live broadcast even when Matchora lags behind.
 */
export async function fetchLiveClockDirectFromEspn(params: {
  matchId?: string | number;
  homeName?: string;
  awayName?: string;
  rawDate?: string;
}): Promise<LiveClockSnapshot | null> {
  if (!params.homeName || !params.awayName) return null;
  const cacheKey = `${params.matchId || ''}::${normClub(params.homeName)}::${normClub(params.awayName)}`;
  const cached = ESPN_LIVE_CLOCK_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  try {
    const baseMs = params.rawDate ? new Date(params.rawDate).getTime() : Date.now();
    const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
    const dates = Array.from(
      new Set([0, -1].map((offset) => new Date(safeBase + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, '')))
    );

    const responses = await Promise.allSettled(
      dates.map((ymd) =>
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd}`, {
          signal: AbortSignal.timeout(4500),
        }).then((r) => (r.ok ? r.json() : null))
      )
    );

    for (const r of responses) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      for (const ev of (r.value as any).events || []) {
        const comp = ev.competitions?.[0];
        const competitors = comp?.competitors || [];
        if (competitors.length < 2) continue;

        const c0 = competitors[0]?.team?.displayName || competitors[0]?.team?.name || '';
        const c1 = competitors[1]?.team?.displayName || competitors[1]?.team?.name || '';

        const direct = teamsRoughlyMatch(c0, params.homeName) && teamsRoughlyMatch(c1, params.awayName);
        const swapped = teamsRoughlyMatch(c0, params.awayName) && teamsRoughlyMatch(c1, params.homeName);
        if (!direct && !swapped) continue;

        const homeComp = direct ? competitors[0] : competitors[1];
        const awayComp = direct ? competitors[1] : competitors[0];
        const state = comp.status?.type?.state || 'pre';
        const completed = Boolean(comp.status?.type?.completed);
        const startMs = new Date(ev.date || comp.date || Date.now()).getTime();
        const typeName = comp.status?.type?.name || '';
        const shortDetail = comp.status?.type?.shortDetail || '';
        const isHalftime =
          typeName === 'STATUS_HALFTIME' ||
          shortDetail.toUpperCase() === 'HT' ||
          comp.status?.displayClock === 'HT';

        const status: 'live' | 'upcoming' | 'finished' =
          startMs > Date.now() ? 'upcoming' : state === 'in' ? 'live' : completed || state === 'post' ? 'finished' : 'upcoming';

        const snapshot: LiveClockSnapshot = {
          status,
          minute:
            status === 'live'
              ? isHalftime
                ? 'إستراحة'
                : comp.status?.displayClock || 'LIVE'
              : status === 'finished'
              ? 'FT'
              : '',
          homeScore: status === 'upcoming' ? 0 : parseInt(homeComp?.score || '0', 10) || 0,
          awayScore: status === 'upcoming' ? 0 : parseInt(awayComp?.score || '0', 10) || 0,
        };

        ESPN_LIVE_CLOCK_CACHE.set(cacheKey, { data: snapshot, expiresAt: Date.now() + 10 * 1000 });
        return snapshot;
      }
    }
  } catch {
    // non-fatal
  }

  return null;
}

// ============================================================
// DIRECT BROWSER ESPN REAL MATCH EVENTS (LIVE GOALSCORERS)
// ============================================================

const ESPN_EVENT_ID_MAP = new Map<string, { espnId: string; expiresAt: number }>();
const ESPN_EVENTS_CACHE = new Map<string, { data: ApiMatchEvent[]; expiresAt: number }>();

function parseEspnClock(clock: any): { elapsed: number; extra: number | null } {
  let elapsed = 0;
  let extra: number | null = null;
  if (clock?.displayValue) {
    const parts = String(clock.displayValue).replace(/'/g, '').split('+');
    if (parts[0]) elapsed = parseInt(parts[0], 10) || 0;
    if (parts[1]) extra = parseInt(parts[1], 10) || null;
  } else if (clock?.value) {
    elapsed = Math.floor(Number(clock.value) / 60);
  }
  return { elapsed, extra };
}

function extractEspnScorerName(obj: any): string | null {
  const athlete = obj?.participants?.[0]?.athlete || obj?.athletesInvolved?.[0];
  const direct = athlete?.displayName || athlete?.fullName || athlete?.shortName;
  if (direct && String(direct).trim()) return String(direct).trim();

  const rawText = String(obj?.text || obj?.shortText || '').trim();
  if (!rawText) return null;
  // Formats like "Goal! Team 1, Team2 0. Player Name (Team) ..." or "Player Name (45')"
  const goalMatch = rawText.match(/Goal!\s*[^.]*\.\s*([^(.\n]{2,50}?)\s*\(/i);
  if (goalMatch?.[1]) return goalMatch[1].trim();
  const parenMatch = rawText.match(/^([^(0-9\n]{2,40}?)\s*\(\d+'/);
  if (parenMatch?.[1]) return parenMatch[1].trim();
  return null;
}

function parseEventsFromEspnSummary(summary: any): ApiMatchEvent[] {
  if (!summary) return [];

  const rawDetails = summary.header?.competitions?.[0]?.details || [];
  const rawKeyEvents = summary.keyEvents || summary.plays || [];
  const competitors = summary.header?.competitions?.[0]?.competitors || [];
  const teamLogoMap = new Map<string, { id: number; name: string; logo: string }>();

  for (const c of competitors) {
    const tId = String(c.id || c.team?.id || '');
    const logo = c.team?.logos?.[0]?.href || c.team?.logo || '';
    const name = c.team?.displayName || c.team?.name || '';
    if (tId) teamLogoMap.set(tId, { id: parseInt(tId, 10) || 0, name, logo });
  }

  const events: ApiMatchEvent[] = [];
  const seenGoalKeys = new Set<string>();
  const goalIndexByMinuteTeam = new Map<string, number>();

  for (const d of rawDetails) {
    if (!d.scoringPlay && !d.penaltyKick && !d.ownGoal) continue;
    const { elapsed, extra } = parseEspnClock(d.clock);
    const tId = String(d.team?.id || '');
    const teamInfo = teamLogoMap.get(tId);
    const athlete = d.participants?.[0]?.athlete || d.athletesInvolved?.[0];
    const playerName = extractEspnScorerName(d) || 'هدف';
    const assistAthlete = d.participants?.[1]?.athlete || d.athletesInvolved?.[1];
    const assistName = assistAthlete?.displayName || assistAthlete?.shortName || null;

    let detail = 'Goal';
    if (d.ownGoal) detail = 'Own Goal';
    else if (d.penaltyKick) detail = 'Penalty';

    const goalKey = `${elapsed}+${extra || 0}-${tId}-${playerName.toLowerCase()}`;
    if (seenGoalKeys.has(goalKey)) continue;
    seenGoalKeys.add(goalKey);

    const minTeamKey = `${elapsed}+${extra || 0}-${tId}`;
    goalIndexByMinuteTeam.set(minTeamKey, events.length);

    events.push({
      time: { elapsed, extra },
      team: {
        id: teamInfo?.id || parseInt(tId, 10) || 0,
        name: teamInfo?.name || d.team?.displayName || d.team?.name || 'فريق',
        logo: teamInfo?.logo || d.team?.logos?.[0]?.href || '',
      },
      player: {
        id: parseInt(athlete?.id || '0', 10) || null,
        name: playerName,
      },
      assist: {
        id: parseInt(assistAthlete?.id || '0', 10) || null,
        name: assistName,
      },
      type: 'Goal',
      detail,
      comments: null,
    });
  }

  for (const k of rawKeyEvents) {
    const rawType = (k.type?.text || k.type?.type || '').toLowerCase();
    const isGoal = rawType.includes('goal') || Boolean(k.scoringPlay);
    const isCard = rawType.includes('card');
    const isSub = rawType.includes('sub');
    const isVar = rawType.includes('var');

    if (!isGoal && !isCard && !isSub && !isVar) continue;

    const { elapsed, extra } = parseEspnClock(k.clock);
    const tId = String(k.team?.id || '');
    const teamInfo = teamLogoMap.get(tId);
    const athlete = k.participants?.[0]?.athlete || k.athletesInvolved?.[0];
    const playerName = extractEspnScorerName(k);

    if (isGoal) {
      const minTeamKey = `${elapsed}+${extra || 0}-${tId}`;
      const existingIdx = goalIndexByMinuteTeam.get(minTeamKey);
      if (existingIdx !== undefined) {
        if (playerName && events[existingIdx].player?.name === 'هدف') {
          events[existingIdx].player = {
            id: parseInt(athlete?.id || '0', 10) || null,
            name: playerName,
          };
        }
        continue;
      }
      const goalKey = `${elapsed}+${extra || 0}-${tId}-${(playerName || '').toLowerCase()}`;
      if (seenGoalKeys.has(goalKey)) continue;
      seenGoalKeys.add(goalKey);
      goalIndexByMinuteTeam.set(minTeamKey, events.length);
    }

    let type = 'Goal';
    if (isCard) type = 'Card';
    else if (isSub) type = 'subst';
    else if (isVar) type = 'Var';

    events.push({
      time: { elapsed, extra },
      team: {
        id: teamInfo?.id || parseInt(tId, 10) || 0,
        name: teamInfo?.name || k.team?.displayName || k.team?.name || 'فريق',
        logo: teamInfo?.logo || k.team?.logos?.[0]?.href || '',
      },
      player: {
        id: parseInt(athlete?.id || '0', 10) || null,
        name: playerName,
      },
      assist: k.participants?.[1]?.athlete
        ? {
            id: parseInt(k.participants[1].athlete.id || '0', 10) || null,
            name: k.participants[1].athlete.displayName || k.participants[1].athlete.shortName || null,
          }
        : { id: null, name: null },
      type,
      detail: k.type?.text || k.text || type,
      comments: k.text || null,
    });
  }

  events.sort((a, b) => a.time.elapsed * 100 + (a.time.extra || 0) - (b.time.elapsed * 100 + (b.time.extra || 0)));
  return events;
}

// ============================================================
// DIRECT BROWSER ESPN MATCH SUMMARY (DETAILS / LINEUPS / STATS)
// Railway cloud IPs are blocked by ESPN, so the browser fetches these directly.
// ============================================================

const ESPN_SUMMARY_CACHE = new Map<string, { data: any; expiresAt: number }>();

function summaryMatchesTeams(summary: any, homeName?: string, awayName?: string): boolean {
  if (!homeName || !awayName) return true;
  const competitors = summary?.header?.competitions?.[0]?.competitors || [];
  if (competitors.length < 2) return false;
  const c0 = competitors[0]?.team?.displayName || competitors[0]?.team?.name || '';
  const c1 = competitors[1]?.team?.displayName || competitors[1]?.team?.name || '';
  return (
    (teamsRoughlyMatch(c0, homeName) && teamsRoughlyMatch(c1, awayName)) ||
    (teamsRoughlyMatch(c0, awayName) && teamsRoughlyMatch(c1, homeName))
  );
}

async function resolveEspnEventId(params: {
  matchId?: string | number;
  homeName?: string;
  awayName?: string;
  rawDate?: string;
}): Promise<string | null> {
  const cacheKey = `${params.matchId || ''}::${normClub(params.homeName)}::${normClub(params.awayName)}`;
  const cached = ESPN_EVENT_ID_MAP.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.espnId;
  }

  // If numeric ID looks like an ESPN ID (< 800M MENA range), verify directly or trust when no team hint is given
  const numId = Number(params.matchId);
  if (!Number.isNaN(numId) && numId > 0 && numId < 800_000_000) {
    const idStr = String(numId);
    try {
      const res = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(idStr)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = (await res.json()) as any;
        if (data?.header?.competitions?.[0] && summaryMatchesTeams(data, params.homeName, params.awayName)) {
          const state = data.header.competitions[0].status?.type?.state;
          ESPN_SUMMARY_CACHE.set(idStr, {
            data,
            expiresAt: Date.now() + (state === 'in' ? 20 * 1000 : 5 * 60 * 1000),
          });
          ESPN_EVENT_ID_MAP.set(cacheKey, { espnId: idStr, expiresAt: Date.now() + CACHE_20M });
          return idStr;
        }
      }
    } catch {
      // fall through to scoreboard team resolution
    }
  }

  // Team-name resolution across [0, -1, 1, -2] date offsets so yesterday & multi-day matches resolve cleanly
  if (params.homeName && params.awayName) {
    const baseMs = params.rawDate ? new Date(params.rawDate).getTime() : Date.now();
    const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
    const dates = Array.from(
      new Set(
        [0, -1, 1, -2].map((offset) =>
          new Date(safeBase + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, '')
        )
      )
    );

    const responses = await Promise.allSettled(
      dates.map((ymd) =>
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd}`, {
          signal: AbortSignal.timeout(5000),
        }).then((r) => (r.ok ? r.json() : null))
      )
    );

    for (const r of responses) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      for (const ev of (r.value as any).events || []) {
        const comp = ev.competitions?.[0];
        const competitors = comp?.competitors || [];
        if (competitors.length < 2) continue;
        const c0 = competitors[0]?.team?.displayName || competitors[0]?.team?.name || '';
        const c1 = competitors[1]?.team?.displayName || competitors[1]?.team?.name || '';
        const directMatch =
          (teamsRoughlyMatch(c0, params.homeName) && teamsRoughlyMatch(c1, params.awayName)) ||
          (teamsRoughlyMatch(c0, params.awayName) && teamsRoughlyMatch(c1, params.homeName));
        if (directMatch && ev.id) {
          const resolvedId = String(ev.id);
          ESPN_EVENT_ID_MAP.set(cacheKey, { espnId: resolvedId, expiresAt: Date.now() + CACHE_20M });
          return resolvedId;
        }
      }
    }
  }

  return null;
}

async function fetchEspnSummaryDirect(
  espnId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<any | null> {
  const resolvedId = await resolveEspnEventId({
    matchId: espnId,
    homeName: opts?.homeName,
    awayName: opts?.awayName,
    rawDate: opts?.rawDate,
  });
  if (!resolvedId) return null;

  const cached = ESPN_SUMMARY_CACHE.get(resolvedId);
  if (cached && Date.now() < cached.expiresAt) return cached.data;
  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(resolvedId)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    if (!data?.header?.competitions?.[0]) return null;
    const state = data.header.competitions[0].status?.type?.state;
    ESPN_SUMMARY_CACHE.set(resolvedId, { data, expiresAt: Date.now() + (state === 'in' ? 20 * 1000 : 5 * 60 * 1000) });
    return data;
  } catch {
    return null;
  }
}

function buildTeamMapFromSummary(summary: any): Map<string, { id: number; name: string; logo: string }> {
  const map = new Map<string, { id: number; name: string; logo: string }>();
  for (const c of summary?.header?.competitions?.[0]?.competitors || []) {
    const tId = String(c.id || c.team?.id || '');
    if (!tId) continue;
    map.set(tId, {
      id: parseInt(tId, 10) || 0,
      name: c.team?.displayName || c.team?.name || '',
      logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
    });
  }
  return map;
}

/**
 * Builds a full Match object for an ESPN event ID directly from the browser.
 */
export async function fetchMatchDetailsDirectFromEspn(matchId: string | number): Promise<Match | null> {
  const summary = await fetchEspnSummaryDirect(matchId);
  if (!summary) return null;
  const header = summary.header;
  const comp = { ...header.competitions[0] };
  if (!comp.venue && summary.gameInfo?.venue) comp.venue = summary.gameInfo.venue;
  const leagueSlug = header.league?.slug || '';
  const ev = {
    id: String(header.id || matchId),
    date: comp.date,
    season: { name: header.league?.name || '', slug: header.season?.slug || '' },
    // Same link pattern that resolveEventCompetitionMeta parses for the league slug
    links: leagueSlug ? [{ href: `/league/${leagueSlug}` }] : [],
    competitions: [comp],
  };
  return mapEspnEventToMatch(ev);
}

export async function fetchMatchLineupsDirectFromEspn(
  matchId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<ApiMatchLineup[]> {
  const summary = await fetchEspnSummaryDirect(matchId, opts);
  if (!summary?.rosters?.length) return [];
  const teamMap = buildTeamMapFromSummary(summary);
  return summary.rosters.map((r: any) => {
    const tId = String(r.team?.id || '');
    const info = teamMap.get(tId);
    const roster = r.roster || [];
    const toPlayer = (p: any, withGrid: boolean) => ({
      player: {
        id: parseInt(p.athlete?.id || '0', 10) || 0,
        name: p.athlete?.displayName || p.athlete?.fullName || 'لاعب',
        number: parseInt(p.jersey || '0', 10) || 0,
        pos: p.position?.abbreviation || p.position?.name || 'M',
        grid: withGrid && p.formationPlace ? String(p.formationPlace) : null,
      },
    });
    const startXI = roster.filter((p: any) => p.starter).map((p: any) => toPlayer(p, true));
    return {
      team: {
        id: info?.id || parseInt(tId, 10) || 0,
        name: info?.name || r.team?.displayName || r.team?.name || 'الفريق',
        logo: info?.logo || r.team?.logos?.[0]?.href || '',
      },
      coach: { id: null, name: r.coach?.[0]?.displayName || r.coach?.[0]?.fullName || null, photo: null },
      formation: r.formation || null,
      startXI,
      substitutes: roster.filter((p: any) => !p.starter).map((p: any) => toPlayer(p, false)),
    };
  });
}

export async function fetchMatchStatisticsDirectFromEspn(
  matchId: string | number,
  opts?: { homeName?: string; awayName?: string; rawDate?: string }
): Promise<ApiMatchStatistic[]> {
  const summary = await fetchEspnSummaryDirect(matchId, opts);
  const teams = summary?.boxscore?.teams;
  if (!Array.isArray(teams) || teams.length === 0) return [];
  const teamMap = buildTeamMapFromSummary(summary);
  const statNameMap: Record<string, string> = {
    possessionPct: 'Ball Possession',
    totalShots: 'Total Shots',
    shotsOnTarget: 'Shots on Goal',
    wonCorners: 'Corner Kicks',
    foulsCommitted: 'Fouls',
    offsides: 'Offsides',
    yellowCards: 'Yellow Cards',
    redCards: 'Red Cards',
    saves: 'Goalkeeper Saves',
    totalPasses: 'Total passes',
    passPct: 'Passes %',
  };
  const result = teams.map((t: any) => {
    const tId = String(t.team?.id || '');
    const info = teamMap.get(tId);
    const statistics = (t.statistics || []).map((st: any) => {
      let value: string | number | null = st.displayValue ?? null;
      if (st.name === 'possessionPct') {
        value = Math.round(parseFloat(String(value || '0'))) + '%';
      } else if (st.name === 'passPct') {
        const v = parseFloat(String(value || '0'));
        value = Math.round(v <= 1 ? v * 100 : v) + '%';
      }
      return { type: statNameMap[st.name] || st.label || st.name, value };
    });
    return {
      team: {
        id: info?.id || parseInt(tId, 10) || 0,
        name: info?.name || t.team?.displayName || t.team?.name || 'الفريق',
        logo: info?.logo || t.team?.logos?.[0]?.href || '',
      },
      statistics,
    };
  });
  // Ignore empty boxscores (upcoming matches)
  return result.some((r: ApiMatchStatistic) => r.statistics.length > 0) ? result : [];
}

export async function fetchMatchEventsDirectFromEspn(params: {
  matchId?: string | number;
  homeName?: string;
  awayName?: string;
  rawDate?: string;
}): Promise<ApiMatchEvent[]> {
  const cacheKey = `${params.matchId || ''}::${normClub(params.homeName)}::${normClub(params.awayName)}`;
  const cached = ESPN_EVENTS_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const summary = await fetchEspnSummaryDirect(params.matchId || '', {
    homeName: params.homeName,
    awayName: params.awayName,
    rawDate: params.rawDate,
  });
  if (!summary) return [];

  try {
    const events = parseEventsFromEspnSummary(summary);
    // Short 20s cache for live; 5m cache for finished
    const isFinished = Boolean(summary.header?.competitions?.[0]?.status?.type?.completed);
    ESPN_EVENTS_CACHE.set(cacheKey, {
      data: events,
      expiresAt: Date.now() + (isFinished ? 5 * 60 * 1000 : 20 * 1000),
    });
    return events;
  } catch {
    return [];
  }
}

// ============================================================
// DIRECT BROWSER ESPN TEAM PROFILE, SQUAD + WIKI PHOTOS & NEWS FALLBACK
// ============================================================

const ESPN_TEAM_PROFILE_CACHE = new Map<string, { data: TeamProfileData; expiresAt: number }>();

function mapClientPosAr(pos: string): string {
  const p = (pos || '').toUpperCase();
  if (p === 'G' || p === 'GK' || p.includes('GOAL')) return 'حارس مرمى';
  if (p === 'D' || p === 'DF' || p.includes('DEF') || p.includes('BACK')) return 'مدافع';
  if (p === 'M' || p === 'MF' || p.includes('MID')) return 'وسط ميدان';
  if (p === 'F' || p === 'FW' || p.includes('FOR') || p.includes('STR') || p.includes('WING')) return 'مهاجم';
  return 'لاعب';
}

function fmtMoroccoTimeClient(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Casablanca',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return '00:00';
  }
}

function fmtTimeAgoClient(pubDate?: string): string {
  if (!pubDate) return 'حديث';
  try {
    const mins = Math.floor((Date.now() - new Date(pubDate).getTime()) / 60000);
    if (mins < 5) return 'الآن';
    if (mins < 60) return `منذ ${mins} دقيقة`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs === 1 ? 'منذ ساعة' : `منذ ${hrs} ساعة`;
    const days = Math.floor(hrs / 24);
    return days === 1 ? 'أمس' : `منذ ${days} أيام`;
  } catch {
    return 'حديث';
  }
}

async function fetchWikipediaPhotosDirectBrowser(names: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  if (unique.length === 0) return map;

  for (let i = 0; i < unique.length; i += 40) {
    const chunk = unique.slice(i, i + 40);
    try {
      const url = `https://en.wikipedia.org/w/api.php?origin=*&action=query&format=json&redirects=1&titles=${encodeURIComponent(
        chunk.join('|')
      )}&prop=pageimages&pithumbsize=300`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
      if (!res.ok) continue;
      const data = (await res.json()) as any;
      const normMap = new Map<string, string>();
      for (const n of data?.query?.normalized || []) normMap.set(n.to, n.from);
      const redirMap = new Map<string, string>();
      for (const r of data?.query?.redirects || []) redirMap.set(r.to, r.from);
      for (const page of Object.values(data?.query?.pages || {}) as any[]) {
        const src = page?.thumbnail?.source;
        if (!src) continue;
        const title = String(page.title || '');
        const orig = normMap.get(redirMap.get(title) || title) || redirMap.get(title) || title;
        map.set(title.toLowerCase(), src);
        map.set(orig.toLowerCase(), src);
      }
    } catch {
      // non-fatal
    }
  }
  return map;
}

export async function fetchTeamProfileDirectFromEspn(params: {
  name: string;
  id?: string;
  league?: string;
  logo?: string;
}): Promise<TeamProfileData | null> {
  const rawName = (params.name || '').trim();
  const key = `${params.id || ''}::${normClub(toSearchableClubName(rawName) || rawName)}::${params.league || ''}`;
  const cached = ESPN_TEAM_PROFILE_CACHE.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const directId =
    params.id && /^\d+$/.test(params.id) && Number(params.id) < 800_000_000 ? params.id : null;
  const espnId = directId || (await resolveClientEspnTeamId(rawName));
  if (!espnId) return null;

  const [teamJson, schedUpcomingJson, schedPastJson, newsJson] = await Promise.all([
    fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}`, {
      signal: AbortSignal.timeout(5500),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}/schedule?fixture=true`, {
      signal: AbortSignal.timeout(5500),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${espnId}/schedule`, {
      signal: AbortSignal.timeout(5500),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/news?team=${espnId}&limit=10`, {
      signal: AbortSignal.timeout(5000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const teamInfo = (teamJson as any)?.team || null;
  const defaultSlug: string = teamInfo?.defaultLeague?.slug || '';
  const isNational =
    defaultSlug.includes('world') ||
    defaultSlug.includes('nations') ||
    defaultSlug.includes('euro') ||
    defaultSlug.includes('america') ||
    defaultSlug.includes('gold') ||
    defaultSlug.includes('asian');

  let athletes: any[] = [];
  let coachName: string | null = null;
  let statsCats: any[] = [];

  if (defaultSlug) {
    const [rosterJson, statsJson] = await Promise.all([
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${defaultSlug}/teams/${espnId}/roster`, {
        signal: AbortSignal.timeout(5500),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${defaultSlug}/teams/${espnId}/statistics`, {
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    if (Array.isArray((rosterJson as any)?.athletes)) {
      athletes = (rosterJson as any).athletes;
      coachName = (rosterJson as any).coach?.[0]?.displayName || null;
    }
    if (Array.isArray((statsJson as any)?.results?.stats?.categories)) {
      statsCats = (statsJson as any).results.stats.categories;
    }
  }

  const schedMapClient = new Map<string, any>();
  for (const sj of [schedUpcomingJson, schedPastJson]) {
    if (Array.isArray((sj as any)?.events)) {
      for (const ev of (sj as any).events) {
        if (ev?.id && !schedMapClient.has(String(ev.id))) schedMapClient.set(String(ev.id), ev);
      }
    }
  }
  const schedEvents: any[] = Array.from(schedMapClient.values());

  // Fallback squad for national teams from most recent completed match summary
  if (athletes.length === 0) {
    const latestCompleted = schedEvents
      .filter((e) => e?.competitions?.[0]?.status?.type?.completed)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    if (latestCompleted?.id) {
      try {
        const sum = await fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${latestCompleted.id}`,
          { signal: AbortSignal.timeout(5500) }
        ).then((r) => (r.ok ? r.json() : null));
        const teamRoster = (sum?.rosters || []).find((r: any) => String(r?.team?.id || '') === String(espnId));
        if (teamRoster?.roster?.length) {
          coachName = teamRoster.coach?.[0]?.displayName || coachName;
          athletes = teamRoster.roster.map((p: any) => ({
            id: p.athlete?.id,
            fullName: p.athlete?.displayName || p.athlete?.fullName || 'لاعب',
            displayName: p.athlete?.displayName || p.athlete?.fullName || 'لاعب',
            jersey: p.jersey || '',
            position: p.position || {},
            headshot: p.athlete?.headshot || {},
            age: p.athlete?.age || null,
            citizenship: isNational ? rawName : null,
            statistics: null,
          }));
        }
      } catch {}
    }
  }

  const wikiPhotos = await fetchWikipediaPhotosDirectBrowser(
    athletes.filter((a) => !a?.headshot?.href).map((a) => String(a?.fullName || a?.displayName || ''))
  );

  const squad: TeamPlayerProfile[] = athletes.map((a, idx) => {
    const fullName = String(a?.fullName || a?.displayName || 'لاعب').trim();
    const posAbbr = String(a?.position?.abbreviation || a?.position?.name || 'M');
    const stMap = new Map<string, number>();
    for (const cat of a?.statistics?.splits?.categories || []) {
      for (const st of cat?.stats || []) stMap.set(st.name, Number(st.value || 0) || 0);
    }
    return {
      id: String(a?.id || idx + 1),
      name: fullName,
      photo: a?.headshot?.href || wikiPhotos.get(fullName.toLowerCase()) || null,
      jersey: String(a?.jersey || '-'),
      position: posAbbr,
      positionAr: mapClientPosAr(posAbbr),
      age: a?.age ? Number(a.age) : null,
      nationality: a?.citizenship || a?.flag?.alt || null,
      appearances: stMap.get('appearances') ?? 0,
      subIns: stMap.get('subIns') ?? 0,
      goals: stMap.get('totalGoals') ?? 0,
      assists: stMap.get('goalAssists') ?? 0,
      shots: stMap.get('totalShots') ?? 0,
      shotsOnTarget: stMap.get('shotsOnTarget') ?? 0,
      yellowCards: stMap.get('yellowCards') ?? 0,
      redCards: stMap.get('redCards') ?? 0,
      saves: stMap.get('saves') ?? 0,
      goalsConceded: stMap.get('goalsConceded') ?? 0,
    };
  });

  const topScorers = [...squad]
    .filter((p) => p.goals > 0 || p.assists > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || b.appearances - a.appearances)
    .slice(0, 10);

  const nowMs = Date.now();
  const parsedMatches: TeamScheduleMatchItem[] = [];
  for (const ev of schedEvents) {
    const comp = ev?.competitions?.[0];
    if (!comp) continue;
    const hComp = comp.competitors?.find((c: any) => c.homeAway === 'home') || comp.competitors?.[0];
    const aComp = comp.competitors?.find((c: any) => c.homeAway === 'away') || comp.competitors?.[1];
    if (!hComp || !aComp) continue;
    const rawDate = ev.date || comp.date || new Date().toISOString();
    const state = comp.status?.type?.state || 'pre';
    const completed = Boolean(comp.status?.type?.completed);
    const ts = new Date(rawDate).getTime();
    const status: 'upcoming' | 'live' | 'finished' =
      state === 'in' ? 'live' : completed || state === 'post' || ts < nowMs - 3 * 3600 * 1000 ? 'finished' : 'upcoming';
    const homeScore = Number(hComp.score?.value ?? hComp.score ?? 0) || 0;
    const awayScore = Number(aComp.score?.value ?? aComp.score ?? 0) || 0;
    const isHome = String(hComp.id || hComp.team?.id || '') === String(espnId);
    const result =
      status === 'finished'
        ? (isHome ? homeScore : awayScore) > (isHome ? awayScore : homeScore)
          ? 'W'
          : (isHome ? homeScore : awayScore) < (isHome ? awayScore : homeScore)
          ? 'L'
          : 'D'
        : undefined;

    parsedMatches.push({
      id: String(ev.id || `${rawDate}-${hComp.team?.id}`),
      date: rawDate.slice(0, 10),
      rawDate,
      timeMorocco: fmtMoroccoTimeClient(rawDate),
      status,
      minute: status === 'live' ? comp.status?.displayClock || 'LIVE' : status === 'finished' ? 'FT' : null,
      competitionId: String(ev.league?.id || comp.league?.id || ''),
      competitionName: getArabicCompetitionName(
        (ev.season?.displayName || ev.league?.name || teamInfo?.defaultLeague?.name || 'مباراة')
          .replace(/\b20\d{2}[-/]\d{2,4}\b/g, '')
          .replace(/\b20\d{2}\b/g, '')
          .trim()
      ),
      competitionLogo: null,
      homeName: getArabicTeamName(hComp.team?.displayName || hComp.team?.name || ''),
      awayName: getArabicTeamName(aComp.team?.displayName || aComp.team?.name || ''),
      homeLogo: hComp.team?.logos?.[0]?.href || hComp.team?.logo || '',
      awayLogo: aComp.team?.logos?.[0]?.href || aComp.team?.logo || '',
      homeScore,
      awayScore,
      venue: comp.venue?.fullName || null,
      result,
    });
  }

  const upcomingMatches = parsedMatches
    .filter((m) => m.status === 'upcoming' || m.status === 'live')
    .sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime())
    .slice(0, 5);

  const recentMatches = parsedMatches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime())
    .slice(0, 5);

  const recMap = new Map<string, number>();
  const recItem = teamInfo?.record?.items?.[0];
  for (const st of recItem?.stats || []) recMap.set(st.name, Number(st.value || 0) || 0);
  for (const cat of statsCats) {
    for (const st of cat?.stats || []) recMap.set(st.name, Number(st.value || 0) || 0);
  }

  const finishedSeason = parsedMatches.filter((m) => m.status === 'finished');
  let wins = recMap.get('wins') ?? 0;
  let draws = recMap.get('ties') ?? recMap.get('draws') ?? 0;
  let losses = recMap.get('losses') ?? 0;
  let played = recMap.get('gamesPlayed') ?? wins + draws + losses;
  let goalsFor = recMap.get('pointsFor') ?? 0;
  let goalsAgainst = recMap.get('pointsAgainst') ?? 0;
  let cleanSheets = recMap.get('cleanSheets') ?? 0;

  if (played === 0 && finishedSeason.length > 0) {
    played = finishedSeason.length;
    wins = finishedSeason.filter((m) => m.result === 'W').length;
    draws = finishedSeason.filter((m) => m.result === 'D').length;
    losses = finishedSeason.filter((m) => m.result === 'L').length;
  }
  if (goalsFor === 0 && goalsAgainst === 0 && finishedSeason.length > 0) {
    for (const fm of finishedSeason) {
      const amHome = normClub(fm.homeName) === normClub(rawName) || normClub(fm.homeName).includes(normClub(teamInfo?.displayName));
      const gf = amHome ? fm.homeScore : fm.awayScore;
      const ga = amHome ? fm.awayScore : fm.homeScore;
      goalsFor += gf;
      goalsAgainst += ga;
      if (ga === 0) cleanSheets++;
    }
  }

  const points = recMap.get('points') ?? wins * 3 + draws;
  const news: TeamNewsItem[] = ((newsJson as any)?.articles || []).slice(0, 10).map((art: any, idx: number) => ({
    id: `espn-news-${art.dataSourceIdentifier || idx}`,
    title: art.headline || '',
    excerpt: art.description || art.headline || '',
    source: 'ESPN',
    url: art.links?.web?.href || '',
    imageUrl: art.images?.[0]?.url || null,
    pubDate: art.published || new Date().toISOString(),
    timeAgo: fmtTimeAgoClient(art.published),
  }));

  let standings: StandingEntry[] = [];
  if (defaultSlug || params.league) {
    try {
      standings = await fetchStandingsDirectFromEspn(defaultSlug || params.league || '');
    } catch {
      standings = [];
    }
  }

  const payload: TeamProfileData = {
    team: {
      id: String(espnId),
      espnId: String(espnId),
      name: teamInfo?.displayName || rawName,
      arabicName: getArabicTeamName(teamInfo?.displayName || rawName),
      shortName: teamInfo?.abbreviation || rawName.slice(0, 3).toUpperCase(),
      logo: teamInfo?.logos?.[0]?.href || params.logo || resolveTeamLogo(rawName),
      color: teamInfo?.color ? `#${teamInfo.color}` : null,
      isNationalTeam: isNational,
      country: teamInfo?.location || '',
      leagueName: getArabicCompetitionName(teamInfo?.defaultLeague?.name || ''),
      leagueId: String(params.league || teamInfo?.defaultLeague?.id || ''),
      leagueSlug: defaultSlug,
      venueName: teamInfo?.venue?.fullName || teamInfo?.franchise?.venue?.fullName || null,
      venueCity: teamInfo?.venue?.address?.city || null,
      coachName,
      standingSummary: teamInfo?.standingSummary || null,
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
      points,
      winRate: played > 0 ? Math.round((wins / played) * 100) : 0,
      cleanSheets,
      avgGoalsFor: played > 0 ? Number((goalsFor / played).toFixed(2)) : 0,
      avgGoalsAgainst: played > 0 ? Number((goalsAgainst / played).toFixed(2)) : 0,
      totalAssists: squad.reduce((acc, p) => acc + p.assists, 0),
      totalShots: squad.reduce((acc, p) => acc + p.shots, 0),
      shotsOnTarget: squad.reduce((acc, p) => acc + p.shotsOnTarget, 0),
      yellowCards: squad.reduce((acc, p) => acc + p.yellowCards, 0),
      redCards: squad.reduce((acc, p) => acc + p.redCards, 0),
      saves: squad.reduce((acc, p) => acc + p.saves, 0),
      form: recentMatches
        .map((m) => m.result)
        .filter((r): r is 'W' | 'D' | 'L' => Boolean(r))
        .slice(0, 5),
    },
    topScorers,
    squad,
    upcomingMatches,
    recentMatches,
    standings,
    news,
  };

  ESPN_TEAM_PROFILE_CACHE.set(key, { data: payload, expiresAt: Date.now() + 5 * 60 * 1000 });
  return payload;
}

const ESPN_COMP_PROFILE_CACHE = new Map<string, { data: CompetitionProfileData; expiresAt: number }>();

export async function fetchCompetitionProfileDirectFromEspn(params: {
  id: string;
  name?: string;
  country?: string;
  logo?: string;
}): Promise<CompetitionProfileData | null> {
  const cacheKey = `${params.id}::${params.name || ''}`;
  const cached = ESPN_COMP_PROFILE_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const slug = resolveClientEspnSlug(params.id, params.name);
  const compInfo = formatCompetitionInfo({
    id: params.id,
    name: params.name || '',
    country: params.country || '',
    logo: params.logo,
  });

  const now = new Date();
  const [standingsRaw, statsJson, scoreboardEvents, newsJson] = await Promise.all([
    fetchStandingsDirectFromEspn(params.id, params.name).catch((): StandingEntry[] => []),
    slug
      ? fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/statistics`, {
          signal: AbortSignal.timeout(6500),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
    slug
      ? Promise.all(
          [-2, -1, 0, 1, 2, 3, 4].map((offset) => {
            const ymd = new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
            return fetch(
              `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/scoreboard?dates=${ymd}`,
              { signal: AbortSignal.timeout(5000) }
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => (Array.isArray(d?.events) ? d.events : []))
              .catch(() => []);
          })
        ).then((batches) => batches.flat())
      : Promise.resolve([]),
    slug
      ? fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/news?limit=15`, {
          signal: AbortSignal.timeout(5500),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  const standings: StandingEntry[] = Array.isArray(standingsRaw) ? standingsRaw : [];

  const parseLeaders = (leaders: any[]): CompetitionLeaderItem[] => {
    if (!Array.isArray(leaders)) return [];
    return leaders
      .filter((l) => l?.athlete?.id && l?.athlete?.displayName)
      .slice(0, 25)
      .map((l) => {
        const a = l.athlete;
        const stats: any[] = Array.isArray(a.statistics) ? a.statistics : [];
        const statVal = (names: string[]) =>
          Number(stats.find((s) => names.includes(String(s?.name || '').toLowerCase()))?.value || 0);
        const tRaw = a.team?.displayName || '';
        const tAr = getArabicTeamName(tRaw);
        return {
          id: String(a.id),
          name: String(a.displayName).trim(),
          photo: `https://a.espncdn.com/i/headshots/soccer/players/full/${a.id}.png`,
          jersey: String(a.jersey || '-'),
          teamId: String(a.team?.id || ''),
          teamName: tAr,
          teamLogo: resolveTeamLogo(tAr, a.team?.logos?.[0]?.href, a.team?.id),
          appearances: statVal(['appearances', 'gamesplayed']),
          goals: statVal(['totalgoals', 'goals']),
          assists: statVal(['goalassists', 'assists']),
        };
      });
  };

  const statsCats: any[] = Array.isArray(statsJson?.stats) ? statsJson.stats : [];
  const topScorers = parseLeaders(
    statsCats.find((c) => String(c?.name || '').toLowerCase().includes('goal'))?.leaders || []
  );
  const topAssists = parseLeaders(
    statsCats.find((c) => String(c?.name || '').toLowerCase().includes('assist'))?.leaders || []
  );

  const allMatches: CompetitionMatchItem[] = [];
  const seenEvIds = new Set<string>();
  for (const ev of scoreboardEvents || []) {
    const eid = String(ev?.id || '');
    if (eid && seenEvIds.has(eid)) continue;
    if (eid) seenEvIds.add(eid);
    const m = mapEspnEventToMatch(ev, {
      id: params.id,
      name: compInfo.competitionName,
      country: compInfo.competitionCountry,
      logo: compInfo.competitionLogo || undefined,
    });
    if (!m) continue;
    allMatches.push({
      id: String(m.id),
      date: m.date,
      rawDate: m.rawDate || m.date,
      timeMorocco: m.time || m.kickoffTime || '00:00',
      status: m.status === 'live' ? 'live' : m.status === 'finished' ? 'finished' : 'upcoming',
      minute: m.minute || null,
      round: m.round || '',
      homeId: String(m.home),
      awayId: String(m.away),
      homeName: m.homeName || '',
      awayName: m.awayName || '',
      homeLogo: m.homeLogo || '',
      awayLogo: m.awayLogo || '',
      homeScore: Number(m.homeScore ?? 0),
      awayScore: Number(m.awayScore ?? 0),
      venue: m.venue || null,
    });
  }

  const liveMatches = allMatches.filter((m) => m.status === 'live');
  const upcomingMatches = allMatches
    .filter((m) => m.status === 'upcoming')
    .sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());
  const recentMatches = allMatches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime());

  const clubs: CompetitionClubChip[] = standings.map((s) => ({
    id: String(s.teamId || ''),
    name: getArabicTeamName(s.teamName),
    logo: resolveTeamLogo(s.teamName, s.teamLogo, s.teamId),
    position: s.position,
  }));

  const totalTeamApps = standings.reduce((acc, s) => acc + (s.played || 0), 0);
  const playedMatches = totalTeamApps > 0 ? Math.round(totalTeamApps / 2) : recentMatches.length;
  const totalGoals =
    standings.reduce((acc, s) => acc + (s.goalsFor || 0), 0) ||
    recentMatches.reduce((acc, m) => acc + m.homeScore + m.awayScore, 0);

  const leaderRow = standings[0] || null;
  const bestAttackRow =
    standings.length > 0 ? [...standings].sort((a, b) => (b.goalsFor || 0) - (a.goalsFor || 0))[0] : null;
  const playedRows = standings.filter((s) => (s.played || 0) > 0);
  const bestDefenseRow =
    playedRows.length > 0 ? [...playedRows].sort((a, b) => (a.goalsAgainst || 0) - (b.goalsAgainst || 0))[0] : null;

  const news: TeamNewsItem[] = (newsJson?.articles || []).map((art: any, idx: number) => ({
    id: `espn-cn-${art.dataSourceIdentifier || idx}`,
    title: art.headline || 'خبر رياضي',
    excerpt: art.description || art.headline || '',
    source: 'ESPN',
    url: art.links?.web?.href || '',
    imageUrl: art.images?.[0]?.url || null,
    pubDate: art.published || new Date().toISOString(),
    timeAgo: fmtTimeAgoClient(art.published),
  }));

  const yr = new Date().getUTCFullYear();
  const payload: CompetitionProfileData = {
    competition: {
      id: params.id,
      name: params.name || compInfo.competitionName,
      arabicName: compInfo.competitionName,
      country: compInfo.competitionCountry,
      type: 'league',
      logo: compInfo.competitionLogo || params.logo || '',
      espnSlug: slug,
      seasonLabel: statsJson?.season?.displayName || `${yr}/${yr + 1}`,
    },
    statistics: {
      teamsCount: clubs.length,
      playedMatches,
      totalGoals,
      avgGoalsPerMatch: playedMatches > 0 ? Number((totalGoals / playedMatches).toFixed(2)) : 0,
      leader: leaderRow
        ? {
            teamName: getArabicTeamName(leaderRow.teamName),
            teamLogo: resolveTeamLogo(leaderRow.teamName, leaderRow.teamLogo, leaderRow.teamId),
            points: leaderRow.points,
            played: leaderRow.played,
          }
        : null,
      bestAttack: bestAttackRow
        ? {
            teamName: getArabicTeamName(bestAttackRow.teamName),
            teamLogo: resolveTeamLogo(bestAttackRow.teamName, bestAttackRow.teamLogo, bestAttackRow.teamId),
            goalsFor: bestAttackRow.goalsFor,
          }
        : null,
      bestDefense: bestDefenseRow
        ? {
            teamName: getArabicTeamName(bestDefenseRow.teamName),
            teamLogo: resolveTeamLogo(bestDefenseRow.teamName, bestDefenseRow.teamLogo, bestDefenseRow.teamId),
            goalsAgainst: bestDefenseRow.goalsAgainst,
          }
        : null,
      topScorer: topScorers[0] || null,
      topAssister: topAssists[0] || null,
    },
    clubs,
    standings,
    topScorers,
    topAssists,
    liveMatches,
    upcomingMatches,
    recentMatches,
    news,
  };

  ESPN_COMP_PROFILE_CACHE.set(cacheKey, { data: payload, expiresAt: Date.now() + 5 * 60 * 1000 });
  return payload;
}

export async function fetchNewsDirectFromEspn(): Promise<LiveNewsArticle[]> {
  try {
    const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/all/news?limit=20', {
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    return (data?.articles || []).map((art: any, idx: number) => ({
      id: `espn-${art.dataSourceIdentifier || idx}`,
      title: art.headline || 'خبر رياضي',
      category: 'كرة القدم العالمية',
      categorySlug: 'all',
      excerpt: art.description || art.headline || '',
      content: [art.description || art.headline || ''],
      imageUrl: art.images?.[0]?.url || '',
      source: 'ESPN Soccer',
      sourceUrl: art.links?.web?.href || '',
      pubDate: art.published || new Date().toISOString(),
      timeAgo: fmtTimeAgoClient(art.published),
      readTime: 'دقيقتان',
      tags: ['كرة القدم'],
      isFeatured: idx === 0,
    }));
  } catch {
    return [];
  }
}
