import { logger } from "../lib/logger";
import { resolveTeamEnglishSearchName } from "./football.service";

export interface MatchCommentatorResult {
  commentator: string | null;
  channel: string | null;
  source: string | null;
}

interface ScheduleEntry {
  homeRaw: string;
  awayRaw: string;
  channel: string | null;
  commentator: string | null;
  dateIso: string;
}

interface PreviewCard {
  title: string;
  matchTag: string;
  url: string;
  dateIso: string;
}

interface CommentatorIndex {
  entries: ScheduleEntry[];
  previewCards: PreviewCard[];
  fetchedAt: number;
}

const INDEX_TTL_MS = 15 * 60 * 1000;
const ARTICLE_TTL_MS = 15 * 60 * 1000;
const GOAL_SECTION_BASE =
  "https://www.goal.com/ar/%D8%A7%D9%84%D9%82%D8%B3%D9%85/%D8%A7%D9%84%D9%82%D9%86%D9%88%D8%A7%D8%AA-%D8%A7%D9%84%D9%86%D8%A7%D9%82%D9%84%D8%A9";
const GOAL_SECTION_ID = "1g5ur1rolvxsy10zop276pqcmi";
const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
};

let cachedIndex: CommentatorIndex | null = null;
let inFlightIndex: Promise<CommentatorIndex> | null = null;
const articleCache = new Map<string, { data: MatchCommentatorResult; expiresAt: number }>();

const EXTRA_TEAM_ALIASES: Record<string, string[]> = {
  // Premier League & EFL
  "manchester city": ["مانشستر سيتي", "مان سيتي"],
  "manchester united": ["مانشستر يونايتد", "مان يونايتد"],
  "liverpool": ["ليفربول"],
  "arsenal": ["آرسنال", "أرسنال", "ارسنال"],
  "chelsea": ["تشيلسي"],
  "tottenham hotspur": ["توتنهام", "توتنهام هوتسبير"],
  "newcastle united": ["نيوكاسل", "نيوكاسل يونايتد"],
  "aston villa": ["أستون فيلا", "استون فيلا"],
  "west ham united": ["وست هام", "وست هام يونايتد"],
  "brighton": ["برايتون", "برايتون أند هوف ألبيون"],
  "everton": ["إيفرتون", "ايفرتون"],
  "fulham": ["فولهام"],
  "bournemouth": ["بورنموث", "اف سي بورنموث"],
  "crystal palace": ["كريستال بالاس"],
  "brentford": ["برينتفورد"],
  "nottingham forest": ["نوتنجهام فورست", "نوتينغهام فورست"],
  "ipswich town": ["إيبسويتش تاون", "إبسويتش"],
  "leeds united": ["ليدز يونايتد"],
  "sunderland": ["سندرلاند"],
  "hull city": ["هال سيتي"],
  "coventry city": ["كوفنتري سيتي"],
  "bradford city": ["برادفورد", "برادفورد سيتي"],
  "wolverhampton wanderers": ["ولفرهامبتون", "وولفرهامبتون"],

  // La Liga & Copa del Rey
  "real madrid": ["ريال مدريد"],
  "barcelona": ["برشلونة"],
  "atletico madrid": ["أتلتيكو مدريد", "اتلتيكو مدريد"],
  "athletic club": ["أتلتيك بلباو", "أتلتيكو بيلباو", "أتلتيك بيلباو"],
  "real sociedad": ["ريال سوسيداد", "ريال سوسييداد"],
  "real betis": ["ريال بيتيس"],
  "villarreal": ["فياريال"],
  "sevilla": ["إشبيلية", "اشبيلية"],
  "valencia": ["فالنسيا"],
  "girona": ["جيرونا"],
  "celta vigo": ["سيلتا فيجو", "سيلتا فيغو"],
  "osasuna": ["أوساسونا", "اوساسونا"],
  "getafe": ["خيتافي"],
  "espanyol": ["إسبانيول", "اسبانيول"],
  "mallorca": ["مايوركا"],
  "rayo vallecano": ["رايو فاييكانو", "رايو فاليكانو"],
  "deportivo alaves": ["ألافيس", "ديبورتيفو ألافيس"],
  "levante": ["ليفانتي"],
  "deportivo la coruna": ["ديبورتيفو لاكورونيا", "لاكورونيا", "ديبورتيفو لاكورنيا"],
  "real avila": ["ريال أفيلا", "ريال افيلا"],
  "granada": ["غرناطة"],
  "cadiz": ["قادش"],
  "sporting gijon": ["سبورتنج خيخون", "سبورتينغ خيخون"],
  "andorra": ["أندورا"],
  "tenerife": ["تينيريفي"],
  "malaga": ["مالاجا", "ملقا"],
  "real zaragoza": ["سرقسطة", "ريال سرقسطة"],
  "albacete": ["ألباسيتي"],
  "castellon": ["كاستيون"],
  "racing santander": ["راسينج سانتاندير", "راسينغ سانتاندير"],

  // Serie A
  "inter milan": ["إنتر", "إنتر ميلان", "انتر"],
  "ac milan": ["ميلان", "إيه سي ميلان"],
  "juventus": ["يوفنتوس"],
  "napoli": ["نابولي"],
  "as roma": ["روما"],
  "lazio": ["لاتسيو"],
  "atalanta": ["أتالانتا", "اتالانتا"],
  "fiorentina": ["فيورنتينا"],
  "bologna": ["بولونيا"],
  "torino": ["تورينو"],
  "genoa": ["جنوى"],
  "udinese": ["أودينيزي"],
  "como": ["كومو"],
  "sassuolo": ["ساسوولو", "ساسولو"],
  "parma": ["بارما"],
  "frosinone": ["فروزينوني"],
  "lecce": ["ليتشي"],
  "cagliari": ["كالياري"],
  "venezia": ["فينيسا", "فينيزيا"],
  "monza": ["مونزا"],
  "palermo": ["باليرمو"],

  // Bundesliga
  "bayern munich": ["بايرن ميونخ"],
  "borussia dortmund": ["بوروسيا دورتموند", "دورتموند"],
  "bayer leverkusen": ["باير ليفركوزن", "ليفركوزن"],
  "rb leipzig": ["لايبزيج", "لايبزيغ", "آر بي لايبزيغ"],
  "eintracht frankfurt": ["آينتراخت فرانكفورت"],
  "werder bremen": ["فيردر بريمن"],
  "sc freiburg": ["فرايبورج", "فرايبورغ"],
  "stuttgart": ["شتوتغارت", "شتوتجارت"],
  "wolfsburg": ["فولفسبورغ", "فولفسبورج"],

  // Ligue 1
  "paris saint germain": ["باريس سان جيرمان", "باريس"],
  "monaco": ["موناكو"],
  "marseille": ["مارسيليا"],
  "lyon": ["ليون"],
  "lille": ["ليل"],
  "rennes": ["رين"],
  "lorient": ["لوريان"],
  "nice": ["نيس"],
  "lens": ["لانس"],

  // Arab & African Clubs
  "al hilal": ["الهلال", "الهلال السعودي"],
  "al hilal omdurman": ["الهلال", "الهلال أم درمان", "الهلال السوداني"],
  "al nassr": ["النصر", "النصر السعودي"],
  "al ittihad": ["الاتحاد", "الاتحاد السعودي"],
  "al ahli": ["الأهلي", "الأهلي السعودي"],
  "al ahly": ["الأهلي", "الأهلي المصري"],
  "al qadsiah": ["القادسية"],
  "al taawoun": ["التعاون"],
  "al ettifaq": ["الاتفاق"],
  "al shabab": ["الشباب"],
  "al khaleej": ["الخليج"],
  "al diriyah": ["الدرعية"],
  "al faisaly": ["الفيصلي"],
  "al fayha": ["الفيحاء"],
  "abha": ["أبها"],
  "al riyadh": ["الرياض"],
  "zamalek": ["الزمالك"],
  "pyramids": ["بيراميدز"],
  "esperance tunis": ["الترجي", "الترجي الرياضي", "الترجي التونسي"],
  "petro de luanda": ["بترو أتلتيكو", "بترو اتلتيكو", "بيترو أتلتيكو"],
  "cr belouizdad": ["شباب بلوزداد"],
  "as maniema union": ["مانيما", "اتحاد مانيما"],
  "rs berkane": ["نهضة بركان"],
  "simba sc": ["سيمبا"],
  "mas fes": ["المغرب الفاسي"],
  "horoya ac": ["حوريا", "هورويا"],
  "fus rabat": ["الفتح الرباطي"],
  "difaa el jadidi": ["الدفاع الجديدي", "الدفاع الحسني الجديدي"],
  "wydad casablanca": ["الوداد", "الوداد الرياضي"],
  "raja casablanca": ["الرجاء", "الرجاء الرياضي"],
  "as far": ["الجيش الملكي"],
  "mamelodi sundowns": ["صن داونز", "ماميلودي صن داونز"],
  "young africans": ["يانج أفريكانز", "يانغ أفريكانز"],

  // Other European
  "trabzonspor": ["طرابزون سبور"],
  "red star belgrade": ["النجم الأحمر", "النجم الاحمر"],
  "fenerbahce": ["فنربخشه", "فنربخشة"],
  "galatasaray": ["غلطة سراي", "جالطة سراي"],
  "besiktas": ["بشكتاش"],
  "ajax": ["أياكس", "اياكس"],
  "sporting braga": ["سبورتنج براجا", "سبورتينغ براغا"],
  "fc copenhagen": ["كوبنهاجن", "كوبنهاغن"],
  "panathinaikos": ["باناثينايكوس"],
  "midtjylland": ["ميدتيلاند", "ميتيلاند"],
  "gent": ["جينت", "غينت"],
};

function normalizeArabicText(raw: string): string {
  return (raw || "")
    .replace(/[\u064B-\u065F\u0670]/g, "") // strip harakat
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(نادي|فريق)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function stripArabicAl(text: string): string {
  return text
    .split(" ")
    .map((w) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w))
    .join(" ");
}

function normalizeLatinText(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’.\-_]/g, " ")
    .replace(/\b(fc|cf|sc|ac|as|us|cd|ud|rc|rcd|afc|ssc|fk|sk|bk|ik|vfb|vfl|tsg|fsv|sv|rb|1|club|united|city|hotspur|wanderers|albion)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const AR_TO_LATIN_CHAR: Record<string, string> = {
  ا: "a",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "g",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "k",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  و: "w",
  ي: "y",
  پ: "p",
  چ: "ch",
  ڤ: "v",
  گ: "g",
};

function toPhoneticSkeleton(raw: string): string {
  const hasAr = /[\u0600-\u06FF]/.test(raw);
  let latin = "";
  if (hasAr) {
    const ar = stripArabicAl(normalizeArabicText(raw));
    for (const ch of ar) {
      if (ch === " ") latin += " ";
      else if (AR_TO_LATIN_CHAR[ch]) latin += AR_TO_LATIN_CHAR[ch];
      else if (/[a-z0-9]/.test(ch)) latin += ch;
    }
  } else {
    latin = normalizeLatinText(raw);
  }

  return latin
    .replace(/ph/g, "f")
    .replace(/sh|ch|sch/g, "s")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/th/g, "t")
    .replace(/qu|ck|c(?=[aou])/g, "k")
    .replace(/c(?=[ei])/g, "s")
    .replace(/[vw]/g, "f")
    .replace(/p/g, "b")
    .replace(/j/g, "g")
    .replace(/q/g, "k")
    .replace(/[aeiouyw]/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTeamSignatures(rawName: string): {
  arForms: Set<string>;
  enForms: Set<string>;
  skeletons: Set<string>;
} {
  const arForms = new Set<string>();
  const enForms = new Set<string>();
  const skeletons = new Set<string>();

  const addAr = (val?: string) => {
    if (!val) return;
    const norm = normalizeArabicText(val);
    if (norm) {
      arForms.add(norm);
      arForms.add(stripArabicAl(norm));
      const sk = toPhoneticSkeleton(norm);
      if (sk.length >= 3) skeletons.add(sk);
    }
  };

  const addEn = (val?: string) => {
    if (!val) return;
    const norm = normalizeLatinText(val);
    if (norm) {
      enForms.add(norm);
      const sk = toPhoneticSkeleton(norm);
      if (sk.length >= 3) skeletons.add(sk);
    }
  };

  if (/[\u0600-\u06FF]/.test(rawName)) {
    addAr(rawName);
    const enGuess = resolveTeamEnglishSearchName(rawName);
    if (enGuess && !/[\u0600-\u06FF]/.test(enGuess)) addEn(enGuess);
  } else {
    addEn(rawName);
  }

  // Enrich from EXTRA_TEAM_ALIASES both ways
  const normRawAr = stripArabicAl(normalizeArabicText(rawName));
  const normRawEn = normalizeLatinText(rawName);
  for (const [canonEn, arList] of Object.entries(EXTRA_TEAM_ALIASES)) {
    const canonEnNorm = normalizeLatinText(canonEn);
    const arNorms = arList.map((a) => stripArabicAl(normalizeArabicText(a)));
    const matchesEn =
      normRawEn &&
      (normRawEn === canonEnNorm ||
        (normRawEn.length >= 4 && (canonEnNorm.includes(normRawEn) || normRawEn.includes(canonEnNorm))));
    const matchesAr =
      normRawAr &&
      arNorms.some((a) => a === normRawAr || (normRawAr.length >= 4 && (a.includes(normRawAr) || normRawAr.includes(a))));

    if (matchesEn || matchesAr) {
      addEn(canonEn);
      for (const a of arList) addAr(a);
    }
  }

  return { arForms, enForms, skeletons };
}

function bigrams(s: string): Set<string> {
  const clean = s.replace(/\s+/g, "");
  const out = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    out.add(clean.slice(i, i + 2));
  }
  return out;
}

function diceSimilarity(a: string, b: string): number {
  const ca = a.replace(/\s+/g, "");
  const cb = b.replace(/\s+/g, "");
  if (!ca || !cb) return 0;
  if (ca === cb) return 1;
  if (ca.length < 3 || cb.length < 3) return 0;
  if (ca.includes(cb) || cb.includes(ca)) {
    const minLen = Math.min(ca.length, cb.length);
    const maxLen = Math.max(ca.length, cb.length);
    if (minLen >= 4 && minLen / maxLen >= 0.6) return 0.9;
  }
  const ba = bigrams(ca);
  const bb = bigrams(cb);
  if (ba.size === 0 || bb.size === 0) return 0;
  let inter = 0;
  for (const g of ba) if (bb.has(g)) inter++;
  return (2 * inter) / (ba.size + bb.size);
}

function teamsMatchScore(
  sigA: ReturnType<typeof buildTeamSignatures>,
  sigB: ReturnType<typeof buildTeamSignatures>
): number {
  for (const a of sigA.arForms) {
    if (sigB.arForms.has(a)) return 1;
  }
  for (const a of sigA.enForms) {
    if (sigB.enForms.has(a)) return 1;
  }

  let best = 0;
  for (const a of sigA.arForms) {
    for (const b of sigB.arForms) {
      if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
        best = Math.max(best, 0.92);
      } else {
        best = Math.max(best, diceSimilarity(a, b));
      }
    }
  }
  for (const a of sigA.enForms) {
    for (const b of sigB.enForms) {
      if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
        best = Math.max(best, 0.92);
      } else {
        best = Math.max(best, diceSimilarity(a, b));
      }
    }
  }
  for (const sa of sigA.skeletons) {
    for (const sb of sigB.skeletons) {
      best = Math.max(best, diceSimilarity(sa, sb) * 0.95);
    }
  }
  return best;
}

function cleanCommentatorName(raw?: string | null): string | null {
  if (!raw) return null;
  let s = raw
    .replace(/&nbsp;/gi, " ")
    .replace(/\u200f|\u200e/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || s === "-" || s === "—" || s === "–") return null;
  if (/لم يحدد|لم يعلن|لم تعلن|لم تختر|غير معروف|قريباً|لاحقاً|تحدد لاحق/i.test(s)) return null;
  // Strip trailing channel clarifications like "عبر ثمانية 1، بينما ..."
  s = s.replace(/[،,].*$/, "").trim();
  s = s.replace(/^(?:المعلق|بصوت|التعليق)\s*[:：]?\s*/i, "").trim();
  if (!s || s.length < 3 || s.length > 48) return null;
  return s;
}

function cleanChannelName(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  if (!s || s === "-" || s === "—" || /غير معروف/.test(s)) return null;
  return s;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNextData(html: string): any | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function parseScheduleTablesFromHtml(html: string, dateIso: string): ScheduleEntry[] {
  const entries: ScheduleEntry[] = [];
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)];
  for (const table of tables) {
    const rows = [...table[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((tr) =>
      [...tr[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((td) =>
        decodeHtmlEntities(td[1])
      )
    );
    if (rows.length < 2) continue;
    const header = rows[0];
    const matchCol = header.findIndex((h) => h.includes("المباراة"));
    if (matchCol === -1) continue;
    const chCol = header.findIndex((h) => h.includes("القنوات") || h.includes("القناة"));
    const commCol = header.findIndex((h) => h.includes("التعليق") || h.includes("المعلق"));

    for (const row of rows.slice(1)) {
      const fixtureText = row[matchCol] || "";
      const parts = fixtureText.split(/\s*[-–—]\s*/);
      if (parts.length < 2) continue;
      const homeRaw = parts[0].trim();
      const awayRaw = parts.slice(1).join(" - ").trim();
      if (!homeRaw || !awayRaw) continue;

      const channel = chCol !== -1 ? cleanChannelName(row[chCol]) : null;
      const commentator = commCol !== -1 ? cleanCommentatorName(row[commCol]) : null;
      if (!channel && !commentator) continue;

      entries.push({
        homeRaw,
        awayRaw,
        channel,
        commentator,
        dateIso,
      });
    }
  }
  return entries;
}

function extractLexicalText(node: any, out: string[] = []): string[] {
  if (!node) return out;
  if (typeof node.text === "string") out.push(node.text);
  if (Array.isArray(node.children)) {
    for (const ch of node.children) extractLexicalText(ch, out);
  }
  return out;
}

function extractCommentatorFromSentence(sentence: string): string | null {
  const text = sentence.replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (/لم تختر|لم تعلن|لم تحدد|لم يتم تحديد|لم يعلن/i.test(text)) return null;

  const patterns = [
    // "اختارت شبكة بي إن سبورتس، عبدالله الغامدي، للتعليق على ..."
    // "اختارت شبكة MBC عصام عبده للتعليق على ..."
    // "اختارت تختر شبكة ثمانية فهد العتيبي، للتعليق على ..."
    /(?:اختارت|اسندت|أسندت|كلفت)\s+(?:تختر\s+)?(?:شبكة|قنوات|قناة)\s+[^،.]+?[،\s]+([^\s،.]+(?:\s+[^\s،.]+){1,3})[،\s]+(?:للتعليق|معلقا|معلقاً)/,
    // "اختارت شبكة بي إن سبورتس، علي محمد علي، معلقا على ..."
    /(?:اختارت)\s+(?:شبكة|قنوات|قناة)\s+[^،.]+?[،]\s*([^،.]{4,45}?)[،]\s*(?:للتعليق|معلقا|معلقاً)/,
    // "أسندت شبكة بي إن سبورتس، مهمة التعليق على ... إلى حسن العيدروس."
    /(?:أسندت|اسندت|أوكلت).*?(?:مهمة\s+التعليق|التعليق).*?\s+إلى\s+(?:المعلق\s+)?([^،.]{4,45}?)(?:\.|،|$)/,
    // "سيكون المعلق عصام الشوالي ... / بصوت المعلق ..."
    /(?:بصوت\s+(?:المعلق\s+)?|المعلق\s*[:：]\s*|يعلق\s+(?:عليها\s+)?(?:المعلق\s+)?)([^،.]{4,45}?)(?:\s+على|\.|،|$)/,
  ];

  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const candidate = cleanCommentatorName(m[1]);
      if (
        candidate &&
        !/^(?:شبكة|قناة|قنوات|بي إن|مباراة|المباراة|معلقا|معلقاً)/.test(candidate)
      ) {
        return candidate;
      }
    }
  }
  return null;
}

async function fetchGoalSectionPage(page: number): Promise<any[]> {
  try {
    const url = `${GOAL_SECTION_BASE}/${page}/${GOAL_SECTION_ID}`;
    const res = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const nextData = parseNextData(html);
    return nextData?.props?.pageProps?.content?.newsArchive?.news?.cards || [];
  } catch (err: any) {
    logger.warn({ err: err?.message, page }, "Goal section fetch failed");
    return [];
  }
}

async function buildCommentatorIndex(): Promise<CommentatorIndex> {
  const [page1Cards, page2Cards] = await Promise.all([
    fetchGoalSectionPage(1),
    fetchGoalSectionPage(2),
  ]);

  const allCards = [...page1Cards, ...page2Cards];
  const dailyCards = new Map<string, { url: string; dateIso: string }>();
  const previewCards: PreviewCard[] = [];

  for (const card of allCards) {
    const title: string = card?.title || "";
    const rawUrl: string = card?.url || "";
    if (!rawUrl) continue;
    const fullUrl = rawUrl.startsWith("http") ? rawUrl : `https://www.goal.com${rawUrl}`;
    const dateIso: string = (card?.publishTime || "").slice(0, 10);

    if (title.includes("جدول مباريات اليوم")) {
      if (!dailyCards.has(fullUrl)) {
        dailyCards.set(fullUrl, { url: fullUrl, dateIso });
      }
    } else if (/القنوات الناقلة|المعلق/.test(title)) {
      const matchTag =
        card?.tags?.tags?.find((t: any) => t?.pageType === "MATCH")?.name || "";
      previewCards.push({
        title,
        matchTag,
        url: fullUrl,
        dateIso,
      });
    }
  }

  // Backup: check Kooora homepage for today's schedule article if needed
  try {
    const kRes = await fetch("https://www.kooora.com/", {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (kRes.ok) {
      const kHtml = await kRes.text();
      const m = kHtml.match(
        /href="([^"]*(?:%D8%AC%D8%AF%D9%88%D9%84-%D9%85%D8%A8%D8%A7%D8%B1%D9%8A%D8%A7%D8%AA-%D8%A7%D9%84%D9%8A%D9%88%D9%85|جدول-مباريات-اليوم)[^"]*)"/
      );
      if (m && m[1]) {
        const kUrl = m[1].startsWith("http") ? m[1] : `https://www.kooora.com${m[1]}`;
        const bltMatch = kUrl.match(/(blt[a-z0-9]+)$/i);
        const alreadyHasId = bltMatch
          ? Array.from(dailyCards.keys()).some((u) => u.endsWith(bltMatch[1]))
          : dailyCards.has(kUrl);
        if (!alreadyHasId) {
          dailyCards.set(kUrl, {
            url: kUrl,
            dateIso: new Date().toISOString().slice(0, 10),
          });
        }
      }
    }
  } catch {
    // non-fatal
  }

  const dailyList = Array.from(dailyCards.values()).slice(0, 8);
  const dailyHtmlResults = await Promise.allSettled(
    dailyList.map(async (item) => {
      const res = await fetch(item.url, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return [];
      const html = await res.text();
      return parseScheduleTablesFromHtml(html, item.dateIso);
    })
  );

  const entries: ScheduleEntry[] = [];
  for (const r of dailyHtmlResults) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      entries.push(...r.value);
    }
  }

  logger.info(
    { scheduleEntries: entries.length, previewCards: previewCards.length },
    "Refreshed live Arabic commentator index"
  );

  return {
    entries,
    previewCards,
    fetchedAt: Date.now(),
  };
}

async function getCommentatorIndex(): Promise<CommentatorIndex> {
  if (cachedIndex && Date.now() - cachedIndex.fetchedAt < INDEX_TTL_MS) {
    return cachedIndex;
  }
  if (inFlightIndex) return inFlightIndex;

  inFlightIndex = buildCommentatorIndex()
    .then((idx) => {
      cachedIndex = idx;
      return idx;
    })
    .finally(() => {
      inFlightIndex = null;
    });

  return inFlightIndex;
}

async function fetchIndividualPreviewCommentator(url: string): Promise<MatchCommentatorResult> {
  const cached = articleCache.get(url);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const result: MatchCommentatorResult = { commentator: null, channel: null, source: null };
  try {
    const res = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return result;
    const html = await res.text();

    // Try table inside article first
    const tableRows = parseScheduleTablesFromHtml(html, "");
    if (tableRows.length > 0) {
      result.commentator = tableRows[0].commentator;
      result.channel = tableRows[0].channel;
    }

    // Parse Lexical JSON heading + next paragraph
    const nextData = parseNextData(html);
    const article = nextData?.props?.pageProps?.content?.article;
    const rawJb = article?.body?.jsonBody;
    const jb = typeof rawJb === "string" ? JSON.parse(rawJb) : rawJb;
    const blocks: any[] = jb?.root?.children || [];

    for (let i = 0; i < blocks.length; i++) {
      const txt = extractLexicalText(blocks[i]).join("").trim();
      if (!result.commentator && (txt.includes("معلق مباراة") || txt.includes("من معلق"))) {
        const nextTxt = extractLexicalText(blocks[i + 1]).join("").trim();
        const extracted = extractCommentatorFromSentence(nextTxt);
        if (extracted) {
          result.commentator = extracted;
          result.source = "goal-article";
        }
      }
      if (!result.channel && (txt.includes("القنوات الناقلة") || txt.includes("القناة الناقلة"))) {
        const nextTxt = extractLexicalText(blocks[i + 1]).join("").trim();
        const chMatch = nextTxt.match(
          /(beIN\s*SPORTS(?:\s*(?:HD\s*)?\d+)?|beIN\s*Sports\s*\d+|ثمانية(?:\s*\d+)?|stc\s*tv|MBC\s*(?:شاهد|مصر|أكشن)|ON\s*(?:Time\s*)?Sport(?:\s*\d+)?|أون\s*سبورت(?:\s*(?:ماكس|بلس))?|أبوظبي\s*الرياضية(?:\s*\d+)?|الكأس(?:\s*\d+)?|المغربية\s*الرياضية)/i
        );
        if (chMatch && chMatch[1]) {
          result.channel = cleanChannelName(chMatch[1]);
        }
      }
    }
  } catch (err: any) {
    logger.warn({ err: err?.message, url }, "Failed to parse preview article commentator");
  }

  articleCache.set(url, { data: result, expiresAt: Date.now() + ARTICLE_TTL_MS });
  return result;
}

function dateDistanceDays(aIso?: string, bIso?: string): number {
  if (!aIso || !bIso) return 0;
  const ta = Date.parse(aIso.slice(0, 10));
  const tb = Date.parse(bIso.slice(0, 10));
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.abs(ta - tb) / 86400000;
}

function extractTeamsFromCard(card: PreviewCard): [string, string] | null {
  if (card.matchTag && card.matchTag.includes("ضد")) {
    const parts = card.matchTag.split(/\s*ضد\s*/);
    if (parts.length >= 2) return [parts[0].trim(), parts[1].trim()];
  }
  const vsMatch = card.title.match(/(?:لمباراة\s+)?(.+?)\s+ضد\s+(.+?)(?:\s+في\s+|\s*[:：]|$)/);
  if (vsMatch) {
    return [vsMatch[1].trim(), vsMatch[2].trim()];
  }
  const m = card.title.match(/لمباراة\s+(.+?)\s+و([^\s]+(?:\s+[^\s]+){0,2})\s+في\s+/);
  if (m) {
    return [m[1].trim(), m[2].trim()];
  }
  return null;
}

export async function getMatchCommentator(params: {
  homeName?: string;
  awayName?: string;
  date?: string;
}): Promise<MatchCommentatorResult> {
  const home = (params.homeName || "").trim();
  const away = (params.awayName || "").trim();
  if (!home || !away) {
    return { commentator: null, channel: null, source: null };
  }

  try {
    const index = await getCommentatorIndex();
    const homeSig = buildTeamSignatures(home);
    const awaySig = buildTeamSignatures(away);

    // 1. Search daily schedule tables (most accurate & structured)
    let bestEntry: ScheduleEntry | null = null;
    let bestScore = 0;

    for (const entry of index.entries) {
      const eHomeSig = buildTeamSignatures(entry.homeRaw);
      const eAwaySig = buildTeamSignatures(entry.awayRaw);

      const directMin = Math.min(
        teamsMatchScore(homeSig, eHomeSig),
        teamsMatchScore(awaySig, eAwaySig)
      );
      const swappedMin = Math.min(
        teamsMatchScore(homeSig, eAwaySig),
        teamsMatchScore(awaySig, eHomeSig)
      );
      const pairScore = Math.max(directMin, swappedMin);
      if (pairScore < 0.72) continue;

      const dayDiff = dateDistanceDays(params.date, entry.dateIso);
      if (params.date && dayDiff > 5) continue;

      // Prefer entries that actually have a commentator and are closest to the match date
      const finalScore =
        pairScore * 100 + (entry.commentator ? 10 : 0) - dayDiff * 2;
      if (finalScore > bestScore) {
        bestScore = finalScore;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestEntry.commentator) {
      return {
        commentator: bestEntry.commentator,
        channel: bestEntry.channel,
        source: "goal-schedule",
      };
    }

    // 2. Check individual match preview cards (handles matches not yet in daily table or "-" rows)
    let bestCard: PreviewCard | null = null;
    let bestCardScore = 0;

    for (const card of index.previewCards) {
      const pair = extractTeamsFromCard(card);
      if (!pair) continue;
      const cHomeSig = buildTeamSignatures(pair[0]);
      const cAwaySig = buildTeamSignatures(pair[1]);

      const directMin = Math.min(
        teamsMatchScore(homeSig, cHomeSig),
        teamsMatchScore(awaySig, cAwaySig)
      );
      const swappedMin = Math.min(
        teamsMatchScore(homeSig, cAwaySig),
        teamsMatchScore(awaySig, cHomeSig)
      );
      const pairScore = Math.max(directMin, swappedMin);
      if (pairScore < 0.72) continue;

      if (pairScore > bestCardScore) {
        bestCardScore = pairScore;
        bestCard = card;
      }
    }

    if (bestCard) {
      const artRes = await fetchIndividualPreviewCommentator(bestCard.url);
      return {
        commentator: artRes.commentator,
        channel: artRes.channel || bestEntry?.channel || null,
        source: artRes.commentator ? "goal-article" : bestEntry ? "goal-schedule" : null,
      };
    }

    if (bestEntry) {
      return {
        commentator: null,
        channel: bestEntry.channel,
        source: "goal-schedule",
      };
    }
  } catch (err: any) {
    logger.warn({ err: err?.message, home, away }, "Commentator lookup error");
  }

  return { commentator: null, channel: null, source: null };
}
