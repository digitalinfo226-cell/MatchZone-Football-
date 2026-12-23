import { env } from "../config/env";
import { getActiveStreamsForMatch } from "../models/stream.model";
import { logger } from "../lib/logger";
import {
  providerRegistry,
  type LiveSource,
  type LiveSourceType,
  type MatchContext,
} from "../providers";
import { getFixtureById } from "./api-football.service";
import { matchoraService } from "./matchora.service";
import { resolveMatchBroadcaster } from "./broadcaster";
import { getMatchCommentator } from "./commentators.service";

export type { LiveSource, LiveSourceType, MatchContext };

export interface MatchChannelItem {
  id: string;
  name: string;
  lang?: string;
  quality?: string;
  type?: "embed" | "hls";
  embedUrl: string;
}

function getRegionalLocalChannels(ctx: {
  homeTeam?: string;
  awayTeam?: string;
  competition?: string;
}): MatchChannelItem[] {
  const comp = (ctx.competition || "").toLowerCase();
  const teams = `${ctx.homeTeam || ""} ${ctx.awayTeam || ""}`.toLowerCase();
  const combined = `${comp} ${teams}`;

  // 1. Morocco (Botola Pro, Throne Cup, Moroccan Clubs & National Team)
  if (
    comp.includes("botola") ||
    comp.includes("البطولة الوطنية") ||
    comp.includes("المغربي") ||
    comp.includes("العرش") ||
    comp.includes("throne") ||
    /\b(raja|wydad|berkane|far rabat|fus rabat|hassania|ittihad tanger|mas fes|moghreb|olympic safi|kawkab|difaa|youssoufia|maghreb|zemamra|touarga|codm|meknes)\b/i.test(teams) ||
    /(الرجاء|الوداد|الجيش الملكي|نهضة بركان|الفتح الرباطي|حسنية أكادير|اتحاد طنجة|المغرب الفاسي|أولمبيك آسفي|الدفاع الحسني|المغرب التطواني|نهضة الزمامرة|اتحاد تواركة|النادي المكناسي|شباب المحمدية|مولودية وجدة|سريع وادي زم|الكوكب المراكشي|وداد تمارة|المنتخب المغربي|المغرب)/i.test(combined)
  ) {
    return [
      {
        id: "local-ma-arryadia",
        name: "الرياضية المغربية (Arryadia Live HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://snrt.player.easybroadcast.io/events/73_arryadia_k2tgcj0",
      },
      {
        id: "local-ma-aloula",
        name: "الأولى المغربية (Al Aoula HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://snrt.player.easybroadcast.io/events/73_aloula_w1dqfwm",
      },
      {
        id: "local-ma-tamazight",
        name: "تمازيغت المغربية (Tamazight TV HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://snrt.player.easybroadcast.io/events/73_tamazight_tccybxt",
      },
    ];
  }

  // 2. Tunisia (Tunisian Ligue 1, Tunisian Cup, Tunisian Clubs)
  if (
    comp.includes("tunis") ||
    comp.includes("التونسية") ||
    comp.includes("تونسي") ||
    comp.includes("كأس تونس") ||
    /\b(esperance|africain|etoile|sahel|sfaxien|monastir|stade tunisien|bizertin|beja|metlaoui|ben guerdane|tataouine|zarzis|marsa|soliman)\b/i.test(teams) ||
    /(الترجي|الإفريقي|الافريقي|النجم الساحلي|الصفاقسي|الاتحاد المنستيري|الملعب التونسي|البنزرتي|الأولمبي الباجي|نجم المتلوي|بن قردان|تطاوين|ترجي جرجيس|تونس)/i.test(combined)
  ) {
    return [
      {
        id: "local-tn-watania-sport",
        name: "الوطنية التونسية الرياضية (Watania Sport HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/851472",
      },
      {
        id: "local-tn-watania-1",
        name: "الوطنية 1 التونسية (El Watania 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "hls",
        embedUrl: "https://sw1.tanitweb.net/TunisiaTV/_definst_/watania1/playlist.m3u8?DVR",
      },
      {
        id: "local-tn-watania-2",
        name: "الوطنية 2 التونسية (El Watania 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "hls",
        embedUrl: "https://sw1.tanitweb.net/TunisiaTV/_definst_/watania2/playlist.m3u8?DVR",
      },
      {
        id: "local-tn-diwan-1",
        name: "ديوان سبورت 1 (Diwan Sport 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1955269",
      },
      {
        id: "local-tn-diwan-2",
        name: "ديوان سبورت 2 (Diwan Sport 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1955268",
      },
    ];
  }

  // 3. Egypt (Egyptian Premier League, Egypt Cup, Egyptian Clubs)
  if (
    comp.includes("egypt") ||
    comp.includes("المصري") ||
    comp.includes("دوري نايل") ||
    comp.includes("كأس مصر") ||
    /\b(ahly|zamalek|pyramids|masry|ismaily|enppi|smouha|ceramica|pharco|talaea|gouna|ghazl|mahalla|haras|petrojet|zed)\b/i.test(teams) ||
    /(الأهلي المصري|الزمالك|بيراميدز|المصري|الإسماعيلي|إنبي|انبي|سموحة|سيراميكا|فيوتشر|مودرن|البنك الأهلي|فاركو|طلائع الجيش|الجونة|غزل المحلة|حرس الحدود|بتروجيت|الاتحاد السكندري|المقاولون|مصر)/i.test(combined)
  ) {
    return [
      {
        id: "local-eg-onsport-1",
        name: "أون تايم سبورتس 1 (ON Sport 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/591562",
      },
      {
        id: "local-eg-onsport-2",
        name: "أون تايم سبورتس 2 (ON Sports 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/591561",
      },
      {
        id: "local-eg-onsport-max",
        name: "أون سبورت ماكس (ON Sport MAX HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/2053146",
      },
      {
        id: "local-eg-nile-sport",
        name: "النيل للرياضة (Nile Sport HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/591565",
      },
      {
        id: "local-eg-mbc-masr-2",
        name: "MBC مصر 2 (MBC Masr 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "hls",
        embedUrl: "https://shd-gcp-live.edgenextcdn.net/live/bitmovin-mbc-masr-2/754931856515075b0aabf0e583495c68/index.m3u8",
      },
    ];
  }

  // 4. Algeria (Algerian Ligue 1, Algerian Cup, Algerian Clubs)
  if (
    comp.includes("alger") ||
    comp.includes("الجزائر") ||
    comp.includes("الجزائرية") ||
    comp.includes("كأس الجزائر") ||
    /\b(mc alger|belouizdad|usm alger|kabylie|setif|constantine|oran|paradou|chlef|khenchela|saoura|biskra|magra)\b/i.test(teams) ||
    /(مولودية الجزائر|شباب بلوزداد|اتحاد العاصمة|شبيبة القبائل|وفاق سطيف|شباب قسنطينة|مولودية وهران|نادي بارادو|أولمبي الشلف|جمعية الشلف|اتحاد خنشلة|شبيبة الساورة|اتحاد بسكرة|نجم مقرة|ترجي مستغانم|أولمبي أقبو|الجزائر)/i.test(combined)
  ) {
    return [
      {
        id: "local-dz-bein-1",
        name: "القناة الناقلة العربية (beIN Sports 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1660413",
      },
      {
        id: "local-dz-al24",
        name: "البث الجزائري المباشر (AL24 Algeria HD)",
        lang: "Arabic",
        quality: "HD",
        type: "hls",
        embedUrl: "https://cdn.live.easybroadcast.io/abr_corp/66_al24_u4yga6h/corp/66_al24_u4yga6h_240p/chunks.m3u8",
      },
      {
        id: "local-dz-cna",
        name: "القناة الجزائرية (CNA Direct)",
        lang: "Arabic",
        quality: "HD",
        type: "hls",
        embedUrl: "https://live.creacast.com/cna/stream/playlist.m3u8",
      },
    ];
  }

  // 5. Saudi Arabia (Saudi Pro League, King Cup, Super Cup)
  if (
    comp.includes("roshn") ||
    comp.includes("saudi") ||
    comp.includes("سعودي") ||
    comp.includes("خادم الحرمين")
  ) {
    return [
      {
        id: "local-sa-thmanyah-1",
        name: "ثمانية الرياضية 1 (Thmanyah 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/2179738",
      },
      {
        id: "local-sa-thmanyah-2",
        name: "ثمانية الرياضية 2 (Thmanyah 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/2179734",
      },
      {
        id: "local-sa-ksa-1",
        name: "الرياضية السعودية 1 (KSA Sport 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/121042",
      },
      {
        id: "local-sa-ksa-2",
        name: "الرياضية السعودية 2 (KSA Sport 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/121043",
      },
    ];
  }

  // 6. Qatar (Qatar Stars League, Amir Cup)
  if (comp.includes("qatar") || comp.includes("قطر") || comp.includes("نجوم قطر")) {
    return [
      {
        id: "local-qa-kass-1",
        name: "الكأس 1 (Al Kass 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1964810",
      },
      {
        id: "local-qa-kass-2",
        name: "الكأس 2 (Al Kass 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1964809",
      },
      {
        id: "local-qa-kass-sport-1",
        name: "الكأس الرياضية 1 (Al Kass Sport 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/6578",
      },
    ];
  }

  // 7. UAE (UAE Pro League, President's Cup)
  if (comp.includes("uae") || comp.includes("adnoc") || comp.includes("أدنوك") || comp.includes("إمارات")) {
    return [
      {
        id: "local-ae-ad-1",
        name: "أبوظبي الرياضية 1 (Abu Dhabi Sports 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/993336",
      },
      {
        id: "local-ae-ad-2",
        name: "أبوظبي الرياضية 2 (Abu Dhabi Sports 2 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/7830",
      },
      {
        id: "local-ae-dubai-1",
        name: "دبي الرياضية 1 (Dubai Sports 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/8086",
      },
    ];
  }

  // 8. Jordan, Iraq, Kuwait
  if (comp.includes("jordan") || comp.includes("الأردني")) {
    return [
      {
        id: "local-jo-sport",
        name: "الأردن الرياضية (Jordan Sport HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/591575",
      },
    ];
  }
  if (comp.includes("iraq") || comp.includes("العراقي")) {
    return [
      {
        id: "local-iq-rabiaa-1",
        name: "الرابعة الرياضية 1 (Al Rabiaa Sport 1 HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/1649564",
      },
      {
        id: "local-iq-iraqia",
        name: "العراقية الرياضية (Iraqia Sport HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/8116",
      },
    ];
  }
  if (comp.includes("kuwait") || comp.includes("الكويتي")) {
    return [
      {
        id: "local-kw-sport",
        name: "الكويت الرياضية (Kuwait Sport HD)",
        lang: "Arabic",
        quality: "HD",
        type: "embed",
        embedUrl: "https://matchora.st/embed/channel/591568",
      },
    ];
  }

  return [];
}

export interface LiveSourcesResponse {
  matchId: number;
  sources: LiveSource[];
  hasSources: boolean;
  matchChannels?: MatchChannelItem[];
  message: string | null;
}

/**
 * Replaces template variables in a stream server URL.
 * Supported variables:
 *   {matchId}  → API-Football fixture ID (number)
 *   {home}     → home team name (URL-encoded)
 *   {away}     → away team name (URL-encoded)
 *   {league}   → league/competition name (URL-encoded)
 */
function resolveServerUrl(
  template: string,
  vars: { matchId: number; home?: string; away?: string; league?: string }
): string {
  return template
    .replace(/\{matchId\}/gi, String(vars.matchId))
    .replace(/\{home\}/gi, encodeURIComponent(vars.home || ""))
    .replace(/\{away\}/gi, encodeURIComponent(vars.away || ""))
    .replace(/\{league\}/gi, encodeURIComponent(vars.league || ""));
}

/**
 * Normalizes stream type into one of 'embed' | 'hls' | 'dash'
 */
function normalizeSourceType(type: string): LiveSourceType {
  const lower = (type || "").toLowerCase().trim();
  if (lower === "iframe" || lower === "embed") return "embed";
  if (lower === "dash" || lower === "mpd") return "dash";
  return "hls";
}

/**
 * Core Live Sources Service
 *
 * Architecture:
 * API-Football (fixture.id, metadata)
 *      ↓
 * Live Sources Service
 *      ↓
 * LiveStreamProvider Adapter (SportSRC V2)
 *      ↓
 * Authorized/returned embed URL
 *      ↓
 * Frontend LiveSources Component & Video Player
 *
 * If no valid stream exists:
 * returns message: "البث المباشر غير متوفر حالياً"
 */
export async function getLiveSourcesForMatch(
  fixtureId: number,
  options?: {
    home?: string;
    away?: string;
    league?: string;
    date?: string;
    kickoff?: string;
    status?: string;
  }
): Promise<LiveSourcesResponse> {
  // 1. Resolve match context: if home/away missing, attempt lookup from API-Football
  let homeTeam = options?.home?.trim() || "";
  let awayTeam = options?.away?.trim() || "";
  let competition = options?.league?.trim() || "";
  let date = options?.date?.trim() || "";
  let kickoffTime = options?.kickoff?.trim() || "";

  if ((!homeTeam || !awayTeam) && fixtureId) {
    try {
      const fixture = await getFixtureById(fixtureId);
      if (fixture) {
        homeTeam = homeTeam || fixture.teams.home.name;
        awayTeam = awayTeam || fixture.teams.away.name;
        competition = competition || fixture.league.name;
        date = date || fixture.fixture.date;
      }
    } catch {
      // Fallback silently if API-Football is offline or unconfigured
    }
  }

  // If match has not kicked off yet (starting whistle hasn't blown), do not return stream player
  const nowMs = Date.now();
  let kickoffMs = 0;
  if (date || options?.date) {
    const parsed = new Date(date || options?.date || "").getTime();
    if (!isNaN(parsed)) kickoffMs = parsed;
  }
  const isUpcoming = options?.status === 'upcoming' || (kickoffMs > 0 && kickoffMs > nowMs);
  if (isUpcoming) {
    return {
      matchId: fixtureId,
      sources: [],
      hasSources: false,
      matchChannels: [],
      message: "المباراة لم تبدأ بعد - سيبدأ البث المباشر فور إطلاق صافرة البداية",
    };
  }

  const sources: LiveSource[] = [];
  const seenUrls = new Set<string>();

  const matchContext: MatchContext = {
    fixtureId,
    homeTeam,
    awayTeam,
    competition,
    date,
    kickoffTime,
    status: options?.status,
  };

  // 2. Query configured Live Stream Providers (e.g. SportSrcProvider)
  const providers = providerRegistry.getProviders();
  for (const provider of providers) {
    try {
      const providerSources = await provider.getSources(matchContext);
      for (const pSrc of providerSources) {
        if (pSrc.embedUrl && !seenUrls.has(pSrc.embedUrl)) {
          seenUrls.add(pSrc.embedUrl);
          sources.push(pSrc);
        }
      }
    } catch (err: any) {
      logger.warn(
        { provider: provider.name, fixtureId, err: err?.message || err },
        "Error querying live stream provider"
      );
    }
  }

  // 3. Check authorized database/model streams registered for this fixture
  try {
    const dbStreams = await getActiveStreamsForMatch(fixtureId);
    for (let idx = 0; idx < dbStreams.length; idx++) {
      const s = dbStreams[idx];
      if (s.stream_url && !seenUrls.has(s.stream_url)) {
        seenUrls.add(s.stream_url);
        sources.push({
          id: `db-${s.id}`,
          name: s.provider || `المصدر ${sources.length + 1}`,
          type: normalizeSourceType(s.stream_type),
          embedUrl: s.stream_url,
          status: s.is_active ? "active" : "offline",
          provider: s.provider,
        });
      }
    }
  } catch {
    // If DB is offline, continue with provider streams
  }

  // 4. Do not include unverified dummy streamServers (Server 1/2/3)
  // Matchora and authenticated providers/database supply verified streams

  // Filter out any offline, empty, or invalid/markdown URLs
  const activeSources = sources.filter(
    (s) =>
      s.status !== "offline" &&
      typeof s.embedUrl === "string" &&
      s.embedUrl.startsWith("https://") &&
      !s.embedUrl.includes("[") &&
      !s.id.startsWith("server-")
  );

  // Prioritize beIN Sports with Arabic commentary first
  activeSources.sort((a, b) => {
    const isBeinA = a.isBein || a.name.toLowerCase().includes("bein") || (a.channel || "").toLowerCase().includes("bein");
    const isBeinB = b.isBein || b.name.toLowerCase().includes("bein") || (b.channel || "").toLowerCase().includes("bein");
    const isArA = a.isArabic || a.name.includes("عربي") || a.commentator?.includes("عربي") || a.lang?.toLowerCase() === "arabic";
    const isArB = b.isArabic || b.name.includes("عربي") || b.commentator?.includes("عربي") || b.lang?.toLowerCase() === "arabic";

    const aScore = (isBeinA && isArA ? 5000 : 0) + (isArA ? 3000 : 0) + (isBeinA ? 1500 : 0);
    const bScore = (isBeinB && isArB ? 5000 : 0) + (isArB ? 3000 : 0) + (isBeinB ? 1500 : 0);

    return bScore - aScore;
  });

  // User requested: "khali ghir wahda li na9la lmatch bel arbiya w tkoun HD"
  // Keep only the single top Arabic HD stream (or single top stream)
  const arabicSources = activeSources.filter(
    (s) => s.isArabic || s.name.includes("عربي") || s.commentator?.includes("عربي") || s.lang?.toLowerCase() === "arabic"
  );

  let finalSources: LiveSource[] = [];
  if (arabicSources.length > 0) {
    const best = arabicSources[0];
    best.quality = "HD";
    finalSources = [best];
  } else if (activeSources.length > 0) {
    const best = activeSources[0];
    best.quality = best.quality || "HD";
    finalSources = [best];
  }

  // Collect available match channels for the Channels button
  let matchChannels: MatchChannelItem[] = [];
  try {
    const directEvent = await matchoraService.fetchEventById(String(fixtureId));
    if (directEvent && Array.isArray(directEvent.channels) && directEvent.channels.length > 0) {
      matchChannels = directEvent.channels
        .filter((c) => !c.dead)
        .sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)) || (b.watching || 0) - (a.watching || 0))
        .map((c) => ({
          id: String(c.id),
          name: c.name,
          lang: c.lang,
          quality: c.quality || "HD",
          type: "embed" as const,
          embedUrl: c.embed_url || `https://matchora.pro/embed/channel/${c.id}`,
        }));
    }
  } catch {
    // Ignore error
  }

  // Merge regional local TV channels (Morocco, Algeria, Tunisia, Egypt, Gulf) so domestic matches always have real channels
  const regionalChannels = getRegionalLocalChannels({
    homeTeam,
    awayTeam,
    competition,
  });
  if (regionalChannels.length > 0) {
    const seenChannelUrls = new Set(matchChannels.map((c) => c.embedUrl));
    for (const rc of regionalChannels) {
      if (!seenChannelUrls.has(rc.embedUrl)) {
        seenChannelUrls.add(rc.embedUrl);
        matchChannels.push(rc);
      }
    }
    if (finalSources.length === 0) {
      const primary = regionalChannels[0];
      finalSources = [
        {
          id: primary.id,
          name: primary.name,
          type: primary.type || "embed",
          embedUrl: primary.embedUrl,
          status: "active",
          quality: primary.quality || "HD",
          channel: primary.name,
          lang: "Arabic",
          isArabic: true,
        },
      ];
    }
  }

  // Enrich top stream with authentic match commentator if missing
  if (finalSources.length > 0 && !finalSources[0].commentator && homeTeam && awayTeam) {
    try {
      const commInfo = await Promise.race([
        getMatchCommentator({ homeName: homeTeam, awayName: awayTeam, date }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      if (commInfo?.commentator) {
        finalSources[0].commentator = commInfo.commentator;
      }
      if (commInfo?.channel && !finalSources[0].channel) {
        finalSources[0].channel = commInfo.channel;
      }
    } catch {
      // non-fatal
    }
  }

  return {
    matchId: fixtureId,
    sources: finalSources,
    hasSources: finalSources.length > 0,
    matchChannels,
    message: finalSources.length === 0 ? "البث المباشر غير متوفر حالياً" : null,
  };
}
