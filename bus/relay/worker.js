// 버스 바로 중계 서버 (Cloudflare Workers, 무료)
// 서울시·경기도 공공 버스 API를 대신 불러서, 앱이 읽기 쉬운 같은 모양으로 돌려줘요.
// 필요한 비밀값(Secret): SEOUL_KEY, GG_KEY (공공데이터포털 "일반 인증키(Decoding)")
const ALLOW = ["https://podokajoa.github.io"];

const SEOUL = "http://ws.bus.go.kr/api/rest/stationinfo";
const GG_ARR = "https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2";
const GG_STN = "https://apis.data.go.kr/6410000/busstationservice/v2/getBusStationListv2";

const list = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const num = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };

function cors(req) {
  const o = req.headers.get("Origin") || "";
  const ok = ALLOW.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return {
    "Access-Control-Allow-Origin": ok ? o : ALLOW[0],
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (req, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(req) } });

async function getJson(url) {
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("공공 API가 JSON이 아닌 답을 줬어요: " + t.slice(0, 120)); }
}

function parseSeoulStops(j) {
  return list(j?.msgBody?.itemList).map(x => ({
    id: String(x.arsId), name: x.stNm, dir: x.arsId && x.arsId !== "0" ? "정류장번호 " + x.arsId : "",
  })).filter(x => x.id && x.id !== "0");
}
function parseSeoulArrivals(j) {
  return list(j?.msgBody?.itemList).map(x => ({
    route: String(x.rtNm), dir: x.adirection || "",
    sec1: num(x.traTime1), sec2: num(x.traTime2), msg1: x.arrmsg1 || "", msg2: x.arrmsg2 || "",
  }));
}
function parseGgStops(j) {
  return list(j?.response?.msgBody?.busStationList).map(x => ({
    id: String(x.stationId), name: x.stationName, dir: [x.regionName, x.mobileNo && "정류장번호 " + String(x.mobileNo).trim()].filter(Boolean).join(" · "),
  }));
}
function parseGgArrivals(j) {
  return list(j?.response?.msgBody?.busArrivalList).map(x => {
    const s = k => { const sec = num(x["predictTimeSec" + k]); if (sec != null) return sec; const m = num(x["predictTime" + k]); return m != null ? m * 60 : null; };
    const loc = k => (num(x["locationNo" + k]) != null ? `${num(x["locationNo" + k])}번째 전` : "");
    return { route: String(x.routeName), dir: x.routeDestName || "", sec1: s(1), sec2: s(2), msg1: loc(1), msg2: loc(2) };
  });
}

// ---- 전체 복사: 주소를 받아 그 페이지의 HTML을 대신 가져와 줘요 (/page?url=...) ----
// 선택(Secret): CF_ACCOUNT_ID + CF_API_TOKEN(권한 "Browser Run - Edit")을 넣으면
// 노션처럼 열린 뒤에 글이 채워지는 페이지도 브라우저로 열어서 가져와요.
const MAX_HTML = 6 * 1024 * 1024;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function checkTarget(raw, env) {
  let t;
  try { t = new URL(raw); } catch { return "주소 모양이 이상해요"; }
  if (t.protocol !== "http:" && t.protocol !== "https:") return "http나 https 주소만 가져올 수 있어요";
  if (env.ALLOW_LOCAL) return "";
  const h = t.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") ||
      /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[")) return "이 주소는 가져올 수 없어요";
  if (t.port && t.port !== "80" && t.port !== "443") return "이 주소는 가져올 수 없어요";
  return "";
}
async function renderPage(target, env) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/browser-run/content`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.CF_API_TOKEN },
    body: JSON.stringify({ url: target, userAgent: UA, gotoOptions: { waitUntil: "networkidle0", timeout: 30000 }, rejectResourceTypes: ["image", "media", "font"] }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error("브라우저 렌더링 실패 " + r.status);
  try { const j = JSON.parse(t); if (j && typeof j.result === "string") return j.result; if (j && typeof j.content === "string") return j.content; } catch {}
  return t;
}
async function rawPage(target) {
  const r = await fetch(target, { redirect: "follow", headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "ko,en;q=0.8" } });
  const ct = r.headers.get("Content-Type") || "";
  if (!/html|xml|text\/plain/i.test(ct)) throw new Error("글 페이지가 아니에요 (" + (ct.split(";")[0] || "알 수 없음") + ")");
  if (!r.ok) throw new Error("그 사이트가 " + r.status + " 오류를 줬어요");
  const buf = await r.arrayBuffer();
  const cs = (ct.match(/charset=([^;]+)/i) || [])[1] || (new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, 2048)).match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || "utf-8";
  let html; try { html = new TextDecoder(cs.trim()).decode(buf); } catch { html = new TextDecoder("utf-8").decode(buf); }
  return { html, url: r.url || target };
}
async function loadPage(req, env, u) {
  const target = (u.searchParams.get("url") || "").trim();
  const bad = checkTarget(target, env);
  if (bad) return json(req, { error: bad }, 400);
  const canRender = !!(env.CF_ACCOUNT_ID && env.CF_API_TOKEN);
  const wantRender = canRender && u.searchParams.get("render") !== "0";
  let html = "", finalUrl = target, mode = "raw";
  if (wantRender) { try { html = await renderPage(target, env); mode = "render"; } catch { html = ""; } }
  if (!html) { const p = await rawPage(target); html = p.html; finalUrl = p.url; mode = "raw"; }
  const truncated = html.length > MAX_HTML;
  if (truncated) html = html.slice(0, MAX_HTML);
  return json(req, { url: finalUrl, html, mode, truncated });
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
    const u = new URL(req.url);
    const city = u.searchParams.get("city");
    try {
      if (u.pathname === "/ping") return json(req, { ok: true, seoul: !!env.SEOUL_KEY, gg: !!env.GG_KEY, page: true, render: !!(env.CF_ACCOUNT_ID && env.CF_API_TOKEN) });
      if (u.pathname === "/page") return await loadPage(req, env, u);
      if (u.pathname === "/search") {
        const q = (u.searchParams.get("q") || "").trim();
        if (!q) return json(req, { error: "정류장 이름을 적어 주세요" }, 400);
        if (city === "seoul") {
          if (!env.SEOUL_KEY) return json(req, { error: "SEOUL_KEY가 설정되지 않았어요" }, 500);
          const j = await getJson(`${SEOUL}/getStationByName?serviceKey=${encodeURIComponent(env.SEOUL_KEY)}&stSrch=${encodeURIComponent(q)}&resultType=json`);
          return json(req, { stops: parseSeoulStops(j) });
        }
        if (city === "gg") {
          if (!env.GG_KEY) return json(req, { error: "GG_KEY가 설정되지 않았어요" }, 500);
          const j = await getJson(`${GG_STN}?serviceKey=${encodeURIComponent(env.GG_KEY)}&keyword=${encodeURIComponent(q)}&format=json`);
          return json(req, { stops: parseGgStops(j) });
        }
      }
      if (u.pathname === "/arrive") {
        const id = (u.searchParams.get("id") || "").trim();
        if (!id) return json(req, { error: "id가 필요해요" }, 400);
        if (city === "seoul") {
          const j = await getJson(`${SEOUL}/getStationByUid?serviceKey=${encodeURIComponent(env.SEOUL_KEY)}&arsId=${encodeURIComponent(id)}&resultType=json`);
          return json(req, { items: parseSeoulArrivals(j), at: Date.now() });
        }
        if (city === "gg") {
          const j = await getJson(`${GG_ARR}?serviceKey=${encodeURIComponent(env.GG_KEY)}&stationId=${encodeURIComponent(id)}&format=json`);
          return json(req, { items: parseGgArrivals(j), at: Date.now() });
        }
      }
      return json(req, { error: "알 수 없는 요청" }, 404);
    } catch (e) {
      return json(req, { error: String(e.message || e) }, 502);
    }
  },
};
