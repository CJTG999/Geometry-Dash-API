
/**
 * Web Dashers - Geometry Dash API Proxy
 *
 * Read-only Geometry Dash API endpoints.
 * No level uploads, comment posting, ratings, likes,
 * account modifications, or deletion endpoints.
 */

const GD_API = "https://www.boomlings.com/database/";

const MAX_BODY_SIZE = 128 * 1024;
const REQUEST_TIMEOUT = 15000;

// Only endpoints that retrieve data.
// Deliberately excludes endpoints that also submit player stats.
const ALLOWED_ENDPOINTS = new Set([
  // Levels
  "getGJLevels21.php",
  "downloadGJLevel22.php",
  "getGJDailyLevel.php",
  "getGJGauntlets21.php",
  "getGJMapPacks21.php",
  "getGJLevelLists.php",

  // Comments (read-only)
  "getGJComments21.php",
  "getGJCommentHistory.php",
  "getGJAccountComments20.php",

  // Users and profiles
  "getGJUsers20.php",
  "getGJUserInfo20.php",

  // Songs
  "getGJSongInfo.php",

  // Rewards and miscellaneous data
  "getGJChallenges.php",
  "getGJRewards.php",
  "getTop1000.php",
  "getAccountURL.php"
]);

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");

  // Configure ALLOWED_ORIGINS as a comma-separated list.
  // Example: https://cjtg999.github.io,https://your-site.pages.dev
  const allowedOrigins = (env.ALLOWED_ORIGINS || "*")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  const originAllowed =
    !origin ||
    allowedOrigins.includes("*") ||
    allowedOrigins.includes(origin);

  const headers = new Headers({
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  });

  if (allowedOrigins.includes("*")) {
    headers.set("Access-Control-Allow-Origin", "*");
  } else if (origin && allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return { headers, originAllowed };
}

function jsonResponse(data, status, headers) {
  const outputHeaders = new Headers(headers);
  outputHeaders.set("Content-Type", "application/json; charset=utf-8");

  return new Response(JSON.stringify(data), {
    status,
    headers: outputHeaders
  });
}

function errorResponse(message, status, headers) {
  return jsonResponse({
    success: false,
    error: message
  }, status, headers);
}

export default {
  async fetch(request, env) {
    const { headers, originAllowed } =
      getCorsHeaders(request, env);

    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/health") {
      if (request.method !== "GET") {
        return errorResponse(
          "GET required",
          405,
          headers
        );
      }

      return jsonResponse({
        success: true,
        service: "Web Dashers GD API",
        upstream: "Geometry Dash official API",
        readOnly: true,
        endpoints: ALLOWED_ENDPOINTS.size
      }, 200, headers);
    }

    // Browser CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers
      });
    }

    if (!originAllowed) {
      return errorResponse(
        "Origin not allowed",
        403,
        headers
      );
    }

    // Geometry Dash data endpoints use POST.
    if (request.method !== "POST") {
      return errorResponse(
        "POST required",
        405,
        headers
      );
    }

    // Accept both /getGJLevels21.php and /api/getGJLevels21.php
    const endpoint = url.pathname
      .replace(/^\/+/, "")
      .replace(/^api\//, "");

    if (
      !endpoint ||
      endpoint.includes("/") ||
      !ALLOWED_ENDPOINTS.has(endpoint)
    ) {
      return errorResponse(
        "Endpoint not allowed",
        404,
        headers
      );
    }

    // Validate form content type.
    const contentType =
      request.headers.get("Content-Type") || "";

    if (
      !contentType.toLowerCase().startsWith(
        "application/x-www-form-urlencoded"
      )
    ) {
      return errorResponse(
        "Expected application/x-www-form-urlencoded",
        415,
        headers
      );
    }

    // Reject oversized requests before reading the body.
    const contentLength = Number(
      request.headers.get("Content-Length") || 0
    );

    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_BODY_SIZE
    ) {
      return errorResponse(
        "Request body too large",
        413,
        headers
      );
    }

    try {
      const body = await request.arrayBuffer();

      if (body.byteLength > MAX_BODY_SIZE) {
        return errorResponse(
          "Request body too large",
          413,
          headers
        );
      }

      // Forward the original request body without modifying it.
      const upstreamResponse = await fetch(
        GD_API + endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/x-www-form-urlencoded",
            "User-Agent": ""
          },
          body,
          redirect: "manual",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT)
        }
      );

      // Preserve the original response body and status.
      const responseHeaders = new Headers(headers);

      responseHeaders.set(
        "Content-Type",
        upstreamResponse.headers.get("Content-Type") ||
          "text/plain; charset=utf-8"
      );

      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        headers: responseHeaders
      });

    } catch (error) {
      const isTimeout =
        error.name === "TimeoutError" ||
        error.name === "AbortError";

      return errorResponse(
        isTimeout
          ? "Geometry Dash request timed out"
          : "Could not contact Geometry Dash servers",
        502,
        headers
      );
    }
  }
};
