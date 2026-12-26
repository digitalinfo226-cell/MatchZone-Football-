interface AssetsFetcher {
  fetch(request: Request | string): Promise<Response>;
}

interface Env {
  ASSETS: AssetsFetcher;
  BACKEND_ORIGIN?: string;
}

const DEFAULT_BACKEND_ORIGIN = "https://matchzone-mu.vercel.app";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const backendOrigin = (env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, "");
      const targetUrl = new URL(`${url.pathname}${url.search}`, backendOrigin);

      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": url.origin,
            "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Requested-With,X-Admin-Token",
            "Access-Control-Allow-Credentials": "true",
          },
        });
      }

      const headers = new Headers(request.headers);
      headers.delete("host");
      headers.set("x-forwarded-host", url.host);
      headers.set("x-forwarded-proto", "https");

      try {
        console.log(
          JSON.stringify({
            message: "proxying api request",
            method: request.method,
            path: url.pathname,
          })
        );

        const upstream = await fetch(targetUrl.toString(), {
          method: request.method,
          headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          redirect: "manual",
        });

        const responseHeaders = new Headers(upstream.headers);
        responseHeaders.set("Access-Control-Allow-Origin", url.origin);
        responseHeaders.set("Access-Control-Allow-Credentials", "true");

        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: responseHeaders,
        });
      } catch (err) {
        console.error(
          JSON.stringify({
            message: "api proxy failed",
            path: url.pathname,
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return Response.json(
          { error: "Upstream backend unavailable", code: "UPSTREAM_UNAVAILABLE" },
          { status: 502 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};
