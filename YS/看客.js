// 看客 (神马壳 com.shenma.tvlauncher 接口转换) - Quick琉芸JS 独立版
// 协议: 启动走自举链 (azapp2.json -> set.php) 现拉 pgdz/miyao/rck;
//       影视接口响应多为 hex 串, 明文 = RC4(HexDecode(正文), key=miyao);
//       播放: POST <root>/Client<client>/?url=<原始hex串>, 表单 key=hex(RC4(签名串, rck))
//
// 字段与算法全部来自 App 逆向 (viewmodel/a$b), 与 PY 版保持一致:
//   1. GET azapp2.json 拿纯文本 host -> root
//   2. GET <root>/extend/api/set.php?type=set 拿 pgdz / miyao / rck
//   3. <pgdz>/api.php/localhost/* 苹果CMS 风格, 响应 hex+RC4(miyao)
//   4. 详情 vod_url_with_player/videolist 每集 url 为原始 hex 串, 打包进 base64url JSON 作 play id
//   5. 播放: 签名串 = "&account=520720&password=password&series=" + javaUrlEncode(片名-集名) + "&edition=2.9"
//            key = hex(RC4(签名串, rck)), POST /Client/?url=... -> 解出真实 m3u8 + 指定 UA

// ==================== 固化配置 (看客) ====================
const CFG = {
    name: "看客",
    bootstrapUrl: "https://app-1361125462.cos.ap-guangzhou.myqcloud.com/azapp2.json",
    fallback: {
        root_url: "http://43.248.117.45:9001",
        pgdz: "http://43.248.117.148:1234",
        miyao: "520720ygq",
        rck: "GN8ZGa4DmaHQrHhSTyQ3FwnhCQt68EXQ"
    },
    endpoints: {
        set: "/extend/api/set.php?type=set",
        category: "/api.php/localhost/Category",
        list: "/api.php/localhost/vod/?ac=list",
        detail: "/api.php/localhost/vod/?ac=detail",
        search: "/api.php/localhost/So/?ac=list",
        flitter: "/api.php/localhost/vod/?&ac=flitter"
    },
    clientApi: {
        app: "10000",
        account: "520720",
        password: "password",
        edition: "2.9",
        client_number: ""
    },
    ua: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36",
    pageSize: 20,
    filterFields: ["type", "year", "area"]
};
const FALLBACK_CLASSES = [
    { type_id: "tvplay", type_name: "电视剧" },
    { type_id: "movie", type_name: "电影" },
    { type_id: "tvshow", type_name: "综艺" },
    { type_id: "comic", type_name: "动漫" },
    { type_id: "oumeiju", type_name: "海外剧" },
    { type_id: "hanguoju", type_name: "4K" },
    { type_id: "movie_4k", type_name: "少儿" },
    { type_id: "movie_ZB", type_name: "短剧" }
];

// ==================== 基础编码 ====================
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64enc(bytes) {
    let out = "", i = 0;
    for (; i + 3 <= bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63] + B64C[(n >> 6) & 63] + B64C[n & 63];
    }
    if (i < bytes.length) {
        const n = (bytes[i] << 16) | (i + 1 < bytes.length ? bytes[i + 1] << 8 : 0);
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63];
        out += i + 1 < bytes.length ? B64C[(n >> 6) & 63] : "=";
        out += "=";
    }
    return out;
}
function b64dec(s) {
    const rev = {};
    for (let i = 0; i < 64; i++) rev[B64C[i]] = i;
    s = String(s).replace(/[^A-Za-z0-9+/]/g, "");
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < s.length; i++) {
        acc = (acc << 6) | rev[s[i]];
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
    }
    return out;
}
function b64urlEnc(bytes) {
    return b64enc(bytes).split("+").join("-").split("/").join("_");
}
function b64urlDec(s) {
    return b64dec(String(s).split("-").join("+").split("_").join("/"));
}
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
function hexenc(bytes) { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; }
function hexdec(s) {
    s = String(s).replace(/[^0-9a-fA-F]/g, "");
    const out = [];
    for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substring(i, i + 2), 16));
    return out;
}
function randBytes(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return a; }

// ==================== RC4 (标准 KSA/PRGA, 密钥流每次从 0 对齐) ====================
function rc4(data, key) {
    const kb = (typeof key === "string") ? utf8enc(key) : key;
    const db = (typeof data === "string") ? utf8enc(data) : data;
    const s = [];
    for (let i = 0; i < 256; i++) s.push(i);
    let j = 0;
    for (let i = 0; i < 256; i++) {
        j = (j + s[i] + kb[i % kb.length]) & 0xFF;
        const t = s[i]; s[i] = s[j]; s[j] = t;
    }
    let ii = 0, jj = 0;
    const out = [];
    for (let k = 0; k < db.length; k++) {
        ii = (ii + 1) & 0xFF;
        jj = (jj + s[ii]) & 0xFF;
        const t = s[ii]; s[ii] = s[jj]; s[jj] = t;
        out.push(db[k] ^ s[(s[ii] + s[jj]) & 0xFF]);
    }
    return out;
}

// ==================== Java URLEncoder.encode(text, "UTF-8") ====================
// 安全集 [A-Za-z0-9.-*_], 空格 -> +, 其余 -> %XX 大写
const JAVA_SAFE = new Set();
(function () {
    const safe = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-*_";
    for (let i = 0; i < safe.length; i++) JAVA_SAFE.add(safe.charCodeAt(i));
})();
function javaUrlEncode(text) {
    const bytes = utf8enc(String(text));
    const out = [];
    for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        const ch = String.fromCharCode(b);
        if (JAVA_SAFE.has(b)) out.push(ch);
        else if (b === 0x20) out.push("+");
        else out.push("%" + (b < 16 ? "0" : "") + b.toString(16).toUpperCase());
    }
    return out.join("");
}

// ==================== 全局状态 ====================
let rootUrl = CFG.fallback.root_url.replace(/\/+$/, "");
let pgdz = CFG.fallback.pgdz.replace(/\/+$/, "");
let miyao = CFG.fallback.miyao;
let rck = CFG.fallback.rck;
let bootOk = false;
let bootTried = false;
let classesCache = null;
let filtersCache = null;
const playerMap = {}; // 线路代码 -> 显示名 (来自详情 player 表)

// ==================== 公共工具 ====================
function S(x) { return x === null || x === undefined ? "" : String(x); }
function toInt(value, def) { const n = parseInt(value, 10); return isNaN(n) ? (def === undefined ? 0 : def) : n; }
function picture(value) {
    value = S(value).trim();
    return value.indexOf("//") === 0 ? "https:" + value : value;
}
function jsQuote(s) {
    // 对应 Python urllib.parse.quote(s, safe=""): 编码全部 (含 / :), 保留 ! ' ( ) *
    return encodeURIComponent(s);
}
function sleep(ms) { return new Promise((resolve) => { try { setTimeout(resolve, ms); } catch (e) { resolve(); } }); }
function parseExtend(extend) {
    if (extend && typeof extend === "object" && !Array.isArray(extend)) return extend;
    const text = S(extend).trim();
    if (!text) return {};
    try { const v = JSON.parse(text); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch (e) {}
    return {};
}
const IDS_RE = /[?&]ids=(\d+)/;
const HEX_RE = /^[0-9a-fA-F]+$/;

// ==================== HTTP (返回 {code, content}) ====================
async function httpReq(url, method, body, headers, timeout) {
    const h = { "User-Agent": CFG.ua, "Accept": "*/*" };
    if (headers) for (const k in headers) h[k] = headers[k];
    const opt = { headers: h, timeout: timeout || 15000 };
    if (method) opt.method = method;
    if (body !== undefined && body !== null) opt.body = body;
    try {
        const r = await req(url, opt);
        return { code: (r && r.code !== undefined) ? r.code : 200, content: (r && r.content) || "" };
    } catch (e) { return { code: 0, content: "" }; }
}
async function httpGet(url, timeout) {
    return httpReq(url, "GET", null, null, timeout);
}
async function httpForm(url, form, timeout) {
    const parts = [];
    for (const k in form) parts.push(jsQuote(k) + "=" + jsQuote(S(form[k])));
    const body = parts.join("&");
    return httpReq(url, "POST", body, { "Content-Type": "application/x-www-form-urlencoded" }, timeout);
}

// ==================== 响应解码 (明文 JSON / hex+RC4 双兼容) ====================
function decodePayload(text, what) {
    if (text === null || text === undefined) return null;
    const body = String(text).trim();
    if (!body) return null;
    const first = body.charAt(0);
    if (first === "{" || first === "[") {
        try { return JSON.parse(body); } catch (e) { return null; }
    }
    if (body.length % 2 === 0 && HEX_RE.test(body)) {
        let plain;
        try { plain = rc4(hexdec(body), miyao); } catch (e) { return null; }
        let plainText;
        try { plainText = utf8dec(plain); } catch (e) { return null; }
        try { return JSON.parse(plainText); } catch (e) { return null; }
    }
    return null;
}

// ==================== 自举 (azapp2 -> set.php 现拉 pgdz/miyao/rck) ====================
async function doBootstrap() {
    if (bootTried) return;
    bootTried = true;
    const br = await httpGet(CFG.bootstrapUrl, 10000);
    if (br.code === 200 && br.content && br.content.trim()) {
        const host = br.content.trim();
        rootUrl = (host.indexOf("http") === 0 ? host : "http://" + host).replace(/\/+$/, "");
    }
    const sr = await httpGet(rootUrl + CFG.endpoints.set, 10000);
    if (sr.code !== 200 || !sr.content) return;
    let resp;
    try { resp = JSON.parse(sr.content); } catch (e) { return; }
    let data = (resp && typeof resp === "object" && resp.data) ? resp.data : null;
    if (!data || typeof data !== "object") data = (resp && typeof resp === "object") ? resp : {};
    if (data.pgdz) pgdz = String(data.pgdz).replace(/\/+$/, "");
    if (data.miyao) miyao = String(data.miyao);
    if (data.rck) rck = String(data.rck);
    bootOk = !!(data.pgdz && data.miyao);
}
async function ensureBoot() {
    if (!bootTried) await doBootstrap();
}

// ==================== 数据接口 GET ====================
async function apiGet(path, what) {
    await ensureBoot();
    const r = await httpGet(pgdz + path, 15000);
    if (r.code !== 200) return null;
    return decodePayload(r.content, what);
}

// ==================== 分类与筛选 ====================
async function fetchClasses() {
    if (classesCache !== null) return classesCache;
    const data = await apiGet(CFG.endpoints.category, "Category");
    const classes = [];
    if (Array.isArray(data)) {
        for (const item of data) {
            if (!item || typeof item !== "object") continue;
            const tid = S(item.type_en).trim();
            const tname = S(item.type_name).trim();
            if (!tid) continue;
            const st = S(item.type_status !== undefined ? item.type_status : "1");
            if (st !== "1" && st !== "True" && st !== "true") continue;
            classes.push({ type_id: tid, type_name: tname || tid });
        }
    }
    if (!classes.length) {
        for (const c of FALLBACK_CLASSES) classes.push({ type_id: c.type_id, type_name: c.type_name });
    }
    classesCache = classes;
    return classes;
}
async function fetchFilters() {
    if (filtersCache !== null) return filtersCache;
    const data = await apiGet(CFG.endpoints.flitter, "flitter");
    const filters = {};
    if (data && typeof data === "object" && !Array.isArray(data)) {
        for (const tid in data) {
            const dims = data[tid];
            if (!Array.isArray(dims)) continue;
            const groups = [];
            for (const dim of dims) {
                if (!dim || typeof dim !== "object") continue;
                const field = S(dim.field).trim();
                const name = S(dim.name || field).trim();
                const values = dim.values || [];
                if (CFG.filterFields.indexOf(field) < 0 || !Array.isArray(values)) continue;
                const seen = {};
                const opts = [{ n: "全部", v: "" }];
                for (const val of values) {
                    const v = S(val).trim();
                    if (!v || seen[v]) continue;
                    seen[v] = 1;
                    opts.push({ n: v, v: v });
                }
                if (opts.length > 1) groups.push({ key: field, name: name, init: "", value: opts });
            }
            if (groups.length) filters[tid] = groups;
        }
    }
    filtersCache = filters;
    return filters;
}

// ==================== 列表 / 条目映射 ====================
function itemToVod(item) {
    if (!item || typeof item !== "object") return null;
    const nextlink = S(item.nextlink);
    const m = IDS_RE.exec(nextlink);
    const vod_id = m ? m[1] : "";
    const title = S(item.title).trim();
    if (!vod_id || !title) return null;
    let remarks = S(item.state).trim();
    if (!remarks && item.score) remarks = "评分 " + S(item.score);
    return {
        vod_id: vod_id,
        vod_name: title,
        vod_pic: S(item.pic),
        vod_remarks: remarks
    };
}
async function listVideos(tid, pg, extend) {
    let page = toInt(pg, 1);
    if (page < 1) page = 1;
    const params = [];
    params.push(["class", S(tid)]);
    if (extend && typeof extend === "object") {
        for (const field of CFG.filterFields) {
            const value = extend[field];
            if (value) params.push([field, S(value)]);
        }
    }
    params.push(["page", String(page)]);
    const qs = params.map((p) => jsQuote(p[0]) + "=" + jsQuote(p[1])).join("&");
    const path = CFG.endpoints.list + "&" + qs;
    const data = await apiGet(path, "list");
    if (!data || typeof data !== "object") return [[], 0, 0, page];
    const videos = [];
    const arr = data.data || [];
    for (const item of arr) {
        const vod = itemToVod(item);
        if (vod) videos.push(vod);
    }
    const pagecount = toInt(data.totalpage, 0);
    const total = toInt(data.videonum, 0);
    const curPage = toInt(data.pageindex, page);
    return [videos, pagecount, total, curPage];
}

function firstText(value) {
    if (Array.isArray(value)) value = value.length ? value[0] : "";
    if (value === null || value === undefined) return "";
    return String(value).strip ? String(value).trim() : String(value);
}
function cleanEpName(name, idx) {
    let text = S(name).trim().split("$").join(" ").split("#").join(" ");
    return text || "第" + (idx + 1) + "集";
}

// ==================== TVBox 接口 ====================
function init(ext) {
    try {
        const options = parseExtend(ext);
        for (const key of ["root_url", "pgdz", "miyao", "rck"]) {
            const v = options[key];
            if (v) {
                const sv = S(v);
                if (key === "miyao" || key === "rck") { if (key === "miyao") miyao = sv; else rck = sv; }
                else {
                    const cleaned = sv.replace(/\/+$/, "");
                    if (key === "root_url") rootUrl = cleaned; else pgdz = cleaned;
                }
            }
        }
        if (options.bootstrap_url) CFG.bootstrapUrl = S(options.bootstrap_url);
        if (options.client_number !== undefined && options.client_number !== null)
            CFG.clientApi.client_number = S(options.client_number);
    } catch (e) {}
    // 自举在首次请求时惰性执行
}

async function home(filter) {
    await ensureBoot();
    const classes = await fetchClasses();
    const result = { class: classes };
    if (filter) {
        const filters = await fetchFilters();
        if (filters && Object.keys(filters).length) result.filters = filters;
    }
    let videos = [];
    try {
        const lv = await listVideos("movie", 1, {});
        videos = lv[0];
    } catch (e) { videos = []; }
    result.list = videos.slice(0, 20);
    return JSON.stringify(result);
}

async function homeVod() {
    await ensureBoot();
    let videos = [];
    try { const lv = await listVideos("movie", 1, {}); videos = lv[0]; } catch (e) { videos = []; }
    return JSON.stringify({ list: videos });
}

async function category(tid, pg, filter, extend) {
    await ensureBoot();
    const effectiveExtend = filter ? (extend || {}) : {};
    let page = toInt(pg, 1);
    if (page < 1) page = 1;
    try {
        const lv = await listVideos(S(tid), pg, effectiveExtend);
        return JSON.stringify({
            list: lv[0], page: lv[3], pagecount: lv[1],
            limit: CFG.pageSize, total: lv[2]
        });
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: page, limit: CFG.pageSize, total: 0 });
    }
}

async function search(key, quick, pg) {
    await ensureBoot();
    const keyword = S(key).trim();
    if (!keyword) return JSON.stringify({ list: [], page: 1, pagecount: 0, limit: CFG.pageSize, total: 0 });
    let page = toInt(pg, 1);
    if (page < 1) page = 1;
    try {
        const path = CFG.endpoints.search + "&zm=" + jsQuote(keyword);
        const data = await apiGet(path, "search");
        const videos = [];
        let pagecount = 1, total = 0;
        if (data && typeof data === "object") {
            const arr = data.data || [];
            for (const item of arr) { const vod = itemToVod(item); if (vod) videos.push(vod); }
            pagecount = toInt(data.totalpage, 1);
            total = toInt(data.videonum, videos.length);
        }
        return JSON.stringify({ list: videos, page: page, pagecount: pagecount, limit: CFG.pageSize, total: total });
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: 1, limit: CFG.pageSize, total: 0 });
    }
}

async function detail(ids) {
    await ensureBoot();
    const vid = S(Array.isArray(ids) ? ids[0] : ids).trim();
    if (!vid) return JSON.stringify({ list: [] });
    try {
        const path = CFG.endpoints.detail + "&ids=" + jsQuote(vid);
        const data = await apiGet(path, "detail");
        if (!data || typeof data !== "object") return JSON.stringify({ list: [] });
        const title = S(data.title).trim();
        if (!title) return JSON.stringify({ list: [] });
        // player 表: hex+RC4 全局线路表
        const playerTable = {};
        const pf = data.player;
        if (typeof pf === "string" && pf.trim()) {
            const rows = decodePayload(pf, "player表");
            if (Array.isArray(rows)) {
                for (const row of rows) {
                    if (row && typeof row === "object" && row.from) {
                        const f = S(row.from);
                        playerTable[f] = S(row.show || row.from);
                        playerMap[f] = playerTable[f];
                    }
                }
            }
        }
        let videolist = data.videolist;
        if (!videolist || typeof videolist !== "object") videolist = {};
        // 线路顺序: player 表下发顺序优先, 其余按 videolist 原序
        const orderedFroms = [];
        for (const f in playerTable) if (videolist[f] !== undefined) orderedFroms.push(f);
        for (const f in videolist) if (orderedFroms.indexOf(f) < 0) orderedFroms.push(f);
        const playFromParts = [];
        const playUrlParts = [];
        for (const fromCode of orderedFroms) {
            const episodes = videolist[fromCode];
            if (!Array.isArray(episodes)) continue;
            const epParts = [];
            for (let idx = 0; idx < episodes.length; idx++) {
                const ep = episodes[idx];
                if (!ep || typeof ep !== "object") continue;
                const rawUrl = S(ep.url).trim();
                if (!rawUrl) continue;
                const epName = cleanEpName(ep.title, idx);
                const payload = { u: rawUrl, n: title, t: epName, f: fromCode };
                const playId = b64urlEnc(utf8enc(JSON.stringify(payload)));
                epParts.push(epName + "$" + playId);
            }
            if (!epParts.length) continue;
            const show = playerTable[fromCode] || playerMap[fromCode] || fromCode;
            playFromParts.push(S(show).split("$").join(" ").split("#").join(" "));
            playUrlParts.push(epParts.join("#"));
        }
        let remarks = "";
        if (data.cur_episode) remarks = "共" + S(data.cur_episode) + "集";
        const vod = {
            vod_id: vid,
            vod_name: title,
            vod_pic: S(data.img_url),
            vod_year: S(data.pubtime),
            vod_area: firstText(data.area),
            vod_actor: firstText(data.actor),
            vod_director: firstText(data.director),
            vod_type: firstText(data.type),
            vod_content:'【琉🔹芸❤广告勿信👉剧情】📢'+ S(data.intro || data.trunk),
            vod_remarks: remarks,
            vod_play_from: playFromParts.join("$$$"),
            vod_play_url: playUrlParts.join("$$$")
        };
        return JSON.stringify({ list: [vod] });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

// ==================== 播放 ====================
async function resolvePlayUrl(rawToken, videoName, epTitle, timeout) {
    const api = CFG.clientApi;
    const series = javaUrlEncode(videoName + "-" + epTitle);
    const signPlain = "&account=" + api.account + "&password=" + api.password
        + "&series=" + series + "&edition=" + api.edition;
    if (!rck) return ["", "", "缺 rck (自举失败且无兜底), 无法签名"];
    const key = hexenc(rc4(utf8enc(signPlain), rck));
    const path = "/Client" + api.client_number + "/?url=" + jsQuote(rawToken);
    const url = rootUrl + path;
    const r = await httpForm(url, { app: api.app, key: key }, timeout);
    if (r.code !== 200) return ["", "", "Client 解析 HTTP " + r.code];
    const resp = decodePayload(r.content, "Client响应");
    if (!resp || typeof resp !== "object") return ["", "", "Client 响应解码失败"];
    if (S(resp.code) !== "200") return ["", "", "Client 业务码 " + S(resp.code) + ": " + S(resp.msg || "")];
    const playUrl = S(resp.url).trim();
    if (playUrl.indexOf("http") !== 0) return ["", "", "Client 未返回 http 播放地址"];
    const userAgent = S(resp.UserAgent).trim();
    return [playUrl, userAgent, ""];
}

async function play(flag, id, vipFlags) {
    let isVip = false;
    if (Array.isArray(vipFlags)) {
        for (const x of vipFlags) { if (x) { isVip = true; break; } }
    }
    const timeout = isVip ? 30000 : 20000;
    let rawToken = "", videoName = "", epTitle = "";
    const playId = S(id).trim();
    if (playId) {
        try {
            const payload = JSON.parse(utf8dec(b64urlDec(playId)));
            if (payload && typeof payload === "object") {
                rawToken = S(payload.u);
                videoName = S(payload.n);
                epTitle = S(payload.t);
            }
        } catch (e) {
            rawToken = playId;
        }
    }
    const empty = { parse: 0, jx: 0, playUrl: "", url: "", header: {} };
    if (!rawToken) return JSON.stringify(empty);
    if (rawToken.indexOf("http") === 0) {
        return JSON.stringify({ parse: 0, jx: 0, playUrl: "", url: rawToken, header: {} });
    }
    await ensureBoot();
    const resolved = await resolvePlayUrl(rawToken, videoName, epTitle, timeout);
    const playUrl = resolved[0], userAgent = resolved[1];
    if (!playUrl) return JSON.stringify(empty);
    const result = {
        parse: 0, jx: 0, playUrl: "",
        url: playUrl,
        header: { "User-Agent": userAgent || CFG.ua }
    };
    if (playUrl.toLowerCase().indexOf(".m3u8") >= 0) result.format = "application/x-mpegURL";
    return JSON.stringify(result);
}

const __api = { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
export function __jsEvalReturn() { return __api; }
export default __api;
