import { Router } from "express";
import { asyncHandler } from "../utils/async-handler";
import {
  getMatchStreamController,
  getMatchLiveSourcesController,
  getMatchoraSourceController,
  getActiveMatchesWithStreamsController,
  getStreamServersController,
  listStreamsController,
  createStreamController,
  updateStreamController,
  deleteStreamController,
} from "../controllers/streams.controller";

const router = Router();

/**
 * GET /api/streams/active-matches
 * Returns list of match IDs that currently have active authorized streams/iframes
 */
router.get("/active-matches", asyncHandler(getActiveMatchesWithStreamsController));

const DEFAULT_STREAM_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function isDirectCdnMediaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host.endsWith("tiktokcdn.com") ||
      /\.tiktokcdn-[a-z0-9-]+\.com$/.test(host) ||
      host.endsWith("ibyteimg.com") ||
      host.endsWith("byteimg.com") ||
      host.endsWith("fbcdn.net")
    );
  } catch {
    return false;
  }
}

function resolveUpstreamOrigin(rawOrigin: unknown, fallback = "https://matchora.pro"): string {
  if (typeof rawOrigin === "string" && rawOrigin.startsWith("https://")) {
    try {
      return new URL(rawOrigin).origin;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * GET /api/streams/clean-embed
 * Strips popup ads, click-hijackers, and sandbox-blocker scripts from Matchora embeds
 * while keeping the official HLS player + Canvas segment decoder working seamlessly.
 */
router.get("/clean-embed", asyncHandler(async (req, res) => {
  const targetUrl = req.query.url as string;
  if (!targetUrl || typeof targetUrl !== "string" || !targetUrl.startsWith("https://")) {
    return res.status(400).send("Invalid stream URL");
  }

  try {
    const parsedTarget = new URL(targetUrl);
    const origin = parsedTarget.origin;
    const proxyBase = `${req.baseUrl || "/api/streams"}`;

    const response = await fetch(targetUrl, {
      headers: {
        "User-Agent": DEFAULT_STREAM_UA,
        "Referer": `${origin}/`,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return res.status(response.status).send("Stream source temporarily unavailable");
    }

    let html = await response.text();

    // 1. Strip ad, tracker, popunder, app-gate, and sandbox-blocker <script> tags
    // Matches both attributes (e.g. src="https://acscdn.com/...") and inline bodies safely!
    html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs: string, body: string) => {
      const combined = `${attrs} ${body}`.toLowerCase();

      // Always keep core-js polyfills, hls.js library, and the main HLS video player script
      const isPlayerCore =
        attrs.includes("hls.min.js") ||
        body.includes("hls.loadSource") ||
        body.includes("Hls.Events") ||
        body.includes("core-js");
      if (isPlayerCore) {
        return full;
      }

      const isAdOrBlocker =
        combined.includes("aclib") ||
        combined.includes("acscdn") ||
        combined.includes("al5sm") ||
        combined.includes("clearonclick") ||
        combined.includes("googlesyndication") ||
        combined.includes("adsbygoogle") ||
        combined.includes("googletagmanager") ||
        combined.includes("boredflix") ||
        combined.includes("umami") ||
        combined.includes("__mosandbox") ||
        combined.includes("mosb") ||
        combined.includes("mo_sb") ||
        combined.includes("mo-gate") ||
        combined.includes("__moapp") ||
        combined.includes("window.open") ||
        combined.includes("useractivation") ||
        combined.includes("adsbox") ||
        combined.includes("iqzpcd") ||
        combined.includes("frubth") ||
        combined.includes("popunder") ||
        combined.includes("extancecompert");

      return isAdOrBlocker ? "<!-- stripped -->" : full;
    });

    // Remove inline ad overlay divs if present
    html = html.replace(/<div\b[^>]*class=["'][^"']*\badov\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, "");

    // 2. Neutralize cross-origin ALT fallback & RELAY hosts inside the player so /api/play always routes through play-proxy
    html = html.replace(/var\s+ALT\s*=\s*"[^"]*"/g, 'var ALT=""');
    html = html.replace(/var\s+RELAY\s*=\s*"[^"]*"/g, 'var RELAY=""');

    // 3. Ensure relative assets resolve cleanly without external navigation links on top of video
    html = html.replace(/src=["']\/logo\.webp[^"']*["']/gi, `src="${origin}/logo.webp"`);
    html = html.replace(/href=["']\/favicon\.ico["']/gi, `href="${origin}/favicon.ico"`);
    html = html.replace(/href=["']\/icon\.png["']/gi, `href="${origin}/icon.png"`);

    // 4. Force START_MUTED=true so Chrome autoplay starts playing immediately without blocking
    html = html.replace(/START_MUTED\s*=\s*false/g, "START_MUTED=true");

    // 5. Ensure video has playsinline & muted for iOS/Android/Desktop autoplay
    html = html.replace(/<video id="v"/i, '<video id="v" playsinline webkit-playsinline muted');

    // 6. Hide Matchora's external link badge/embed button and neutralize all popups & telemetry 404s
    const antiPopupScript = `
      <style>
        #mpbadge, #mpembed, .mp-embed, .mp-badge, .adov, #mo-gate, #mosb {
          display: none !important;
          pointer-events: none !important;
        }
      </style>
      <script>
        (function() {
          var STREAM_ORIGIN = ${JSON.stringify(origin)};
          var PROXY_BASE = ${JSON.stringify(proxyBase)};

          // Strictly block popups and ad script injection inside the player
          try {
            Object.defineProperty(window, 'open', {
              value: function() { return null; },
              writable: false,
              configurable: false
            });
          } catch (e) {
            window.open = function() { return null; };
          }
          window.moTrack = window.moTrack || function() {};

          // Block programmatic target="_blank" links or untrusted external redirects
          document.addEventListener('click', function(e) {
            var a = e.target && e.target.closest ? e.target.closest('a') : null;
            if (a && (a.target === '_blank' || (a.href && a.href.indexOf(location.host) === -1 && a.href.indexOf('http') === 0))) {
              e.preventDefault();
              e.stopPropagation();
            }
          }, true);

          // Route /api/play requests through backend play-proxy with matching IP & origin,
          // and silently ignore telemetry beacons (/api/cap, /api/leave, /api/report)
          var origFetch = window.fetch;
          var streamErrCount = 0;
          var notifiedParentErr = false;
          function notifyStreamError(reason) {
            if (notifiedParentErr) return;
            notifiedParentErr = true;
            try {
              window.parent.postMessage({ type: 'mz-stream-error', reason: reason || 'unavailable' }, '*');
            } catch (e) {}
          }
          window.fetch = function(input, init) {
            var isPlay = false;
            var isHls = false;
            if (typeof input === 'string') {
              var playIdx = input.indexOf('/api/play/');
              if (playIdx !== -1) {
                isPlay = true;
                var tail = input.slice(playIdx + '/api/play/'.length);
                var sep = tail.indexOf('?') !== -1 ? '&' : '?';
                input = PROXY_BASE + '/play-proxy/' + tail + sep + 'origin=' + encodeURIComponent(STREAM_ORIGIN);
              } else if (input.indexOf('/hls-proxy') !== -1) {
                isHls = true;
              } else if (input.indexOf('/api/cap') !== -1 || input.indexOf('/api/leave/') !== -1 || input.indexOf('/api/report/') !== -1) {
                return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
              }
            }
            return origFetch.call(this, input, init).then(function(res) {
              if (isPlay) {
                try {
                  res.clone().json().then(function(d) {
                    if (!res.ok || (d && d.ready === false && d.reason === 'capacity')) {
                      notifyStreamError((d && d.reason) || 'capacity');
                    } else if (d && d.ready === false) {
                      streamErrCount++;
                      if (streamErrCount >= 3) notifyStreamError(d.reason || 'not_ready');
                    }
                  }).catch(function() {
                    if (!res.ok) notifyStreamError('bad_play');
                  });
                } catch (e) {}
              } else if (isHls && !res.ok) {
                streamErrCount++;
                if (streamErrCount >= 2) notifyStreamError('hls_' + res.status);
              }
              return res;
            });
          };

          if (navigator.sendBeacon) {
            var origBeacon = navigator.sendBeacon.bind(navigator);
            navigator.sendBeacon = function(url, data) {
              if (typeof url === 'string' && (url.indexOf('/api/cap') !== -1 || url.indexOf('/api/leave/') !== -1)) {
                return true;
              }
              return origBeacon(url, data);
            };
          }

          // Instant muted autoplay on load + unmute cleanly on first tap inside video
          function tryStartMuted() {
            var v = document.getElementById('v');
            if (v && v.paused) {
              v.muted = true;
              var p = v.play();
              if (p && p.catch) p.catch(function() {});
            }
          }
          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', tryStartMuted);
          } else {
            tryStartMuted();
          }

          var unmutedOnce = false;
          function unmuteOnUserTap(e) {
            if (unmutedOnce) return;
            var v = document.getElementById('v');
            if (!v) return;
            // Let dedicated mute button toggle normally
            if (e && e.target && e.target.closest && e.target.closest('#mpmute')) {
              unmutedOnce = true;
              return;
            }
            unmutedOnce = true;
            v.muted = false;
            if (v.paused) {
              var p = v.play();
              if (p && p.catch) p.catch(function() {});
            }
          }
          document.addEventListener('click', unmuteOnUserTap, false);
          document.addEventListener('touchend', unmuteOnUserTap, false);
        })();
      </script>
    `;
    html = html.replace("</head>", `${antiPopupScript}</head>`);

    res.removeHeader("X-Frame-Options");
    res.removeHeader("Content-Security-Policy");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(html);
  } catch (err: any) {
    return res.status(502).send("Error loading clean stream");
  }
}));

/**
 * GET /api/streams/play-proxy/:ch
 * Proxies the Matchora play token request with the matching origin & Referer header
 */
router.get("/play-proxy/:ch", asyncHandler(async (req, res) => {
  const ch = String(req.params.ch || "");
  const streamOrigin = resolveUpstreamOrigin(req.query.origin, "https://matchora.pro");
  const rawParams = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (k === "origin" || v === undefined) continue;
    rawParams.set(k, Array.isArray(v) ? String(v[0]) : String(v));
  }
  const qs = rawParams.toString() ? `?${rawParams.toString()}` : "";
  const target = `${streamOrigin}/api/play/${encodeURIComponent(ch)}${qs}`;

  try {
    const response = await fetch(target, {
      headers: {
        "User-Agent": DEFAULT_STREAM_UA,
        "Referer": `${streamOrigin}/embed/channel/${encodeURIComponent(ch)}`,
        "Origin": streamOrigin,
      },
      signal: AbortSignal.timeout(8000),
    });

    const data = (await response.json().catch(() => null)) as any;
    if (!data) {
      return res.status(response.status || 502).json({ error: "Invalid upstream response" });
    }

    if (data.url && typeof data.url === "string") {
      // Proxy playlist manifest so CORS & IP-bound edge requests succeed cleanly
      data.url = `${req.baseUrl || "/api/streams"}/hls-proxy?origin=${encodeURIComponent(streamOrigin)}&url=${encodeURIComponent(data.url)}`;
    }
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(response.status).json(data);
  } catch {
    return res.status(502).json({ error: "Failed to fetch stream token" });
  }
}));

/**
 * GET /api/streams/hls-proxy
 * Proxies HLS playlists (.m3u8) and origin-locked segments, while leaving CORS-enabled
 * image CDN chunks direct so CanvasLoader prefetching runs at full CDN speed.
 */
router.get("/hls-proxy", asyncHandler(async (req, res) => {
  const targetUrl = req.query.url as string;
  if (!targetUrl || typeof targetUrl !== "string" || !targetUrl.startsWith("https://")) {
    return res.status(400).send("Invalid stream target URL");
  }

  const streamOrigin = resolveUpstreamOrigin(req.query.origin, "https://matchora.pro");
  const proxyBase = `${req.baseUrl || "/api/streams"}`;

  try {
    const response = await fetch(targetUrl, {
      headers: {
        "User-Agent": DEFAULT_STREAM_UA,
        "Referer": `${streamOrigin}/`,
        "Origin": streamOrigin,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return res.status(response.status).send("Failed to stream chunk");
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");

    const rewriteUri = (rawUri: string, baseUri: string, urlQuery: string) => {
      let fullUrl =
        rawUri.startsWith("http://") || rawUri.startsWith("https://")
          ? rawUri
          : new URL(rawUri, baseUri).toString();
      if (!fullUrl.includes("?") && urlQuery) {
        fullUrl += urlQuery;
      }
      // Leave public image CDN chunks direct so CanvasLoader's tkPrefetch & browser caching stay fast!
      if (!fullUrl.includes(".m3u8") && isDirectCdnMediaUrl(fullUrl)) {
        return fullUrl;
      }
      return `${proxyBase}/hls-proxy?origin=${encodeURIComponent(streamOrigin)}&url=${encodeURIComponent(fullUrl)}`;
    };

    const looksLikeM3u8 =
      targetUrl.toLowerCase().includes(".m3u8") ||
      contentType.includes("mpegurl");

    if (looksLikeM3u8) {
      const playlist = await response.text();
      const baseUri = targetUrl.substring(0, targetUrl.lastIndexOf("/") + 1);
      const urlQuery = targetUrl.includes("?") ? targetUrl.substring(targetUrl.indexOf("?")) : "";

      const lines = playlist.split(/\r?\n/);
      const rewritten = lines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith("#")) {
          // Also rewrite URI="..." inside #EXT-X-MAP / #EXT-X-KEY / #EXT-X-MEDIA
          return line.replace(/URI="([^"]+)"/gi, (_m, uri) => {
            return `URI="${rewriteUri(uri, baseUri, urlQuery)}"`;
          });
        }
        return rewriteUri(trimmed, baseUri, urlQuery);
      });

      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache, no-store");
      return res.send(rewritten.join("\n"));
    }

    // Binary segment (.ts / .m4s / key / etc.)
    if (contentType) res.setHeader("Content-Type", contentType);
    const contentLength = response.headers.get("content-length");
    if (contentLength) res.setHeader("Content-Length", contentLength);
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (response.body) {
      const { Readable } = await import("stream");
      return (Readable.fromWeb(response.body as any) as any).pipe(res);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    return res.send(buffer);
  } catch {
    return res.status(502).send("HLS proxy error");
  }
}));

/**
 * GET /api/streams/servers
 * Returns global server configuration (must be before /:matchId)
 */
router.get("/servers", asyncHandler(getStreamServersController));

/**
 * GET /api/streams/:matchId/matchora
 * GET /api/streams/matchora/:matchId
 * Returns direct Matchora source object { available, provider: "Matchora", embedUrl?, eventId?, reason? }
 */
router.get("/:matchId/matchora", asyncHandler(getMatchoraSourceController));
router.get("/matchora/:matchId", asyncHandler(getMatchoraSourceController));

/**
 * GET /api/streams/:matchId/sources
 * GET /api/streams/match/:matchId/sources
 * Returns structured canonical Live Sources array
 */
router.get("/:matchId/sources", asyncHandler(getMatchLiveSourcesController));
router.get("/match/:matchId/sources", asyncHandler(getMatchLiveSourcesController));

/**
 * GET /api/streams/:matchId
 * Returns authorized stream + server list for a specific match
 */
router.get("/:matchId", asyncHandler(getMatchStreamController));
router.get("/match/:matchId", asyncHandler(getMatchStreamController));

/**
 * Admin stream management endpoints
 */
router.get("/", asyncHandler(listStreamsController));
router.post("/", asyncHandler(createStreamController));
router.put("/:id", asyncHandler(updateStreamController));
router.delete("/:id", asyncHandler(deleteStreamController));

export default router;