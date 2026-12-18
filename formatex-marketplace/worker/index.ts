interface Env {
  ASSETS: Fetcher
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
}

function withHeaders(response: Response, cacheControl: string): Response {
  const headers = new Headers(response.headers)
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v)
  headers.set("Cache-Control", cacheControl)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return Response.json({ error: "Method not allowed" }, { status: 405, headers: CORS_HEADERS })
    }

    const url = new URL(request.url)

    if (url.pathname === "/" || url.pathname === "/api/health") {
      return Response.json(
        {
          service: "formatex-marketplace",
          endpoints: {
            index: "/index.json",
            package: "/packages/<name>.json",
            icon: "/icons/<name>.svg",
            readme: "/readmes/<name>.md",
          },
        },
        { headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=60" } },
      )
    }

    const assetResponse = await env.ASSETS.fetch(request)
    if (assetResponse.status === 404) {
      return Response.json({ error: "Not found" }, { status: 404, headers: CORS_HEADERS })
    }

    const cache = url.pathname === "/index.json" ? "public, max-age=120, stale-while-revalidate=600" : "public, max-age=3600"
    return withHeaders(assetResponse, cache)
  },
} satisfies ExportedHandler<Env>
