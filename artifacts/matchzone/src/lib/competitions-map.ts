/**
 * Centralized competition and country localization, flag, and official logo utility.
 * 
 * RULES:
 * 1. NEVER concatenate competition name and country into one string.
 * 2. Keep competitionName, competitionCountry, countryFlag, and competitionLogo separate.
 * 3. Use exact official name from API if no verified Arabic translation exists.
 * 4. Never invent fake names or random translations.
 */

import { SUPPORTED_COMPETITIONS } from './competitions.config';

export interface FormattedCompetition {
  competitionName: string;
  competitionCountry: string;
  countryFlag: string;
  countryFlagUrl?: string | null;
  originalName: string;
  originalCountry: string;
  competitionLogo: string | null;
}

// Verified high-definition official competition logos
export const VERIFIED_COMPETITION_LOGOS: Record<string, string> = {
  // English Premier League
  'premier league': 'https://media.api-sports.io/football/leagues/39.png',
  '39': 'https://media.api-sports.io/football/leagues/39.png',
  '2021': 'https://media.api-sports.io/football/leagues/39.png',
  'eng.1': 'https://media.api-sports.io/football/leagues/39.png',

  // Spanish La Liga (Primera)
  'la liga': 'https://media.api-sports.io/football/leagues/140.png',
  'laliga': 'https://media.api-sports.io/football/leagues/140.png',
  'primera division': 'https://media.api-sports.io/football/leagues/140.png',
  'primera división': 'https://media.api-sports.io/football/leagues/140.png',
  '140': 'https://media.api-sports.io/football/leagues/140.png',
  '2014': 'https://media.api-sports.io/football/leagues/140.png',
  'esp.1': 'https://media.api-sports.io/football/leagues/140.png',

  // Spanish LaLiga 2 (Hypermotion / Segunda)
  'laliga 2': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  'la liga 2': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  'spanish la liga 2': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  'segunda division': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  'الدوري الإسباني الدرجة الثانية': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  '141': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  '1006093784': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',
  'esp.2': 'https://a.espncdn.com/i/leaguelogos/soccer/500/107.png',

  // Italian Serie A
  'serie a': 'https://media.api-sports.io/football/leagues/135.png',
  '135': 'https://media.api-sports.io/football/leagues/135.png',
  '2019': 'https://media.api-sports.io/football/leagues/135.png',
  'ita.1': 'https://media.api-sports.io/football/leagues/135.png',

  // German Bundesliga
  'bundesliga': 'https://media.api-sports.io/football/leagues/78.png',
  '78': 'https://media.api-sports.io/football/leagues/78.png',
  '2002': 'https://media.api-sports.io/football/leagues/78.png',
  'ger.1': 'https://media.api-sports.io/football/leagues/78.png',

  // French Ligue 1
  'ligue 1': 'https://media.api-sports.io/football/leagues/61.png',
  '61': 'https://media.api-sports.io/football/leagues/61.png',
  '2015': 'https://media.api-sports.io/football/leagues/61.png',
  'fra.1': 'https://media.api-sports.io/football/leagues/61.png',

  // Big 5 Domestic Cups & Super Cups
  'copa del rey': 'https://media.api-sports.io/football/leagues/143.png',
  'spanish copa del rey': 'https://media.api-sports.io/football/leagues/143.png',
  'copa de rey': 'https://media.api-sports.io/football/leagues/143.png',
  'كأس ملك إسبانيا': 'https://media.api-sports.io/football/leagues/143.png',
  '143': 'https://media.api-sports.io/football/leagues/143.png',
  'esp.copa_del_rey': 'https://media.api-sports.io/football/leagues/143.png',

  'supercopa de espana': 'https://media.api-sports.io/football/leagues/556.png',
  'supercopa de españa': 'https://media.api-sports.io/football/leagues/556.png',
  'spanish supercopa': 'https://media.api-sports.io/football/leagues/556.png',
  'كأس السوبر الإسباني': 'https://media.api-sports.io/football/leagues/556.png',
  '556': 'https://media.api-sports.io/football/leagues/556.png',
  'esp.super_cup': 'https://media.api-sports.io/football/leagues/556.png',

  'fa cup': 'https://media.api-sports.io/football/leagues/45.png',
  'english fa cup': 'https://media.api-sports.io/football/leagues/45.png',
  'كأس الاتحاد الإنجليزي': 'https://media.api-sports.io/football/leagues/45.png',
  '45': 'https://media.api-sports.io/football/leagues/45.png',
  'eng.fa': 'https://media.api-sports.io/football/leagues/45.png',

  'carabao cup': 'https://media.api-sports.io/football/leagues/48.png',
  'english carabao cup': 'https://media.api-sports.io/football/leagues/48.png',
  'efl cup': 'https://media.api-sports.io/football/leagues/48.png',
  'league cup': 'https://media.api-sports.io/football/leagues/48.png',
  'كأس الرابطة الإنجليزية': 'https://media.api-sports.io/football/leagues/48.png',
  'كأس رابطة المحترفين الإنجليزية': 'https://media.api-sports.io/football/leagues/48.png',
  '48': 'https://media.api-sports.io/football/leagues/48.png',
  'eng.league_cup': 'https://media.api-sports.io/football/leagues/48.png',

  'community shield': 'https://media.api-sports.io/football/leagues/528.png',
  'fa community shield': 'https://media.api-sports.io/football/leagues/528.png',
  'درع المجتمع الإنجليزي': 'https://media.api-sports.io/football/leagues/528.png',
  '528': 'https://media.api-sports.io/football/leagues/528.png',
  'eng.charity': 'https://media.api-sports.io/football/leagues/528.png',

  'coppa italia': 'https://media.api-sports.io/football/leagues/137.png',
  'كأس إيطاليا': 'https://media.api-sports.io/football/leagues/137.png',
  '137': 'https://media.api-sports.io/football/leagues/137.png',
  'ita.coppa_italia': 'https://media.api-sports.io/football/leagues/137.png',

  'supercoppa italiana': 'https://media.api-sports.io/football/leagues/547.png',
  'italian supercoppa': 'https://media.api-sports.io/football/leagues/547.png',
  'كأس السوبر الإيطالي': 'https://media.api-sports.io/football/leagues/547.png',
  '547': 'https://media.api-sports.io/football/leagues/547.png',
  'ita.super_cup': 'https://media.api-sports.io/football/leagues/547.png',

  'dfb-pokal': 'https://media.api-sports.io/football/leagues/81.png',
  'dfb pokal': 'https://media.api-sports.io/football/leagues/81.png',
  'german cup': 'https://media.api-sports.io/football/leagues/81.png',
  'كأس ألمانيا': 'https://media.api-sports.io/football/leagues/81.png',
  '81': 'https://media.api-sports.io/football/leagues/81.png',
  'ger.dfb_pokal': 'https://media.api-sports.io/football/leagues/81.png',

  'dfl-supercup': 'https://media.api-sports.io/football/leagues/529.png',
  'dfl supercup': 'https://media.api-sports.io/football/leagues/529.png',
  'german supercup': 'https://media.api-sports.io/football/leagues/529.png',
  'كأس السوبر الألماني': 'https://media.api-sports.io/football/leagues/529.png',
  '529': 'https://media.api-sports.io/football/leagues/529.png',
  'ger.super_cup': 'https://media.api-sports.io/football/leagues/529.png',

  'coupe de france': 'https://media.api-sports.io/football/leagues/66.png',
  'كأس فرنسا': 'https://media.api-sports.io/football/leagues/66.png',
  '66': 'https://media.api-sports.io/football/leagues/66.png',
  'fra.coupe_de_france': 'https://media.api-sports.io/football/leagues/66.png',

  'trophee des champions': 'https://media.api-sports.io/football/leagues/526.png',
  'trophée des champions': 'https://media.api-sports.io/football/leagues/526.png',
  'كأس السوبر الفرنسي': 'https://media.api-sports.io/football/leagues/526.png',
  '526': 'https://media.api-sports.io/football/leagues/526.png',
  'fra.super_cup': 'https://media.api-sports.io/football/leagues/526.png',

  // European Cups
  'uefa champions league': 'https://media.api-sports.io/football/leagues/2.png',
  'champions league': 'https://media.api-sports.io/football/leagues/2.png',
  '2': 'https://media.api-sports.io/football/leagues/2.png',
  '2001': 'https://media.api-sports.io/football/leagues/2.png',
  'uefa.champions': 'https://media.api-sports.io/football/leagues/2.png',

  'uefa europa league': 'https://media.api-sports.io/football/leagues/3.png',
  'europa league': 'https://media.api-sports.io/football/leagues/3.png',
  '3': 'https://media.api-sports.io/football/leagues/3.png',
  '2146': 'https://media.api-sports.io/football/leagues/3.png',
  'uefa.europa': 'https://media.api-sports.io/football/leagues/3.png',

  'uefa conference league': 'https://media.api-sports.io/football/leagues/848.png',
  'conference league': 'https://media.api-sports.io/football/leagues/848.png',
  '848': 'https://media.api-sports.io/football/leagues/848.png',
  'uefa.europa.conf': 'https://media.api-sports.io/football/leagues/848.png',

  // UEFA Nations League (Official colorful ribbon logo)
  'uefa nations league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',
  'nations league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',
  'دوري الأمم الأوروبية': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',
  'uefa.nations': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',
  '7': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',

  // FIFA Intercontinental Cup & FIFA Club World Cup
  'fifa intercontinental cup': 'https://media.api-sports.io/football/leagues/1168.png',
  'intercontinental cup': 'https://media.api-sports.io/football/leagues/1168.png',
  'كأس القارات للأندية': 'https://media.api-sports.io/football/leagues/1168.png',
  'كاس القارات للاندية': 'https://media.api-sports.io/football/leagues/1168.png',
  'كأس القارات': 'https://media.api-sports.io/football/leagues/1168.png',
  'fifa.intercontinental_cup': 'https://media.api-sports.io/football/leagues/1168.png',
  '1168': 'https://media.api-sports.io/football/leagues/1168.png',

  'fifa club world cup': 'https://media.api-sports.io/football/leagues/15.png',
  'club world cup': 'https://media.api-sports.io/football/leagues/15.png',
  'كأس العالم للأندية': 'https://media.api-sports.io/football/leagues/15.png',
  'كاس العالم للاندية': 'https://media.api-sports.io/football/leagues/15.png',
  'fifa.cwc': 'https://media.api-sports.io/football/leagues/15.png',
  '15': 'https://media.api-sports.io/football/leagues/15.png',

  // FIFA World Cup (Official prestigious trophy logo)
  'fifa world cup': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  'world cup': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  'كأس العالم': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  'fifa.world': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  '1': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  '2000': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',

  // UEFA Euro
  'uefa euro': 'https://media.api-sports.io/football/leagues/4.png',
  'uefa european championship': 'https://media.api-sports.io/football/leagues/4.png',
  'euro': 'https://media.api-sports.io/football/leagues/4.png',
  '4': 'https://media.api-sports.io/football/leagues/4.png',
  '2018': 'https://media.api-sports.io/football/leagues/4.png',
  'uefa.euro': 'https://media.api-sports.io/football/leagues/4.png',

  // Africa Cup of Nations
  'africa cup of nations': 'https://media.api-sports.io/football/leagues/6.png',
  'afcon': 'https://media.api-sports.io/football/leagues/6.png',
  'كأس أمم إفريقيا': 'https://media.api-sports.io/football/leagues/6.png',
  'كأس أمم أفريقيا': 'https://media.api-sports.io/football/leagues/6.png',
  '6': 'https://media.api-sports.io/football/leagues/6.png',
  'caf.nations': 'https://media.api-sports.io/football/leagues/6.png',

  // Brazilian Leagues
  'brazilian serie a': 'https://media.api-sports.io/football/leagues/71.png',
  'serie a brazil': 'https://media.api-sports.io/football/leagues/71.png',
  'brasileirao': 'https://media.api-sports.io/football/leagues/71.png',
  'campeonato brasileiro': 'https://media.api-sports.io/football/leagues/71.png',
  'الدوري البرازيلي': 'https://media.api-sports.io/football/leagues/71.png',
  '71': 'https://media.api-sports.io/football/leagues/71.png',

  // Canadian Leagues
  'northern super league': 'https://media.api-sports.io/football/leagues/1089.png',
  'canadian northern super league': 'https://media.api-sports.io/football/leagues/1089.png',
  'الدوري الكندي للسيدات': 'https://media.api-sports.io/football/leagues/1089.png',

  // CONCACAF Nations League
  'concacaf nations league': 'https://media.api-sports.io/football/leagues/400.png',
  'concacaf': 'https://media.api-sports.io/football/leagues/400.png',
  '400': 'https://media.api-sports.io/football/leagues/400.png',
  'concacaf.nations': 'https://media.api-sports.io/football/leagues/400.png',

  // International Friendlies
  'friendlies': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'friendly': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'international friendlies': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'international friendly': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'fifa.friendly': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'مباريات ودية': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  'مباريات ودية دولية': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',
  '10': 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png',

  // Copa America
  'copa america': 'https://media.api-sports.io/football/leagues/9.png',
  'copa américa': 'https://media.api-sports.io/football/leagues/9.png',
  '9': 'https://media.api-sports.io/football/leagues/9.png',
  'conmebol.america': 'https://media.api-sports.io/football/leagues/9.png',

  // Arab Leagues
  'botola': 'https://media.api-sports.io/football/leagues/200.png',
  'botola pro': 'https://media.api-sports.io/football/leagues/200.png',
  '200': 'https://media.api-sports.io/football/leagues/200.png',
  'الدوري المغربي': 'https://media.api-sports.io/football/leagues/200.png',
  'الدوري المغربي للمحترفين': 'https://media.api-sports.io/football/leagues/200.png',
  'الدوري المغربي الاحترافي': 'https://media.api-sports.io/football/leagues/200.png',
  'البطولة الاحترافية': 'https://media.api-sports.io/football/leagues/200.png',
  '201': 'https://media.api-sports.io/football/leagues/201.png',
  'كأس العرش': 'https://media.api-sports.io/football/leagues/201.png',

  'saudi professional league': 'https://media.api-sports.io/football/leagues/307.png',
  'saudi pro league': 'https://media.api-sports.io/football/leagues/307.png',
  'saudi arabia - pro league': 'https://media.api-sports.io/football/leagues/307.png',
  'saudi-arabian pro league': 'https://media.api-sports.io/football/leagues/307.png',
  'saudi arabian pro league': 'https://media.api-sports.io/football/leagues/307.png',
  'saudi arabia pro league': 'https://media.api-sports.io/football/leagues/307.png',
  'roshn saudi league': 'https://media.api-sports.io/football/leagues/307.png',
  'دوري روشن السعودي': 'https://media.api-sports.io/football/leagues/307.png',
  'الدوري السعودي': 'https://media.api-sports.io/football/leagues/307.png',
  'ksa.1': 'https://media.api-sports.io/football/leagues/307.png',
  '307': 'https://media.api-sports.io/football/leagues/307.png',
  '308': 'https://media.api-sports.io/football/leagues/308.png',

  'egyptian premier league': 'https://media.api-sports.io/football/leagues/233.png',
  'الدوري المصري': 'https://media.api-sports.io/football/leagues/233.png',
  'الدوري المصري الممتاز': 'https://media.api-sports.io/football/leagues/233.png',
  '233': 'https://media.api-sports.io/football/leagues/233.png',

  'qatar stars league': 'https://media.api-sports.io/football/leagues/305.png',
  'stars league': 'https://media.api-sports.io/football/leagues/305.png',
  'دوري نجوم قطر': 'https://media.api-sports.io/football/leagues/305.png',
  '305': 'https://media.api-sports.io/football/leagues/305.png',

  'uae pro league': 'https://media.api-sports.io/football/leagues/301.png',
  'adnoc pro league': 'https://media.api-sports.io/football/leagues/301.png',
  'دوري أدنوك للمحترفين': 'https://media.api-sports.io/football/leagues/301.png',
  '301': 'https://media.api-sports.io/football/leagues/301.png',

  'tunisian ligue 1': 'https://media.api-sports.io/football/leagues/202.png',
  'ligue 1 tunisia': 'https://media.api-sports.io/football/leagues/202.png',
  'الرابطة التونسية المحترفة الأولى': 'https://media.api-sports.io/football/leagues/202.png',
  '202': 'https://media.api-sports.io/football/leagues/202.png',

  'algerian ligue 1': 'https://media.api-sports.io/football/leagues/186.png',
  'ligue 1 algeria': 'https://media.api-sports.io/football/leagues/186.png',
  'الرابطة الجزائرية المحترفة الأولى': 'https://media.api-sports.io/football/leagues/186.png',
  '186': 'https://media.api-sports.io/football/leagues/186.png',

  'caf champions league': 'https://media.api-sports.io/football/leagues/12.png',
  'دوري أبطال إفريقيا': 'https://media.api-sports.io/football/leagues/12.png',
  '12': 'https://media.api-sports.io/football/leagues/12.png',

  'caf confederation cup': 'https://media.api-sports.io/football/leagues/20.png',
  'كأس الكونفيدرالية الإفريقية': 'https://media.api-sports.io/football/leagues/20.png',
  '20': 'https://media.api-sports.io/football/leagues/20.png',

  'afc champions league elite': 'https://media.api-sports.io/football/leagues/17.png',
  'afc champions league two': 'https://media.api-sports.io/football/leagues/18.png',
  'afc champions league 2': 'https://media.api-sports.io/football/leagues/18.png',
  'afc champions league': 'https://media.api-sports.io/football/leagues/17.png',
  'دوري أبطال آسيا للنخبة': 'https://media.api-sports.io/football/leagues/17.png',
  'دوري أبطال آسيا 2': 'https://media.api-sports.io/football/leagues/18.png',
  'دوري أبطال آسيا': 'https://media.api-sports.io/football/leagues/17.png',
  '17': 'https://media.api-sports.io/football/leagues/17.png',
  '18': 'https://media.api-sports.io/football/leagues/18.png',
  'uefa super cup': 'https://media.api-sports.io/football/leagues/531.png',
  'كأس السوبر الأوروبي': 'https://media.api-sports.io/football/leagues/531.png',
  '531': 'https://media.api-sports.io/football/leagues/531.png',
  'uefa.super': 'https://media.api-sports.io/football/leagues/531.png',

  // Additional Major European Leagues & Cups
  'primeira liga': 'https://media.api-sports.io/football/leagues/94.png',
  'portuguese primeira liga': 'https://media.api-sports.io/football/leagues/94.png',
  'liga portugal': 'https://media.api-sports.io/football/leagues/94.png',
  'الدوري البرتغالي الممتاز': 'https://media.api-sports.io/football/leagues/94.png',
  'الدوري البرتغالي': 'https://media.api-sports.io/football/leagues/94.png',
  'por.1': 'https://media.api-sports.io/football/leagues/94.png',
  '94': 'https://media.api-sports.io/football/leagues/94.png',

  'eredivisie': 'https://media.api-sports.io/football/leagues/88.png',
  'dutch eredivisie': 'https://media.api-sports.io/football/leagues/88.png',
  'الدوري الهولندي الممتاز': 'https://media.api-sports.io/football/leagues/88.png',
  'الدوري الهولندي': 'https://media.api-sports.io/football/leagues/88.png',
  'ned.1': 'https://media.api-sports.io/football/leagues/88.png',
  '88': 'https://media.api-sports.io/football/leagues/88.png',

  'super lig': 'https://media.api-sports.io/football/leagues/203.png',
  'süper lig': 'https://media.api-sports.io/football/leagues/203.png',
  'turkish super lig': 'https://media.api-sports.io/football/leagues/203.png',
  'الدوري التركي الممتاز': 'https://media.api-sports.io/football/leagues/203.png',
  'الدوري التركي': 'https://media.api-sports.io/football/leagues/203.png',
  'tur.1': 'https://media.api-sports.io/football/leagues/203.png',
  '203': 'https://media.api-sports.io/football/leagues/203.png',

  'turkish cup': 'https://media.api-sports.io/football/leagues/206.png',
  'كأس تركيا': 'https://media.api-sports.io/football/leagues/206.png',
  '206': 'https://media.api-sports.io/football/leagues/206.png',

  'belgian pro league': 'https://media.api-sports.io/football/leagues/144.png',
  'jupiler pro league': 'https://media.api-sports.io/football/leagues/144.png',
  'الدوري البلجيكي الممتاز': 'https://media.api-sports.io/football/leagues/144.png',
  'الدوري البلجيكي': 'https://media.api-sports.io/football/leagues/144.png',
  'bel.1': 'https://media.api-sports.io/football/leagues/144.png',
  '144': 'https://media.api-sports.io/football/leagues/144.png',

  'scottish premiership': 'https://media.api-sports.io/football/leagues/179.png',
  'scottish premier league': 'https://media.api-sports.io/football/leagues/179.png',
  'الدوري الاسكتلندي الممتاز': 'https://media.api-sports.io/football/leagues/179.png',
  'الدوري الاسكتلندي': 'https://media.api-sports.io/football/leagues/179.png',
  'sco.1': 'https://media.api-sports.io/football/leagues/179.png',
  '179': 'https://media.api-sports.io/football/leagues/179.png',

  'super league greece': 'https://media.api-sports.io/football/leagues/197.png',
  'greek super league': 'https://media.api-sports.io/football/leagues/197.png',
  'الدوري اليوناني الممتاز': 'https://media.api-sports.io/football/leagues/197.png',
  'الدوري اليوناني': 'https://media.api-sports.io/football/leagues/197.png',
  'gre.1': 'https://media.api-sports.io/football/leagues/197.png',
  '197': 'https://media.api-sports.io/football/leagues/197.png',

  'liga profesional argentina': 'https://media.api-sports.io/football/leagues/128.png',
  'argentine liga profesional': 'https://media.api-sports.io/football/leagues/128.png',
  'الدوري الأرجنتيني': 'https://media.api-sports.io/football/leagues/128.png',
  'arg.1': 'https://media.api-sports.io/football/leagues/128.png',
  '128': 'https://media.api-sports.io/football/leagues/128.png',

  'saudi super cup': 'https://media.api-sports.io/football/leagues/826.png',
  'كأس السوبر السعودي': 'https://media.api-sports.io/football/leagues/826.png',
  '826': 'https://media.api-sports.io/football/leagues/826.png',

  'afc asian cup': 'https://media.api-sports.io/football/leagues/7.png',
  'كأس آسيا': 'https://media.api-sports.io/football/leagues/7.png',
  '24': 'https://media.api-sports.io/football/leagues/7.png',
  'concacaf champions cup': 'https://media.api-sports.io/football/leagues/16.png',
  'concacaf.champions': 'https://media.api-sports.io/football/leagues/16.png',
  '16': 'https://media.api-sports.io/football/leagues/16.png',

  // Additional Arab Cups & Leagues
  'egypt cup': 'https://media.api-sports.io/football/leagues/234.png',
  'كأس مصر': 'https://media.api-sports.io/football/leagues/234.png',
  '234': 'https://media.api-sports.io/football/leagues/234.png',
  'algerian cup': 'https://media.api-sports.io/football/leagues/187.png',
  'كأس الجزائر': 'https://media.api-sports.io/football/leagues/187.png',
  '187': 'https://media.api-sports.io/football/leagues/187.png',
  'tunisian cup': 'https://media.api-sports.io/football/leagues/204.png',
  'كأس تونس': 'https://media.api-sports.io/football/leagues/204.png',
  '204': 'https://media.api-sports.io/football/leagues/204.png',
  'amir cup': 'https://media.api-sports.io/football/leagues/306.png',
  'كأس أمير قطر': 'https://media.api-sports.io/football/leagues/306.png',
  '306': 'https://media.api-sports.io/football/leagues/306.png',
  'uae president cup': 'https://media.api-sports.io/football/leagues/302.png',
  'كأس رئيس الدولة الإماراتي': 'https://media.api-sports.io/football/leagues/302.png',
  '302': 'https://media.api-sports.io/football/leagues/302.png',
  'jordanian pro league': 'https://media.api-sports.io/football/leagues/297.png',
  'دوري المحترفين الأردني': 'https://media.api-sports.io/football/leagues/297.png',
  '297': 'https://media.api-sports.io/football/leagues/297.png',
  'iraq stars league': 'https://media.api-sports.io/football/leagues/542.png',
  'دوري نجوم العراق': 'https://media.api-sports.io/football/leagues/542.png',
  '542': 'https://media.api-sports.io/football/leagues/542.png',
  'kuwait premier league': 'https://media.api-sports.io/football/leagues/316.png',
  'الدوري الكويتي الممتاز': 'https://media.api-sports.io/football/leagues/316.png',
  '316': 'https://media.api-sports.io/football/leagues/316.png',

  // Americas, 2nd Tiers & World Cup Qualifiers
  'major league soccer': 'https://media.api-sports.io/football/leagues/253.png',
  'mls': 'https://media.api-sports.io/football/leagues/253.png',
  'usa.1': 'https://media.api-sports.io/football/leagues/253.png',
  '253': 'https://media.api-sports.io/football/leagues/253.png',
  'conmebol libertadores': 'https://media.api-sports.io/football/leagues/13.png',
  'copa libertadores': 'https://media.api-sports.io/football/leagues/13.png',
  'conmebol.libertadores': 'https://media.api-sports.io/football/leagues/13.png',
  '13': 'https://media.api-sports.io/football/leagues/13.png',
  'efl championship': 'https://media.api-sports.io/football/leagues/40.png',
  'championship': 'https://media.api-sports.io/football/leagues/40.png',
  'eng.2': 'https://media.api-sports.io/football/leagues/40.png',
  '40': 'https://media.api-sports.io/football/leagues/40.png',
  '29': 'https://media.api-sports.io/football/leagues/29.png',
  '30': 'https://media.api-sports.io/football/leagues/30.png',
  '32': 'https://media.api-sports.io/football/leagues/32.png',
  '34': 'https://media.api-sports.io/football/leagues/34.png',

  // Expanded World & Continental Competitions
  'liga mx': 'https://media.api-sports.io/football/leagues/262.png',
  'mex.1': 'https://media.api-sports.io/football/leagues/262.png',
  '262': 'https://media.api-sports.io/football/leagues/262.png',
  'conmebol sudamericana': 'https://media.api-sports.io/football/leagues/11.png',
  'copa sudamericana': 'https://media.api-sports.io/football/leagues/11.png',
  'conmebol.sudamericana': 'https://media.api-sports.io/football/leagues/11.png',
  '11': 'https://media.api-sports.io/football/leagues/11.png',
  'concacaf gold cup': 'https://media.api-sports.io/football/leagues/22.png',
  'concacaf.gold': 'https://media.api-sports.io/football/leagues/22.png',
  '22': 'https://media.api-sports.io/football/leagues/22.png',
  'fifa arab cup': 'https://media.api-sports.io/football/leagues/28.png',
  'arab cup': 'https://media.api-sports.io/football/leagues/28.png',
  'fifa.arab': 'https://media.api-sports.io/football/leagues/28.png',
  '28': 'https://media.api-sports.io/football/leagues/28.png',
  'olympic football tournament': 'https://media.api-sports.io/football/leagues/480.png',
  'olympic football': 'https://media.api-sports.io/football/leagues/480.png',
  'fifa.olympics': 'https://media.api-sports.io/football/leagues/480.png',
  '480': 'https://media.api-sports.io/football/leagues/480.png',
  'swiss super league': 'https://media.api-sports.io/football/leagues/207.png',
  'sui.1': 'https://media.api-sports.io/football/leagues/207.png',
  '207': 'https://media.api-sports.io/football/leagues/207.png',
  'austrian bundesliga': 'https://media.api-sports.io/football/leagues/218.png',
  'aut.1': 'https://media.api-sports.io/football/leagues/218.png',
  '218': 'https://media.api-sports.io/football/leagues/218.png',
  'danish superliga': 'https://media.api-sports.io/football/leagues/119.png',
  'den.1': 'https://media.api-sports.io/football/leagues/119.png',
  '119': 'https://media.api-sports.io/football/leagues/119.png',
  'norwegian eliteserien': 'https://media.api-sports.io/football/leagues/103.png',
  'eliteserien': 'https://media.api-sports.io/football/leagues/103.png',
  'nor.1': 'https://media.api-sports.io/football/leagues/103.png',
  '103': 'https://media.api-sports.io/football/leagues/103.png',
  'swedish allsvenskan': 'https://media.api-sports.io/football/leagues/113.png',
  'allsvenskan': 'https://media.api-sports.io/football/leagues/113.png',
  'swe.1': 'https://media.api-sports.io/football/leagues/113.png',
  '113': 'https://media.api-sports.io/football/leagues/113.png',
  'j1 league': 'https://media.api-sports.io/football/leagues/98.png',
  'jpn.1': 'https://media.api-sports.io/football/leagues/98.png',
  '98': 'https://media.api-sports.io/football/leagues/98.png',
  'k league 1': 'https://media.api-sports.io/football/leagues/292.png',
  'kor.1': 'https://media.api-sports.io/football/leagues/292.png',
  '292': 'https://media.api-sports.io/football/leagues/292.png',
  'a-league men': 'https://media.api-sports.io/football/leagues/188.png',
  'a-league': 'https://media.api-sports.io/football/leagues/188.png',
  'aus.1': 'https://media.api-sports.io/football/leagues/188.png',
  '188': 'https://media.api-sports.io/football/leagues/188.png',
};

// Verified Arabic mappings for major international and club competitions
const VERIFIED_ARABIC_COMPETITIONS: Record<string, { arabicName: string; defaultCountry: string }> = {
  // English Leagues
  'premier league': { arabicName: 'الدوري الإنجليزي الممتاز', defaultCountry: 'إنجلترا' },
  'english fa cup': { arabicName: 'كأس الاتحاد الإنجليزي', defaultCountry: 'إنجلترا' },
  'fa cup': { arabicName: 'كأس الاتحاد الإنجليزي', defaultCountry: 'إنجلترا' },
  'english carabao cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'english efl cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'english league cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'efl cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'carabao cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'league cup': { arabicName: 'كأس الرابطة الإنجليزية', defaultCountry: 'إنجلترا' },
  'english fa community shield': { arabicName: 'درع المجتمع الإنجليزي', defaultCountry: 'إنجلترا' },
  'community shield': { arabicName: 'درع المجتمع الإنجليزي', defaultCountry: 'إنجلترا' },

  // Spanish Leagues
  'la liga 2': { arabicName: 'الدوري الإسباني الدرجة الثانية', defaultCountry: 'إسبانيا' },
  'laliga 2': { arabicName: 'الدوري الإسباني الدرجة الثانية', defaultCountry: 'إسبانيا' },
  'segunda division': { arabicName: 'الدوري الإسباني الدرجة الثانية', defaultCountry: 'إسبانيا' },
  'la liga': { arabicName: 'الدوري الإسباني', defaultCountry: 'إسبانيا' },
  'laliga': { arabicName: 'الدوري الإسباني', defaultCountry: 'إسبانيا' },
  'primera division': { arabicName: 'الدوري الإسباني', defaultCountry: 'إسبانيا' },
  'primera división': { arabicName: 'الدوري الإسباني', defaultCountry: 'إسبانيا' },
  'spanish copa del rey': { arabicName: 'كأس ملك إسبانيا', defaultCountry: 'إسبانيا' },
  'copa del rey': { arabicName: 'كأس ملك إسبانيا', defaultCountry: 'إسبانيا' },
  'copa de rey': { arabicName: 'كأس ملك إسبانيا', defaultCountry: 'إسبانيا' },
  'spanish supercopa': { arabicName: 'كأس السوبر الإسباني', defaultCountry: 'إسبانيا' },
  'supercopa de espana': { arabicName: 'كأس السوبر الإسباني', defaultCountry: 'إسبانيا' },
  'supercopa de españa': { arabicName: 'كأس السوبر الإسباني', defaultCountry: 'إسبانيا' },

  // Italian Leagues
  'serie a': { arabicName: 'الدوري الإيطالي', defaultCountry: 'إيطاليا' },
  'italian coppa italia': { arabicName: 'كأس إيطاليا', defaultCountry: 'إيطاليا' },
  'coppa italia': { arabicName: 'كأس إيطاليا', defaultCountry: 'إيطاليا' },
  'italian supercoppa': { arabicName: 'كأس السوبر الإيطالي', defaultCountry: 'إيطاليا' },
  'supercoppa italiana': { arabicName: 'كأس السوبر الإيطالي', defaultCountry: 'إيطاليا' },

  // Brazilian Leagues
  'brasileirao': { arabicName: 'الدوري البرازيلي', defaultCountry: 'البرازيل' },
  'brazilian serie a': { arabicName: 'الدوري البرازيلي', defaultCountry: 'البرازيل' },
  'campeonato brasileiro': { arabicName: 'الدوري البرازيلي', defaultCountry: 'البرازيل' },
  'serie a brazil': { arabicName: 'الدوري البرازيلي', defaultCountry: 'البرازيل' },
  'brazil serie a': { arabicName: 'الدوري البرازيلي', defaultCountry: 'البرازيل' },

  // Canadian Leagues
  'northern super league': { arabicName: 'الدوري الكندي للسيدات', defaultCountry: 'كندا' },
  'canadian northern super league': { arabicName: 'الدوري الكندي للسيدات', defaultCountry: 'كندا' },
  'canadian premier league': { arabicName: 'الدوري الكندي الممتاز', defaultCountry: 'كندا' },

  // German Leagues
  'bundesliga': { arabicName: 'الدوري الألماني', defaultCountry: 'ألمانيا' },
  'german dfb pokal': { arabicName: 'كأس ألمانيا', defaultCountry: 'ألمانيا' },
  'german dfb-pokal': { arabicName: 'كأس ألمانيا', defaultCountry: 'ألمانيا' },
  'german cup': { arabicName: 'كأس ألمانيا', defaultCountry: 'ألمانيا' },
  'dfb pokal': { arabicName: 'كأس ألمانيا', defaultCountry: 'ألمانيا' },
  'dfb-pokal': { arabicName: 'كأس ألمانيا', defaultCountry: 'ألمانيا' },
  'german supercup': { arabicName: 'كأس السوبر الألماني', defaultCountry: 'ألمانيا' },
  'dfl-supercup': { arabicName: 'كأس السوبر الألماني', defaultCountry: 'ألمانيا' },
  'dfl supercup': { arabicName: 'كأس السوبر الألماني', defaultCountry: 'ألمانيا' },

  // French Leagues
  'ligue 1': { arabicName: 'الدوري الفرنسي', defaultCountry: 'فرنسا' },
  'french coupe de france': { arabicName: 'كأس فرنسا', defaultCountry: 'فرنسا' },
  'coupe de france': { arabicName: 'كأس فرنسا', defaultCountry: 'فرنسا' },
  'french trophee des champions': { arabicName: 'كأس السوبر الفرنسي', defaultCountry: 'فرنسا' },
  'trophée des champions': { arabicName: 'كأس السوبر الفرنسي', defaultCountry: 'فرنسا' },
  'trophee des champions': { arabicName: 'كأس السوبر الفرنسي', defaultCountry: 'فرنسا' },

  // European Club Competitions
  'uefa champions league': { arabicName: 'دوري أبطال أوروبا', defaultCountry: 'أوروبا' },
  'champions league': { arabicName: 'دوري أبطال أوروبا', defaultCountry: 'أوروبا' },
  'uefa europa league': { arabicName: 'الدوري الأوروبي', defaultCountry: 'أوروبا' },
  'europa league': { arabicName: 'الدوري الأوروبي', defaultCountry: 'أوروبا' },
  'uefa conference league': { arabicName: 'دوري المؤتمر الأوروبي', defaultCountry: 'أوروبا' },
  'uefa europa conference league': { arabicName: 'دوري المؤتمر الأوروبي', defaultCountry: 'أوروبا' },
  'conference league': { arabicName: 'دوري المؤتمر الأوروبي', defaultCountry: 'أوروبا' },
  'uefa super cup': { arabicName: 'كأس السوبر الأوروبي', defaultCountry: 'أوروبا' },

  // National Teams / International Competitions
  'fifa world cup': { arabicName: 'كأس العالم', defaultCountry: 'دولي' },
  'world cup': { arabicName: 'كأس العالم', defaultCountry: 'دولي' },
  'fifa world cup qualification': { arabicName: 'تصفيات كأس العالم', defaultCountry: 'دولي' },
  'concacaf nations league': { arabicName: 'دوري أمم الكونكاكاف', defaultCountry: 'أمريكا الشمالية' },
  'concacaf gold cup': { arabicName: 'كأس الكونكاكاف الذهبية', defaultCountry: 'أمريكا الشمالية' },
  'concacaf': { arabicName: 'بطولة الكونكاكاف', defaultCountry: 'أمريكا الشمالية' },
  'uefa nations league': { arabicName: 'دوري الأمم الأوروبية', defaultCountry: 'أوروبا' },
  'nations league': { arabicName: 'دوري الأمم الأوروبية', defaultCountry: 'أوروبا' },
  'uefa euro': { arabicName: 'كأس أمم أوروبا', defaultCountry: 'أوروبا' },
  'uefa european championship': { arabicName: 'كأس أمم أوروبا', defaultCountry: 'أوروبا' },
  'euro': { arabicName: 'كأس أمم أوروبا', defaultCountry: 'أوروبا' },
  'africa cup of nations': { arabicName: 'كأس أمم إفريقيا', defaultCountry: 'إفريقيا' },
  'africa cup of nations qualifying': { arabicName: 'كأس أمم إفريقيا', defaultCountry: 'إفريقيا' },
  'afcon': { arabicName: 'كأس أمم إفريقيا', defaultCountry: 'إفريقيا' },
  'afcon qualifying': { arabicName: 'كأس أمم إفريقيا', defaultCountry: 'إفريقيا' },
  'caf african nations championship': { arabicName: 'كأس أمم إفريقيا', defaultCountry: 'إفريقيا' },
  'copa america': { arabicName: 'كوبا أمريكا', defaultCountry: 'أمريكا الجنوبية' },
  'copa américa': { arabicName: 'كوبا أمريكا', defaultCountry: 'أمريكا الجنوبية' },
  'afc asian cup': { arabicName: 'كأس آسيا', defaultCountry: 'آسيا' },
  'asian cup': { arabicName: 'كأس آسيا', defaultCountry: 'آسيا' },
  'caf champions league': { arabicName: 'دوري أبطال إفريقيا', defaultCountry: 'إفريقيا' },
  'caf confederation cup': { arabicName: 'كأس الكونفيدرالية الإفريقية', defaultCountry: 'إفريقيا' },
  'afc champions league elite': { arabicName: 'دوري أبطال آسيا للنخبة', defaultCountry: 'آسيا' },
  'afc champions league two': { arabicName: 'دوري أبطال آسيا 2', defaultCountry: 'آسيا' },
  'afc champions league 2': { arabicName: 'دوري أبطال آسيا 2', defaultCountry: 'آسيا' },
  'afc champions league': { arabicName: 'دوري أبطال آسيا للنخبة', defaultCountry: 'آسيا' },
  'afc cup': { arabicName: 'كأس الاتحاد الآسيوي', defaultCountry: 'آسيا' },
  'concacaf champions cup': { arabicName: 'كأس أبطال الكونكاكاف', defaultCountry: 'أمريكا الشمالية' },
  'concacaf champions league': { arabicName: 'كأس أبطال الكونكاكاف', defaultCountry: 'أمريكا الشمالية' },
  'fifa intercontinental cup': { arabicName: 'كأس القارات للأندية', defaultCountry: 'دولي' },
  'intercontinental cup': { arabicName: 'كأس القارات للأندية', defaultCountry: 'دولي' },
  'كأس القارات للأندية': { arabicName: 'كأس القارات للأندية', defaultCountry: 'دولي' },
  'كأس القارات': { arabicName: 'كأس القارات للأندية', defaultCountry: 'دولي' },
  'fifa club world cup': { arabicName: 'كأس العالم للأندية', defaultCountry: 'دولي' },
  'club world cup': { arabicName: 'كأس العالم للأندية', defaultCountry: 'دولي' },
  'كأس العالم للأندية': { arabicName: 'كأس العالم للأندية', defaultCountry: 'دولي' },
  'friendlies': { arabicName: 'مباريات ودية دولية', defaultCountry: 'دولي' },
  'international friendlies': { arabicName: 'مباريات ودية دولية', defaultCountry: 'دولي' },

  // Arab Leagues
  'saudi professional league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'saudi pro league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'saudi arabia - pro league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'saudi-arabian pro league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'saudi arabian pro league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'saudi arabia pro league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'roshn saudi league': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'الدوري السعودي': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'دوري روشن السعودي': { arabicName: 'دوري روشن السعودي', defaultCountry: 'السعودية' },
  'king cup': { arabicName: 'كأس خادم الحرمين الشريفين', defaultCountry: 'السعودية' },
  'kings cup': { arabicName: 'كأس خادم الحرمين الشريفين', defaultCountry: 'السعودية' },
  'botola': { arabicName: 'الدوري المغربي الاحترافي (البطولة إنوي)', defaultCountry: 'المغرب' },
  'botola pro': { arabicName: 'الدوري المغربي الاحترافي (البطولة إنوي)', defaultCountry: 'المغرب' },
  'botola pro inwi': { arabicName: 'الدوري المغربي الاحترافي (البطولة إنوي)', defaultCountry: 'المغرب' },
  'moroccan throne cup': { arabicName: 'كأس العرش المغربي', defaultCountry: 'المغرب' },
  'throne cup': { arabicName: 'كأس العرش المغربي', defaultCountry: 'المغرب' },
  'egyptian premier league': { arabicName: 'الدوري المصري الممتاز', defaultCountry: 'مصر' },
  'egypt cup': { arabicName: 'كأس مصر', defaultCountry: 'مصر' },
  'qatar stars league': { arabicName: 'دوري نجوم قطر', defaultCountry: 'قطر' },
  'stars league': { arabicName: 'دوري نجوم قطر', defaultCountry: 'قطر' },
  'emir of qatar cup': { arabicName: 'كأس أمير قطر', defaultCountry: 'قطر' },
  'uae pro league': { arabicName: 'دوري أدنوك للمحترفين', defaultCountry: 'الإمارات' },
  'adnoc pro league': { arabicName: 'دوري أدنوك للمحترفين', defaultCountry: 'الإمارات' },
  'uae president cup': { arabicName: 'كأس رئيس دولة الإمارات', defaultCountry: 'الإمارات' },
  'tunisian ligue 1': { arabicName: 'الرابطة التونسية المحترفة الأولى', defaultCountry: 'تونس' },
  'ligue 1 tunisia': { arabicName: 'الرابطة التونسية المحترفة الأولى', defaultCountry: 'تونس' },
  'الدوري التونسي': { arabicName: 'الرابطة التونسية المحترفة الأولى', defaultCountry: 'تونس' },
  'algerian ligue 1': { arabicName: 'الرابطة الجزائرية المحترفة الأولى', defaultCountry: 'الجزائر' },
  'ligue 1 algeria': { arabicName: 'الرابطة الجزائرية المحترفة الأولى', defaultCountry: 'الجزائر' },
  'الدوري الجزائري': { arabicName: 'الرابطة الجزائرية المحترفة الأولى', defaultCountry: 'الجزائر' },
  'البطولة الوطنية الاحترافية': { arabicName: 'الدوري المغربي الاحترافي (البطولة إنوي)', defaultCountry: 'المغرب' },
  'الدوري المصري': { arabicName: 'الدوري المصري الممتاز', defaultCountry: 'مصر' },
  'الدوري الإماراتي': { arabicName: 'دوري أدنوك للمحترفين', defaultCountry: 'الإمارات' },
  'saudi super cup': { arabicName: 'كأس السوبر السعودي', defaultCountry: 'السعودية' },
  'كأس السوبر السعودي': { arabicName: 'كأس السوبر السعودي', defaultCountry: 'السعودية' },
  'السوبر السعودي': { arabicName: 'كأس السوبر السعودي', defaultCountry: 'السعودية' },
  'السوبر الإيطالي': { arabicName: 'كأس السوبر الإيطالي', defaultCountry: 'إيطاليا' },
  'السوبر الإسباني': { arabicName: 'كأس السوبر الإسباني', defaultCountry: 'إسبانيا' },

  // Additional Major European & Americas Leagues
  'primeira liga': { arabicName: 'الدوري البرتغالي الممتاز', defaultCountry: 'البرتغال' },
  'portuguese primeira liga': { arabicName: 'الدوري البرتغالي الممتاز', defaultCountry: 'البرتغال' },
  'liga portugal': { arabicName: 'الدوري البرتغالي الممتاز', defaultCountry: 'البرتغال' },
  'الدوري البرتغالي': { arabicName: 'الدوري البرتغالي الممتاز', defaultCountry: 'البرتغال' },
  'eredivisie': { arabicName: 'الدوري الهولندي الممتاز', defaultCountry: 'هولندا' },
  'dutch eredivisie': { arabicName: 'الدوري الهولندي الممتاز', defaultCountry: 'هولندا' },
  'الدوري الهولندي': { arabicName: 'الدوري الهولندي الممتاز', defaultCountry: 'هولندا' },
  'super lig': { arabicName: 'الدوري التركي الممتاز', defaultCountry: 'تركيا' },
  'süper lig': { arabicName: 'الدوري التركي الممتاز', defaultCountry: 'تركيا' },
  'turkish super lig': { arabicName: 'الدوري التركي الممتاز', defaultCountry: 'تركيا' },
  'الدوري التركي': { arabicName: 'الدوري التركي الممتاز', defaultCountry: 'تركيا' },
  'turkish cup': { arabicName: 'كأس تركيا', defaultCountry: 'تركيا' },
  'كأس تركيا': { arabicName: 'كأس تركيا', defaultCountry: 'تركيا' },
  'algerian cup': { arabicName: 'كأس الجزائر', defaultCountry: 'الجزائر' },
  'tunisian cup': { arabicName: 'كأس تونس', defaultCountry: 'تونس' },
  'amir cup': { arabicName: 'كأس أمير قطر', defaultCountry: 'قطر' },
  'jordanian pro league': { arabicName: 'دوري المحترفين الأردني', defaultCountry: 'الأردن' },
  'iraq stars league': { arabicName: 'دوري نجوم العراق', defaultCountry: 'العراق' },
  'kuwait premier league': { arabicName: 'الدوري الكويتي الممتاز', defaultCountry: 'الكويت' },
  'major league soccer': { arabicName: 'الدوري الأمريكي (MLS)', defaultCountry: 'الولايات المتحدة' },
  'mls': { arabicName: 'الدوري الأمريكي (MLS)', defaultCountry: 'الولايات المتحدة' },
  'conmebol libertadores': { arabicName: 'كوبا ليبرتادوريس', defaultCountry: 'أمريكا الجنوبية' },
  'copa libertadores': { arabicName: 'كوبا ليبرتادوريس', defaultCountry: 'أمريكا الجنوبية' },
  'efl championship': { arabicName: 'دوري البطولة الإنجليزية (تشامبيونشيب)', defaultCountry: 'إنجلترا' },
  'championship': { arabicName: 'دوري البطولة الإنجليزية (تشامبيونشيب)', defaultCountry: 'إنجلترا' },
  'world cup qualification africa': { arabicName: 'تصفيات كأس العالم - إفريقيا', defaultCountry: 'إفريقيا' },
  'world cup qualification europe': { arabicName: 'تصفيات كأس العالم - أوروبا', defaultCountry: 'أوروبا' },
  'world cup qualification asia': { arabicName: 'تصفيات كأس العالم - آسيا', defaultCountry: 'آسيا' },
  'world cup qualification south america': { arabicName: 'تصفيات كأس العالم - أمريكا الجنوبية', defaultCountry: 'أمريكا الجنوبية' },
  'belgian pro league': { arabicName: 'الدوري البلجيكي الممتاز', defaultCountry: 'بلجيكا' },
  'jupiler pro league': { arabicName: 'الدوري البلجيكي الممتاز', defaultCountry: 'بلجيكا' },
  'الدوري البلجيكي': { arabicName: 'الدوري البلجيكي الممتاز', defaultCountry: 'بلجيكا' },
  'scottish premiership': { arabicName: 'الدوري الاسكتلندي الممتاز', defaultCountry: 'اسكتلندا' },
  'scottish premier league': { arabicName: 'الدوري الاسكتلندي الممتاز', defaultCountry: 'اسكتلندا' },
  'الدوري الاسكتلندي': { arabicName: 'الدوري الاسكتلندي الممتاز', defaultCountry: 'اسكتلندا' },
  'super league greece': { arabicName: 'الدوري اليوناني الممتاز', defaultCountry: 'اليونان' },
  'greek super league': { arabicName: 'الدوري اليوناني الممتاز', defaultCountry: 'اليونان' },
  'الدوري اليوناني': { arabicName: 'الدوري اليوناني الممتاز', defaultCountry: 'اليونان' },
  'liga profesional argentina': { arabicName: 'الدوري الأرجنتيني', defaultCountry: 'الأرجنتين' },
  'argentine liga profesional': { arabicName: 'الدوري الأرجنتيني', defaultCountry: 'الأرجنتين' },
  'الدوري الأرجنتيني': { arabicName: 'الدوري الأرجنتيني', defaultCountry: 'الأرجنتين' },
  'liga mx': { arabicName: 'الدوري المكسيكي (Liga MX)', defaultCountry: 'المكسيك' },
  'conmebol sudamericana': { arabicName: 'كوبا سودأمريكانا', defaultCountry: 'أمريكا الجنوبية' },
  'copa sudamericana': { arabicName: 'كوبا سودأمريكانا', defaultCountry: 'أمريكا الجنوبية' },
  'fifa arab cup': { arabicName: 'كأس العرب للمنتخبات', defaultCountry: 'العالم العربي' },
  'arab cup': { arabicName: 'كأس العرب للمنتخبات', defaultCountry: 'العالم العربي' },
  'olympic football tournament': { arabicName: 'الأولمبياد - كرة القدم', defaultCountry: 'دولي' },
  'olympics men': { arabicName: 'الأولمبياد - كرة القدم', defaultCountry: 'دولي' },
  'swiss super league': { arabicName: 'الدوري السويسري الممتاز', defaultCountry: 'سويسرا' },
  'austrian bundesliga': { arabicName: 'الدوري النمساوي الممتاز', defaultCountry: 'النمسا' },
  'danish superliga': { arabicName: 'الدوري الدنماركي الممتاز', defaultCountry: 'الدنمارك' },
  'superliga': { arabicName: 'الدوري الدنماركي الممتاز', defaultCountry: 'الدنمارك' },
  'norwegian eliteserien': { arabicName: 'الدوري النرويجي الممتاز', defaultCountry: 'النرويج' },
  'eliteserien': { arabicName: 'الدوري النرويجي الممتاز', defaultCountry: 'النرويج' },
  'swedish allsvenskan': { arabicName: 'الدوري السويدي الممتاز', defaultCountry: 'السويد' },
  'allsvenskan': { arabicName: 'الدوري السويدي الممتاز', defaultCountry: 'السويد' },
  'j1 league': { arabicName: 'الدوري الياباني الممتاز', defaultCountry: 'اليابان' },
  'k league 1': { arabicName: 'الدوري الكوري الجنوبي', defaultCountry: 'كوريا الجنوبية' },
  'a-league men': { arabicName: 'الدوري الأسترالي الممتاز', defaultCountry: 'أستراليا' },
  'a-league': { arabicName: 'الدوري الأسترالي الممتاز', defaultCountry: 'أستراليا' },
};

// Verified Arabic country translations
const VERIFIED_ARABIC_COUNTRIES: Record<string, string> = {
  'england': 'إنجلترا',
  'spain': 'إسبانيا',
  'italy': 'إيطاليا',
  'germany': 'ألمانيا',
  'france': 'فرنسا',
  'portugal': 'البرتغال',
  'netherlands': 'هولندا',
  'belgium': 'بلجيكا',
  'scotland': 'اسكتلندا',
  'turkey': 'تركيا',
  'greece': 'اليونان',
  'europe': 'أوروبا',
  'world': 'دولي',
  'international': 'دولي',
  'africa': 'إفريقيا',
  'south america': 'أمريكا الجنوبية',
  'north america': 'أمريكا الشمالية',
  'concacaf': 'أمريكا الشمالية',
  'north & central america': 'أمريكا الشمالية',
  'asia': 'آسيا',
  'morocco': 'المغرب',
  'saudi arabia': 'السعودية',
  'saudi-arabia': 'السعودية',
  'egypt': 'مصر',
  'algeria': 'الجزائر',
  'tunisia': 'تونس',
  'qatar': 'قطر',
  'uae': 'الإمارات',
  'united arab emirates': 'الإمارات',
  'iraq': 'العراق',
  'jordan': 'الأردن',
  'brazil': 'البرازيل',
  'argentina': 'الأرجنتين',
  'canada': 'كندا',
  'usa': 'الولايات المتحدة',
  'united states': 'الولايات المتحدة',
  'mexico': 'المكسيك',
  'japan': 'اليابان',
  'south korea': 'كوريا الجنوبية',
  'switzerland': 'سويسرا',
  'austria': 'النمسا',
  'denmark': 'الدنمارك',
  'norway': 'النرويج',
  'sweden': 'السويد',
  'australia': 'أستراليا',
  'arab world': 'العالم العربي',
};

/**
 * Returns crisp country flag image URL (flagcdn.com) for 100% cross-platform flag rendering (Windows/Mac/iOS/Android)
 */
export function getCountryFlagUrl(country?: string): string | null {
  if (!country) return null;
  const c = country.toLowerCase().trim();
  if (c.includes('إنجلترا') || c.includes('england') || c.includes('uk') || c.includes('britain')) return 'https://flagcdn.com/w40/gb-eng.png';
  if (c.includes('إسبانيا') || c.includes('spain')) return 'https://flagcdn.com/w40/es.png';
  if (c.includes('إيطاليا') || c.includes('italy')) return 'https://flagcdn.com/w40/it.png';
  if (c.includes('ألمانيا') || c.includes('germany')) return 'https://flagcdn.com/w40/de.png';
  if (c.includes('فرنسا') || c.includes('france')) return 'https://flagcdn.com/w40/fr.png';
  if (c.includes('أوروبا') || c.includes('europe') || c.includes('uefa')) return 'https://flagcdn.com/w40/eu.png';
  if (c.includes('المغرب') || c.includes('morocco')) return 'https://flagcdn.com/w40/ma.png';
  if (c.includes('السعودية') || c.includes('saudi')) return 'https://flagcdn.com/w40/sa.png';
  if (c.includes('مصر') || c.includes('egypt')) return 'https://flagcdn.com/w40/eg.png';
  if (c.includes('الجزائر') || c.includes('algeria')) return 'https://flagcdn.com/w40/dz.png';
  if (c.includes('تونس') || c.includes('tunisia')) return 'https://flagcdn.com/w40/tn.png';
  if (c.includes('قطر') || c.includes('qatar')) return 'https://flagcdn.com/w40/qa.png';
  if (c.includes('الإمارات') || c.includes('uae')) return 'https://flagcdn.com/w40/ae.png';
  if (c.includes('البرتغال') || c.includes('portugal')) return 'https://flagcdn.com/w40/pt.png';
  if (c.includes('هولندا') || c.includes('netherlands')) return 'https://flagcdn.com/w40/nl.png';
  if (c.includes('بلجيكا') || c.includes('belgium')) return 'https://flagcdn.com/w40/be.png';
  if (c.includes('تركيا') || c.includes('turkey')) return 'https://flagcdn.com/w40/tr.png';
  if (c.includes('البرازيل') || c.includes('brazil')) return 'https://flagcdn.com/w40/br.png';
  if (c.includes('كندا') || c.includes('canada')) return 'https://flagcdn.com/w40/ca.png';
  if (c.includes('الأرجنتين') || c.includes('argentina')) return 'https://flagcdn.com/w40/ar.png';
  if (c.includes('الولايات المتحدة') || c.includes('usa') || c.includes('united states')) return 'https://flagcdn.com/w40/us.png';
  if (c.includes('المكسيك') || c.includes('mexico')) return 'https://flagcdn.com/w40/mx.png';
  if (c.includes('سويسرا') || c.includes('switzerland')) return 'https://flagcdn.com/w40/ch.png';
  if (c.includes('النمسا') || c.includes('austria')) return 'https://flagcdn.com/w40/at.png';
  if (c.includes('الدنمارك') || c.includes('denmark')) return 'https://flagcdn.com/w40/dk.png';
  if (c.includes('النرويج') || c.includes('norway')) return 'https://flagcdn.com/w40/no.png';
  if (c.includes('السويد') || c.includes('sweden')) return 'https://flagcdn.com/w40/se.png';
  if (c.includes('اليابان') || c.includes('japan')) return 'https://flagcdn.com/w40/jp.png';
  if (c.includes('كوريا الجنوبية') || c.includes('south korea')) return 'https://flagcdn.com/w40/kr.png';
  if (c.includes('أستراليا') || c.includes('australia')) return 'https://flagcdn.com/w40/au.png';
  return null;
}

/**
 * Returns fallback country flag emoji
 */
export function getCountryFlag(country?: string): string {
  if (!country) return '🌐';
  const c = country.toLowerCase().trim();
  if (c.includes('إنجلترا') || c.includes('england') || c.includes('uk') || c.includes('britain')) return '🏴󠁧󠁢󠁥󠁮󠁧󠁿';
  if (c.includes('إسبانيا') || c.includes('spain')) return '🇪🇸';
  if (c.includes('إيطاليا') || c.includes('italy')) return '🇮🇹';
  if (c.includes('ألمانيا') || c.includes('germany')) return '🇩🇪';
  if (c.includes('فرنسا') || c.includes('france')) return '🇫🇷';
  if (c.includes('أوروبا') || c.includes('europe') || c.includes('uefa')) return '🇪🇺';
  if (c.includes('المغرب') || c.includes('morocco')) return '🇲🇦';
  if (c.includes('السعودية') || c.includes('saudi')) return '🇸🇦';
  if (c.includes('مصر') || c.includes('egypt')) return '🇪🇬';
  if (c.includes('الجزائر') || c.includes('algeria')) return '🇩🇿';
  if (c.includes('تونس') || c.includes('tunisia')) return '🇹🇳';
  if (c.includes('قطر') || c.includes('qatar')) return '🇶🇦';
  if (c.includes('الإمارات') || c.includes('uae')) return '🇦🇪';
  if (c.includes('البرتغال') || c.includes('portugal')) return '🇵🇹';
  if (c.includes('هولندا') || c.includes('netherlands')) return '🇳🇱';
  if (c.includes('بلجيكا') || c.includes('belgium')) return '🇧🇪';
  if (c.includes('تركيا') || c.includes('turkey')) return '🇹🇷';
  if (c.includes('البرازيل') || c.includes('brazil')) return '🇧🇷';
  if (c.includes('كندا') || c.includes('canada')) return '🇨🇦';
  if (c.includes('الأرجنتين') || c.includes('argentina')) return '🇦🇷';
  if (c.includes('أمريكا الشمالية') || c.includes('north america') || c.includes('concacaf')) return '🌎';
  if (c.includes('أمريكا الجنوبية') || c.includes('south america') || c.includes('conmebol')) return '🌎';
  if (c.includes('الولايات المتحدة') || c.includes('usa') || c.includes('united states')) return '🇺🇸';
  if (c.includes('إفريقيا') || c.includes('أفريقيا') || c.includes('africa') || c.includes('caf')) return '🌍';
  if (c.includes('آسيا') || c.includes('asia') || c.includes('afc')) return '🌏';
  if (c.includes('دولي') || c.includes('world') || c.includes('international') || c.includes('fifa')) return '🌐';
  return '🌐';
}

/**
 * Normalizes competition name for deduplication (unifies Arabic hamzas, removes spaces)
 */
export function normalizeCompetitionName(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[\s\-_]/g, '')
    .trim();
}

function resolveCompetitionLogo(id?: string | number, name?: string, currentLogo?: string | null): string | null {
  const idStr = id != null ? String(id).trim() : '';

  // 1. Direct ID match
  if (idStr && VERIFIED_COMPETITION_LOGOS[idStr]) {
    return VERIFIED_COMPETITION_LOGOS[idStr];
  }

  if (name) {
    const cleanLower = name.toLowerCase().trim();

    // 2. Exact name match
    if (VERIFIED_COMPETITION_LOGOS[cleanLower]) {
      return VERIFIED_COMPETITION_LOGOS[cleanLower];
    }

    // 3. Substring match for named entries (ONLY check keys >= 4 characters and non-numeric!)
    const sortedKeys = Object.keys(VERIFIED_COMPETITION_LOGOS)
      .filter((k) => k.length >= 4 && isNaN(Number(k)))
      .sort((a, b) => b.length - a.length);

    for (const key of sortedKeys) {
      if (cleanLower.includes(key)) {
        return VERIFIED_COMPETITION_LOGOS[key];
      }
    }
  }

  // 4. If currentLogo is valid and not a placeholder avatar
  if (currentLogo && !currentLogo.includes('ui-avatars.com') && !currentLogo.includes('placeholder')) {
    return currentLogo;
  }

  return currentLogo || null;
}

/**
 * Format and separate competition name, country, and official flag cleanly.
 */
export function formatCompetitionInfo(options: {
  id?: string | number;
  name?: string;
  country?: string;
  logo?: string | null;
}): FormattedCompetition {
  const originalName = (options.name || '').trim();
  const originalCountry = (options.country || '').trim();
  const resolvedLogo = resolveCompetitionLogo(options.id, options.name, options.logo);

  if (!originalName) {
    const country = originalCountry ? translateCountry(originalCountry) : 'دولي';
    return {
      competitionName: 'بطولة كرة القدم',
      competitionCountry: country,
      countryFlag: getCountryFlag(country),
      countryFlagUrl: getCountryFlagUrl(country),
      originalName: 'Football Match',
      originalCountry: originalCountry || 'International',
      competitionLogo: resolvedLogo,
    };
  }

  const cleanLower = originalName.toLowerCase().trim();
  const cleanCountry = originalCountry.toLowerCase().trim();

  // Special disambiguation: Brazilian Serie A vs Italian Serie A
  if (
    cleanLower.includes('brasileir') ||
    ((cleanLower.includes('serie a') || cleanLower === 'serie a') &&
      (cleanCountry.includes('brazil') || cleanCountry.includes('البرازيل') || cleanLower.includes('brazil') || cleanLower.includes('brasil')))
  ) {
    const country = 'البرازيل';
    return {
      competitionName: 'الدوري البرازيلي',
      competitionCountry: country,
      countryFlag: getCountryFlag(country),
      countryFlagUrl: getCountryFlagUrl(country),
      originalName,
      originalCountry: originalCountry || country,
      competitionLogo: resolvedLogo || 'https://media.api-sports.io/football/leagues/71.png',
    };
  }

  // Special disambiguation: Canadian leagues (Northern Super League, NSL, etc.)
  if (
    cleanLower.includes('northern super league') ||
    cleanLower === 'nsl' ||
    cleanLower.includes('canadian northern') ||
    cleanCountry.includes('canada') ||
    cleanCountry.includes('كندا')
  ) {
    const country = 'كندا';
    const isWomens = cleanLower.includes('northern') || cleanLower.includes('nsl') || cleanLower.includes('women') || cleanLower.includes('femmes');
    const compName = isWomens ? 'الدوري الكندي للسيدات' : (cleanLower.includes('premier') ? 'الدوري الكندي الممتاز' : originalName);
    return {
      competitionName: compName,
      competitionCountry: country,
      countryFlag: getCountryFlag(country),
      countryFlagUrl: getCountryFlagUrl(country),
      originalName,
      originalCountry: originalCountry || country,
      competitionLogo: resolvedLogo,
    };
  }

  // 1. Check exact match in dictionary
  if (VERIFIED_ARABIC_COMPETITIONS[cleanLower]) {
    const entry = VERIFIED_ARABIC_COMPETITIONS[cleanLower];
    const country = originalCountry ? translateCountry(originalCountry) : entry.defaultCountry;
    return {
      competitionName: entry.arabicName,
      competitionCountry: country,
      countryFlag: getCountryFlag(country),
      countryFlagUrl: getCountryFlagUrl(country),
      originalName,
      originalCountry: originalCountry || entry.defaultCountry,
      competitionLogo: resolvedLogo,
    };
  }

  // 2. Check for substring match in verified list (from longest key to shortest)
  // Ensure short keys (<= 4 chars) match on word boundaries only!
  const sortedKeys = Object.keys(VERIFIED_ARABIC_COMPETITIONS).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    let isMatch = false;
    if (cleanLower === key) {
      isMatch = true;
    } else if (key.length <= 4) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      isMatch = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(cleanLower);
    } else {
      isMatch = cleanLower.includes(key);
    }

    if (isMatch) {
      // Disambiguate Serie A: If Italy, make sure country is not Brazil
      if (key === 'serie a' && (cleanCountry.includes('brazil') || cleanCountry.includes('البرازيل'))) {
        continue;
      }
      // Disambiguate Champions League: Never allow UEFA Champions League to match AFC, CAF, or CONCACAF!
      if (
        (key === 'champions league' || key === 'uefa champions league') &&
        (cleanLower.includes('afc') ||
          cleanLower.includes('caf') ||
          cleanLower.includes('concacaf') ||
          cleanLower.includes('آسيا') ||
          cleanLower.includes('إفريقيا') ||
          cleanLower.includes('أفريقيا') ||
          cleanCountry.includes('asia') ||
          cleanCountry.includes('africa') ||
          cleanCountry.includes('آسيا') ||
          cleanCountry.includes('إفريقيا'))
      ) {
        continue;
      }
      const entry = VERIFIED_ARABIC_COMPETITIONS[key];
      const country = originalCountry ? translateCountry(originalCountry) : entry.defaultCountry;
      return {
        competitionName: entry.arabicName,
        competitionCountry: country,
        countryFlag: getCountryFlag(country),
        countryFlagUrl: getCountryFlagUrl(country),
        originalName,
        originalCountry: originalCountry || entry.defaultCountry,
        competitionLogo: resolvedLogo,
      };
    }
  }

  // 3. Fallback: If unknown, DO NOT invent translations! Use original official name
  const country = originalCountry ? translateCountry(originalCountry) : 'دولي';
  return {
    competitionName: originalName,
    competitionCountry: country,
    countryFlag: getCountryFlag(country),
    countryFlagUrl: getCountryFlagUrl(country),
    originalName,
    originalCountry: originalCountry || 'International',
    competitionLogo: resolvedLogo,
  };
}

export function translateCountry(country?: string): string {
  if (!country) return 'دولي';
  const clean = country.toLowerCase().trim();
  if (VERIFIED_ARABIC_COUNTRIES[clean]) {
    return VERIFIED_ARABIC_COUNTRIES[clean];
  }
  return country.trim();
}

// Comprehensive country national flag database
const NATIONAL_TEAM_FLAGS: Record<string, string> = {
  // Arab & African Nations
  'djibouti': 'https://a.espncdn.com/i/teamlogos/countries/500/dji.png',
  'جيبوتي': 'https://a.espncdn.com/i/teamlogos/countries/500/dji.png',
  'sri lanka': 'https://a.espncdn.com/i/teamlogos/countries/500/sri.png',
  'سريلانكا': 'https://a.espncdn.com/i/teamlogos/countries/500/sri.png',
  'morocco': 'https://a.espncdn.com/i/teamlogos/countries/500/mar.png',
  'المغرب': 'https://a.espncdn.com/i/teamlogos/countries/500/mar.png',
  'egypt': 'https://a.espncdn.com/i/teamlogos/countries/500/egy.png',
  'مصر': 'https://a.espncdn.com/i/teamlogos/countries/500/egy.png',
  'algeria': 'https://a.espncdn.com/i/teamlogos/countries/500/alg.png',
  'الجزائر': 'https://a.espncdn.com/i/teamlogos/countries/500/alg.png',
  'tunisia': 'https://a.espncdn.com/i/teamlogos/countries/500/tun.png',
  'تونس': 'https://a.espncdn.com/i/teamlogos/countries/500/tun.png',
  'saudi arabia': 'https://a.espncdn.com/i/teamlogos/countries/500/ksa.png',
  'السعودية': 'https://a.espncdn.com/i/teamlogos/countries/500/ksa.png',
  'qatar': 'https://a.espncdn.com/i/teamlogos/countries/500/qat.png',
  'قطر': 'https://a.espncdn.com/i/teamlogos/countries/500/qat.png',
  'uae': 'https://a.espncdn.com/i/teamlogos/countries/500/uae.png',
  'united arab emirates': 'https://a.espncdn.com/i/teamlogos/countries/500/uae.png',
  'الإمارات': 'https://a.espncdn.com/i/teamlogos/countries/500/uae.png',
  'iraq': 'https://a.espncdn.com/i/teamlogos/countries/500/irq.png',
  'العراق': 'https://a.espncdn.com/i/teamlogos/countries/500/irq.png',
  'jordan': 'https://a.espncdn.com/i/teamlogos/countries/500/jor.png',
  'الأردن': 'https://a.espncdn.com/i/teamlogos/countries/500/jor.png',
  'kuwait': 'https://a.espncdn.com/i/teamlogos/countries/500/kuw.png',
  'الكويت': 'https://a.espncdn.com/i/teamlogos/countries/500/kuw.png',
  'bahrain': 'https://a.espncdn.com/i/teamlogos/countries/500/bhr.png',
  'البحرين': 'https://a.espncdn.com/i/teamlogos/countries/500/bhr.png',
  'oman': 'https://a.espncdn.com/i/teamlogos/countries/500/oma.png',
  'عمان': 'https://a.espncdn.com/i/teamlogos/countries/500/oma.png',
  'عُمان': 'https://a.espncdn.com/i/teamlogos/countries/500/oma.png',
  'syria': 'https://a.espncdn.com/i/teamlogos/countries/500/syr.png',
  'سوريا': 'https://a.espncdn.com/i/teamlogos/countries/500/syr.png',
  'lebanon': 'https://a.espncdn.com/i/teamlogos/countries/500/lbn.png',
  'لبنان': 'https://a.espncdn.com/i/teamlogos/countries/500/lbn.png',
  'palestine': 'https://a.espncdn.com/i/teamlogos/countries/500/ple.png',
  'فلسطين': 'https://a.espncdn.com/i/teamlogos/countries/500/ple.png',
  'yemen': 'https://a.espncdn.com/i/teamlogos/countries/500/yem.png',
  'اليمن': 'https://a.espncdn.com/i/teamlogos/countries/500/yem.png',
  'sudan': 'https://a.espncdn.com/i/teamlogos/countries/500/sdn.png',
  'السودان': 'https://a.espncdn.com/i/teamlogos/countries/500/sdn.png',
  'libya': 'https://a.espncdn.com/i/teamlogos/countries/500/lby.png',
  'ليبيا': 'https://a.espncdn.com/i/teamlogos/countries/500/lby.png',
  'mauritania': 'https://a.espncdn.com/i/teamlogos/countries/500/mtn.png',
  'موريتانيا': 'https://a.espncdn.com/i/teamlogos/countries/500/mtn.png',
  'somalia': 'https://a.espncdn.com/i/teamlogos/countries/500/som.png',
  'الصومال': 'https://a.espncdn.com/i/teamlogos/countries/500/som.png',
  'comoros': 'https://a.espncdn.com/i/teamlogos/countries/500/com.png',
  'جزر القمر': 'https://a.espncdn.com/i/teamlogos/countries/500/com.png',

  // World Giants
  'brazil': 'https://a.espncdn.com/i/teamlogos/countries/500/bra.png',
  'البرازيل': 'https://a.espncdn.com/i/teamlogos/countries/500/bra.png',
  'argentina': 'https://a.espncdn.com/i/teamlogos/countries/500/arg.png',
  'الأرجنتين': 'https://a.espncdn.com/i/teamlogos/countries/500/arg.png',
  'france': 'https://a.espncdn.com/i/teamlogos/countries/500/fra.png',
  'فرنسا': 'https://a.espncdn.com/i/teamlogos/countries/500/fra.png',
  'spain': 'https://a.espncdn.com/i/teamlogos/countries/500/esp.png',
  'إسبانيا': 'https://a.espncdn.com/i/teamlogos/countries/500/esp.png',
  'england': 'https://a.espncdn.com/i/teamlogos/countries/500/eng.png',
  'إنجلترا': 'https://a.espncdn.com/i/teamlogos/countries/500/eng.png',
  'germany': 'https://a.espncdn.com/i/teamlogos/countries/500/ger.png',
  'ألمانيا': 'https://a.espncdn.com/i/teamlogos/countries/500/ger.png',
  'portugal': 'https://a.espncdn.com/i/teamlogos/countries/500/por.png',
  'البرتغال': 'https://a.espncdn.com/i/teamlogos/countries/500/por.png',
  'italy': 'https://a.espncdn.com/i/teamlogos/countries/500/ita.png',
  'إيطاليا': 'https://a.espncdn.com/i/teamlogos/countries/500/ita.png',
  'netherlands': 'https://a.espncdn.com/i/teamlogos/countries/500/ned.png',
  'هولندا': 'https://a.espncdn.com/i/teamlogos/countries/500/ned.png',
  'belgium': 'https://a.espncdn.com/i/teamlogos/countries/500/bel.png',
  'بلجيكا': 'https://a.espncdn.com/i/teamlogos/countries/500/bel.png',
  'croatia': 'https://a.espncdn.com/i/teamlogos/countries/500/cro.png',
  'كرواتيا': 'https://a.espncdn.com/i/teamlogos/countries/500/cro.png',
  'uruguay': 'https://a.espncdn.com/i/teamlogos/countries/500/uru.png',
  'أوروجواي': 'https://a.espncdn.com/i/teamlogos/countries/500/uru.png',
  'أوروغواي': 'https://a.espncdn.com/i/teamlogos/countries/500/uru.png',
  'senegal': 'https://a.espncdn.com/i/teamlogos/countries/500/sen.png',
  'السنغال': 'https://a.espncdn.com/i/teamlogos/countries/500/sen.png',
  'nigeria': 'https://a.espncdn.com/i/teamlogos/countries/500/nga.png',
  'نيجيريا': 'https://a.espncdn.com/i/teamlogos/countries/500/nga.png',
  'cameroon': 'https://a.espncdn.com/i/teamlogos/countries/500/cmr.png',
  'الكاميرون': 'https://a.espncdn.com/i/teamlogos/countries/500/cmr.png',
  'ivory coast': 'https://a.espncdn.com/i/teamlogos/countries/500/civ.png',
  'ساحل العاج': 'https://a.espncdn.com/i/teamlogos/countries/500/civ.png',
  'ghana': 'https://a.espncdn.com/i/teamlogos/countries/500/gha.png',
  'غانا': 'https://a.espncdn.com/i/teamlogos/countries/500/gha.png',
  'japan': 'https://a.espncdn.com/i/teamlogos/countries/500/jpn.png',
  'اليابان': 'https://a.espncdn.com/i/teamlogos/countries/500/jpn.png',
  'south korea': 'https://a.espncdn.com/i/teamlogos/countries/500/kor.png',
  'كوريا الجنوبية': 'https://a.espncdn.com/i/teamlogos/countries/500/kor.png',
  'turkey': 'https://a.espncdn.com/i/teamlogos/countries/500/tur.png',
  'تركيا': 'https://a.espncdn.com/i/teamlogos/countries/500/tur.png',
  'usa': 'https://a.espncdn.com/i/teamlogos/countries/500/usa.png',
  'united states': 'https://a.espncdn.com/i/teamlogos/countries/500/usa.png',
  'الولايات المتحدة': 'https://a.espncdn.com/i/teamlogos/countries/500/usa.png',
  'mexico': 'https://a.espncdn.com/i/teamlogos/countries/500/mex.png',
  'المكسيك': 'https://a.espncdn.com/i/teamlogos/countries/500/mex.png',
  'thailand': 'https://a.espncdn.com/i/teamlogos/countries/500/tha.png',
  'تايلاند': 'https://a.espncdn.com/i/teamlogos/countries/500/tha.png',
  'chinese taipei': 'https://a.espncdn.com/i/teamlogos/countries/500/tpe.png',
  'india': 'https://a.espncdn.com/i/teamlogos/countries/500/ind.png',
  'الهند': 'https://a.espncdn.com/i/teamlogos/countries/500/ind.png',
  'south sudan': 'https://a.espncdn.com/i/teamlogos/countries/500/ssd.png',
  'سيراليون': 'https://a.espncdn.com/i/teamlogos/countries/500/sle.png',
  'sierra leone': 'https://a.espncdn.com/i/teamlogos/countries/500/sle.png',
  'guinea-bissau': 'https://a.espncdn.com/i/teamlogos/countries/500/gnb.png',
  'غينيا بيساو': 'https://a.espncdn.com/i/teamlogos/countries/500/gnb.png',
};

// Verified Club Logos
const VERIFIED_CLUB_CRESTS: Record<string, string> = {
  'real madrid': 'https://media.api-sports.io/football/teams/541.png',
  'ريال مدريد': 'https://media.api-sports.io/football/teams/541.png',
  'barcelona': 'https://media.api-sports.io/football/teams/529.png',
  'برشلونة': 'https://media.api-sports.io/football/teams/529.png',
  'atletico madrid': 'https://media.api-sports.io/football/teams/530.png',
  'أتلتيكو مدريد': 'https://media.api-sports.io/football/teams/530.png',
  'manchester city': 'https://media.api-sports.io/football/teams/50.png',
  'مانشستر سيتي': 'https://media.api-sports.io/football/teams/50.png',
  'liverpool': 'https://media.api-sports.io/football/teams/40.png',
  'ليفربول': 'https://media.api-sports.io/football/teams/40.png',
  'arsenal': 'https://media.api-sports.io/football/teams/42.png',
  'آرسنال': 'https://media.api-sports.io/football/teams/42.png',
  'أرسنال': 'https://media.api-sports.io/football/teams/42.png',
  'ارسنال': 'https://media.api-sports.io/football/teams/42.png',
  'ipswich town': 'https://media.api-sports.io/football/teams/57.png',
  'ipswich': 'https://media.api-sports.io/football/teams/57.png',
  'إيبسويتش تاون': 'https://media.api-sports.io/football/teams/57.png',
  'إبسويتش تاون': 'https://media.api-sports.io/football/teams/57.png',
  'sunderland': 'https://media.api-sports.io/football/teams/746.png',
  'سندرلاند': 'https://media.api-sports.io/football/teams/746.png',
  'hull city': 'https://media.api-sports.io/football/teams/322.png',
  'هال سيتي': 'https://media.api-sports.io/football/teams/322.png',
  'chelsea': 'https://media.api-sports.io/football/teams/49.png',
  'تشيلسي': 'https://media.api-sports.io/football/teams/49.png',
  'manchester united': 'https://media.api-sports.io/football/teams/33.png',
  'مانشستر يونايتد': 'https://media.api-sports.io/football/teams/33.png',
  'bayern munich': 'https://media.api-sports.io/football/teams/157.png',
  'بايرن ميونخ': 'https://media.api-sports.io/football/teams/157.png',
  'paris saint germain': 'https://media.api-sports.io/football/teams/85.png',
  'psg': 'https://media.api-sports.io/football/teams/85.png',
  'باريس سان جيرمان': 'https://media.api-sports.io/football/teams/85.png',
  'inter milan': 'https://media.api-sports.io/football/teams/505.png',
  'inter': 'https://media.api-sports.io/football/teams/505.png',
  'إنتر ميلان': 'https://media.api-sports.io/football/teams/505.png',
  'ac milan': 'https://media.api-sports.io/football/teams/489.png',
  'milan': 'https://media.api-sports.io/football/teams/489.png',
  'ميلان': 'https://media.api-sports.io/football/teams/489.png',
  'juventus': 'https://media.api-sports.io/football/teams/496.png',
  'يوفنتوس': 'https://media.api-sports.io/football/teams/496.png',
  // Saudi Pro League (دوري روشن السعودي)
  'al hilal': 'https://media.api-sports.io/football/teams/2939.png',
  'الهلال': 'https://media.api-sports.io/football/teams/2939.png',
  'al nassr': 'https://media.api-sports.io/football/teams/2934.png',
  'النصر': 'https://media.api-sports.io/football/teams/2934.png',
  'al ittihad': 'https://media.api-sports.io/football/teams/2932.png',
  'الاتحاد': 'https://media.api-sports.io/football/teams/2932.png',
  'al ahli': 'https://media.api-sports.io/football/teams/2931.png',
  'al-ahli': 'https://media.api-sports.io/football/teams/2931.png',
  'al ahli saudi': 'https://media.api-sports.io/football/teams/2931.png',
  'الأهلي السعودي': 'https://media.api-sports.io/football/teams/2931.png',
  'al qadsiah': 'https://media.api-sports.io/football/teams/2938.png',
  'al-qadsiah': 'https://media.api-sports.io/football/teams/2938.png',
  'al quadisiya': 'https://media.api-sports.io/football/teams/2938.png',
  'al-quadisiya': 'https://media.api-sports.io/football/teams/2938.png',
  'al qadisiya': 'https://media.api-sports.io/football/teams/2938.png',
  'القادسية': 'https://media.api-sports.io/football/teams/2938.png',
  'al kholood': 'https://media.api-sports.io/football/teams/10291.png',
  'al-kholood': 'https://media.api-sports.io/football/teams/10291.png',
  'الخلود': 'https://media.api-sports.io/football/teams/10291.png',
  'al fateh': 'https://media.api-sports.io/football/teams/2935.png',
  'al-fateh': 'https://media.api-sports.io/football/teams/2935.png',
  'الفتح': 'https://media.api-sports.io/football/teams/2935.png',
  'al shabab': 'https://media.api-sports.io/football/teams/2930.png',
  'al-shabab': 'https://media.api-sports.io/football/teams/2930.png',
  'الشباب': 'https://media.api-sports.io/football/teams/2930.png',
  'al ettifaq': 'https://media.api-sports.io/football/teams/2937.png',
  'al-ettifaq': 'https://media.api-sports.io/football/teams/2937.png',
  'الاتفاق': 'https://media.api-sports.io/football/teams/2937.png',
  'al taawoun': 'https://media.api-sports.io/football/teams/2933.png',
  'al-taawoun': 'https://media.api-sports.io/football/teams/2933.png',
  'al taawon': 'https://media.api-sports.io/football/teams/2933.png',
  'التعاون': 'https://media.api-sports.io/football/teams/2933.png',
  'al khaleej': 'https://media.api-sports.io/football/teams/2945.png',
  'al-khaleej': 'https://media.api-sports.io/football/teams/2945.png',
  'الخليج': 'https://media.api-sports.io/football/teams/2945.png',
  'al okhdood': 'https://media.api-sports.io/football/teams/10286.png',
  'al-okhdood': 'https://media.api-sports.io/football/teams/10286.png',
  'al akhdoud': 'https://media.api-sports.io/football/teams/10286.png',
  'الأخدود': 'https://media.api-sports.io/football/teams/10286.png',
  'al wehda': 'https://media.api-sports.io/football/teams/2942.png',
  'al-wehda': 'https://media.api-sports.io/football/teams/2942.png',
  'الوحدة': 'https://media.api-sports.io/football/teams/2942.png',
  'al riyadh': 'https://media.api-sports.io/football/teams/10289.png',
  'al-riyadh': 'https://media.api-sports.io/football/teams/10289.png',
  'الرياض': 'https://media.api-sports.io/football/teams/10289.png',
  'al fayha': 'https://media.api-sports.io/football/teams/2941.png',
  'al-fayha': 'https://media.api-sports.io/football/teams/2941.png',
  'الفيحاء': 'https://media.api-sports.io/football/teams/2941.png',
  'al raed': 'https://media.api-sports.io/football/teams/2936.png',
  'al-raed': 'https://media.api-sports.io/football/teams/2936.png',
  'الرائد': 'https://media.api-sports.io/football/teams/2936.png',
  'damac': 'https://media.api-sports.io/football/teams/7760.png',
  'ضمك': 'https://media.api-sports.io/football/teams/7760.png',
  'al orubah': 'https://media.api-sports.io/football/teams/7766.png',
  'al-orubah': 'https://media.api-sports.io/football/teams/7766.png',
  'al orobah': 'https://media.api-sports.io/football/teams/7766.png',
  'العروبة': 'https://media.api-sports.io/football/teams/7766.png',
  'al diriyah': 'https://media.api-sports.io/football/teams/10287.png',
  'al-diriyah': 'https://media.api-sports.io/football/teams/10287.png',
  'الدرعية': 'https://media.api-sports.io/football/teams/10287.png',
  'al hazem': 'https://media.api-sports.io/football/teams/2944.png',
  'al-hazem': 'https://media.api-sports.io/football/teams/2944.png',
  'الحزم': 'https://media.api-sports.io/football/teams/2944.png',
  'al batin': 'https://media.api-sports.io/football/teams/2943.png',
  'الباطن': 'https://media.api-sports.io/football/teams/2943.png',
  'al tai': 'https://media.api-sports.io/football/teams/2946.png',
  'الطائي': 'https://media.api-sports.io/football/teams/2946.png',
  'abha': 'https://media.api-sports.io/football/teams/7762.png',
  'أبها': 'https://media.api-sports.io/football/teams/7762.png',

  // Moroccan Botola Pro (البطولة الوطنية الاحترافية)
  'wydad ac': 'https://media.api-sports.io/football/teams/1041.png',
  'wydad': 'https://media.api-sports.io/football/teams/1041.png',
  'الوداد': 'https://media.api-sports.io/football/teams/1041.png',
  'الوداد الرياضي': 'https://media.api-sports.io/football/teams/1041.png',
  'raja ca': 'https://media.api-sports.io/football/teams/1042.png',
  'raja': 'https://media.api-sports.io/football/teams/1042.png',
  'الرجاء': 'https://media.api-sports.io/football/teams/1042.png',
  'الرجاء الرياضي': 'https://media.api-sports.io/football/teams/1042.png',
  'far rabat': 'https://media.api-sports.io/football/teams/1040.png',
  'as far': 'https://media.api-sports.io/football/teams/1040.png',
  'الجيش الملكي': 'https://media.api-sports.io/football/teams/1040.png',
  'rs berkane': 'https://media.api-sports.io/football/teams/1047.png',
  'نهضة بركان': 'https://media.api-sports.io/football/teams/1047.png',
  'fus rabat': 'https://media.api-sports.io/football/teams/1045.png',
  'الفتح الرباطي': 'https://media.api-sports.io/football/teams/1045.png',
  'الفتح الرياضي': 'https://media.api-sports.io/football/teams/1045.png',
  'mas fes': 'https://media.api-sports.io/football/teams/1044.png',
  'المغرب الفاسي': 'https://media.api-sports.io/football/teams/1044.png',
  'irt tangier': 'https://media.api-sports.io/football/teams/1046.png',
  'ittihad tanger': 'https://media.api-sports.io/football/teams/1046.png',
  'اتحاد طنجة': 'https://media.api-sports.io/football/teams/1046.png',
  'husa agadir': 'https://media.api-sports.io/football/teams/1043.png',
  'hassania agadir': 'https://media.api-sports.io/football/teams/1043.png',
  'حسنية أكادير': 'https://media.api-sports.io/football/teams/1043.png',
  'ocs safi': 'https://media.api-sports.io/football/teams/1048.png',
  'olympic safi': 'https://media.api-sports.io/football/teams/1048.png',
  'أولمبيك آسفي': 'https://media.api-sports.io/football/teams/1048.png',
  'uts touarga': 'https://media.api-sports.io/football/teams/19875.png',
  'union touarga': 'https://media.api-sports.io/football/teams/19875.png',
  'اتحاد تواركة': 'https://media.api-sports.io/football/teams/19875.png',
  'dhj el jadida': 'https://media.api-sports.io/football/teams/1051.png',
  'difaa el jadidi': 'https://media.api-sports.io/football/teams/1051.png',
  'الدفاع الحسني الجديدي': 'https://media.api-sports.io/football/teams/1051.png',
  'mat tetouan': 'https://media.api-sports.io/football/teams/1049.png',
  'moghreb tetouan': 'https://media.api-sports.io/football/teams/1049.png',
  'المغرب التطواني': 'https://media.api-sports.io/football/teams/1049.png',
  'codm meknes': 'https://media.api-sports.io/football/teams/1053.png',
  'النادي المكناسي': 'https://media.api-sports.io/football/teams/1053.png',
  'jss soualem': 'https://media.api-sports.io/football/teams/17700.png',
  'js soualem': 'https://media.api-sports.io/football/teams/17700.png',
  'شباب السوالم': 'https://media.api-sports.io/football/teams/17700.png',
  'sccm mohammedia': 'https://media.api-sports.io/football/teams/1052.png',
  'chabab mohammedia': 'https://media.api-sports.io/football/teams/1052.png',
  'شباب المحمدية': 'https://media.api-sports.io/football/teams/1052.png',
  'rcaz zemamra': 'https://media.api-sports.io/football/teams/1054.png',
  'نهضة الزمامرة': 'https://media.api-sports.io/football/teams/1054.png',

  // Egyptian Premier League (الدوري المصري الممتاز)
  'al ahly': 'https://media.api-sports.io/football/teams/1032.png',
  'الأهلي': 'https://media.api-sports.io/football/teams/1032.png',
  'الأهلي المصري': 'https://media.api-sports.io/football/teams/1032.png',
  'zamalek': 'https://media.api-sports.io/football/teams/1033.png',
  'الزمالك': 'https://media.api-sports.io/football/teams/1033.png',
  'pyramids': 'https://media.api-sports.io/football/teams/1037.png',
  'بيراميدز': 'https://media.api-sports.io/football/teams/1037.png',
  'future fc': 'https://media.api-sports.io/football/teams/17926.png',
  'مودرن سبورت': 'https://media.api-sports.io/football/teams/17926.png',
  'al masry': 'https://media.api-sports.io/football/teams/1035.png',
  'المصري': 'https://media.api-sports.io/football/teams/1035.png',
  'ismaily': 'https://media.api-sports.io/football/teams/1034.png',
  'الإسماعيلي': 'https://media.api-sports.io/football/teams/1034.png',
  'smouha': 'https://media.api-sports.io/football/teams/1036.png',
  'سموحة': 'https://media.api-sports.io/football/teams/1036.png',
  'enppi': 'https://media.api-sports.io/football/teams/1038.png',
  'إنبي': 'https://media.api-sports.io/football/teams/1038.png',
  'zed fc': 'https://media.api-sports.io/football/teams/1039.png',
  'زد': 'https://media.api-sports.io/football/teams/1039.png',

  // Other Top Arab Clubs
  'esperance': 'https://media.api-sports.io/football/teams/1050.png',
  'الترجي': 'https://media.api-sports.io/football/teams/1050.png',
  'الترجي التونسي': 'https://media.api-sports.io/football/teams/1050.png',
  'club africain': 'https://media.api-sports.io/football/teams/1055.png',
  'النادي الإفريقي': 'https://media.api-sports.io/football/teams/1055.png',
  'etoile du sahel': 'https://media.api-sports.io/football/teams/1056.png',
  'النجم الساحلي': 'https://media.api-sports.io/football/teams/1056.png',
  'al sadd': 'https://media.api-sports.io/football/teams/2947.png',
  'السد': 'https://media.api-sports.io/football/teams/2947.png',
  'al duhail': 'https://media.api-sports.io/football/teams/2948.png',
  'الدحيل': 'https://media.api-sports.io/football/teams/2948.png',
  'al ain': 'https://media.api-sports.io/football/teams/2949.png',
  'العين': 'https://media.api-sports.io/football/teams/2949.png',
  'shabab al ahli': 'https://media.api-sports.io/football/teams/2950.png',
  'شباب الأهلي': 'https://media.api-sports.io/football/teams/2950.png',
  'al jazira': 'https://media.api-sports.io/football/teams/2951.png',
  'الجزيرة': 'https://media.api-sports.io/football/teams/2951.png',
};

/**
 * Resolves a genuine team or national flag, completely eliminating ui-avatars and missing badges.
 */
export function resolveTeamLogo(name?: string, currentLogo?: string | null, teamId?: string | number): string {
  const cleanName = (name || '').toLowerCase().trim();

  // 0. Exact verified club or national flag match always takes priority over untrusted third-party logos (e.g. Yallakora)
  if (NATIONAL_TEAM_FLAGS[cleanName]) {
    return NATIONAL_TEAM_FLAGS[cleanName];
  }
  if (VERIFIED_CLUB_CRESTS[cleanName]) {
    return VERIFIED_CLUB_CRESTS[cleanName];
  }

  const hasValidCurrentLogo = Boolean(
    currentLogo &&
    typeof currentLogo === 'string' &&
    currentLogo.startsWith('http') &&
    !currentLogo.includes('ui-avatars.com') &&
    !currentLogo.includes('placeholder') &&
    !currentLogo.includes('rocket-loader') &&
    !currentLogo.includes('/cdn-cgi/') &&
    !/\.(js|css)(\?|$)/i.test(currentLogo)
  );
  const isYallakoraLogo = Boolean(currentLogo && /yallakora|mediayk\.gemini\.media/i.test(currentLogo));

  // 1. Trust non-Yallakora existing logo (ESPN, API-Sports, etc.)
  if (hasValidCurrentLogo && !isYallakoraLogo) {
    return currentLogo!;
  }

  // Substring match for national teams
  for (const [key, val] of Object.entries(NATIONAL_TEAM_FLAGS)) {
    if (cleanName.includes(key) || key.includes(cleanName)) {
      return val;
    }
  }

  // 3. Check verified club crests
  if (VERIFIED_CLUB_CRESTS[cleanName]) {
    return VERIFIED_CLUB_CRESTS[cleanName];
  }
  for (const [key, val] of Object.entries(VERIFIED_CLUB_CRESTS)) {
    if (cleanName.includes(key) || key.includes(cleanName)) {
      return val;
    }
  }

  // 4. Fallback to Yallakora logo if no verified crest matched
  if (hasValidCurrentLogo) {
    return currentLogo!;
  }

  // 5. If team ID is provided and numeric
  const numericId = Number(teamId);
  if (numericId && numericId > 0 && numericId < 100000) {
    return `https://media.api-sports.io/football/teams/${numericId}.png`;
  }

  // 5. Fallback clean tournament crest
  return 'https://a.espncdn.com/i/leaguelogos/soccer/500/53.png';
}

/**
 * Determines the exact broadcast channel (beIN Sports 1, 2, 3, 4, 5, 6, AFC, etc.) for any match.
 * Follows official MENA television broadcasting rights and schedules.
 */
export function resolveMatchBroadcaster(params: {
  homeName?: string;
  awayName?: string;
  competitionName?: string;
  competitionId?: number | string;
  knownChannel?: string;
}): string {
  if (params.knownChannel && params.knownChannel.trim()) {
    const raw = params.knownChannel.trim();
    if (
      raw.toLowerCase().includes('bein') ||
      raw.toLowerCase().includes('ssc') ||
      raw.includes('الرياضية') ||
      raw.includes('Arryadia') ||
      raw.includes('أبوظبي') ||
      raw.includes('Abu Dhabi') ||
      raw.includes('ON Time') ||
      raw.includes('الجزائرية') ||
      raw.includes('الوطنية')
    ) {
      return raw;
    }
  }

  const comp = (params.competitionName || '').toLowerCase();
  const idStr = String(params.competitionId || '');
  const home = (params.homeName || '').toLowerCase();
  const away = (params.awayName || '').toLowerCase();

  // Helper checks for Moroccan team
  const isMorocco =
    home.includes('morocco') || away.includes('morocco') ||
    home.includes('maroc') || away.includes('maroc') ||
    home.includes('المغرب') || away.includes('المغرب') ||
    home.includes('الرجاء') || away.includes('الرجاء') ||
    home.includes('الوداد') || away.includes('الوداد') ||
    home.includes('الجيش الملكي') || away.includes('الجيش الملكي') ||
    home.includes('نهضة بركان') || away.includes('نهضة بركان') ||
    home.includes('raja') || away.includes('raja') ||
    home.includes('wydad') || away.includes('wydad') ||
    home.includes('far rabat') || away.includes('far rabat') ||
    home.includes('berkane') || away.includes('berkane');

  const isMoroccoNational =
    home.includes('morocco') || away.includes('morocco') ||
    home.includes('maroc') || away.includes('maroc') ||
    home.includes('المغرب') || away.includes('المغرب');

  // Moroccan National Team Matches (Friendly, Qualifiers, etc.)
  if (isMoroccoNational) {
    // If friendly match (مباريات ودية دولية)
    if (comp.includes('friendly') || comp.includes('friendlies') || comp.includes('ودية') || comp.includes('ودي')) {
      return 'الرياضية Arryadia HD';
    }
    // World Cup Qualifiers (تصفيات كأس العالم)
    if (comp.includes('world cup') || comp.includes('كأس العالم') || comp.includes('تصفيات')) {
      return 'الرياضية Arryadia HD / SSC';
    }
    // AFCON / CAN (كأس أمم إفريقيا)
    if (comp.includes('afcon') || comp.includes('إفريقيا') || comp.includes('افريقيا') || comp.includes('can')) {
      return 'beIN Sports 6 HD / الرياضية TNT';
    }
    // Default Moroccan national team broadcaster
    return 'الرياضية Arryadia HD';
  }

  // Moroccan Botola Pro & Throne Cup
  if (
    idStr === '200' ||
    idStr === '201' ||
    comp.includes('botola') ||
    comp.includes('البطولة الوطنية') ||
    comp.includes('المغربي') ||
    comp.includes('العرش') ||
    comp.includes('throne') ||
    (isMorocco && !comp.includes('champions') && !comp.includes('caf') && !comp.includes('أبطال'))
  ) {
    return 'الرياضية Arryadia HD';
  }

  // Algerian National Team, Algerian Ligue 1 & Algerian Cup
  const isAlgeria =
    home.includes('algeria') || away.includes('algeria') ||
    home.includes('algérie') || away.includes('algérie') ||
    home.includes('الجزائر') || away.includes('الجزائر') ||
    home.includes('بلوزداد') || away.includes('بلوزداد') ||
    home.includes('القبائل') || away.includes('القبائل') ||
    home.includes('سطيف') || away.includes('سطيف') ||
    home.includes('قسنطينة') || away.includes('قسنطينة') ||
    home.includes('اتحاد العاصمة') || away.includes('اتحاد العاصمة');

  if (
    idStr === '186' ||
    idStr === '187' ||
    comp.includes('alger') ||
    comp.includes('الجزائر') ||
    (isAlgeria && !comp.includes('champions') && !comp.includes('caf') && !comp.includes('أبطال'))
  ) {
    return 'الجزائرية السادسة TV6 HD / القناة الأولى';
  }

  // Egyptian National Team, Egyptian League & Egypt Cup
  const isEgypt =
    home.includes('egypt') || away.includes('egypt') ||
    home.includes('مصر') || away.includes('مصر') ||
    home.includes('الأهلي') || away.includes('الأهلي') ||
    home.includes('الزمالك') || away.includes('الزمالك') ||
    home.includes('بيراميدز') || away.includes('بيراميدز') ||
    home.includes('ahly') || away.includes('ahly') ||
    home.includes('zamalek') || away.includes('zamalek');

  if (
    idStr === '233' ||
    idStr === '234' ||
    comp.includes('egypt') ||
    comp.includes('المصري') ||
    comp.includes('دوري نايل') ||
    comp.includes('كأس مصر') ||
    (isEgypt && !comp.includes('champions') && !comp.includes('caf') && !comp.includes('أبطال'))
  ) {
    return 'ON Time Sports 1 HD';
  }

  // Tunisian National Team, Tunisian League & Tunisian Cup
  const isTunisia =
    home.includes('tunisia') || away.includes('tunisia') ||
    home.includes('تونس') || away.includes('تونس') ||
    home.includes('الترجي') || away.includes('الترجي') ||
    home.includes('الصفاقسي') || away.includes('الصفاقسي') ||
    home.includes('النجم الساحلي') || away.includes('النجم الساحلي');

  if (
    idStr === '202' ||
    idStr === '204' ||
    comp.includes('tunis') ||
    comp.includes('تونس') ||
    comp.includes('التونسية') ||
    (isTunisia && !comp.includes('champions') && !comp.includes('caf') && !comp.includes('أبطال'))
  ) {
    return 'الوطنية التونسية 1 HD';
  }

  // Qatar Stars League & Amir Cup
  if (idStr === '305' || idStr === '306' || comp.includes('qatar') || comp.includes('قطر')) {
    return 'الكأس 1 HD';
  }

  // UAE Pro League & President Cup
  if (idStr === '301' || idStr === '302' || comp.includes('uae') || comp.includes('adnoc') || comp.includes('أدنوك') || comp.includes('إمارات')) {
    return 'أبوظبي الرياضية 1 HD';
  }

  // Jordan, Iraq, Kuwait Leagues
  if (idStr === '297' || comp.includes('jordan') || comp.includes('الأردني')) {
    return 'الأردن الرياضية HD';
  }
  if (idStr === '542' || comp.includes('iraq') || comp.includes('العراقي')) {
    return 'الرابعة الرياضية 1 HD / العراقية الرياضية';
  }
  if (idStr === '316' || comp.includes('kuwait') || comp.includes('الكويتي')) {
    return 'الكويت الرياضية HD';
  }

  // Saudi Roshn League & King's Cup & Saudi Team
  const isSaudi =
    home.includes('saudi') || away.includes('saudi') ||
    home.includes('السعودية') || away.includes('السعودية') ||
    home.includes('الهلال') || away.includes('الهلال') ||
    home.includes('النصر') || away.includes('النصر') ||
    home.includes('الاتحاد') || away.includes('الاتحاد') ||
    home.includes('الأهلي السعودي') || away.includes('الاهلي السعودي') ||
    home.includes('hilal') || away.includes('hilal') ||
    home.includes('nassr') || away.includes('nassr') ||
    home.includes('ittihad') || away.includes('ittihad');

  if (comp.includes('roshn') || comp.includes('saudi') || comp.includes('سعودي') || (isSaudi && (comp.includes('friendly') || comp.includes('ودية')))) {
    return 'SSC 1 HD';
  }

  // FIFA Intercontinental Cup & FIFA Club World Cup (beIN Sports in MENA)
  if (
    comp.includes('intercontinental') ||
    comp.includes('كأس القارات') ||
    comp.includes('كاس القارات') ||
    comp.includes('club world cup') ||
    comp.includes('كأس العالم للأندية') ||
    comp.includes('كاس العالم للاندية') ||
    idStr === '1168' ||
    idStr === '15'
  ) {
    return 'beIN Sports 1 HD';
  }

  // Spanish Copa del Rey & Supercopa de España (SSC in MENA)
  if (
    comp.includes('copa del rey') ||
    comp.includes('copa de rey') ||
    comp.includes('كأس ملك إسبانيا') ||
    comp.includes('كاس ملك اسبانيا') ||
    comp.includes('supercopa de espa') ||
    comp.includes('السوبر الإسباني') ||
    idStr === '143' ||
    idStr === '556'
  ) {
    return 'SSC 1 HD';
  }

  // Italian Serie A & Coppa Italia (Exclusive to Abu Dhabi Sports Premium in MENA)
  if (
    comp.includes('serie a') ||
    comp.includes('إيطالي') ||
    comp.includes('ايطالي') ||
    comp.includes('coppa italia') ||
    comp.includes('كأس إيطاليا') ||
    comp.includes('كاس ايطاليا') ||
    comp.includes('supercoppa italiana') ||
    idStr === '135' ||
    idStr === '137' ||
    idStr === '547' ||
    idStr === '4'
  ) {
    const isTopSerieA =
      home.includes('juventus') || away.includes('juventus') || home.includes('يوفنتوس') || away.includes('يوفنتوس') ||
      home.includes('inter') || away.includes('inter') || home.includes('إنتر') || away.includes('انتر') ||
      home.includes('milan') || away.includes('milan') || home.includes('ميلان') || away.includes('ميلان') ||
      home.includes('napoli') || away.includes('napoli') || home.includes('نابولي') || away.includes('نابولي') ||
      home.includes('roma') || away.includes('roma') || home.includes('روما') || away.includes('روما');

    if (isTopSerieA) {
      return 'أبوظبي الرياضية بريميوم 1 HD';
    }
    return 'أبوظبي الرياضية بريميوم 2 HD';
  }

  // Premier League, FA Cup & Carabao Cup (الدوري الإنجليزي الممتاز وكؤوس إنجلترا)
  if (
    comp.includes('premier') ||
    comp.includes('إنجليزي') ||
    comp.includes('انجليزي') ||
    comp.includes('fa cup') ||
    comp.includes('carabao') ||
    comp.includes('efl cup') ||
    comp.includes('كأس الاتحاد') ||
    comp.includes('كأس الرابطة') ||
    comp.includes('community shield') ||
    idStr === '39' ||
    idStr === '45' ||
    idStr === '48' ||
    idStr === '528' ||
    idStr === '1'
  ) {
    const isTopTier =
      home.includes('arsenal') || home.includes('liverpool') || home.includes('manchester city') ||
      home.includes('manchester united') || home.includes('chelsea') || home.includes('tottenham') ||
      away.includes('arsenal') || away.includes('liverpool') || away.includes('manchester city') ||
      away.includes('manchester united') || away.includes('chelsea') || away.includes('tottenham') ||
      home.includes('أرسنال') || home.includes('ليفربول') || home.includes('مانشستر سيتي') || home.includes('تشيلسي');

    if (isTopTier) {
      return 'beIN Sports 1 HD';
    }
    return 'beIN Sports 2 HD';
  }

  // La Liga (الدوري الإسباني)
  if (comp.includes('la liga') || comp.includes('laliga') || comp.includes('إسباني') || comp.includes('اسباني') || idStr === '140' || idStr === '2') {
    const isBigTwo =
      home.includes('real madrid') || home.includes('barcelona') || home.includes('atletico') ||
      home.includes('ريال مدريد') || home.includes('برشلونة') || home.includes('أتلتيكو') ||
      away.includes('real madrid') || away.includes('barcelona') || away.includes('atletico') ||
      away.includes('ريال مدريد') || away.includes('برشلونة') || away.includes('أتلتيكو');

    if (isBigTwo) {
      return 'beIN Sports 1 HD';
    }
    return 'beIN Sports 3 HD';
  }

  // UEFA Champions League (دوري أبطال أوروبا)
  if (comp.includes('champions') || comp.includes('أبطال أوروبا') || comp.includes('ابطال اوروبا') || idStr === '2' || idStr === '3') {
    const isTopUefa =
      home.includes('real madrid') || home.includes('manchester city') || home.includes('bayern') ||
      home.includes('paris') || home.includes('barcelona') || home.includes('arsenal') || home.includes('liverpool') ||
      home.includes('ريال مدريد') || home.includes('برشلونة') || home.includes('مانشستر سيتي') || home.includes('بايرن') ||
      home.includes('ليفربول') || home.includes('أرسنال') || home.includes('ارسنال') || home.includes('باريس') ||
      home.includes('تشيلسي') || home.includes('chelsea') || home.includes('إنتر') || home.includes('انتر') ||
      home.includes('inter') || home.includes('milan') || home.includes('ميلان') || home.includes('يوفنتوس') ||
      home.includes('juventus') || home.includes('أتلتيكو') || home.includes('atletico') || home.includes('دورتموند') ||
      home.includes('dortmund') || home.includes('غلطة سراي') || home.includes('غلطةسراي') || home.includes('galatasaray') ||
      away.includes('real madrid') || away.includes('manchester city') || away.includes('bayern') ||
      away.includes('paris') || away.includes('barcelona') || away.includes('arsenal') || away.includes('liverpool') ||
      away.includes('ريال مدريد') || away.includes('برشلونة') || away.includes('مانشستر سيتي') || away.includes('بايرن') ||
      away.includes('ليفربول') || away.includes('أرسنال') || away.includes('ارسنال') || away.includes('باريس') ||
      away.includes('تشيلسي') || away.includes('chelsea') || away.includes('إنتر') || away.includes('انتر') ||
      away.includes('inter') || away.includes('milan') || away.includes('ميلان') || away.includes('يوفنتوس') ||
      away.includes('juventus') || away.includes('أتلتيكو') || away.includes('atletico') || away.includes('دورتموند') ||
      away.includes('dortmund') || away.includes('غلطة سراي') || away.includes('غلطةسراي') || away.includes('galatasaray');
    if (isTopUefa) return 'beIN Sports 1 HD';
    return 'beIN Sports 2 HD';
  }

  // Bundesliga & DFB-Pokal (الدوري الألماني وكأس ألمانيا)
  if (
    comp.includes('bundesliga') ||
    comp.includes('ألماني') ||
    comp.includes('الماني') ||
    comp.includes('dfb-pokal') ||
    comp.includes('dfb pokal') ||
    comp.includes('german cup') ||
    comp.includes('كأس ألمانيا') ||
    idStr === '78' ||
    idStr === '81' ||
    idStr === '529' ||
    idStr === '5'
  ) {
    return 'beIN Sports 5 HD';
  }

  // Ligue 1 & Coupe de France (الدوري الفرنسي وكأس فرنسا)
  if (
    comp.includes('ligue 1') ||
    comp.includes('فرنسي') ||
    comp.includes('coupe de france') ||
    comp.includes('كأس فرنسا') ||
    comp.includes('كاس فرنسا') ||
    comp.includes('trophee des champions') ||
    comp.includes('trophée des champions') ||
    idStr === '61' ||
    idStr === '66' ||
    idStr === '526' ||
    idStr === '6'
  ) {
    return 'beIN Sports 4 HD';
  }

  // UEFA Europa League & Conference League (الدوري الأوروبي)
  if (comp.includes('europa') || comp.includes('أوروبي') || comp.includes('اوروبي') || comp.includes('مؤتمر') || idStr === '7') {
    return 'beIN Sports 1 HD';
  }

  // Asian Competitions / AFC Champions League (دوري أبطال آسيا للنخبة)
  if (comp.includes('afc') || comp.includes('آسيا') || comp.includes('اسيا')) {
    return 'beIN Sports AFC HD';
  }

  // CAF Champions League & AFCON (كأس أمم إفريقيا ودوري أبطال إفريقيا)
  if (comp.includes('caf') || comp.includes('afcon') || comp.includes('إفريقيا') || comp.includes('افريقيا') || idStr === '6') {
    return 'beIN Sports 6 HD';
  }

  // UEFA Nations League (دوري الأمم الأوروبية)
  if (comp.includes('nations') || comp.includes('الأمم') || comp.includes('الامم')) {
    if (
      home.includes('spain') || away.includes('spain') || home.includes('إسبانيا') || away.includes('إسبانيا') ||
      home.includes('germany') || away.includes('germany') || home.includes('ألمانيا') || away.includes('ألمانيا') ||
      home.includes('france') || away.includes('france') || home.includes('فرنسا') || away.includes('فرنسا') ||
      home.includes('portugal') || away.includes('portugal') || home.includes('البرتغال') || away.includes('البرتغال')
    ) {
      return 'beIN Sports 1 HD';
    }

    if (
      home.includes('england') || away.includes('england') || home.includes('إنجلترا') || away.includes('إنجلترا') ||
      home.includes('italy') || away.includes('italy') || home.includes('إيطاليا') || away.includes('إيطاليا') ||
      home.includes('netherlands') || away.includes('netherlands') || home.includes('هولندا') || away.includes('هولندا') ||
      home.includes('belgium') || away.includes('belgium') || home.includes('بلجيكا') || away.includes('بلجيكا')
    ) {
      return 'beIN Sports 2 HD';
    }

    if (
      home.includes('scotland') || away.includes('scotland') || home.includes('اسكتلندا') ||
      home.includes('croatia') || away.includes('croatia') || home.includes('كرواتيا') ||
      home.includes('switzerland') || away.includes('switzerland') || home.includes('سويسرا') ||
      home.includes('wales') || away.includes('wales') || home.includes('ويلز')
    ) {
      return 'beIN Sports 3 HD';
    }

    return 'beIN Sports 4 HD';
  }

  // General International Friendlies (مباريات ودية)
  if (comp.includes('friendly') || comp.includes('ودية') || comp.includes('ودي')) {
    if (
      home.includes('spain') || away.includes('spain') ||
      home.includes('france') || away.includes('france') ||
      home.includes('germany') || away.includes('germany') ||
      home.includes('brazil') || away.includes('brazil') ||
      home.includes('argentina') || away.includes('argentina') ||
      home.includes('portugal') || away.includes('portugal')
    ) {
      return 'beIN Sports 1 HD';
    }
    return 'beIN Sports 2 HD';
  }

  // Default international / high profile
  return 'beIN Sports 1 HD';
}

const SUPPORTED_COMPETITION_NAMES_NORM = new Set<string>(
  SUPPORTED_COMPETITIONS.filter((c) => c.active).flatMap((c) => [
    normalizeCompetitionName(c.arabicName),
    normalizeCompetitionName(
      formatCompetitionInfo({
        id: c.id,
        name: c.name,
        country: c.country,
      }).competitionName
    ),
  ])
);

const BRAZILIAN_CLUB_TOKENS = [
  'flamengo', 'palmeiras', 'corinthians', 'sao paulo', 'são paulo', 'santos',
  'fluminense', 'botafogo', 'gremio', 'grêmio', 'internacional', 'cruzeiro',
  'atletico mineiro', 'atlético mineiro', 'vasco da gama', 'bahia', 'fortaleza',
  'athletico paranaense', 'athletico-pr', 'bragantino', 'cuiaba', 'cuiabá',
  'juventude', 'criciuma', 'criciúma', 'vitoria', 'vitória', 'goianiense',
  'mirassol', 'ceara', 'ceará', 'sport recife', 'chapecoense', 'coritiba', 'remo',
  'فلامنغو', 'بالميراس', 'كورينثيانز', 'ساو باولو', 'سانتوس', 'فلومينينسي',
  'بوتافوغو', 'غريميو', 'إنترناسيونال', 'كروزيرو', 'أتلتيكو مينيرو', 'فاسكو دا غاما',
  'ميراسول', 'براغانتينو', 'ريمو',
];

const ASIAN_ACL_CLUB_TOKENS = [
  'hilal', 'الهلال', 'sadd', 'السد', 'ittihad', 'الاتحاد', 'nassr', 'النصر',
  'gamba', 'shanghai', 'buriram', 'kashima', 'ratchaburi', 'kyoto', 'daejeon',
  'beijing', 'shorta', 'bengal', 'seeb', 'hussein', 'shabab al-ahli',
];

function looksLikeBrazilianFixture(homeName?: string, awayName?: string): boolean {
  const combined = `${homeName || ''} ${awayName || ''}`.toLowerCase();
  return BRAZILIAN_CLUB_TOKENS.some((t) => combined.includes(t));
}

function looksLikeAsianAclFixture(homeName?: string, awayName?: string): boolean {
  const combined = `${homeName || ''} ${awayName || ''}`.toLowerCase();
  return ASIAN_ACL_CLUB_TOKENS.some((t) => combined.includes(t));
}

/**
 * Checks if a match/competition belongs strictly to the supported competitions
 * shown in the Competitions schedule (SUPPORTED_COMPETITIONS).
 */
export function isSupportedScheduleCompetition(params: {
  id?: string | number;
  name?: string;
  country?: string;
  homeName?: string;
  awayName?: string;
}): boolean {
  const rawName = (params.name || '').toLowerCase().trim();
  const rawCountry = (params.country || '').toLowerCase().trim();
  const idStr = params.id != null ? String(params.id).trim() : '';

  // Reject women's, youth, and lower non-supported divisions
  if (
    rawName.includes('women') || rawName.includes('woman') || rawName.includes('femenil') ||
    rawName.includes('féminin') || rawName.includes('feminin') || rawName.includes('frauen') ||
    rawName.includes('ladies') || rawName.includes('uwcl') || rawName.includes('youth') ||
    /\bu-?1[5-9]\b|\bu-?2[0-3]\b/i.test(rawName) ||
    rawName.includes('efl trophy') || rawName.includes('league one') || rawName.includes('league two') ||
    rawName.includes('scottish championship') || rawName.includes('serie b') ||
    rawName.includes('ligue 2') || rawName.includes('2. bundesliga')
  ) {
    return false;
  }

  // Reject Brazilian Serie A mistakenly tagged under Italian Serie A / Euro
  if (
    looksLikeBrazilianFixture(params.homeName, params.awayName) &&
    (rawName.includes('serie a') || idStr === '135' || idStr === '4' || rawCountry.includes('italy') || rawCountry.includes('إيطاليا'))
  ) {
    return false;
  }

  // Disambiguate Asian Champions League clubs mistakenly tagged under UEFA Champions League
  if (
    looksLikeAsianAclFixture(params.homeName, params.awayName) &&
    (idStr === '2' || rawName.includes('uefa champions') || rawName.includes('دوري أبطال أوروبا'))
  ) {
    return true; // Maps to AFC Champions League Elite / Two (IDs 17 / 18), both in SUPPORTED_COMPETITIONS
  }

  const info = formatCompetitionInfo({
    id: params.id,
    name: params.name,
    country: params.country,
  });

  const normArabic = normalizeCompetitionName(info.competitionName);
  if (!SUPPORTED_COMPETITION_NAMES_NORM.has(normArabic)) {
    return false;
  }

  // Country guards for generic league names that exist in multiple countries
  const isUnknownCountry = !rawCountry || rawCountry === 'international' || rawCountry === 'world' || rawCountry === 'دولي';

  if (normArabic === normalizeCompetitionName('الدوري الإنجليزي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('england') || rawCountry.includes('إنجلترا') || rawCountry.includes('uk');
  }
  if (normArabic === normalizeCompetitionName('الدوري الإسباني')) {
    return isUnknownCountry || rawCountry.includes('spain') || rawCountry.includes('إسبانيا');
  }
  if (normArabic === normalizeCompetitionName('الدوري الإيطالي')) {
    return isUnknownCountry || rawCountry.includes('italy') || rawCountry.includes('إيطاليا');
  }
  if (normArabic === normalizeCompetitionName('الدوري الألماني')) {
    return isUnknownCountry || rawCountry.includes('germany') || rawCountry.includes('ألمانيا');
  }
  if (normArabic === normalizeCompetitionName('الدوري الفرنسي')) {
    return isUnknownCountry || rawCountry.includes('france') || rawCountry.includes('فرنسا');
  }
  if (normArabic === normalizeCompetitionName('كأس الرابطة الإنجليزية')) {
    return (
      isUnknownCountry ||
      rawCountry.includes('england') ||
      rawCountry.includes('إنجلترا') ||
      rawName.includes('carabao') ||
      rawName.includes('efl cup')
    );
  }
  if (normArabic === normalizeCompetitionName('الدوري البرتغالي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('portugal') || rawCountry.includes('البرتغال');
  }
  if (normArabic === normalizeCompetitionName('الدوري الهولندي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('netherlands') || rawCountry.includes('holland') || rawCountry.includes('هولندا');
  }
  if (normArabic === normalizeCompetitionName('الدوري التركي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('turkey') || rawCountry.includes('تركيا');
  }
  if (normArabic === normalizeCompetitionName('الدوري البلجيكي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('belgium') || rawCountry.includes('بلجيكا');
  }
  if (normArabic === normalizeCompetitionName('الدوري الاسكتلندي الممتاز')) {
    return isUnknownCountry || rawCountry.includes('scotland') || rawCountry.includes('اسكتلندا');
  }
  if (normArabic === normalizeCompetitionName('الدوري اليوناني الممتاز')) {
    return isUnknownCountry || rawCountry.includes('greece') || rawCountry.includes('اليونان');
  }
  if (normArabic === normalizeCompetitionName('الدوري البرازيلي')) {
    return isUnknownCountry || rawCountry.includes('brazil') || rawCountry.includes('البرازيل');
  }
  if (normArabic === normalizeCompetitionName('الدوري الأرجنتيني')) {
    return isUnknownCountry || rawCountry.includes('argentina') || rawCountry.includes('الأرجنتين');
  }

  return true;
}
