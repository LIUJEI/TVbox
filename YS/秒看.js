// ================== 初忆秒看4K - TVBox  (Quick琉芸JS 独立版) ================== 
// POST {host}/getappapi.index/{方法}，请求体与响应体均 AES-128-CBC + Base64。
// 已实测全链路：init/分类/搜索/详情 明文鉴权即可；播放需 appLogin 拿 token，再 vodParse 解析。

const INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

// ==================== 固化配置 ====================
const CFG = {
    host: "http://mksp1080.top:1688/api.php",
    prefix: "getappapi.index",
    key: "c60d88b2eep53za8",
    iv: "c60d88b2eep53za8",
    ua: "okhttp/3.10.0",
    version: "220",
    device: "291b226282010337c9443590d6457be15",
    user: "123451",
    pwd: "123456",
    timeout: 12000
};

const FALLBACK_CLASSES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "剧集" },
    { type_id: "3", type_name: "综艺" },
    { type_id: "4", type_name: "动漫" },
    { type_id: "5", type_name: "记录片" },
    { type_id: "6", type_name: "短剧" },
    { type_id: "7", type_name: "少儿" }
];

const VIDEO_RE = /\.(m3u8|m3u|mp4|flv|mkv|ts|mov)(\?|$)/i;

const HOME_TTL = 1800, CATEGORY_TTL = 120, SEARCH_TTL = 180, DETAIL_TTL = 600, EMPTY_TTL = 20;
const PLAY_TTL = 900, PLAY_BUDGET = 8, MAX_CANDIDATES = 10, MAX_PROBES = 5;
const LINE_DEAD_TTL = 300, PARSE_BLOCK_TTL = 60, AD_LINE_TTL = 180;

// ==================== 编码工具 ====================
function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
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
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const _B64REV = (() => { const o = {}; for (let i = 0; i < 64; i++) o[B64C[i]] = i; return o; })();
function b64enc(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
        out += B64C[b0 >> 2];
        out += B64C[((b0 & 3) << 4) | ((b1 || 0) >> 4)];
        out += (i + 1 < bytes.length) ? B64C[((b1 & 15) << 2) | ((b2 || 0) >> 6)] : "=";
        out += (i + 2 < bytes.length) ? B64C[b2 & 63] : "=";
    }
    return out;
}
function b64urlenc(bytes) {
    return b64enc(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64dec(s) {
    s = String(s || "").replace(/\\\//g, "/").replace(/-/g, "+").replace(/_/g, "/");
    s = s.replace(/[^A-Za-z0-9+/]/g, "");
    s += "=".repeat((4 - (s.length % 4)) % 4);
    const out = [];
    for (let i = 0; i < s.length; i += 4) {
        const e0 = _B64REV[s[i]], e1 = _B64REV[s[i + 1]], e2 = _B64REV[s[i + 2]], e3 = _B64REV[s[i + 3]];
        out.push((e0 << 2) | (e1 >> 4));
        if (s[i + 2] !== "=") out.push(((e1 & 15) << 4) | (e2 >> 2));
        if (s[i + 3] !== "=") out.push(((e2 & 3) << 6) | e3);
    }
    return out;
}
function _quoteVal(v) {
    const raw = utf8enc(String(v));
    let out = "";
    for (let i = 0; i < raw.length; i++) {
        const b = raw[i];
        const ch = String.fromCharCode(b);
        if (b < 128 && ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || "-_.~".indexOf(ch) >= 0)) out += ch;
        else out += "%" + (b < 16 ? "0" : "") + b.toString(16).toUpperCase();
    }
    return out;
}
function _urlencode(data) {
    const parts = [];
    for (const k in data) {
        const v = data[k];
        if (v === undefined || v === null) continue;
        parts.push(_quoteVal(k) + "=" + _quoteVal(v));
    }
    return parts.join("&");
}

// ==================== AES-128-CBC 加密+解密（纯JS） ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
function xtime(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
function aesKeyExp(key) {
    const Nk = key.length / 4, Nr = Nk + 6, w = [];
    for (let i = 0; i < Nk; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
        let t = w[i - 1].slice();
        if (i % Nk === 0) { t = [SBOX[t[1]], SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; t[0] ^= RCON[i / Nk]; }
        else if (Nk > 6 && i % Nk === 4) { t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]]; }
        w.push([w[i - Nk][0] ^ t[0], w[i - Nk][1] ^ t[1], w[i - Nk][2] ^ t[2], w[i - Nk][3] ^ t[3]]);
    }
    return { w: w, Nr: Nr };
}
function aesAddRK(s, w, r) { for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) s[i + 4 * c] ^= w[4 * r + c][i]; }
// ---- 加密方向 ----
function aesSub(s) { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; }
function aesShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c + r) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        const x2 = xtime, x3 = (x) => xtime(x) ^ x;
        s[4 * c] = x2(a[0]) ^ x3(a[1]) ^ a[2] ^ a[3];
        s[1 + 4 * c] = a[0] ^ x2(a[1]) ^ x3(a[2]) ^ a[3];
        s[2 + 4 * c] = a[0] ^ a[1] ^ x2(a[2]) ^ x3(a[3]);
        s[3 + 4 * c] = x3(a[0]) ^ a[1] ^ a[2] ^ x2(a[3]);
    }
}
function aesEncBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, 0);
    for (let r = 1; r < ek.Nr; r++) { aesSub(s); aesShift(s); aesMix(s); aesAddRK(s, ek.w, r); }
    aesSub(s); aesShift(s); aesAddRK(s, ek.w, ek.Nr);
    return s;
}
// ---- 解密方向 ----
function aesInvSub(s) { for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]]; }
function aesInvShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c - r + 4) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesInvMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        const m9 = (x) => xtime(xtime(xtime(x))) ^ x;
        const m11 = (x) => xtime(xtime(xtime(x))) ^ xtime(x) ^ x;
        const m13 = (x) => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ x;
        const m14 = (x) => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ xtime(x);
        s[4 * c] = m14(a[0]) ^ m11(a[1]) ^ m13(a[2]) ^ m9(a[3]);
        s[1 + 4 * c] = m9(a[0]) ^ m14(a[1]) ^ m11(a[2]) ^ m13(a[3]);
        s[2 + 4 * c] = m13(a[0]) ^ m9(a[1]) ^ m14(a[2]) ^ m11(a[3]);
        s[3 + 4 * c] = m11(a[0]) ^ m13(a[1]) ^ m9(a[2]) ^ m14(a[3]);
    }
}
function aesDecBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, ek.Nr);
    for (let r = ek.Nr - 1; r >= 1; r--) { aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, r); aesInvMix(s); }
    aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, 0);
    return s;
}
function pkcs7pad(bytes) {
    const pad = 16 - (bytes.length % 16);
    const out = bytes.slice();
    for (let i = 0; i < pad; i++) out.push(pad);
    return out;
}
function pkcs7unpad(bytes) {
    if (!bytes.length) return bytes;
    const pad = bytes[bytes.length - 1];
    if (pad >= 1 && pad <= 16 && pad <= bytes.length) return bytes.slice(0, bytes.length - pad);
    return bytes;
}
function aesCbcEnc(ek, iv, plain) {
    const inp = pkcs7pad(plain);
    const out = [];
    let prev = iv.slice();
    for (let i = 0; i < inp.length; i += 16) {
        const block = [];
        for (let j = 0; j < 16; j++) block.push(inp[i + j] ^ prev[j]);
        prev = aesEncBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(prev[j]);
    }
    return out;
}
function aesCbcDec(ek, iv, cipher) {
    const out = [];
    let prev = iv.slice();
    for (let i = 0; i + 16 <= cipher.length; i += 16) {
        const block = cipher.slice(i, i + 16);
        const dec = aesDecBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = block;
    }
    return pkcs7unpad(out);
}

// 固定密钥，轮密钥只展开一次
const KEY_BYTES = utf8enc(CFG.key);
const IV_BYTES = utf8enc(CFG.iv).slice(0, 16);
const KEY_EK = aesKeyExp(KEY_BYTES);

function _encrypt(plain) { return b64enc(aesCbcEnc(KEY_EK, IV_BYTES, utf8enc(plain))); }
function _decrypt(cipher) {
    const raw = b64dec(cipher);
    if (!raw.length || raw.length % 16) return "";
    return utf8dec(aesCbcDec(KEY_EK, IV_BYTES, raw));
}

// ==================== 全局状态 ====================
let token = "", tokenTs = 0;
let classes = null, filters = {};
const _cache = {};        // key -> [ts, ttl, value]
const _provider = {};     // from -> {dead_until, speed, ts}
let parseBlockedUntil = 0;
const _playCache = {};    // key -> [url, ts]

function now() { return Date.now() / 1000; }
function cachedGet(key) {
    const h = _cache[key];
    if (!h) return null;
    if (now() - h[0] >= h[1]) { delete _cache[key]; return null; }
    return h[2];
}
function cachedSet(key, ttl, value) { _cache[key] = [now(), ttl, value]; }

// ==================== 网络 ====================
function _headers(withToken) {
    const hdrs = {
        "User-Agent": CFG.ua,
        "app-version-code": CFG.version,
        "app-user-device-id": CFG.device,
        "Content-Type": "application/x-www-form-urlencoded"
    };
    if (withToken && token) hdrs["app-user-token"] = token;
    return hdrs;
}
function _url(path, query) {
    let url = CFG.host + "/" + CFG.prefix + "/" + String(path).replace(/^\//, "");
    if (query) {
        const q = _urlencode(query);
        if (q) url += "?" + q;
    }
    return url;
}
function _decodeBody(raw) {
    let obj;
    try { obj = JSON.parse(String(raw || "")); } catch (e) { return {}; }
    if (!obj || typeof obj !== "object") return {};
    if (typeof obj.data === "string") {
        const plain = _decrypt(obj.data);
        if (!plain) return {};
        try {
            const out = JSON.parse(plain);
            return (out && typeof out === "object") ? out : { data: out };
        } catch (e) { return {}; }
    }
    return obj;
}
async function _http(url, body, hdrs) {
    let lastErr = "";
    for (let i = 0; i < 2; i++) {
        try {
            const r = await req(url, { method: "POST", headers: hdrs, body: body, timeout: CFG.timeout });
            if (!r) { lastErr = "empty"; continue; }
            return r.content || "";
        } catch (e) { lastErr = String(e); }
    }
    throw new Error(lastErr || "fetch failed");
}
async function _api(path, params, query) {
    const body = "data=" + _quoteVal(_encrypt(JSON.stringify(params || {})));
    const raw = await _http(_url(path, query), body, _headers(true));
    return _decodeBody(raw);
}
async function _apiForm(path, form) {
    const body = _urlencode(form);
    const raw = await _http(_url(path), body, _headers(true));
    return _decodeBody(raw);
}

// ==================== 登录（用到时才做） ====================
async function _ensureToken() {
    if (token && now() - tokenTs < 900) return token;
    try {
        const obj = await _postFormNoToken("appLogin", { user_name: CFG.user, password: CFG.pwd });
        const user = (obj && typeof obj.user === "object") ? obj.user : null;
        let t = "";
        if (user) t = String(user.auth_token || user.token || "");
        if (!t && obj) t = String(obj.token || obj.auth_token || "");
        if (t) { token = t; tokenTs = now(); return t; }
    } catch (e) {}
    // 登录失败 → 注册
    try {
        const name = "mk" + String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
        const obj = await _postFormNoToken("appRegister", { user_name: name, password: "a123456" });
        const user = (obj && typeof obj.user === "object") ? obj.user : null;
        let t = user ? String(user.auth_token || user.token || "") : "";
        if (t) { token = t; tokenTs = now(); return t; }
    } catch (e) {}
    return "";
}
async function _postFormNoToken(path, form) {
    const body = _urlencode(form);
    const hdrs = {
        "User-Agent": CFG.ua, "app-version-code": CFG.version,
        "app-user-device-id": CFG.device, "Content-Type": "application/x-www-form-urlencoded"
    };
    const raw = await _http(_url(path), body, hdrs);
    return _decodeBody(raw);
}

// ==================== 数据整形 ====================
function cleanHtml(text) {
    return String(text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
function asList(v) { return Array.isArray(v) ? v : []; }
function pageOf(pg) { const p = parseInt(pg, 10); return (isNaN(p) || p < 1) ? 1 : p; }
function _vodItem(row) {
    if (!row || typeof row !== "object") return null;
    const vid = String(row.vod_id != null ? row.vod_id : "");
    const name = String(row.vod_name || "");
    if (!vid || !name) return null;
    const year = String(row.vod_year || "");
    let remarks = String(row.vod_remarks || "");
    if (!remarks && year) remarks = year;
    return {
        vod_id: vid, vod_name: name,
        vod_pic: String(row.vod_pic || row.vod_pic_slide || ""),
        vod_remarks: remarks
    };
}
function _lineWeight(name) {
    const low = String(name || "").toLowerCase();
    if (low.indexOf("4k") >= 0 || low.indexOf("2160") >= 0) return 3;
    if (low.indexOf("蓝光") >= 0 || low.indexOf("blu") >= 0 || low.indexOf("1080") >= 0) return 1;
    if (low.indexOf("720") >= 0) return 2;
    return 2;
}

async function _homeData() {
    const hit = cachedGet("home");
    if (hit !== null) return hit;
    let data = {};
    try {
        data = await _api("init", {});
        if (!data || (!data.type_list && !data.recommend_list)) {
            const extra = await _api("typeFilterVodList", {}, { type_id: 0, page: 1 });
            if (extra && (extra.recommend_list || extra.list)) {
                data = Object.assign({}, data);
                data.recommend_list = extra.recommend_list || extra.list;
            }
        }
    } catch (e) { data = {}; }
    cachedSet("home", HOME_TTL, data);
    return data;
}
function _ensureClasses() {
    if (classes) return classes;
    const data = cachedGet("home") || {};
    classes = []; filters = {};
    for (const row of asList(data.type_list)) {
        if (!row || typeof row !== "object") continue;
        const tid = row.type_id;
        const name = String(row.type_name || "");
        if (tid == null || !name || String(tid) === "0") continue;
        classes.push({ type_id: String(tid), type_name: name });
        let ext = row.type_extend;
        if (typeof ext === "string") { try { ext = JSON.parse(ext); } catch (e) { ext = {}; } }
        if (!ext || typeof ext !== "object") continue;
        const group = [];
        const labels = [["class", "类型"], ["area", "地区"], ["lang", "语言"], ["year", "年份"]];
        for (const lb of labels) {
            const vals = String(ext[lb[0]] || "").split(",").map(s => s.trim()).filter(s => s);
            if (!vals.length) continue;
            group.push({ key: lb[0], name: lb[1], value: [{ n: "全部", v: "" }].concat(vals.map(v => ({ n: v, v: v }))) });
        }
        group.push({ key: "sort", name: "排序", value: [{ n: "最新", v: "1" }, { n: "最热", v: "2" }, { n: "好评", v: "3" }] });
        if (group.length) filters[String(tid)] = group;
    }
    if (!classes.length) classes = FALLBACK_CLASSES.map(c => Object.assign({}, c));
    return classes;
}
async function _homeVideos() {
    const videos = []; const seen = {};
    let rows = [];
    const data = await _homeData();
    rows = rows.concat(asList(data.banner_list)).concat(asList(data.recommend_list));
    for (const row of asList(data.week_list)) if (row && typeof row === "object") rows = rows.concat(asList(row.week_list));
    for (const row of rows) {
        const it = _vodItem(row);
        if (it && !seen[it.vod_id]) { seen[it.vod_id] = 1; videos.push(it); }
    }
    if (videos.length < 20) {
        let extra = cachedGet("home:extra");
        if (extra === null) {
            try { extra = await _api("typeFilterVodList", {}, { type_id: 1, page: 1 }); } catch (e) { extra = {}; }
            cachedSet("home:extra", HOME_TTL, extra);
        }
        for (const row of asList((extra && extra.recommend_list) || (extra && extra.list) || [])) {
            const it = _vodItem(row);
            if (it && !seen[it.vod_id]) { seen[it.vod_id] = 1; videos.push(it); }
        }
    }
    return videos;
}

// 详情/播放用的 id 编解码（base64url JSON）
function _encodeId(payload) { return b64urlenc(utf8enc(JSON.stringify(payload))); }
function _decodeId(value) {
    const bytes = b64dec(value);
    if (!bytes.length) return {};
    try { return JSON.parse(utf8dec(bytes)); } catch (e) { return {}; }
}

// ==================== TVBox 接口 ====================
function init(ext) {
    classes = null; filters = {}; token = ""; tokenTs = 0;
    for (const k in _cache) delete _cache[k];
}

async function home(filter) {
    let cls = [], videos = [];
    try { cls = _ensureClasses(); } catch (e) { cls = FALLBACK_CLASSES.map(c => Object.assign({}, c)); }
    try { videos = await _homeVideos(); } catch (e) { videos = []; }
    return JSON.stringify({ class: cls.length ? cls : FALLBACK_CLASSES.map(c => Object.assign({}, c)), filters: filters, list: videos });
}
async function homeVod() {
    try { return JSON.stringify({ list: await _homeVideos() }); }
    catch (e) { return JSON.stringify({ list: [] }); }
}

async function category(tid, pg, filter, extend) {
    const page = pageOf(pg);
    const t = String(tid || "1") || "1";
    let videos = [];
    try {
        let ext = extend;
        if (typeof ext === "string") { try { ext = ext.trim().indexOf("{") === 0 ? JSON.parse(ext) : {}; } catch (e) { ext = {}; } }
        if (!ext || typeof ext !== "object") ext = {};
        const query = { type_id: t, page: page };
        for (const key of ["class", "area", "lang", "year", "sort"]) {
            const v = String(ext[key] || "");
            if (v && v !== "全部") query[key] = v;
        }
        const data = await _api("typeFilterVodList", {}, query);
        const rows = asList((data && data.recommend_list) || (data && data.list) || []);
        videos = rows.map(r => _vodItem(r)).filter(v => v);
    } catch (e) { videos = []; }
    const pagecount = videos.length >= 20 ? page + 1 : page;
    return JSON.stringify({ list: videos, page: page, pagecount: pagecount, limit: videos.length || 20, total: pagecount * 20 });
}

async function search(key, quick, pg) {
    const word = String(key || "");
    if (!word) return JSON.stringify({ list: [] });
    const page = pageOf(pg);
    let videos = [];
    try {
        for (const term of _keywords(word)) {
            const data = await _api("searchList", { page: page }, { keywords: term, page: page });
            const rows = asList((data && data.search_list) || (data && data.list) || []);
            videos = rows.map(r => _vodItem(r)).filter(v => v);
            if (videos.length) break;
        }
    } catch (e) { videos = []; }
    return JSON.stringify({ list: _rank(videos, word) });
}
function _keywords(word) {
    const out = [word];
    let base = word;
    const reps = [["《", ""], ["》", ""], ["“", ""], ["”", ""], ['"', ""], [" ", ""]];
    for (const [a, b] of reps) base = base.split(a).join(b);
    if (base && base !== word) out.push(base);
    const trimmed = base.replace(/(第[0-9一二三四五六七八九十]+季|在线观看|完整版|高清|4K|1080[Pp]?|国语|粤语|中字|全集).*$/, "").trim();
    if (trimmed && out.indexOf(trimmed) < 0 && trimmed.length >= 2) out.push(trimmed);
    if (base.length >= 4) { const head = base.slice(0, 4); if (out.indexOf(head) < 0) out.push(head); }
    return out;
}
function _rank(videos, word) {
    if (!videos.length) return videos;
    const target = word.toLowerCase();
    const score = (it) => {
        const name = String(it.vod_name || "").toLowerCase();
        if (name === target) return 0;
        if (name.indexOf(target) === 0) return 1;
        if (name.indexOf(target) >= 0) return 2;
        return 3;
    };
    return videos.map((v, i) => ({ v, i })).sort((a, b) => {
        const sa = score(a.v), sb = score(b.v);
        return sa !== sb ? sa - sb : a.i - b.i;
    }).map(o => o.v);
}

async function detail(ids) {
    let vid = "";
    if (Array.isArray(ids) && ids.length) vid = String(ids[0]);
    else if (ids) vid = String(ids);
    vid = vid.split("|")[0].trim();
    if (!vid) return JSON.stringify({ list: [] });

    let data = cachedGet("detail:" + vid);
    if (data === null) {
        try { data = await _api("vodDetail", {}, { vod_id: vid }); } catch (e) { data = {}; }
        cachedSet("detail:" + vid, DETAIL_TTL, data);
    }
    const vod = (data && typeof data.vod === "object") ? data.vod : null;
    if (!vod) return JSON.stringify({ list: [] });

    const lines = [];
    for (const row of asList((data || {}).vod_play_list)) {
        if (!row || typeof row !== "object") continue;
        const info = (row.player_info && typeof row.player_info === "object") ? row.player_info : {};
        const show = String(info.show || "") || "线路";
        const parseApi = String(info.parse || "");
        let fromCode = "";
        let hdrMap = (info.headers && typeof info.headers === "object") ? info.headers : {};
        const ua = String(info.user_agent || "");
        if (ua) { hdrMap = Object.assign({}, hdrMap); hdrMap["User-Agent"] = ua; }
        const headers = {};
        for (const k in hdrMap) if (hdrMap[k]) headers[String(k)] = String(hdrMap[k]);
        const eps = [];
        let free = false, kind = 1;
        const urls = asList(row.urls);
        for (let idx = 0; idx < urls.length; idx++) {
            const ep = urls[idx];
            if (!ep || typeof ep !== "object") continue;
            const url = String(ep.url || "");
            if (!url) continue;
            const name = String(ep.name || "") || ("第" + (idx + 1) + "集");
            const clientParse = String(ep.client_parse_url || "");
            fromCode = fromCode || String(ep.from || "");
            if (idx === 0) {
                if (VIDEO_RE.test(url) && !parseApi) kind = 0;
                else if (clientParse || (url.indexOf("http") === 0 && !parseApi)) kind = 2;
                else kind = 1;
            }
            if (clientParse || !parseApi || (url.indexOf("http") === 0 && !parseApi)) free = true;
            const payload = { p: parseApi, u: url, t: String(ep.token || ""), h: headers, f: fromCode, c: clientParse, i: idx, v: vid };
            eps.push({ name: name.replace(/[$#]/g, " "), id: _encodeId(payload) });
        }
        if (eps.length) lines.push({ name: show, from: fromCode, free: free, kind: kind, eps: eps, weight: _lineWeight(show) });
    }
    if (!lines.length) return JSON.stringify({ list: [] });

    lines.sort((a, b) => a.weight - b.weight);
    const used = {};
    const names = [], urls = [];
    for (const line of lines) {
        let name = line.name;
        used[name] = (used[name] || 0) + 1;
        if (used[name] > 1) name = name + "-" + used[name];
        names.push(name);
        urls.push(line.eps.map(e => e.name + "$" + e.id).join("#"));
    }

    let content = cleanHtml(vod.vod_content || vod.vod_blurb || "");
    if (content.indexOf(INTRO_PREFIX) !== 0) content = INTRO_PREFIX + content;
    const item = {
        vod_id: vid,
        vod_name: String(vod.vod_name || ""),
        vod_pic: String(vod.vod_pic || vod.vod_pic_thumb || ""),
        type_name: String(vod.type_name || vod.vod_class || ""),
        vod_year: String(vod.vod_year || ""),
        vod_area: String(vod.vod_area || ""),
        vod_lang: String(vod.vod_lang || ""),
        vod_remarks: String(vod.vod_remarks || ""),
        vod_actor: String(vod.vod_actor || ""),
        vod_director: String(vod.vod_director || ""),
        vod_content: content,
        vod_play_from: names.join("$$$"),
        vod_play_url: urls.join("$$$")
    };
    return JSON.stringify({ list: [item] });
}

// ==================== 播放 ====================
function _isDirect(url, parseApi) { return url.indexOf("http") === 0 && VIDEO_RE.test(url) && !parseApi; }
function _markProvider(fromCode, deadTtl) {
    fromCode = String(fromCode || "");
    if (!fromCode) return;
    const st = _provider[fromCode] || (_provider[fromCode] = {});
    st.dead_until = now() + deadTtl;
    st.ts = now();
}
function _playResult(url, headers) {
    const h = Object.assign({}, headers || {});
    if (!h["User-Agent"]) h["User-Agent"] = CFG.ua;
    return { parse: 0, playUrl: "", url: String(url), header: h };
}
async function _getJsonUrl(url, headers) {
    try {
        const r = await req(url, { headers: headers, timeout: 6000 });
        const txt = String((r && r.content) || "");
        let obj; try { obj = JSON.parse(txt); } catch (e) { obj = null; }
        if (obj && typeof obj === "object") {
            const got = String(obj.url || obj.playUrl || "");
            if (got.indexOf("http") === 0) return got;
        }
        const m = txt.match(/https?:\/\/[^\s"'<>]+/);
        if (m) return m[0].replace(/\\\//g, "/");
    } catch (e) {}
    return "";
}
// 轻量探活：确认拿到的是真媒体（#EXTM3U / TS / MP4），不是网页/广告
async function _probeMedia(url, headers) {
    try {
        const r = await req(url, { headers: headers, timeout: 6000 });
        if (!r) return "unknown";
        if (r.code !== undefined && r.code >= 400) return "dead";
        const content = String(r.content || "");
        const head = content.slice(0, 16).toLowerCase();
        if (head.indexOf("#extm3u") === 0) return "ok";
        if (content.length >= 1) {
            const c0 = content.charCodeAt(0);
            if (c0 === 0x47) return "ok"; // TS
        }
        if (content.length >= 8 && content.slice(4, 8) === "ftyp") return "ok"; // MP4
        if (head.indexOf("<!doc") === 0 || head.indexOf("<html") === 0 || head.indexOf("<") === 0) return "dead";
        return "unknown";
    } catch (e) { return "unknown"; }
}
async function _resolveCandidate(cand, loginToken) {
    const url = String(cand.url || "");
    const parseApi = String(cand.parse || "");
    const headers = cand.headers || {};
    if (_isDirect(url, parseApi)) return url;
    const client = String(cand.client || "");
    if (client.indexOf("http") === 0) {
        const got = await _getJsonUrl(client, headers);
        if (got) return got;
    }
    if (url.indexOf("http") === 0 && !parseApi) return ""; // 网页线路无解析口
    if (!parseApi) return "";
    // 走站点 vodParse：体 token 用单集 token，头 app-user-token 用登录 token
    try {
        const tok = String(cand.token || "") || loginToken;
        const data = await _apiForm("vodParse", { parse_api: parseApi, url: _encrypt(url), token: tok });
        let inner = (data && typeof data.json === "string") ? (() => { try { return JSON.parse(data.json); } catch (e) { return null; } })() : null;
        if (!inner || typeof inner !== "object") inner = data;
        const play = String((inner && inner.url) || "");
        if (play.indexOf("http") === 0) return play;
        return "";
    } catch (e) { return ""; }
}
function _candidates(payload, flag, detailData) {
    const url = String(payload.u || "");
    const parseApi = String(payload.p || "");
    let headers = (payload.h && typeof payload.h === "object") ? payload.h : {};
    headers = (() => { const o = {}; for (const k in headers) if (headers[k]) o[String(k)] = String(headers[k]); return o; })();
    const fromCode = String(payload.f || "");
    const client0 = String(payload.c || "");
    const kind0 = _isDirect(url, parseApi) ? 0 : (client0 || (url.indexOf("http") === 0 && !parseApi) ? 2 : 1);
    const first = { from: fromCode, name: String(flag || ""), url: url, parse: parseApi, token: String(payload.t || ""), client: client0, headers: headers, kind: kind0, free: !!client0 || !parseApi || _isDirect(url, parseApi) };
    const out = [first];
    const vid = String(payload.v || "");
    const idx = payload.i;
    if (!vid || !detailData) return out;
    const t = now();
    const others = [];
    for (const row of asList((detailData || {}).vod_play_list)) {
        if (!row || typeof row !== "object") continue;
        const info = (row.player_info && typeof row.player_info === "object") ? row.player_info : {};
        const show = String(info.show || "") || "线路";
        if (show === String(flag || "")) continue;
        let hdrs = (info.headers && typeof info.headers === "object") ? info.headers : {};
        const ho = {}; for (const k in hdrs) if (hdrs[k]) ho[String(k)] = String(hdrs[k]);
        const eps = asList(row.urls);
        let target = null;
        if (typeof idx === "number" && idx >= 0 && idx < eps.length) target = eps[idx];
        if (!target) {
            const num = _epNumber(flag);
            for (const ep of eps) { if (num != null && _epNumber((ep || {}).name) === num) { target = ep; break; } }
        }
        if (!target || typeof target !== "object") continue;
        const eu = String(target.url || "");
        if (!eu) continue;
        const pa = String(info.parse || "");
        const cp = String(target.client_parse_url || "");
        const kd = _isDirect(eu, pa) ? 0 : (cp || (eu.indexOf("http") === 0 && !pa) ? 2 : 1);
        others.push({ from: String(target.from || show), name: show, url: eu, parse: pa, token: String(target.token || ""), client: cp, headers: ho, kind: kd, free: !!cp || !pa || _isDirect(eu, pa) });
    }
    others.sort((a, b) => {
        const da = ((_provider[a.from] || {}).dead_until || 0) > t ? 1 : 0;
        const db = ((_provider[b.from] || {}).dead_until || 0) > t ? 1 : 0;
        if (da !== db) return da - db;
        if (a.free !== b.free) return a.free ? -1 : 1;
        return _lineWeight(a.name) - _lineWeight(b.name);
    });
    out.push.apply(out, others);
    return out;
}
function _epNumber(name) {
    const m = String(name || "").match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
}

async function play(flag, id, vipFlags) {
    const raw = String(id || "");
    if (raw.indexOf("http") === 0 && VIDEO_RE.test(raw)) return JSON.stringify(_playResult(raw, { "User-Agent": CFG.ua }));
    const payload = _decodeId(raw);
    const url = String((payload && payload.u) || "");
    let headers = (payload && payload.h && typeof payload.h === "object") ? payload.h : {};
    headers = (() => { const o = {}; for (const k in headers) if (headers[k]) o[String(k)] = String(headers[k]); if (!o["User-Agent"]) o["User-Agent"] = CFG.ua; return o; })();

    const key = String(payload.f || "") + "|" + url;
    const hit = _playCache[key];
    if (hit && now() - hit[1] < PLAY_TTL) return JSON.stringify(_playResult(hit[0], headers));

    const vid = String((payload && payload.v) || "");
    let detailData = cachedGet("detail:" + vid);
    if (detailData === null) {
        try { detailData = await _api("vodDetail", {}, { vod_id: vid }); cachedSet("detail:" + vid, DETAIL_TTL, detailData); } catch (e) { detailData = null; }
    }

    const loginToken = await _ensureToken();
    let cands = _candidates(payload, flag, detailData);
    if (cands.length > MAX_CANDIDATES) cands = cands.slice(0, MAX_CANDIDATES);
    const deadline = now() + PLAY_BUDGET;
    let fallback = "", fallbackH = headers, probes = 0;
    for (let i = 0; i < cands.length; i++) {
        if (now() >= deadline) break;
        const cand = cands[i];
        const st = _provider[String(cand.from || "")] || {};
        if (i > 0 && (st.dead_until || 0) > now()) continue;
        if (i > 0 && !cand.free && parseBlockedUntil > now()) continue;
        const got = await _resolveCandidate(cand, loginToken);
        if (!got) { _markProvider(cand.from, LINE_DEAD_TTL); continue; }
        const state = await _probeMedia(got, cand.headers || headers);
        probes++;
        if (state === "ok") {
            _playCache[key] = [got, now()];
            return JSON.stringify(_playResult(got, cand.headers || headers));
        }
        if (state === "dead") {
            _markProvider(cand.from, LINE_DEAD_TTL);
        } else if (!fallback) {
            fallback = got; fallbackH = cand.headers || headers;
        }
        if (probes >= MAX_PROBES) break;
    }
    if (fallback) return JSON.stringify(_playResult(fallback, fallbackH));
    if (url.indexOf("http") === 0) return JSON.stringify({ parse: 1, playUrl: "", url: url, header: headers });
    return JSON.stringify({ parse: 0, playUrl: "", url: "", header: headers });
}

const __api = { init: init, home: home, homeVod: homeVod, category: category, detail: detail, search: search, play: play };
export function __jsEvalReturn() { return __api; }
export default __api;
