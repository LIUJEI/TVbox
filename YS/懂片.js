// 懂片帝 (dongpian17.com) - Quick琉芸JS 独立版
// 模板骨架参考  (同属 ai-movie 协议族: HMAC-SHA256 hex 签名 + ai_movie_session cookie)
//   1. 签名: msg = METHOD + "\n" + path + search + "\n" + ts_ms + "\n" + nonce(16B hex)
//      sign = hex(HMAC-SHA256(SIGN_KEY_utf8, msg_utf8))
//   2. 会话: 优先账号密码登录, 否则 POST /v1/users/anonymous 注册游客 (服务端种 ai_movie_session cookie)
//   3. 401: 用响应 Date 头校时 + 重建会话后重试一次
//   4. catalog 类接口上游抖动会返回 source_statuses=failed 但 HTTP 200 → 自动退避重试
//   5. 搜索: 关键词规范化 + 降级重搜 + 失败补搜
//   6. 播放: resolve 取线路 → 官方线路优先 / 4K 置顶 / m3u8 直链兜底
// 逆向自前端 movie-card-runtime, 字段/算法与 PY 版保持一致

// ==================== 固化配置 (懂片帝) ====================
const CFG = {
    host: "https://dongpian17.com",
    name: "懂片帝",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36",
    signKey: "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666",
    build: "dongpiandi-v2026.10.04.1-episode-resume-efd9a7f2e87e-web",
    protocol: "2026-07-05.library-v2.playback-v1",
    clientName: "movie-search-frontend",
    clientVer: "1.0.0",
    retryBase: 0.4,
    searchTries: 5,
    feedTries: 4,
    detailTries: 3
};

// ==================== 基础编码 / 哈希 ====================
function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
        else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 0x3FF) << 10) + (str.charCodeAt(++i) & 0x3FF);
            out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}
function utf8dec(bytes) {
    let out = "", i = 0;
    while (i < bytes.length) {
        const c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xE0) out += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
        else if (c < 0xF0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        else { i += 3; out += " "; }
    }
    return out;
}
function hexEnc(bytes) { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; }
function randBytes(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return a; }
function genUuid() {
    const h = "0123456789abcdef";
    let s = "";
    for (let i = 0; i < 36; i++) {
        if (i === 8 || i === 13 || i === 18 || i === 23) s += "-";
        else if (i === 14) s += "4";
        else if (i === 19) s += h[8 + Math.floor(Math.random() * 4)];
        else s += h[Math.floor(Math.random() * 16)];
    }
    return s;
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
// 等价 Python quote(safe=""): 仅保留 [A-Za-z0-9_.-~], 其余百分号编码(大写)
function pyQuote(s) {
    const out = [];
    const bytes = utf8enc(String(s));
    for (const b of bytes) {
        if ((b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122) ||
            b === 45 || b === 46 || b === 95 || b === 126) {
            out.push(String.fromCharCode(b));
        } else {
            out.push("%" + (b < 16 ? "0" : "") + b.toString(16).toUpperCase());
        }
    }
    return out.join("");
}

// ==================== SHA-256 ====================
const SHA256K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
function rotr32(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256Bytes(bytes) {
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a,
        h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const lenLo = (bytes.length * 8) >>> 0;
    const lenHi = Math.floor(bytes.length / 0x20000000) >>> 0;
    const msg = bytes.slice();
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 3; i >= 0; i--) msg.push((lenHi >>> (8 * i)) & 255);
    for (let i = 3; i >= 0; i--) msg.push((lenLo >>> (8 * i)) & 255);
    const w = new Array(64);
    for (let off = 0; off < msg.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = ((msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3]) | 0;
        for (let i = 16; i < 64; i++) {
            const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + SHA256K[i] + w[i]) | 0;
            const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
        h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const out = [];
    const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (const x of hs) { const u = x >>> 0; out.push((u >>> 24) & 255, (u >>> 16) & 255, (u >>> 8) & 255, u & 255); }
    return out;
}
function hmacSha256Bytes(key, msg) {
    const blockSize = 64;
    let k = key.slice();
    if (k.length > blockSize) k = sha256Bytes(k);
    while (k.length < blockSize) k.push(0);
    const ipad = [], opad = [];
    for (let i = 0; i < blockSize; i++) { ipad.push(k[i] ^ 0x36); opad.push(k[i] ^ 0x5c); }
    return sha256Bytes(opad.concat(sha256Bytes(ipad.concat(msg))));
}

// ==================== 全局状态 ====================
let HOST = CFG.host;
let NAME = CFG.name;
let UA = CFG.ua;
let ACCOUNT = "";
let PASSWORD = "";
let COOKIE_STR = "";
let SESSION = "";       // ai_movie_session 值
let LOGGED_IN = false;
let TIME_OFFSET = 0;    // 毫秒, 本机 - 服务器 (Date.now() + offset = 服务器 ms)
let LAST_ANON = 0;
let ANON_INFLIGHT = null;
const CACHE = {};       // key -> [expireAt, value]

function nowTs() { return Math.floor(Date.now() + TIME_OFFSET); }

// ==================== 签名 / 会话 ====================
function signHeaders(method, path, search) {
    const ts = String(nowTs());
    const nonce = hexEnc(randBytes(16));
    const msg = method + "\n" + path + (search || "") + "\n" + ts + "\n" + nonce;
    const sig = hexEnc(hmacSha256Bytes(utf8enc(CFG.signKey), utf8enc(msg)));
    const h = {
        "User-Agent": UA,
        "Accept": "application/json",
        "x-ai-movie-client-name": CFG.clientName,
        "x-ai-movie-client-version": CFG.clientVer,
        "x-ai-movie-build-version": CFG.build,
        "x-ai-movie-protocol-version": CFG.protocol,
        "x-ai-movie-timestamp": ts,
        "x-ai-movie-nonce": nonce,
        "x-ai-movie-signature": sig
    };
    const cookie = SESSION ? ("ai_movie_session=" + SESSION) : COOKIE_STR;
    if (cookie) h["Cookie"] = cookie;
    return h;
}
function captureSession(headers) {
    if (!headers) return;
    for (const k of Object.keys(headers)) {
        if (k.toLowerCase() !== "set-cookie") continue;
        const vals = Array.isArray(headers[k]) ? headers[k] : [headers[k]];
        for (const v of vals) {
            const m = /ai_movie_session=([^;]+)/.exec(String(v || ""));
            if (m) { SESSION = m[1]; LOGGED_IN = true; }
        }
    }
}
function syncClock(headers) {
    try {
        if (!headers) return;
        let dateStr = "";
        for (const k of Object.keys(headers)) {
            if (k.toLowerCase() === "date") { dateStr = Array.isArray(headers[k]) ? headers[k][0] : headers[k]; break; }
        }
        if (!dateStr) return;
        const serverMs = new Date(dateStr).getTime();
        if (!serverMs || isNaN(serverMs)) return;
        const offset = serverMs - Date.now();
        if (Math.abs(offset) > 5000) { TIME_OFFSET = offset; }
    } catch (e) {}
}
function parseJson(text) {
    try {
        const t = String(text || "").replace(/^\s+/, "");
        if (!t || (t.charAt(0) !== "{" && t.charAt(0) !== "[")) return {};
        return JSON.parse(t);
    } catch (e) { return {}; }
}
function cacheGet(key) {
    const it = CACHE[key];
    if (!it) return undefined;
    if (it[0] < Date.now()) { delete CACHE[key]; return undefined; }
    return it[1];
}
function cachePut(key, value, ttl) {
    const now = Date.now();
    if (Object.keys(CACHE).length > 120) {
        for (const k of Object.keys(CACHE)) if (CACHE[k][0] < now) delete CACHE[k];
        if (Object.keys(CACHE).length > 120) { for (const k of Object.keys(CACHE)) delete CACHE[k]; }
    }
    CACHE[key] = [now + (ttl || 180) * 1000, value];
}

// ==================== HTTP ====================
async function httpGet(path, search) {
    const url = HOST + path + (search || "");
    try {
        const r = await req(url, { headers: signHeaders("GET", path, search || ""), timeout: 20000 });
        return { code: (r && r.code) || 0, content: (r && r.content) || "", headers: (r && r.headers) || {} };
    } catch (e) { return { code: 0, content: "", headers: {} }; }
}
async function httpPost(path, search, bodyObj) {
    const url = HOST + path + (search || "");
    const body = JSON.stringify(bodyObj || {});
    const headers = signHeaders("POST", path, search || "");
    headers["Content-Type"] = "application/json";
    headers["Origin"] = HOST;
    try {
        const r = await req(url, { method: "POST", headers: headers, body: body, timeout: 20000 });
        return { code: (r && r.code) || 0, content: (r && r.content) || "", headers: (r && r.headers) || {} };
    } catch (e) { return { code: 0, content: "", headers: {} }; }
}

// 401: 校时 + 重建会话后重试一次 (与 PY _get / _post 一致)
async function httpGetAuth(path, search, retryAuth) {
    const r = await httpGet(path, search);
    if (r.code === 401 && retryAuth) {
        syncClock(r.headers);
        LOGGED_IN = false; SESSION = ""; LAST_ANON = 0;
        if (await ensureSession()) return httpGetAuth(path, search, false);
    }
    return r;
}
async function httpPostAuth(path, search, bodyObj, retryAuth) {
    let r = await httpPost(path, search, bodyObj);
    if (r.code === 401 && retryAuth) {
        syncClock(r.headers);
        LOGGED_IN = false; SESSION = ""; LAST_ANON = 0;
        if (await ensureSession()) r = await httpPost(path, search, bodyObj);
    }
    return r;
}

// 登录: 优先账号密码, 否则匿名游客
async function doLogin() {
    if (!ACCOUNT || !PASSWORD) return false;
    const path = "/v1/users/password/login";
    const r = await httpPost(path, "", { account: ACCOUNT, password: PASSWORD });
    captureSession(r.headers);
    const data = parseJson(r.content);
    if (r.code === 200 && !data.error) { LOGGED_IN = true; return true; }
    return false;
}
async function anonymousLogin() {
    if (Date.now() - LAST_ANON < 20000) { LOGGED_IN = true; return true; } // 20s 风控节流
    const path = "/v1/users/anonymous";
    const r = await httpPost(path, "", { anonymous_id: "web_" + genUuid() });
    LAST_ANON = Date.now();
    captureSession(r.headers);
    if ((r.code === 200 || r.code === 201) && SESSION) { LOGGED_IN = true; return true; }
    return false;
}
async function ensureSession() {
    if (LOGGED_IN && (SESSION || COOKIE_STR)) return true;
    if (ANON_INFLIGHT) return ANON_INFLIGHT;
    ANON_INFLIGHT = (async () => {
        try {
            if (ACCOUNT && PASSWORD) { if (await doLogin()) return true; }
            return await anonymousLogin();
        } finally { ANON_INFLIGHT = null; }
    })();
    return ANON_INFLIGHT;
}

// ==================== 抖动重试 (catalog 类接口) ====================
function sourceFailed(data) {
    if (!data || typeof data !== "object") return true;
    if (data.error || data.statusCode) return true;
    const list = data.source_statuses || [];
    for (const it of list) {
        const st = String((it && it.status) || "").toLowerCase();
        if (st === "failed" || st === "error" || st === "unavailable" || st === "timeout" || st === "rate_limited") return true;
    }
    return false;
}
// needCards=false: 详情/feed 等无 cards 字段, 只看请求成功
async function getRetry(path, search, tries, needCards, base) {
    base = base == null ? CFG.retryBase : base;
    tries = Math.max(1, parseInt(tries, 10) || 1);
    let last = {};
    for (let i = 0; i < tries; i++) {
        const r = await httpGetAuth(path, search, true);
        if (r.code === 401) { last = {}; break; }
        if (r.code >= 400) { if (i < tries - 1) await sleep(base * 1000 * (i + 1)); continue; }
        const data = parseJson(r.content);
        if (data && typeof data === "object" && Object.keys(data).length) {
            last = data;
            if (!needCards) return data;
            if (sourceFailed(data)) { /* 上游挂了, 继续重试 */ }
            else if (data.cards && data.cards.length) return data;
            else if (i >= 1) return data;
        }
        if (i < tries - 1) await sleep(base * 1000 * (i + 1));
    }
    return last;
}

// ==================== 业务接口 ====================
const KINDS = [["all", "全部"], ["movie", "电影"], ["series", "剧集"], ["short_drama", "短剧"], ["anime", "动漫"], ["variety", "综艺"]];
const WINDOWS = [["day", "日榜"], ["week", "周榜"], ["month", "月榜"], ["total", "总榜"]];

function parseCard(card) {
    if (!card || typeof card !== "object") return null;
    const remarks = card.remarks || "";
    return {
        vod_id: String(card.id || ""),
        vod_name: card.title || card.normalized_title || "",
        vod_pic: card.poster_url || card.backdrop_url || "",
        vod_remarks: remarks,
        vod_year: String(card.year || ""),
        vod_area: card.area || "",
        vod_director: (card.directors || []).join("、"),
        vod_actor: (card.actors || []).join("、"),
        vod_content:'【琉🔹芸❤广告勿信👉剧情】📢'+ card.content || card.description || card.blurb || ""
    };
}
function cardsToVideos(cards) {
    const out = [], seen = {};
    for (const card of cards || []) {
        const v = parseCard(card);
        if (!v || !v.vod_id || seen[v.vod_id] || !v.vod_name) continue;
        seen[v.vod_id] = 1; out.push(v);
    }
    return out;
}

// 关键词规范化 (全角转半角 / 去书名号引号 / 折叠空格)
function normKey(key) {
    let s = String(key || "");
    const chars = [];
    for (let i = 0; i < s.length; i++) {
        const cp = s.codePointAt(i);
        if (cp >= 0xFF01 && cp <= 0xFF5E) { chars.push(String.fromCodePoint(cp - 0xFEE0)); }
        else { chars.push(s[i]); if (cp > 0xFFFF) i++; }
    }
    s = chars.join("").replace(/\u3000/g, " ");
    s = s.replace(/[《》<>""''「」【】]/g, "");
    return s.split(/\s+/).filter(Boolean).join(" ").trim();
}
// 宽松关键词: 去尾巴再搜
function fallbackKey(q) {
    let t = q;
    t = t.replace(/(在线观看|完整版|高清|免费观看|全集|未删减|国语版|粤语版|国语|粤语)$/, "").trim();
    t = t.replace(/第[0-9一二三四五六七八九十]+[季部]$/, "").trim();
    t = t.replace(/[\(（]?(19|20)\d{2}[\)）]?$/, "").trim();
    t = t.replace(/[第]?[0-9]+$/, "").trim();
    if (t && t !== q) return t;
    const parts = q.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return parts[0];
    return "";
}
async function searchPage(q, page, limit) {
    const search = "?q=" + pyQuote(q) + "&page=" + page + "&limit=" + (limit || 20);
    const data = await getRetry("/v1/browse/catalog", search, CFG.searchTries, true);
    return cardsToVideos(data && data.cards);
}
async function fetchAllEpisodes(vid, inlineEps) {
    const eps = (inlineEps || []).slice();
    let offset = eps.length;
    for (let guard = 0; guard < 60; guard++) {
        const data = await getRetry("/v1/catalog/" + pyQuote(vid) + "/episodes", "?limit=48&offset=" + offset, CFG.detailTries, false);
        const items = (data && data.episodes) || [];
        if (!items.length) break;
        for (const it of items) eps.push(it);
        const pg = (data && data.episode_pagination) || {};
        if (!pg.has_more) break;
        offset += items.length;
    }
    return eps;
}
function isOfficialLine(ln) {
    const label = (ln && ln.label) || "";
    const provider = String((ln && ln.provider_id) || "").toLowerCase();
    if (label.indexOf("官方") >= 0) return true;
    if (provider.indexOf("official") === 0 || provider.indexOf("bytevod") === 0) return true;
    return false;
}
function shortLineName(label) {
    if (label.indexOf("官方") >= 0) {
        const base = label.split("·")[0].trim();
        const segs = base.split("-");
        for (let i = segs.length - 1; i >= 0; i--) {
            if (segs[i].indexOf("官方") >= 0) {
                let name = segs[i].trim();
                if (base.toUpperCase().indexOf("4K") >= 0 && name.toUpperCase().indexOf("4K") !== 0) name = "4K" + name;
                return name;
            }
        }
    }
    return label;
}
// resolve-line 二次解析 (遇 session 要求自动登录重试一次)
async function resolveLine(ticket, retried) {
    const d2 = parseJson((await httpPostAuth("/v1/playback/resolve-line", "?view=compact", { ticket: ticket }, true)).content);
    if (d2 && d2.code === "playback_user_session_required" && !retried) {
        if (await ensureSession()) {
            const d3 = parseJson((await httpPostAuth("/v1/playback/resolve-line", "?view=compact", { ticket: ticket }, false)).content);
            return (d3 && d3.line) || {};
        }
    }
    return (d2 && d2.line) || {};
}

// ==================== TVBox 接口 ====================
function init(ext) {
    try {
        let options = {};
        if (ext && typeof ext === "object" && !Array.isArray(ext)) options = ext;
        else if (typeof ext === "string" && ext.trim().indexOf("{") === 0) { try { options = JSON.parse(ext); } catch (e) { options = {}; } }
        HOST = String(options.host || CFG.host).replace(/\/+$/, "") || HOST;
        NAME = String(options.name || CFG.name) || NAME;
        UA = String(options.ua || CFG.ua) || UA;
        ACCOUNT = String(options.account || "") ;
        PASSWORD = String(options.password || "");
        COOKIE_STR = String(options.cookie || "");
        if (COOKIE_STR) {
            const m = /ai_movie_session=([^;]+)/.exec(COOKIE_STR);
            if (m) SESSION = m[1];
            LOGGED_IN = true;
        }
    } catch (e) {}
    for (const k of Object.keys(CACHE)) delete CACHE[k];
}

async function home(filter) {
    const result = { class: [], filters: {} };
    try {
        for (const kv of KINDS) result.class.push({ type_id: kv[0], type_name: kv[1] });
        if (filter) {
            const wv = [];
            for (const w of WINDOWS) wv.push({ n: w[1], v: w[0] });
            for (const kv of KINDS) result.filters[kv[0]] = [{ key: "window", name: "榜单", value: wv }];
        }
    } catch (e) {}
    return JSON.stringify(result);
}

async function homeVod() {
    const cached = cacheGet("home");
    if (cached !== undefined) return JSON.stringify(cached);
    const result = { list: [] };
    try {
        const data = await getRetry("/v1/feed/home", "?scope=public&mode=preview&sections=3&cards=12", CFG.feedTries, false);
        const sections = (data && data.sections) || [];
        let videos = [];
        for (const sec of sections) {
            if (!sec) continue;
            if (sec.id === "feed_sec_everyone_watching" || sec.type === "trend") {
                videos = cardsToVideos(sec.cards); break;
            }
        }
        if (!videos.length) {
            for (const sec of sections) {
                videos = cardsToVideos(sec && sec.cards);
                if (videos.length) break;
            }
        }
        result.list = videos;
        if (videos.length) cachePut("home", result, 300);
    } catch (e) {}
    return JSON.stringify(result);
}

async function category(tid, pg, filter, extend) {
    let page = parseInt(pg, 10); if (isNaN(page) || page < 1) page = 1;
    let window = "day";
    if (extend && extend.window) window = String(extend.window);
    const result = { page: page, pagecount: page, limit: 20, total: 0, list: [] };
    const cacheKey = "cat:" + tid + ":" + page + ":" + window;
    const cached = cacheGet(cacheKey);
    if (cached !== undefined) return JSON.stringify(cached);
    try {
        let search = "?sort=trending&window=" + window + "&page=" + page + "&limit=20";
        if (tid && tid !== "all") search += "&kind=" + tid;
        const data = await getRetry("/v1/browse/catalog", search, CFG.feedTries, true);
        const videos = cardsToVideos(data && data.cards);
        const pg2 = (data && data.pagination) || {};
        const hasMore = !!pg2.has_more;
        result.pagecount = hasMore ? page + 1 : page;
        result.total = result.pagecount * 20;
        result.list = videos;
        if (videos.length) cachePut(cacheKey, result, 120);
    } catch (e) {}
    return JSON.stringify(result);
}

async function search(key, quick, pg) {
    let page = parseInt(pg, 10); if (isNaN(page) || page < 1) page = 1;
    const result = { list: [], page: page, pagecount: 1, limit: 20, total: 0 };
    const raw = normKey(key);
    if (!raw) return JSON.stringify(result);
    const cacheKey = "s:" + raw.toLowerCase() + ":" + page;
    const cached = cacheGet(cacheKey);
    if (cached !== undefined) return JSON.stringify(cached);
    try {
        let videos = await searchPage(raw, page, 20);
        if (!videos.length) {
            const alt = fallbackKey(raw);
            if (alt && alt !== raw) videos = await searchPage(alt, page, 20);
        }
        if (!videos.length) { await sleep(800); videos = await searchPage(raw, page, 20); }
        result.list = videos;
        result.total = videos.length;
        if (videos.length) cachePut(cacheKey, result, 180);
    } catch (e) {}
    return JSON.stringify(result);
}

async function detail(ids) {
    const vid = String(Array.isArray(ids) ? ids[0] : ids || "").trim();
    const empty = JSON.stringify({ list: [] });
    if (!vid) return empty;
    try {
        const data = await getRetry("/v1/catalog/" + pyQuote(vid), "", CFG.detailTries, false);
        let card = (data && typeof data.card === "object" && data.card) ? data.card : data;
        if (!card || typeof card !== "object") card = {};
        const vod = parseCard(card) || {};
        vod.vod_id = vid;

        let episodes = card.episodes || [];
        let episodeCount = parseInt(card.episode_count || card.total_episode_count || episodes.length, 10);
        if (isNaN(episodeCount)) episodeCount = episodes.length;
        if (episodeCount > episodes.length && episodes.length) episodes = await fetchAllEpisodes(vid, episodes);

        const playUrls = [];
        for (const ep of episodes) {
            const title = (ep && (ep.title || ep.display_name)) || ("第" + ((ep && ep.number) || "") + "集");
            const token = (ep && ep.token) || "";
            if (token) playUrls.push(title + "$" + token);
        }

        // 用第1集 token 拉线路
        let lines = [];
        if (episodes.length) {
            const firstToken = (episodes[0] && episodes[0].token) || "";
            if (firstToken) {
                const rdata = await getRetry("/v1/playback/resolve/" + pyQuote(firstToken), "?view=compact", CFG.detailTries, false);
                lines = (rdata && rdata.line_options) || [];
            }
        }
        const official = lines.filter(isOfficialLine);
        lines = official.length ? official : lines;
        lines = lines.slice().sort(function (a, b) {
            const la = ((a && a.label) || "").toUpperCase().indexOf("4K") >= 0 ? 0 : 1;
            const lb = ((b && b.label) || "").toUpperCase().indexOf("4K") >= 0 ? 0 : 1;
            return la - lb;
        });

        if (lines.length && playUrls.length) {
            const froms = [], urlsPerLine = [], usedNames = {};
            for (const ln of lines) {
                const lineId = (ln && ln.id) || "";
                if (!lineId) continue;
                let label = (ln && (ln.label || ln.play_from || ln.provider_id)) || "线路";
                label = shortLineName(label);
                if (usedNames[label]) { usedNames[label]++; label = label + usedNames[label]; }
                else usedNames[label] = 1;
                froms.push(label);
                const epsUrls = [];
                for (const pu of playUrls) {
                    const idx = pu.indexOf("$");
                    const title = pu.substring(0, idx);
                    const token = pu.substring(idx + 1);
                    epsUrls.push(title + "$" + token + "@@" + lineId);
                }
                urlsPerLine.push(epsUrls.join("#"));
            }
            if (froms.length) {
                vod.vod_play_from = froms.join("$$$");
                vod.vod_play_url = urlsPerLine.join("$$$");
            } else {
                vod.vod_play_from = NAME;
                vod.vod_play_url = playUrls.join("#");
            }
        } else {
            vod.vod_play_from = NAME;
            vod.vod_play_url = playUrls.join("#");
        }
        return JSON.stringify({ list: [vod] });
    } catch (e) { return empty; }
}

async function play(flag, id, vipFlags) {
    const empty = JSON.stringify({ parse: 0, playUrl: "", url: "", header: { "User-Agent": UA } });
    let token = String(id || "");
    let lineId = "";
    const at = token.indexOf("@@");
    if (at >= 0) { lineId = token.substring(at + 2); token = token.substring(0, at); }
    if (!token) return empty;
    try {
        const data = await getRetry("/v1/playback/resolve/" + pyQuote(token), "?view=compact", CFG.detailTries, false);
        const lines = (data && data.line_options) || [];
        let playUrl = "";

        // 精确选中指定线路
        let target = null;
        if (lineId) { for (const ln of lines) if (ln && ln.id === lineId) { target = ln; break; } }
        if (!target && flag && flag !== NAME) {
            for (const ln of lines) {
                const l = (ln && ln.label) || "";
                const pf = (ln && ln.play_from) || "";
                if (l === flag || pf === flag || shortLineName(l) === flag) { target = ln; break; }
            }
        }
        if (target) {
            if (target.url_kind === "m3u8" && !target.resolve_required && target.url) { playUrl = target.url; }
            else {
                const ticket = String(target.url || "").replace("resolve://", "");
                if (ticket) { const line = await resolveLine(ticket, false); if (line && line.url) playUrl = line.url; }
            }
        }

        // 回退: 官方线路优先, 全部失败再轮到普通
        const officialLines = lines.filter(isOfficialLine);
        const fallback = officialLines.concat(lines.filter(function (l) { return officialLines.indexOf(l) < 0; }));
        if (!playUrl) {
            const candidates = lines.filter(function (l) { return l && l.selected; }).length ?
                lines.filter(function (l) { return l && l.selected; }) : fallback;
            for (const ln of candidates) {
                const ticket = String((ln && ln.url) || "").replace("resolve://", "");
                if (!ticket) continue;
                const line = await resolveLine(ticket, false);
                if (line && line.url) { playUrl = line.url; break; }
            }
        }
        // 最后兜底: 免解析 m3u8 直链
        if (!playUrl) {
            for (const ln of fallback) {
                if (ln && ln.url_kind === "m3u8" && !ln.resolve_required && ln.url) { playUrl = ln.url; break; }
            }
        }
        if (!playUrl) return empty;
        return JSON.stringify({ parse: 0, playUrl: "", url: playUrl, header: { "User-Agent": UA } });
    } catch (e) { return empty; }
}

function localProxy(param) { return null; }

const __api = {
    init: init, home: home, homeVod: homeVod, category: category,
    detail: detail, play: play, search: search,
    proxy: localProxy, localProxy: localProxy
};
export function __jsEvalReturn() { return __api; }
export default __api;
