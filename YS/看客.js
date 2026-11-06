// 看客TV (原 kanke.py) - TVBox QuickJS 版
// 接口全量 FROMSKZZJM + AES-128-CBC 加密, 启动时换取 Bearer token
// 注意: TVBox req 的 timeout 单位是毫秒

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
        else {
            const cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            const v = cp - 0x10000;
            out += String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 1023));
        }
    }
    return out;
}
function hexenc(bytes) { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; }
function hexdec(hex) {
    hex = String(hex).replace(/[^0-9a-fA-F]/g, "");
    const out = [];
    for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return out;
}

// ==================== AES (纯 JS) ====================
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
function aesSub(s) { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; }
function aesInvSub(s) { for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]]; }
function aesShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c + r) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesInvShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c - r + 4) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        s[4 * c] = xtime(a[0]) ^ (xtime(a[1]) ^ a[1]) ^ a[2] ^ a[3];
        s[1 + 4 * c] = a[0] ^ xtime(a[1]) ^ (xtime(a[2]) ^ a[2]) ^ a[3];
        s[2 + 4 * c] = a[0] ^ a[1] ^ xtime(a[2]) ^ (xtime(a[3]) ^ a[3]);
        s[3 + 4 * c] = (xtime(a[0]) ^ a[0]) ^ a[1] ^ a[2] ^ xtime(a[3]);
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
function pkcs7pad(bytes) { const n = 16 - (bytes.length % 16), out = bytes.slice(); for (let i = 0; i < n; i++) out.push(n); return out; }
function pkcs7unpad(bytes) {
    if (!bytes.length) return bytes;
    const n = bytes[bytes.length - 1];
    if (n < 1 || n > 16 || n > bytes.length) return bytes;
    return bytes.slice(0, bytes.length - n);
}
function aesEncBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, 0);
    for (let r = 1; r < ek.Nr; r++) { aesSub(s); aesShift(s); aesMix(s); aesAddRK(s, ek.w, r); }
    aesSub(s); aesShift(s); aesAddRK(s, ek.w, ek.Nr);
    return s;
}
function aesDecBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, ek.Nr);
    for (let r = ek.Nr - 1; r >= 1; r--) { aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, r); aesInvMix(s); }
    aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, 0);
    return s;
}
function aesCbcEnc(key, iv, bytes) {
    const ek = aesKeyExp(key), data = pkcs7pad(bytes), out = [];
    let prev = iv.slice();
    for (let i = 0; i < data.length; i += 16) {
        const block = data.slice(i, i + 16);
        for (let j = 0; j < 16; j++) block[j] ^= prev[j];
        prev = aesEncBlock(ek, block);
        for (const x of prev) out.push(x);
    }
    return out;
}
function aesCbcDec(key, iv, bytes) {
    const ek = aesKeyExp(key), out = [];
    let prev = iv.slice();
    for (let i = 0; i + 16 <= bytes.length; i += 16) {
        const block = bytes.slice(i, i + 16);
        const dec = aesDecBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = block;
    }
    return pkcs7unpad(out);
}

// ==================== 配置 (全部内置) ====================
const HOST_DEFAULT = "https://kanke.kankelm.cn:2024";
const APP_KEY = "ygcnbcvybqqckwqy";
const APP_IV = "1583560747143708";
const CK_KEY = "ygcnbcrvaervztmw";
const CK_IV = "1212164105143708";
const SK_PREFIX = "FROMSKZZJM";
const UA = "Dart/2.10 (dart:io)";
const PLAY_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1";
const PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

let host = "";
let token = "";
let inited = false, initing = false;
let filtersCache = null;
let homeCache = null, homeTime = 0;

// ck 参数: 双重 base64 -> AES-128-CBC -> hex 字符串 -> base64
function ckEncrypt(str) {
    const b64b = b64enc(utf8enc(b64enc(utf8enc(String(str)))));
    const enc = aesCbcEnc(utf8enc(CK_KEY), utf8enc(CK_IV), utf8enc(b64b));
    return b64enc(utf8enc(hexenc(enc)));
}

function skDecrypt(data) {
    data = String(data || "");
    if (data.indexOf(SK_PREFIX) === 0) {
        try {
            const bytes = hexdec(data.substring(SK_PREFIX.length));
            return utf8dec(aesCbcDec(utf8enc(APP_KEY), utf8enc(APP_IV), bytes));
        } catch (e) { return ""; }
    }
    return data;
}

async function ensureInit() {
    if (inited) return true;
    if (initing) return false;
    initing = true;
    try {
        host = String(HOST_DEFAULT).replace(/\/+$/g, "");
        if (String(APP_KEY).length !== 16 || String(APP_IV).length !== 16) { initing = false; return false; }
        const payload = {
            sign: md5X(APP_KEY + APP_IV),
            ck: ckEncrypt(host + "##5483##" + Date.now() + "##ckzmbc")
        };
        const r1 = await req(host + "/get_config", {
            method: "POST",
            headers: { "User-Agent": UA, "Accept-Encoding": "identity", "Content-Type": "application/json; charset=utf-8" },
            data: JSON.stringify(payload),
            timeout: 15000
        });
        const txt = (r1 && r1.content) || "";
        const tk = skDecrypt(txt);
        if (tk && tk !== txt) token = tk;

        const headers = { "User-Agent": UA, "Accept-Encoding": "identity" };
        if (token) headers["authorization"] = "Bearer " + token;
        const r2 = await req(host + "/app/config", { headers: headers, timeout: 15000 });
        JSON.parse(skDecrypt((r2 && r2.content) || "{}"));
        inited = true;
        initing = false;
        return true;
    } catch (e) {
        initing = false;
        return false;
    }
}

async function apiGet(path) {
    if (!(await ensureInit())) return {};
    const headers = { "User-Agent": UA, "Accept-Encoding": "identity" };
    if (token) headers["authorization"] = "Bearer " + token;
    const r = await req(host + path, { headers: headers, timeout: 20000 });
    const s = skDecrypt((r && r.content) || "");
    return JSON.parse(s);
}

function mapItem(i) {
    return {
        vod_id: String(i.vod_id || ""),
        vod_name: i.vod_name || "",
        vod_pic: i.vod_pic || "",
        vod_remarks: i.vod_remarks || "",
        vod_year: i.vod_year || "",
        vod_area: i.vod_area || "",
        vod_content: i.vod_content || i.vod_blurb || ""
    };
}

function isVideo(url) {
    return /^https?:\/\//i.test(url) && /(\.m3u8|\.mp4|\.flv|\.avi|\.rmvb|\.mov|\.mkv|\.ts)(\?.*)?$/i.test(url) || /rtmp:\/\//i.test(url);
}

function filterKey(dataObj, apiKey, filterKeyName, filterName) {
    if (!dataObj || !dataObj[apiKey]) return null;
    const options = String(dataObj[apiKey]).split(",").map((x) => x.trim()).filter((x) => x);
    if (!options.length) return null;
    const value = [{ n: "全部", v: "" }];
    for (let i = 0; i < options.length; i++) value.push({ n: options[i], v: options[i] });
    return { key: filterKeyName, name: filterName, init: "", value: value };
}

async function buildFilters(classes) {
    if (filtersCache) return filtersCache;
    const map = {};
    const defs = [
        ["class", "extendtype", "类型"],
        ["area", "area", "地区"],
        ["lang", "lang", "语言"],
        ["year", "year", "年份"]
    ];
    for (let c = 0; c < classes.length; c++) {
        try {
            const j = await apiGet("/sk-api/type/alltypeextend?typeId=" + classes[c].type_id);
            if (!j || j.code !== 200 || !j.data) continue;
            const arr = [];
            for (let d = 0; d < defs.length; d++) {
                const f = filterKey(j.data, defs[d][0], defs[d][1], defs[d][2]);
                if (f) arr.push(f);
            }
            arr.push({
                key: "sort", name: "排序", init: "updateTime",
                value: [
                    { n: "最新", v: "updateTime" },
                    { n: "人气", v: "hot" },
                    { n: "评分", v: "score" }
                ]
            });
            map[classes[c].type_id] = arr;
        } catch (e) { }
    }
    if (Object.keys(map).length) filtersCache = map;
    return filtersCache || {};
}

async function init(ext) {
    // 参数已内置, ext 仅作兼容占位
    inited = false; initing = false;
    token = "";
    filtersCache = null;
    homeCache = null;
    homeTime = 0;
    await ensureInit();
}

async function home(filter) {
    const out = { class: [], filters: {} };
    try {
        const j = await apiGet("/sk-api/type/list");
        const data = (j && j.data) || [];
        const classes = [];
        for (let i = 0; i < data.length; i++) {
            if (data[i] && data[i].type_id !== undefined) {
                classes.push({ type_id: String(data[i].type_id), type_name: data[i].type_name || "" });
            }
        }
        out.class = classes;
        if (classes.length) out.filters = await buildFilters(classes);
    } catch (e) { }
    return JSON.stringify(out);
}

async function homeVod() {
    if (homeCache && Date.now() - homeTime < 180000) return JSON.stringify({ list: homeCache });
    let list = [];
    try {
        const j = await apiGet("/sk-api/vod/list?page=1&limit=12&type=randomlikeindex&area=&lang=&year=&mtype=");
        const data = (j && j.data) || [];
        for (let i = 0; i < data.length; i++) list.push(mapItem(data[i]));
        homeCache = list;
        homeTime = Date.now();
    } catch (e) { }
    return JSON.stringify({ list: list });
}

async function category(tid, pg, filter, extend) {
    const out = { list: [], page: Number(pg || 1) };
    try {
        extend = extend || {};
        const sort = extend.sort || "updateTime";
        const area = extend.area || "";
        const lang = extend.lang || "";
        const year = extend.year || "";
        const cls = extend.extendtype || extend["class"] || "";
        const u = "/sk-api/vod/list?typeId=" + tid + "&page=" + (pg || 1) + "&limit=18&type=" + encodeURIComponent(sort) +
            "&area=" + encodeURIComponent(area) + "&lang=" + encodeURIComponent(lang) +
            "&year=" + encodeURIComponent(year) + "&mtype=&extendtype=" + encodeURIComponent(cls);
        const j = await apiGet(u);
        const data = (j && j.data) || [];
        for (let i = 0; i < data.length; i++) out.list.push(mapItem(data[i]));
        // 服务端不返回总页数, 按满页推断下一页
        out.pagecount = data.length >= 18 ? Number(pg || 1) + 1 : Number(pg || 1);
    } catch (e) { }
    return JSON.stringify(out);
}

async function search(key, quick, pg) {
    const out = { list: [], page: Number(pg || 1) };
    try {
        const u = "/sk-api/search/pages?keyword=" + encodeURIComponent(key) + "&page=" + (pg || 1) + "&limit=10&typeId=-1";
        const j = await apiGet(u);
        const data = (j && j.data) || [];
        for (let i = 0; i < data.length; i++) out.list.push(mapItem(data[i]));
        out.pagecount = data.length >= 10 ? Number(pg || 1) + 1 : Number(pg || 1);
    } catch (e) { }
    return JSON.stringify(out);
}

async function detail(ids) {
    const out = { list: [] };
    try {
        const id = String(ids || "").split(",")[0];
        const j = await apiGet("/sk-api/vod/one?vodId=" + encodeURIComponent(id));
        const d = j && j.data;
        if (!d) return JSON.stringify(out);
        let content = String(d.vod_content || "");
        if (content.length < 3) content = String(d.vod_blurb || "");
        if (content.indexOf(PREFIX) !== 0) content = PREFIX + content;
        d.vod_content = content;
        out.list.push(d);
    } catch (e) { }
    return JSON.stringify(out);
}

async function play(flag, id, vipFlags) {
    const raw = String(id || "");
    let url = "", resolved = false;
    try {
        const j = await apiGet("/sk-api/vod/skjson?url=" + encodeURIComponent(raw) + "&skjsonindex=0");
        const u = j && j.data && j.data.url;
        if (u && /^https?:/i.test(String(u))) { url = String(u); resolved = true; }
    } catch (e) { }
    let jx = 0, parse = 0;
    if (!url) {
        url = raw;
        if (/(www\.iqiyi|v\.qq|v\.youku|www\.mgtv|www\.bilibili)\.com/.test(url)) jx = 1;
        if (jx === 1) parse = 1;
        else if (/^https?:/i.test(url) && !isVideo(url)) parse = 1;
        else if (!/^https?:/i.test(url)) parse = 0;
    }
    return JSON.stringify({ jx: jx, parse: parse, url: url, header: { "User-Agent": PLAY_UA } });
}

export default { init, home, homeVod, category, detail, play, search };
