import crypto from "node:crypto";
import { logger } from "../lib/logger";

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

interface CacheEntry {
  timestamp: number;
  data: LiveNewsArticle[];
}

const newsCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function cleanHtmlTags(html: string): string {
  if (!html) return "";
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#8220;/g, "“")
    .replace(/&#8221;/g, "”")
    .replace(/&#8217;/g, "’")
    .replace(/&apos;/g, "'")
    .replace(/The post.*appeared first.*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatArabicTimeAgo(dateStr: string): string {
  try {
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    if (diffMinutes < 5) return "الآن";
    if (diffMinutes < 60) return `منذ ${diffMinutes} دقيقة`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours === 1) return "منذ ساعة";
    if (diffHours === 2) return "منذ ساعتين";
    if (diffHours < 11) return `منذ ${diffHours} ساعات`;
    if (diffHours < 24) return `منذ ${diffHours} ساعة`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return "أمس";
    if (diffDays === 2) return "منذ يومين";
    return `منذ ${diffDays} أيام`;
  } catch {
    return "اليوم";
  }
}

interface RssFeedConfig {
  idPrefix: string;
  url: string;
  source: string;
  footballOnly: boolean;
  defaultTags: string[];
}

const RSS_FEEDS: RssFeedConfig[] = [
  {
    idPrefix: "winwin",
    url: "https://www.winwin.com/rss",
    source: "winwin",
    footballOnly: true,
    defaultTags: ["كرة القدم", "الدوريات العالمية"],
  },
  {
    idPrefix: "france24",
    url: "https://www.france24.com/ar/%D8%B1%D9%8A%D8%A7%D8%B6%D8%A9/rss",
    source: "فرانس 24",
    footballOnly: true,
    defaultTags: ["كرة القدم العالمية", "البطولات الكبرى"],
  },
  {
    idPrefix: "cnn",
    url: "https://arabic.cnn.com/api/v1/rss/sport/rss.xml",
    source: "CNN بالعربية",
    footballOnly: true,
    defaultTags: ["كرة القدم", "رياضة عالمية"],
  },
  {
    idPrefix: "rt",
    url: "https://arabic.rt.com/rss/sport/",
    source: "RT عربي",
    footballOnly: true,
    defaultTags: ["كرة القدم", "أخبار الرياضة"],
  },
  {
    idPrefix: "hespress",
    url: "https://www.hespress.com/sport/feed",
    source: "هسبريس الرياضية",
    footballOnly: true,
    defaultTags: ["كرة القدم", "رياضة المغرب والعالم"],
  },
];

const FOOTBALL_RELEVANCE_KEYWORDS = [
  "كرة القدم",
  "الدوري",
  "دوري",
  "كأس",
  "مونديال",
  "هدف",
  "أهداف",
  "مرمى",
  "مباراة",
  "مباريات",
  "منتخب",
  "المنتخب",
  "نادي",
  "ملعب",
  "حارس",
  "مهاجم",
  "مدافع",
  "مدرب",
  "الليغا",
  "البريميرليغ",
  "الكالتشيو",
  "البوندسليغا",
  "تشامبيونز",
  "فيفا",
  "يويفا",
  "كاف",
  "ميركاتو",
  "انتقال",
  "صفقة",
  "ريال مدريد",
  "برشلونة",
  "أتلتيكو",
  "بايرن",
  "ليفربول",
  "مانشستر",
  "السيتي",
  "أرسنال",
  "تشيلسي",
  "توتنهام",
  "باريس",
  "إنتر",
  "ميلان",
  "نابولي",
  "فيورنتينا",
  "يوفنتوس",
  "روما",
  "الهلال",
  "النصر",
  "الاتحاد",
  "الأهلي",
  "الزمالك",
  "الوداد",
  "الرجاء",
  "بركان",
  "المغرب",
  "ميسي",
  "رونالدو",
  "مبابي",
  "صلاح",
  "حكيمي",
  "يامال",
  "فينيسيوس",
  "بيلينغهام",
  "هالاند",
  "غوارديولا",
  "أنشيلوتي",
  "أبطال أوروبا",
  "أبطال إفريقيا",
  "كأس العالم",
  "القارات",
];

const NON_FOOTBALL_EXCLUSIONS = [
  "فورمولا",
  "التنس",
  "كرة السلة",
  "nba",
  "الملاكمة",
  "مصارعة",
  "ufc",
  "الغولف",
  "سباق",
  "الدراجات",
  "السباحة",
  "ألعاب القوى",
  "الشطرنج",
  "هوكي",
  "الكريكيت",
];

function isFootballArticle(title: string, desc: string, tags: string[]): boolean {
  const combined = `${title} ${desc} ${tags.join(" ")}`.toLowerCase();
  const isOtherSport = NON_FOOTBALL_EXCLUSIONS.some((ex) => combined.includes(ex.toLowerCase()));
  if (isOtherSport && !combined.includes("كرة القدم")) return false;
  return FOOTBALL_RELEVANCE_KEYWORDS.some((kw) => combined.includes(kw.toLowerCase()));
}

function inferArticleCategory(title: string, desc: string, tags: string[]): { category: string; categorySlug: string } {
  const combined = `${title} ${desc} ${tags.join(" ")}`.toLowerCase();
  for (const [slug, rule] of Object.entries(CATEGORY_KEYWORDS)) {
    if (rule.keywords.some((kw) => combined.includes(kw.toLowerCase()))) {
      return { category: rule.label, categorySlug: slug };
    }
  }
  return { category: "الكرة العالمية", categorySlug: "all" };
}

function isMoroccanLocalArticle(article: LiveNewsArticle): boolean {
  const txt = `${article.title} ${article.excerpt}`.toLowerCase();
  const moroccoOnlyKws = [
    "المغرب",
    "المغربي",
    "مغاربة",
    "الوداد",
    "الرجاء",
    "بركان",
    "الجيش الملكي",
    "البطولة الاحترافية",
    "الركراكي",
    "لقجع",
    "الجامعة الملكية",
    "الزيات",
    "حسنية",
    "اتحاد طنجة",
    "أولمبيك آسفي",
    "الفتح الرباطي",
  ];
  const globalClubKws = [
    "ريال مدريد",
    "برشلونة",
    "باريس سان",
    "ليفربول",
    "مانشستر",
    "أرسنال",
    "تشيلسي",
    "بايرن",
    "إنتر",
    "ميلان",
    "يوفنتوس",
    "نابولي",
    "دوري أبطال أوروبا",
    "الدوري الإنجليزي",
    "الدوري الإسباني",
    "النصر",
    "الهلال",
    "رونالدو",
    "ميسي",
  ];
  if (globalClubKws.some((kw) => txt.includes(kw.toLowerCase())) && !txt.includes("الوداد") && !txt.includes("الرجاء")) {
    return false;
  }
  return moroccoOnlyKws.some((kw) => txt.includes(kw.toLowerCase()));
}

function extractImageFromItem(item: string, desc: string, contentMatch: string): string {
  const direct =
    item.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ||
    item.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ||
    item.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1] ||
    contentMatch.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
    desc.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
    "";
  return direct.trim();
}

/**
 * Fetch genuine sports news items from a configured RSS feed
 */
async function fetchRssFeed(config: RssFeedConfig): Promise<LiveNewsArticle[]> {
  try {
    const res = await fetch(config.url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];

    const xml = await res.text();
    const items = xml.split("<item>").slice(1);
    const articles: LiveNewsArticle[] = [];

    for (const item of items) {
      const rawTitle =
        item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/)?.[1] ||
        item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ||
        "";
      const link =
        item.match(/<link><!\[CDATA\[([\s\S]*?)\]\]><\/link>/)?.[1] ||
        item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ||
        "";
      const pubDate = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";

      if (!rawTitle || !link) continue;

      const rawDesc =
        item.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/)?.[1] ||
        item.match(/<description>([\s\S]*?)<\/description>/)?.[1] ||
        "";
      const contentMatch =
        item.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/)?.[1] ||
        item.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/)?.[1] ||
        "";

      const title = cleanHtmlTags(rawTitle);
      const cleanDesc = cleanHtmlTags(rawDesc);
      const tagMatches = [
        ...item.matchAll(/<category[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/category>/g),
      ]
        .map((m) => cleanHtmlTags(m[1]))
        .filter(Boolean);

      if (config.footballOnly && !isFootballArticle(title, cleanDesc, tagMatches)) {
        continue;
      }

      const img = extractImageFromItem(item, rawDesc, contentMatch);
      if (!img) continue;

      const paragraphs = contentMatch
        ? contentMatch
            .split(/<\/p>|\n/)
            .map((p) => cleanHtmlTags(p))
            .filter((p) => p.length > 25)
        : cleanDesc
        ? [cleanDesc]
        : [];

      const hash = crypto.createHash("md5").update(link || title).digest("hex").slice(0, 16);
      const inferred = inferArticleCategory(title, cleanDesc, tagMatches);
      const safePubDate = pubDate && !Number.isNaN(new Date(pubDate).getTime())
        ? new Date(pubDate).toISOString()
        : new Date().toISOString();

      articles.push({
        id: `${config.idPrefix}-${hash}`,
        title,
        category: inferred.category,
        categorySlug: inferred.categorySlug,
        excerpt: cleanDesc ? (cleanDesc.length > 180 ? cleanDesc.slice(0, 180) + "..." : cleanDesc) : title,
        content: paragraphs.length > 0 ? paragraphs : [cleanDesc || title],
        imageUrl: img,
        source: config.source,
        sourceUrl: link.trim(),
        pubDate: safePubDate,
        timeAgo: formatArabicTimeAgo(safePubDate),
        readTime: paragraphs.length > 3 ? "4 دقائق قراءة" : "3 دقائق قراءة",
        tags: tagMatches.length > 0 ? tagMatches.slice(0, 5) : config.defaultTags,
      });
    }
    return articles;
  } catch (err: any) {
    logger.debug({ error: err.message, source: config.source }, "RSS feed fetch timed out or failed");
    return [];
  }
}

/**
 * Categorization rules mapping keywords to categories
 */
const CATEGORY_KEYWORDS: Record<string, { label: string; keywords: string[] }> = {
  champions: {
    label: "دوري أبطال أوروبا",
    keywords: [
      "أبطال أوروبا",
      "دوري الأبطال",
      "تشامبيونز",
      "تشامبيونزليغ",
      "ريال مدريد",
      "برشلونة",
      "بايرن",
      "باريس سان جيرمان",
      "مانشستر سيتي",
      "إنتر",
      "ميلان",
      "أرسنال",
      "يوفنتوس",
      "أتلتيكو",
      "أوروبا",
    ],
  },
  premier: {
    label: "الدوري الإنجليزي",
    keywords: [
      "الدوري الإنجليزي",
      "البريميرليغ",
      "ليفربول",
      "مانشستر يونايتد",
      "مانشستر سيتي",
      "أرسنال",
      "تشيلسي",
      "توتنهام",
      "نيوكاسل",
      "أستون فيلا",
      "صلاح",
      "غوارديولا",
    ],
  },
  laliga: {
    label: "الدوري الإسباني",
    keywords: [
      "الدوري الإسباني",
      "الليغا",
      "ريال مدريد",
      "برشلونة",
      "أتلتيكو مدريد",
      "مبابي",
      "فينيسيوس",
      "بيلينغهام",
      "لامين يامال",
      "كلاسيكو",
    ],
  },
  transfers: {
    label: "سوق الانتقالات",
    keywords: [
      "انتقال",
      "انتقالات",
      "ميركاتو",
      "صفقة",
      "صفقات",
      "تعاقد",
      "ضم",
      "عقد",
      "رحيل",
      "يوقع",
      "تجديد",
      "مفاوضات",
    ],
  },
  international: {
    label: "المنتخبات والكرة العربية",
    keywords: [
      "المغرب",
      "المنتخب",
      "أسود الأطلس",
      "الركراكي",
      "حكيمي",
      "بونو",
      "دياز",
      "كأس أمم",
      "كأس العالم",
      "مونديال",
      "أفريقيا",
      "تصفيات",
      "الجزائر",
      "مصر",
      "تونس",
      "السعودية",
    ],
  },
};

/**
 * Fetch genuine raw items from live feeds only (no demo/mock articles)
 */
async function fetchAllRawArticles(): Promise<LiveNewsArticle[]> {
  const feedResults = await Promise.allSettled(RSS_FEEDS.map((feed) => fetchRssFeed(feed)));
  const liveItems: LiveNewsArticle[] = [];

  for (const r of feedResults) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      liveItems.push(...r.value);
    }
  }

  // Deduplicate by title similarity
  const seen = new Set<string>();
  const unique: LiveNewsArticle[] = [];

  for (const art of liveItems) {
    const key = art.title.replace(/[\s\-_،.:«»"']+/g, "").slice(0, 24);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(art);
    }
  }

  unique.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

  // Balance international & Moroccan football coverage (~3 global items per 1 Moroccan item)
  const globalPool: LiveNewsArticle[] = [];
  const moroccoPool: LiveNewsArticle[] = [];
  for (const art of unique) {
    if (isMoroccanLocalArticle(art)) moroccoPool.push(art);
    else globalPool.push(art);
  }

  const balanced: LiveNewsArticle[] = [];
  let gi = 0;
  let mi = 0;
  while (gi < globalPool.length || mi < moroccoPool.length) {
    for (let k = 0; k < 3 && gi < globalPool.length; k++) {
      balanced.push(globalPool[gi++]);
    }
    if (mi < moroccoPool.length) {
      balanced.push(moroccoPool[mi++]);
    }
  }

  return balanced;
}

/**
 * Main public entrypoint for live news (pure real articles, no demo data)
 */
export async function getLiveFootballNews(category = "all"): Promise<LiveNewsArticle[]> {
  const catSlug = category.toLowerCase().trim() || "all";
  const cacheKey = `genuine_news_${catSlug}`;

  const cached = newsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS && cached.data.length > 0) {
    return cached.data;
  }

  const allArticles = await fetchAllRawArticles();

  let filtered: LiveNewsArticle[] = [];

  if (catSlug === "all") {
    filtered = allArticles;
  } else {
    const rule = CATEGORY_KEYWORDS[catSlug];
    if (rule) {
      filtered = allArticles.filter((art) => {
        if (art.categorySlug === catSlug) return true;
        const text = (art.title + " " + art.excerpt + " " + art.tags.join(" ")).toLowerCase();
        return rule.keywords.some((kw) => text.includes(kw.toLowerCase()));
      });

      filtered = filtered.map((a) => ({
        ...a,
        category: rule.label,
        categorySlug: catSlug,
      }));
    } else {
      filtered = allArticles;
    }
  }

  // Mark first article as featured
  if (filtered.length > 0) {
    filtered[0].isFeatured = true;
  }

  if (filtered.length > 0) {
    newsCache.set(cacheKey, {
      timestamp: Date.now(),
      data: filtered,
    });
  }

  return filtered;
}

/**
 * Retrieve a specific news article by ID
 */
export async function getNewsArticleById(id: string): Promise<LiveNewsArticle | null> {
  const articles = await getLiveFootballNews("all");
  return articles.find((art) => art.id === id) || null;
}
