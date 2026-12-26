interface Env {
  BACKEND_ORIGIN?: string;
}

const DEFAULT_BACKEND_ORIGIN = "https://matchzone-mu.vercel.app";

export async function onRequest(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  const { request, env } = context;
  const backendOrigin = (env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, "");

  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, backendOrigin);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": incomingUrl.origin,
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Requested-With,X-Admin-Token",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  }

  const forwardedHeaders = new Headers(request.headers);
  forwardedHeaders.delete("host");
  forwardedHeaders.set("x-forwarded-host", incomingUrl.host);
  forwardedHeaders.set("x-forwarded-proto", "https");

  try {
    const upstreamResponse = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: forwardedHeaders,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });

    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set("Access-Control-Allow-Origin", incomingUrl.origin);
    responseHeaders.set("Access-Control-Allow-Credentials", "true");

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        message: "Cloudflare Pages API proxy error",
        path: incomingUrl.pathname,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return Response.json(
      { error: "Upstream backend unavailable", code: "UPSTREAM_UNAVAILABLE" },
      { status: 502 }
    );
  }
}
