// ================== 好好看 TVBox Quick琉芸JS版 ================== 

// 协议: 匿名设备注册 + HmacSHA1 请求签名 + AES-256-CBC 响应解密

// ==================== 固化配置 ====================
import { Crypto } from "assets://js/lib/cat.js";

const INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

// ---- 默认配置（可被站点 ext 覆盖）----
const DEF = {
    appid: "hkan",
    channelid: "c300000",
    versionName: "3.3.9",
    host: "https://vcache.shkjbd.com",
    package: "com.hkanC300000V250930.T120445",
    sort: "dujia1,dujia",
    lineCount: 2
};
const SIGN_KEY = "ksggsr4tp6difdo1c3im8fqd3g";
const AES_KEY = "ayt5wy5afwmwrpb19k9s3psx3dymyd0n";
const AES_IV = "b3t069ijy7pirw0j";
const PLAYER_UA = "com.salmon.film.app.start.App/3.3.9 (Linux; Android 12) AndroidXMedia3/1.6.1";
const DEVICE_STORE = "salmon_e13cca1c0e630208";
// 主 host 匿名接口被限流时，可用同账号体系的备用缓存节点取 token
const FALLBACK_HOSTS = [
    "https://vcache.qvfic.com",
    "https://vcache.zwtlzch.cn",
    "https://vcache.qyrftm.cn",
    "https://vcache.ywxvzi.cn",
    "https://vcache.kvod14.com"
];
const AD_WORDS = ["伦理", "倫理", "情色", "福利"];
// 类目白名单（与原源一致，过滤掉推荐/Netflix/福利等）
const TAB_WHITELIST = ["短剧", "电影", "剧集", "动漫", "综艺", "纪录", "综艺纪录"];

let CFG = {};
let HOST = "";
let TABS = [];          // appInit.vodTabs
let GROUPS = [];        // appInit.groups（图片域名组）
let QUERY = [];         // appInit.channelListQuery（筛选）
let DEVICE = null;      // {deviceid, deviceinfo, devicecreatedat, userid, x-token}
let inited = false;
let initPromise = null;

// ================= 工具 =================
function now() { return Date.now().toString(); }

function randHex(n) {
    const cs = "0123456789abcdef";
    let s = "";
    for (let i = 0; i < n; i++) s += cs[Math.floor(Math.random() * 16)];
    return s;
}

function uuid4() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (ch) {
        const r = Math.floor(Math.random() * 16);
        const v = ch === "x" ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function asArray(v) { return Array.isArray(v) ? v : []; }
function str(v) { return v === undefined || v === null ? "" : String(v); }
function int(v, dft) { const n = parseInt(v, 10); return isNaN(n) ? (dft || 0) : n; }
function pageOf(pg) { const n = int(pg, 1); return n > 0 ? n : 1; }

function cleanHtml(s) {
    return str(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function withPrefix(s) {
    s = cleanHtml(s);
    if (!s) return INTRO_PREFIX;
    if (s.indexOf(INTRO_PREFIX) === 0) return s;
    return INTRO_PREFIX + s;
}

function isAdText(s) {
    s = str(s);
    for (let i = 0; i < AD_WORDS.length; i++) if (s.indexOf(AD_WORDS[i]) >= 0) return true;
    return false;
}

function labelsText(labels) {
    const out = [];
    for (const item of asArray(labels)) {
        if (item && item.name) out.push(item.name);
    }
    return out.join(",");
}

function namesOf(list) {
    const out = [];
    for (const item of asArray(list)) {
        if (typeof item === "string") out.push(item);
        else if (item && (item.name || item.id)) out.push(item.name || item.id);
    }
    return out.join(",");
}

// ================= 加解密 / 签名 =================
function aesDecryptB64(b64) {
    try {
        const key = Crypto.enc.Utf8.parse(AES_KEY);
        const iv = Crypto.enc.Utf8.parse(AES_IV);
        const cipher = Crypto.enc.Base64.parse(str(b64));
        const dec = Crypto.AES.decrypt(
            { ciphertext: cipher },
            key,
            { iv: iv, mode: Crypto.mode.CBC, padding: Crypto.pad.Pkcs7 }
        );
        return dec.toString(Crypto.enc.Utf8);
    } catch (e) {
        return "";
    }
}

function signHmac(msg) {
    return Crypto.HmacSHA1(msg, SIGN_KEY).toString(Crypto.enc.Hex);
}

// 构造签名头。method 小写；path 为 /v2/...；params 仅 GET 参与签名（按 key 排序、不做 urlencode）
function buildHeaders(method, path, params, extra) {
    const ts = now();
    const dev = DEVICE || {};
    let sorted = "";
    if (method === "get" && params) {
        sorted = Object.keys(params).sort().map(k => k + "=" + str(params[k])).join("&");
    }
    let S = method + "|" + path + "|" + sorted + "|" + ts + "|appId=" + CFG.appid;
    if (dev.devicecreatedat) S += "&deviceCreatedAt=" + dev.devicecreatedat;
    S += "&deviceId=" + (dev.deviceid || "") + "&st=2";
    if (dev.userid) S += "&userId=" + dev.userid;
    S += "|";

    const hdr = {
        "User-Agent": CFG.package + "/" + CFG.versionName + " Dalvik/2.1.0 (Linux; U; Android 12; SM-S9080 Build/3480d86.0)",
        "apiver": "v2",
        "appid": CFG.appid,
        "os": "android",
        "appversion": CFG.versionName,
        "package": CFG.package,
        "deviceid": dev.deviceid || "",
        "devicecreatedat": dev.devicecreatedat || "",
        "deviceinfo": dev.deviceinfo || "",
        "channelid": CFG.channelid,
        "x-d-video": "1",
        "st": "2",
        "ts": ts,
        "sign": signHmac(S),
        "x-cdn": "1"
    };
    if (dev.userid) hdr["userid"] = str(dev.userid);
    if (dev["x-token"]) hdr["x-token"] = dev["x-token"];
    if (extra) {
        for (const k in extra) if (extra[k] !== undefined && extra[k] !== null) hdr[k] = extra[k];
    }
    return hdr;
}

function withQuery(url, params) {
    if (!params) return url;
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v === undefined || v === null) continue;
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(str(v)));
    }
    if (!parts.length) return url;
    return url + (url.indexOf("?") >= 0 ? "&" : "?") + parts.join("&");
}

// 统一请求：返回解密后的 JSON（失败返回 null）
async function api(path, method, params, bodyObj, opts) {
    method = method || "get";
    opts = opts || {};
    const base = opts.host || HOST;
    const url = withQuery(base + path, method === "get" ? params : null);
    const headers = buildHeaders(method, path, params, opts.headers);
    const reqOpt = {
        method: method.toUpperCase(),
        headers: headers,
        buffer: 2,   // 让宿主把二进制密文响应以 base64 返回，供 AES 解密
        timeout: opts.timeout || 15000
    };
    if (bodyObj !== undefined && bodyObj !== null) {
        if (opts.postType === "form") {
            reqOpt.body = withQuery("", bodyObj).replace(/^\?/, "");
            headers["Content-Type"] = "application/x-www-form-urlencoded";
        } else {
            reqOpt.body = JSON.stringify(bodyObj);
            headers["Content-Type"] = "application/json";
        }
    }
    let resp;
    try {
        resp = await req(url, reqOpt);
    } catch (e) {
        return null;
    }
    if (!resp || !resp.content) return null;
    let plain = aesDecryptB64(resp.content);
    if (!plain) {
        // 少数响应可能是明文 JSON
        const c = str(resp.content).trim();
        if (c.charAt(0) === "{") plain = c;
    }
    if (!plain) return null;
    try {
        return JSON.parse(plain);
    } catch (e) {
        return null;
    }
}

// ================= 设备 / 初始化 =================
function newDevice() {
    const deviceid = randHex(16);
    const info = {
        brand: "xiaomi",
        model: "xiaomi",
        type: "phone",
        resolutionX: "1600",
        resolutionY: "900",
        orientation: "1",
        osName: "android",
        osVersion: "15",
        osLevel: "32",
        abi: "arm64-v8a,armeabi-v7a,armeabi",
        androidId: deviceid,
        uuid: uuid4(),
        gaid: ""
    };
    let deviceinfo = "";
    try {
        deviceinfo = Crypto.enc.Base64.stringify(Crypto.enc.Utf8.parse(JSON.stringify(info)));
    } catch (e) { deviceinfo = ""; }
    return { deviceid: deviceid, deviceinfo: deviceinfo, devicecreatedat: "", userid: "", "x-token": "" };
}

function loadDevice(pkgKey) {
    try {
        if (typeof local !== "undefined" && local.get) {
            const raw = local.get(DEVICE_STORE, pkgKey);
            if (raw) {
                const obj = JSON.parse(raw);
                if (obj && obj.deviceid && obj.deviceinfo) return obj;
            }
        }
    } catch (e) {}
    return newDevice();
}

function saveDevice(pkgKey) {
    try {
        if (typeof local !== "undefined" && local.set) local.set(DEVICE_STORE, pkgKey, JSON.stringify(DEVICE));
    } catch (e) {}
}

let lastAnonTs = 0;
async function anonymousLogin(force) {
    if (!HOST) return false;
    if (!force && DEVICE && DEVICE.userid && DEVICE["x-token"]) return true;
    // 限频保护：距上次匿名尝试不足 8 秒则不重复请求
    const t = Date.now();
    if (!force && t - lastAnonTs < 8000) return !!(DEVICE && DEVICE["x-token"]);
    lastAnonTs = t;
    // 每次匿名都刷新 devicecreatedat（与原源一致），并清掉旧登录态
    DEVICE.devicecreatedat = now();
    delete DEVICE.userid;
    delete DEVICE["x-token"];
    // 依次尝试主 host 与备用节点；任一成功即拿到全账号体系通用的 token
    const hosts = [HOST].concat(FALLBACK_HOSTS);
    for (let i = 0; i < hosts.length; i++) {
        const json = await api("/user/anonymous", "post", { apiver: "v2" }, {}, { timeout: 12000, host: hosts[i] });
        const data = json && json.data;
        if (data && data.id && data.token) {
            DEVICE.userid = data.id;
            DEVICE["x-token"] = data.token;
            saveDevice(CFG.package + "_user");
            return true;
        }
        // 40429=操作过于频繁，继续换下一个节点；其它错误也尝试下一节点
    }
    return false;
}

function parseExt(ext) {
    let e = ext;
    if (typeof e === "string") {
        const s = e.trim();
        if (s.charAt(0) === "{") {
            try { e = JSON.parse(s); } catch (err) { e = {}; }
        } else e = {};
    }
    if (e && e.ext !== undefined && (e.host === undefined) && e.ext) {
        // 兼容传入整站配置 {ext:{...}}
        e = e.ext;
        if (typeof e === "string") { try { e = JSON.parse(e); } catch (err) { e = {}; } }
    }
    if (!e || typeof e !== "object") e = {};
    const cfg = {
        appid: e.appid || DEF.appid,
        channelid: e.channelid || DEF.channelid,
        versionName: e.versionName || e.version_name || DEF.versionName,
        host: e.host || DEF.host,
        package: e.package || DEF.package,
        sort: e.sort || DEF.sort,
        lineCount: int(e.lineCount !== undefined ? e.lineCount : e.line, DEF.lineCount)
    };
    if (cfg.lineCount <= 0) cfg.lineCount = DEF.lineCount;
    cfg.host = str(cfg.host).replace(/\/+$/, "");
    return cfg;
}

async function ensureInit() {
    if (inited) return true;
    if (initPromise) return initPromise;
    initPromise = (async function () {
        try {
            TABS = []; GROUPS = []; QUERY = [];
            DEVICE = loadDevice(CFG.package + "_user");
            await anonymousLogin();
            const params = { os: "android", appId: CFG.appid, userLevel: "2" };
            const json = await api("/v4/config/appInit.capi", "get", params);
            const data = json && (json.vodTabs ? json : json.data);
            if (data) {
                TABS = asArray(data.vodTabs);
                GROUPS = asArray(data.groups);
                QUERY = asArray(data.channelListQuery);
            }
            inited = !!HOST;
            return inited;
        } catch (e) {
            return false;
        } finally {
            initPromise = null;
        }
    })();
    return initPromise;
}

// ================= 图片 =================
function imageUrl(group, path) {
    path = str(path);
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;
    let domain = "";
    for (const g of GROUPS) {
        if (g && g.id === group) {
            const urls = asArray(g.url);
            if (urls.length && urls[0] && urls[0].domain) { domain = urls[0].domain; break; }
        }
    }
    if (!domain) {
        // 兜底：vod1 组首域名
        for (const g of GROUPS) {
            const urls = asArray(g && g.url);
            if (urls.length && urls[0] && urls[0].domain) { domain = urls[0].domain; break; }
        }
    }
    if (!domain) return "";
    return domain + (path.charAt(0) === "/" ? path : "/" + path);
}

// ================= 类目 / 筛选 =================
function buildClasses() {
    const cls = [{ type_id: "home", type_name: "首页" }];
    for (const tab of TABS) {
        const text = str(tab.text);
        const cid = str(tab.channelId);
        if (!text || cid === "undefined" || cid === "") continue;
        if (text === "福利" || int(tab.isAdult, 0) !== 0) continue;
        if (TAB_WHITELIST.indexOf(text) < 0) continue;
        cls.push({ type_id: cid, type_name: text });
    }
    return cls;
}

function filterName(query) {
    if (query === "sort") return "排序";
    if (query === "category") return "类型";
    if (query === "area") return "地区";
    if (query === "year") return "年份";
    if (query === "language") return "语言";
    return query;
}

function buildFilters() {
    const filters = {};
    for (const entry of QUERY) {
        const cid = str(entry && entry.channelId);
        if (!cid) continue;
        const list = [];
        for (const item of asArray(entry.items)) {
            const key = str(item.query);
            if (!key) continue;
            const values = [];
            let initVal = "";
            for (const d of asArray(item.data)) {
                let name = str(d.name);
                const id = str(d.id);
                if (id === "" && ["类型", "地区", "年份"].indexOf(name) >= 0) name = "全部";
                if (key === "sort" && name === "最热") initVal = id;
                values.push({ n: name, v: id });
            }
            if (values.length) list.push({ key: key, name: filterName(key), init: initVal, value: values });
        }
        if (list.length) filters[cid] = list;
    }
    return filters;
}

// ================= 视频条目 =================
function vodItem(item, withContent) {
    if (!item) return null;
    const url = str(item.url);
    const id = str(item.id);
    const cid = str(item.channelId);
    if (!url.startsWith("vod/detail")) return null;
    if (id === "" || id === "0" || cid === "0") return null;
    if (url.indexOf("browser") >= 0) return null;
    if (str(item.topRightLabel).indexOf("广告") >= 0) return null;
    if (str(item.bottomLabel).indexOf("广告") >= 0) return null;
    if (isAdText(item.channelName) || isAdText(item.topRightLabel) || isAdText(item.bottomLabel)) return null;
    const vod = {
        vod_id: id,
        vod_name: cleanHtml(item.title),
        vod_pic: imageUrl(item.imageGroup, item.imagePath),
        vod_remarks: str(item.bottomLabel)
    };
    if (withContent) {
        vod.vod_year = (item.year && (item.year.name || item.year.id)) || "";
        vod.vod_content = withPrefix(item.summary);
    }
    return vod;
}

// ================= 首页推荐 =================
async function homeVideos() {
    const params = { os: "android", appId: CFG.appid, userLevel: "2" };
    const json = await api("/v4/vod/home.capi", "get", params);
    const data = json && json.data;
    const out = [];
    const seen = {};
    if (!data) return out;
    if (isAdText(data.channelName) || isAdText(data.topRightLabel)) return out;
    for (const block of asArray(data.blocks)) {
        if (!block) continue;
        const cid = str(block.channelId || "");
        if (cid === "5") continue;
        // 只取 section 区块（与原源一致）
        const vodKey = str(block._vod);
        if (!vodKey.startsWith("section")) continue;
        let ad = false;
        for (const lab of asArray(block.labels)) {
            const vals = lab && typeof lab === "object" ? Object.values(lab) : [lab];
            for (const v of vals) if (isAdText(v)) { ad = true; break; }
            if (ad) break;
        }
        if (ad) continue;
        for (const item of asArray(block.data)) {
            const v = vodItem(item, false);
            if (v && !seen[v.vod_id]) { seen[v.vod_id] = 1; out.push(v); }
        }
    }
    return out;
}

// ================= 详情：播放源 =================
function episodesFromList(site) {
    const eps = [];
    for (const ep of asArray(site.list)) {
        const playUrls = asArray(ep.playUrls);
        if (playUrls.length && playUrls[0] && playUrls[0].url) {
            eps.push(str(ep.title) + "$" + str(playUrls[0].url));
        }
    }
    return eps.join("#");
}

async function fetchEpisodes(vodId, site) {
    const params = {
        vodId: vodId,
        siteId: str(site.siteId),
        episodeVodId: str(site.episodeVodId),
        os: "android",
        appId: CFG.appid,
        userLevel: "2"
    };
    const json = await api("/v2/vod/episodes.capi", "get", params);
    const arr = json && json.data;
    const eps = [];
    for (const ep of asArray(arr)) {
        const playUrls = asArray(ep.playUrls);
        if (playUrls.length && playUrls[0] && playUrls[0].url) {
            eps.push(str(ep.title) + "$" + str(playUrls[0].url));
        }
    }
    return eps.join("#");
}

function siteRank(siteId) {
    const order = str(CFG.sort).split(",").filter(s => s);
    const sid = str(siteId);
    for (let i = 0; i < order.length; i++) if (sid.indexOf(order[i]) >= 0) return i;
    return 9999;
}

async function buildPlay(vodId, detail) {
    let sources = asArray(detail.playSources).slice();
    sources.sort((a, b) => siteRank(a && a.siteId) - siteRank(b && b.siteId));
    const froms = [];
    const urls = [];
    let used = 0;
    for (const site of sources) {
        if (!site) continue;
        if (used >= CFG.lineCount) break;
        if (int(site.total, 0) < 1) continue;
        let eps = "";
        if (asArray(site.list).length) eps = episodesFromList(site);
        else eps = await fetchEpisodes(vodId, site);
        if (!eps) continue;
        froms.push(str(site.name || site.siteId) + " (" + str(site.siteId) + ")");
        urls.push(eps);
        used++;
    }
    return { from: froms.join("$$$"), url: urls.join("$$$") };
}

// ================= 导出方法 =================
async function init(ext) {
    CFG = parseExt(ext);
    HOST = CFG.host;
    TABS = []; GROUPS = []; QUERY = []; DEVICE = null;
    inited = false; initPromise = null;
    await ensureInit();
}

async function home(filter) {
    await ensureInit();
    const cls = buildClasses();
    const filters = buildFilters();
    let list = [];
    try { list = await homeVideos(); } catch (e) { list = []; }
    // 首页“首页”类目由 category(home) 提供推荐；home 也带出推荐视频
    return JSON.stringify({ class: cls, filters: filters, list: list });
}

async function homeVod() {
    await ensureInit();
    try { return JSON.stringify({ list: await homeVideos() }); }
    catch (e) { return JSON.stringify({ list: [] }); }
}

async function category(tid, pg, filter, extend) {
    await ensureInit();
    const page = pageOf(pg);
    const id = str(tid);
    if (id === "home" || id === "0") {
        let list = [];
        try { list = await homeVideos(); } catch (e) { list = []; }
        return JSON.stringify({ list: list, page: 1, pagecount: 1 });
    }
    let ext = extend;
    if (typeof ext === "string") { try { ext = JSON.parse(ext); } catch (e) { ext = {}; } }
    if (!ext || typeof ext !== "object") ext = {};
    const params = {
        channelId: id,
        sort: str(ext.sort || "3"),
        category: str(ext.category || ""),
        area: str(ext.area || ""),
        language: str(ext.language || ext.lang || ""),
        year: str(ext.year || ""),
        next: "page=" + page,
        os: "android",
        appId: CFG.appid,
        userLevel: "2"
    };
    let list = [];
    let hasNext = false;
    try {
        const json = await api("/vod/channel/list.capi", "get", params);
        const data = json && json.data;
        if (data) {
            for (const item of asArray(data.items)) {
                const v = vodItem(item, false);
                if (v) list.push(v);
            }
            hasNext = !!data.next;
        }
    } catch (e) { list = []; }
    return JSON.stringify({
        list: list,
        page: page,
        pagecount: hasNext ? page + 1 : page,
        limit: list.length || 20,
        total: hasNext ? (page + 1) * 20 : page * 20
    });
}

async function search(key, quick, pg) {
    await ensureInit();
    const word = str(key).trim();
    const page = pageOf(pg);
    if (!word) return JSON.stringify({ list: [], page: page });
    const params = {
        channelId: "0",
        k: word,
        next: "page=" + page,
        os: "android",
        appId: CFG.appid,
        userChannel: CFG.channelid,
        userLevel: "2"
    };
    let list = [];
    let hasNext = false;
    try {
        let json = await api("/vod/search/query", "get", params);
        // 搜索需要登录态；token 缺失/失效时重新匿名登录并重试一次
        const code = json && int(json.code, 0);
        if (!json || code === 401 || code === 40401 || code === 40001) {
            const ok = await anonymousLogin(true);
            if (ok) json = await api("/vod/search/query", "get", params);
        }
        const data = json && json.data;
        if (data) {
            const blocked = new Set(["5"]);
            for (const tab of asArray(data.tabs)) {
                if (tab && tab.channelId !== undefined && tab.text && isAdText(tab.text)) {
                    blocked.add(str(tab.channelId));
                }
            }
            for (const item of asArray(data.items)) {
                if (blocked.has(str(item.channelId))) continue;
                if (isAdText(item.topRightLabel)) continue;
                let ad = false;
                for (const lab of asArray(item.labels)) {
                    const vals = lab && typeof lab === "object" ? Object.values(lab) : [lab];
                    for (const v of vals) if (isAdText(v)) { ad = true; break; }
                    if (ad) break;
                }
                if (ad) continue;
                const v = vodItem(item, true);
                if (v) list.push(v);
            }
            hasNext = !!data.next;
        }
    } catch (e) { list = []; }
    return JSON.stringify({ list: list, page: page, pagecount: hasNext ? page + 1 : page });
}

async function detail(vodId) {
    await ensureInit();
    const id = str(vodId);
    let out = { list: [] };
    try {
        const params = { vodId: id, os: "android", appId: CFG.appid, userLevel: "2" };
        const json = await api("/v2/vod/detail.capi", "get", params);
        const u = json && json.data;
        if (!u) return JSON.stringify(out);
        if (isAdText(u.channelName) || isAdText(u.topRightLabel)) return JSON.stringify(out);
        if (str(u.channelId) === "5") return JSON.stringify(out);

        const play = await buildPlay(id, u);
        const vod = {
            vod_id: id,
            vod_name: cleanHtml(u.title),
            vod_pic: imageUrl(u.imageGroup, u.imagePath),
            vod_remarks: str(u.bottomLabel),
            vod_year: (u.year && (u.year.name || u.year.id)) || "",
            vod_area: namesOf(u.area),
            vod_actor: namesOf(u.actors),
            vod_director: namesOf(u.directors),
            vod_content: withPrefix(u.summary),
            type_name: labelsText(u.labels),
            vod_play_from: play.from,
            vod_play_url: play.url
        };
        out.list = [vod];
    } catch (e) { out.list = []; }
    return JSON.stringify(out);
}

async function play(flag, id, flags) {
    // 详情集中已是真实 m3u8/mp4 地址，直接交给播放器
    const url = str(id);
    const header = { "User-Agent": PLAYER_UA };
    return JSON.stringify({ parse: 0, jx: 0, url: url, header: header });
}

export default {
    init,
    home,
    homeVod,
    category,
    detail,
    search,
    play
};
