/// ================== 咖咖影视 - TVBox  (Quick琉芸JS 独立版)==================
// 官方 /api/vod 接口，AES-128-CBC 响应解密，零第三方依赖。
// 保留原版 v2 健壮性：类目/首页缓存、主机熔断器、接口失败兜底，主页永不空白。

const INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

// ==================== 固化配置 ====================
const CFG = {
    hosts: [
        "http://mtyy.wwaqy.com",
        "http://mtyy2.wwaqy.com",
        "http://mtyy.lizhun.xn--6qq986b3xl",
        "http://154.222.25.72:8536"
    ],
    ua: "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36",
    timeout: 10000,
    key: "d3799pudaccmtyyo"
};

// 全接口拿不到时的兜底类目（type_id 与官方 init 一致）
const FALLBACK_CLASSES = [
    { type_id: "0", type_name: "全部" },
    { type_id: "20", type_name: "电影" },
    { type_id: "21", type_name: "电视剧" },
    { type_id: "22", type_name: "动漫" },
    { type_id: "24", type_name: "综艺" }
];

const CLASS_CACHE_TTL = 1800;   // 类目缓存 30 分钟
const LIST_CACHE_TTL = 300;     // 首页列表缓存 5 分钟
const BREAKER_THRESHOLD = 2;    // 连续失败 N 次熔断
const BREAKER_COOLDOWN = 300;   // 熔断冷却 5 分钟

// ==================== 基础编码 ====================
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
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

// ==================== AES-128-CBC 解密（纯JS） ====================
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
// CBC 解密（不去除填充，由调用方按最后一个 '}' 截断，与原 PY 行为一致）
function aesCbcDecRaw(ek, iv, bytes) {
    const out = [];
    let prev = iv.slice();
    for (let i = 0; i + 16 <= bytes.length; i += 16) {
        const block = bytes.slice(i, i + 16);
        const dec = aesDecBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = block;
    }
    return out;
}

// 固定密钥，轮密钥只展开一次
const KEY_BYTES = utf8enc(CFG.key);
const KEY_EK = aesKeyExp(KEY_BYTES);

function _decode(data) {
    if (!data) return {};
    try {
        const raw = b64dec(String(data));
        if (!raw.length || raw.length % 16) return {};
        const plain = aesCbcDecRaw(KEY_EK, KEY_BYTES, raw);
        let s = utf8dec(plain);
        const p = s.lastIndexOf("}");
        if (p > 0) s = s.substring(0, p + 1);
        return JSON.parse(s);
    } catch (e) {
        return {};
    }
}

// ==================== 全局状态 ====================
let HOSTS = CFG.hosts.slice();
let TIMEOUT = CFG.timeout;
let classesCache = null;   // [{type_id,type_name,filters}]
let filtersTop = {};        // {type_id: {组名:[{n,v}]}}（TVBox 标准顶层）
let classesTs = 0;
let listCache = [];
let listTs = 0;
let lastGood = null;
let fails = {};
let tripped = {};

// ==================== 主机调度：上次成功优先 + 熔断跳过 ====================
function _hostOrder() {
    const now = Date.now() / 1000;
    const ok = [];
    for (const h of HOSTS) {
        if ((tripped[h] || 0) > now) { /* 熔断中，跳过 */ }
        else ok.push(h);
    }
    if (!ok.length) { tripped = {}; for (const h of HOSTS) ok.push(h); } // 全熔断：重置给一次机会
    if (lastGood && ok.indexOf(lastGood) >= 0) {
        const i = ok.indexOf(lastGood);
        ok.splice(i, 1);
        ok.unshift(lastGood);
    }
    return ok;
}
function _mark_ok(host) { fails[host] = 0; delete tripped[host]; lastGood = host; }
function _mark_fail(host) {
    const n = (fails[host] || 0) + 1;
    fails[host] = n;
    if (n >= BREAKER_THRESHOLD) tripped[host] = Date.now() / 1000 + BREAKER_COOLDOWN;
}

const API_HEADERS = {
    "User-Agent": CFG.ua,
    "Content-Type": "application/json; charset=utf-8",
    "Accept": "application/json, text/plain, */*"
};

async function _api(endpoint, payload) {
    payload = payload || {};
    const body = JSON.stringify(payload);
    const errors = [];
    let lastBiz = null;
    for (const host of _hostOrder()) {
        try {
            const r = await req(host + "/api/vod/" + endpoint, { method: "POST", headers: API_HEADERS, body: body, timeout: TIMEOUT });
            let obj;
            try { obj = JSON.parse((r && r.content) || ""); } catch (e) { obj = {}; }
            let code = parseInt(obj.code, 10);
            if (isNaN(code)) code = -1;
            if (code !== 0) {
                // 该 host 业务失败（维护/限流）→ 记下并试下一个 host
                lastBiz = { code: code, msg: obj.msg || "", data: {} };
                _mark_fail(host);
                continue;
            }
            _mark_ok(host);
            return { code: 0, msg: obj.msg || "", data: _decode(obj.data) };
        } catch (e) {
            _mark_fail(host);
            errors.push(String(e));
        }
    }
    if (lastBiz) return lastBiz;
    return { code: -1, msg: "接口请求失败: " + (errors.length ? errors[errors.length - 1] : "unknown"), data: {} };
}

// ==================== 数据加工 ====================
function _cards(items) {
    const out = [];
    if (!Array.isArray(items)) return out;
    for (const it of items) {
        if (!it || typeof it !== "object") continue;
        out.push({
            vod_id: String(it.vod_id != null ? it.vod_id : ""),
            vod_name: String(it.vod_name || ""),
            vod_pic: String(it.vod_pic || ""),
            vod_remarks: String(it.vod_remarks || "")
        });
    }
    return out;
}
function _filters(types) {
    const out = [];
    if (!Array.isArray(types)) return out;
    for (const t of types) {
        if (!t) continue;
        const tid = String(t.type_id != null ? t.type_id : "");
        if (tid === "0") continue;
        const flt = {};
        const ftl = t.filter_type_list || [];
        for (const f of ftl) {
            if (!f) continue;
            const name = f.name;
            const vals = f.list || [];
            const arr = [{ n: "全部", v: "" }];
            for (const v of vals) {
                if (String(v) === "全部") continue;
                arr.push({ n: String(v), v: String(v) });
            }
            if (name) flt[String(name)] = arr;
        }
        out.push({ type_id: tid, type_name: String(t.type_name || ""), filters: flt });
    }
    return out;
}

// ==================== 类目（缓存 + 兜底，永不抛异常） ====================
async function _get_classes() {
    const now = Date.now() / 1000;
    if (classesCache && (now - classesTs) < CLASS_CACHE_TTL) {
        return [classesCache, filtersTop];
    }
    try {
        const init = (await _api("init", {})).data || {};
        const types = init.type_list || [];
        if (types.length) {
            const embedded = _filters(types);
            classesCache = types.map(t => ({
                type_id: String(t.type_id != null ? t.type_id : ""),
                type_name: String(t.type_name || "")
            }));
            // class 内嵌形状（原 NewBox 兼容）+ 顶层形状（TVBox 标准）同时给
            for (const e of embedded) {
                for (const c of classesCache) {
                    if (c.type_id === e.type_id) { c.filters = e.filters; break; }
                }
            }
            filtersTop = {};
            for (const e of embedded) filtersTop[e.type_id] = e.filters;
            classesTs = now;
        }
    } catch (e) {}
    if (classesCache) return [classesCache, filtersTop];
    return [FALLBACK_CLASSES, {}]; // 最后兜底：内置类目
}

// ==================== 首页列表（缓存 + 兜底，永不抛异常） ====================
async function _home_list() {
    const now = Date.now() / 1000;
    if (listCache.length && (now - listTs) < LIST_CACHE_TTL) return listCache;
    try {
        const lst = (await _api("typeFilterVodList", { type_id: 0, page: 1 })).data || {};
        const cards = _cards(lst.recommend_list);
        if (cards.length) { listCache = cards; listTs = now; return cards; }
    } catch (e) {}
    return listCache; // 失败用旧缓存，再不行给空
}

// ==================== TVBox 接口 ====================
function init(ext) {
    HOSTS = CFG.hosts.slice();
    TIMEOUT = CFG.timeout;
    try {
        let cfg = {};
        if (ext && typeof ext === "object") cfg = ext;
        else if (ext) cfg = JSON.parse(String(ext));
        if (cfg && typeof cfg === "object") {
            const h = cfg.host || cfg.api || cfg.site;
            if (h) HOSTS.unshift(String(h).replace(/\/+$/, ""));
            if (cfg.timeout) {
                const t = parseInt(cfg.timeout, 10);
                if (!isNaN(t)) TIMEOUT = t;
            }
        }
    } catch (e) {}
}

async function home(filter) {
    try {
        const res = await _get_classes();
        const classes = res[0], filtersTop2 = res[1];
        const result = { class: classes.map(c => Object.assign({}, c)), list: [] };
        if (filter) result.filters = filtersTop2;
        try { result.list = await _home_list(); } catch (e) { result.list = []; }
        return JSON.stringify(result);
    } catch (e) {
        return JSON.stringify({ class: FALLBACK_CLASSES.map(c => Object.assign({}, c)), list: [] });
    }
}

async function homeVod() {
    try { return JSON.stringify({ list: await _home_list() }); }
    catch (e) { return JSON.stringify({ list: [] }); }
}

async function category(tid, pg, filter, extend) {
    try {
        let page = parseInt(pg, 10);
        if (isNaN(page) || page < 1) page = 1;
        const tidStr = String(tid);
        const payload = { type_id: /^\d+$/.test(tidStr) ? parseInt(tidStr, 10) : tid, page: page };
        if (extend && typeof extend === "object") {
            for (const k in extend) {
                const v = extend[k];
                const vs = String(v);
                if (v != null && vs && vs !== "全部" && vs !== "0") payload[String(k)] = vs;
            }
        }
        const d = (await _api("typeFilterVodList", payload)).data || {};
        const total = parseInt(d.total, 10) || 0;
        const size = parseInt(d.page_size, 10) || 36;
        const rec = d.recommend_list || [];
        let pagecount;
        if (total > 0) pagecount = Math.max(1, Math.ceil(total / size));
        else pagecount = (rec.length >= size) ? page + 1 : page; // total 恒为 0：满页则认为还有下一页
        return JSON.stringify({ list: _cards(rec), page: page, pagecount: pagecount, limit: size, total: total });
    } catch (e) {
        return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 36, total: 0 });
    }
}

async function search(key, quick, pg) {
    try {
        let page = parseInt(pg, 10);
        if (isNaN(page) || page < 1) page = 1;
        const d = (await _api("searchList", { keywords: String(key), page: page })).data || {};
        const sl = d.search_list || [];
        return JSON.stringify({ list: _cards(sl), page: page, pagecount: page, limit: 36, total: sl.length });
    } catch (e) {
        return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 36, total: 0 });
    }
}

async function detail(ids) {
    if (!ids) return JSON.stringify({ list: [] });
    const vids = Array.isArray(ids) ? ids : [ids];
    const result = [];
    for (const vid0 of vids) {
        const vid = String(vid0);
        const d = (await _api("vodDetail", { vod_id: /^\d+$/.test(vid) ? parseInt(vid, 10) : vid })).data || {};
        const v = d.vod || {};
        const sources = d.player_source_list || [];
        const groups = d.vod_play_url_list || [];
        const names = [], plays = [];
        const nameMap = { "高清": "咖咖4k" };
        for (let i = 0; i < sources.length; i++) {
            const src = sources[i] || {};
            const sid = String(src.id != null ? src.id : "");
            let name = String(src.player_name || src.player_code || ("线路" + (i + 1)));
            if (nameMap[name]) name = nameMap[name];
            if (names.indexOf(name) >= 0) name = name + sid;
            const eps = [];
            const group = (i < groups.length) ? (groups[i] || {}) : {};
            const urls = group.urls || [];
            for (const u of urls) {
                if (!u) continue;
                const idx0 = parseInt(u.episode_index, 10);
                const epIdx = isNaN(idx0) ? 0 : idx0;
                const ename = String(u.name || ("第" + (epIdx + 1) + "集"));
                const eid = vid + "|" + sid + "|" + (u.episode_index != null ? u.episode_index : 0);
                eps.push(ename + "$" + eid);
            }
            if (eps.length) { names.push(name); plays.push(eps.join("#")); }
        }
        const hi = names.indexOf("咖咖4k");
        if (hi >= 0) {
            names.unshift(names.splice(hi, 1)[0]);
            plays.unshift(plays.splice(hi, 1)[0]);
        }
        let content = String(v.vod_content || v.vod_blurb || "");
        if (content.indexOf(INTRO_PREFIX) !== 0) content = INTRO_PREFIX + content;
        result.push({
            vod_id: vid,
            vod_name: String(v.vod_name || ""),
            vod_pic: String(v.vod_pic || ""),
            vod_remarks: String(v.vod_remarks || ""),
            vod_content: content,
            vod_year: String(v.vod_year || ""),
            vod_area: String(v.vod_area || ""),
            vod_lang: String(v.vod_lang || ""),
            vod_actor: String(v.vod_actor || ""),
            vod_director: String(v.vod_director || ""),
            vod_class: String(v.vod_class || ""),
            vod_play_from: names.join("$$$"),
            vod_play_url: plays.join("$$$")
        });
    }
    return JSON.stringify({ list: result });
}

async function play(flag, id, vipFlags) {
    const uaHeader = { "User-Agent": CFG.ua };
    const empty = JSON.stringify({ parse: 0, url: "", header: uaHeader });
    let parts = String(id).split("|");
    if (parts.length < 3) {
        const pid = String(flag);
        if (pid.indexOf("|") >= 0) parts = pid.split("|");
        else return empty;
    }
    const vid = parts[0], sid = parts[1], idx = parts[2];
    const payload = {
        vod_id: /^\d+$/.test(vid) ? parseInt(vid, 10) : vid,
        player_source_id: /^\d+$/.test(sid) ? parseInt(sid, 10) : sid,
        url: "",
        episode_index: /^\d+$/.test(idx) ? parseInt(idx, 10) : 0
    };
    try {
        const d = (await _api("vodParse", payload)).data || {};
        const url = String(d.play_url || "");
        if (url.indexOf("http://") !== 0 && url.indexOf("https://") !== 0) return empty;
        return JSON.stringify({ parse: 0, url: url, header: uaHeader });
    } catch (e) {
        return empty;
    }
}

const __api = { init: init, home: home, homeVod: homeVod, category: category, detail: detail, search: search, play: play };
export function __jsEvalReturn() { return __api; }
export default __api;
