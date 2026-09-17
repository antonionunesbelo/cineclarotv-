const TMDB_ORIGIN = "https://api.themoviedb.org/3";
const encoder = new TextEncoder();

function securityHeaders(response, noStore = false) {
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff"); headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()"); headers.set("X-Frame-Options", "SAMEORIGIN");
    if (noStore) headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
function json(data, status = 200, headers = {}) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } }); }
function b64(bytes) { let binary = ""; bytes.forEach((byte) => { binary += String.fromCharCode(byte); }); return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function hmac(value, secret) { const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)))); }
async function safeEqual(left, right, secret) { const [a, b] = await Promise.all([hmac(String(left), secret), hmac(String(right), secret)]); if (a.length !== b.length) return false; let diff = 0; for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; }
function cookieValue(request, name) { const match = request.headers.get("Cookie")?.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")); return match ? decodeURIComponent(match[1]) : ""; }
async function makeSession(env) { const payload = b64(encoder.encode(JSON.stringify({ exp: Date.now() + 28800000 }))); return payload + "." + await hmac(payload, env.ADMIN_SESSION_SECRET); }
async function hasSession(request, env) {
    if (!env.ADMIN_SESSION_SECRET) return false;
    const [payload, signature] = cookieValue(request, "cineclaro_admin").split(".");
    if (!payload || !signature || !await safeEqual(signature, await hmac(payload, env.ADMIN_SESSION_SECRET), env.ADMIN_SESSION_SECRET)) return false;
    try { const normalized = payload.replace(/-/g, "+").replace(/_/g, "/"); const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(normalized), (c) => c.charCodeAt(0)))); return Number(parsed.exp) > Date.now(); } catch { return false; }
}
function clientIp(request) { return request.headers.get("CF-Connecting-IP") || "unknown"; }
function deviceType(ua) { if (/ipad|tablet|kindle/i.test(ua)) return "Tablet"; if (/mobile|iphone|android/i.test(ua)) return "Celular"; if (/windows|macintosh|linux|cros/i.test(ua)) return "Computador"; return "Outro"; }

async function track(request, env) {
    if (request.method !== "POST" || !env.DB || !env.ANALYTICS_SALT) return new Response(null, { status: 204 });
    let body; try { body = await request.json(); } catch { return new Response(null, { status: 204 }); }
    const allowed = new Set(["/index.html", "/curadoria.html", "/guia-curadoria.html", "/mais-conteudos.html", "/importador-curadoria.html"]);
    if (!allowed.has(body.page)) return new Response(null, { status: 204 });
    const ua = request.headers.get("User-Agent") || "unknown";
    const visitor = await hmac(clientIp(request) + "|" + ua, env.ANALYTICS_SALT);
    const session = await hmac(visitor + "|" + Math.floor(Date.now() / 1800000), env.ANALYTICS_SALT);
    const cf = request.cf || {};
    await env.DB.prepare("INSERT INTO page_views (visitor_hash, session_hash, page_path, city, state, country, device) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(visitor, session, body.page, cf.city || null, cf.regionCode || cf.region || null, cf.country || null, deviceType(ua)).run();
    return new Response(null, { status: 204 });
}

async function login(request, env) {
    if (!env.DB || !env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET || !env.ANALYTICS_SALT) return json({ message: "Área administrativa indisponível." }, 503);
    let body; try { body = await request.json(); } catch { return json({ message: "Informe o login e a senha." }, 400); }
    const identifier = await hmac(clientIp(request), env.ANALYTICS_SALT);
    const recent = await env.DB.prepare("SELECT COUNT(*) AS total FROM admin_login_attempts WHERE identifier_hash = ? AND succeeded = 0 AND attempted_at >= datetime('now', '-15 minutes')").bind(identifier).first();
    if (Number(recent?.total || 0) >= 5) return json({ message: "Muitas tentativas. Aguarde 15 minutos e tente novamente." }, 429);
    const [validUser, validPassword] = await Promise.all([
        safeEqual(body.username || "", env.ADMIN_USERNAME, env.ADMIN_SESSION_SECRET),
        safeEqual(body.password || "", env.ADMIN_PASSWORD, env.ADMIN_SESSION_SECRET),
    ]);
    const valid = validUser && validPassword;
    await env.DB.prepare("INSERT INTO admin_login_attempts (identifier_hash, succeeded) VALUES (?, ?)").bind(identifier, valid ? 1 : 0).run();
    if (!valid) return json({ message: "Login ou senha incorretos." }, 401);
    return json({ ok: true }, 200, { "Set-Cookie": "cineclaro_admin=" + encodeURIComponent(await makeSession(env)) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800" });
}
function periodClause(value) { if (value === "all") return { sql: "1 = 1", args: [] }; const days = [1, 7, 30, 90].includes(Number(value)) ? Number(value) : 30; return { sql: "viewed_at >= datetime('now', ?)", args: ["-" + days + " days"] }; }
async function metrics(request, env) {
    if (!await hasSession(request, env)) return json({ message: "Sessão expirada." }, 401);
    const period = periodClause(new URL(request.url).searchParams.get("period")); const bind = (sql) => env.DB.prepare(sql).bind(...period.args);
    const [summary, pages, devices, locations, daily] = await Promise.all([
        bind("SELECT COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS visitors, COUNT(DISTINCT session_hash) AS sessions, SUM(CASE WHEN page_path IN ('/curadoria.html','/guia-curadoria.html') THEN 1 ELSE 0 END) AS curadoria FROM page_views WHERE " + period.sql).first(),
        bind("SELECT page_path, COUNT(*) AS total FROM page_views WHERE " + period.sql + " GROUP BY page_path ORDER BY total DESC").all(),
        bind("SELECT device, COUNT(*) AS total FROM page_views WHERE " + period.sql + " GROUP BY device ORDER BY total DESC").all(),
        bind("SELECT city, state, COUNT(*) AS total FROM page_views WHERE " + period.sql + " GROUP BY city, state ORDER BY total DESC LIMIT 30").all(),
        bind("SELECT date(viewed_at) AS day, COUNT(*) AS total FROM page_views WHERE " + period.sql + " GROUP BY date(viewed_at) ORDER BY day ASC LIMIT 90").all()
    ]);
    return json({ summary: { views: Number(summary?.views || 0), visitors: Number(summary?.visitors || 0), sessions: Number(summary?.sessions || 0), curadoria: Number(summary?.curadoria || 0) }, pages: pages.results || [], devices: devices.results || [], locations: locations.results || [], daily: daily.results || [] });
}

function validCuradoriaPayload(data, guideData) {
    return data && guideData
        && typeof data === "object" && typeof guideData === "object"
        && typeof data.edition === "string" && data.edition.length <= 80
        && typeof data.editionKey === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(data.editionKey)
        && guideData.editionKey === data.editionKey
        && Array.isArray(data.highlights) && Array.isArray(data.live)
        && Array.isArray(data.editorial) && Array.isArray(data.sports)
        && Array.isArray(guideData.items) && Array.isArray(guideData.weeks);
}

async function publishCuradoria(request, env) {
    if (!await hasSession(request, env)) return json({ message: "Sessão expirada. Entre novamente." }, 401);
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) return json({ message: "Origem da solicitação não autorizada." }, 403);
    if (Number(request.headers.get("Content-Length") || 0) > 5 * 1024 * 1024) return json({ message: "A edição ultrapassa o limite permitido." }, 413);

    let body;
    try { body = await request.json(); } catch { return json({ message: "Os dados da edição são inválidos." }, 400); }
    if (!validCuradoriaPayload(body.data, body.guideData)) return json({ message: "A planilha não gerou uma edição válida para publicação." }, 400);

    const active = await env.DB.prepare("SELECT id FROM curadoria_editions WHERE is_active = 1 LIMIT 1").first();
    const statements = [
        env.DB.prepare("DELETE FROM curadoria_editions WHERE is_active = 0"),
        env.DB.prepare("UPDATE curadoria_editions SET is_active = 0 WHERE is_active = 1"),
    ];
    if (!active && validCuradoriaPayload(body.previousData, body.previousGuideData)) {
        statements.push(env.DB.prepare("INSERT INTO curadoria_editions (edition_key, edition_label, data_json, guide_json, is_active) VALUES (?, ?, ?, ?, 0)")
            .bind(body.previousData.editionKey, body.previousData.edition, JSON.stringify(body.previousData), JSON.stringify(body.previousGuideData)));
    }
    statements.push(env.DB.prepare("INSERT INTO curadoria_editions (edition_key, edition_label, data_json, guide_json, is_active) VALUES (?, ?, ?, ?, 1)")
        .bind(body.data.editionKey, body.data.edition, JSON.stringify(body.data), JSON.stringify(body.guideData)));
    await env.DB.batch(statements);

    return json({ ok: true, edition: body.data.edition });
}

async function onlineCuradoriaScript(pathname, env) {
    if (!env.DB) return null;
    let row;
    try {
        row = await env.DB.prepare("SELECT data_json, guide_json FROM curadoria_editions WHERE is_active = 1 LIMIT 1").first();
    } catch {
        return null;
    }
    if (!row) return null;
    const isGuide = pathname === "/guia-curadoria-data.js";
    const source = isGuide ? row.guide_json : row.data_json;
    try { JSON.parse(source); } catch { return null; }
    const globalName = isGuide ? "CURADORIA_GUIDE_DATA" : "CURADORIA_DATA";
    return new Response(`(function(){"use strict";window.${globalName}=Object.freeze(${source});})();\n`, {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
    });
}

async function tmdbProxy(request, env) {
    if (!env.TMDB_API_KEY) return new Response("Integração de catálogo indisponível.", { status: 503 });
    const incoming = new URL(request.url); const path = incoming.searchParams.get("path") || "";
    if (!/^\/[a-zA-Z0-9_/-]+$/.test(path)) return new Response("Caminho inválido.", { status: 400 });
    const target = new URL(TMDB_ORIGIN + path); for (const [key, value] of incoming.searchParams) if (key !== "path" && key !== "api_key") target.searchParams.append(key, value); target.searchParams.set("api_key", env.TMDB_API_KEY);
    const response = await fetch(target, { headers: { "Accept": "application/json" }, cf: { cacheTtl: 900, cacheEverything: true } }); const headers = new Headers(response.headers); headers.set("Cache-Control", "public, max-age=900"); headers.delete("Set-Cookie");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
export default { async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/tmdb") return securityHeaders(await tmdbProxy(request, env));
    if (url.pathname === "/api/track") return securityHeaders(await track(request, env), true);
    if (url.pathname === "/api/admin/login" && request.method === "POST") return securityHeaders(await login(request, env), true);
    if (url.pathname === "/api/admin/logout" && request.method === "POST") return securityHeaders(json({ ok: true }, 200, { "Set-Cookie": "cineclaro_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" }), true);
    if (url.pathname === "/api/admin/session") return securityHeaders(await (await hasSession(request, env) ? json({ ok: true }) : json({ message: "Não autorizado." }, 401)), true);
    if (url.pathname === "/api/admin/metrics") return securityHeaders(await metrics(request, env), true);
    if (url.pathname === "/api/admin/curadoria" && request.method === "POST") return securityHeaders(await publishCuradoria(request, env), true);
    if (url.pathname === "/curadoria-data.js" || url.pathname === "/guia-curadoria-data.js") {
        const onlineScript = await onlineCuradoriaScript(url.pathname, env);
        if (onlineScript) return securityHeaders(onlineScript, true);
        return securityHeaders(await env.ASSETS.fetch(new Request(new URL(`/fallback${url.pathname}`, request.url))), true);
    }
    if (["/importador-curadoria.html", "/importador-curadoria"].includes(url.pathname) && !await hasSession(request, env)) {
        return Response.redirect(new URL("/admin.html?returnTo=importador-curadoria.html", request.url), 302);
    }
    if (url.pathname === "/") return Response.redirect(new URL("/index.html", request.url), 302);
    const privateAsset = ["/admin", "/admin.html", "/admin.js", "/admin.css", "/importador-curadoria", "/importador-curadoria.html", "/importador-curadoria.js"].includes(url.pathname);
    return securityHeaders(await env.ASSETS.fetch(request), privateAsset);
} };
