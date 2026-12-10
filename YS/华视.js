// ==================  华视界  - TVBox  (QuickJS 独立版) ================== 
// https://huashijie.tv 官方 api.php 接口（明文 JSON）零第三方依赖。
// 接口实测为明文响应，原 AES-CTR/CBC 为死代码，本版不携带。

const INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

// ==================== 固化配置 ====================
const CFG = {
    site: "https://huashijie.tv",
    api: "https://huashijie.tv/api.php",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    pageLimit: 20,
    orderby: "pubdate",
    timeout: 15000
};

const CATEGORY_TREE = [
    { type_id: "1", type_name: "电影", subcategories: { key: "sub", name: "栏目", value: [["动作片", "6"], ["喜剧片", "7"], ["爱情片", "8"], ["科幻片", "9"], ["恐怖片", "10"], ["战争片", "12"], ["犯罪片", "20"], ["动漫片", "21"]] }, groups: [] },
    { type_id: "2", type_name: "连续剧", subcategories: { key: "sub", name: "栏目", value: [["国产剧", "13"], ["港台剧", "14"], ["日韩剧", "15"], ["欧美剧", "16"], ["海外剧", "25"]] }, groups: [] },
    { type_id: "3", type_name: "综艺", subcategories: { key: "sub", name: "栏目", value: [["大陆综艺", "26"], ["日韩综艺", "27"], ["港台综艺", "28"], ["欧美综艺", "29"], ["海外综艺", "30"]] }, groups: [] },
    { type_id: "4", type_name: "动漫", subcategories: { key: "sub", name: "栏目", value: [["国产动漫", "31"], ["日本动漫", "32"], ["欧美动漫", "33"], ["海外动漫", "34"]] }, groups: [] },
    { type_id: "37", type_name: "短剧", subcategories: null, groups: [] },
    { type_id: "38", type_name: "纪录片", subcategories: null, groups: [] }
];
const LEGACY_TID = {};

const BASE_HEADERS = {
    "User-Agent": CFG.ua,
    "Referer": CFG.site + "/",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Accept": "application/json, text/html;q=0.8,*/*;q=0.5"
};

// ==================== 工具函数 ====================
function _qs(params) {
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v === undefined || v === null || v === "") continue;
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
    }
    return parts.join("&");
}
function _abs(url) {
    url = String(url || "").trim();
    if (!url) return "";
    if (url.indexOf("//") === 0) return "https:" + url;
    if (url.indexOf("http://") === 0 || url.indexOf("https://") === 0) return url;
    if (url.indexOf("/") === 0) return CFG.site + url;
    return url;
}
function _clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
}
function _playToken(vid, sid, nid) {
    return "hsj-v1:" + vid + ":" + sid + ":" + nid;
}
function _parseToken(token) {
    const s = String(token || "");
    const m = s.match(/hsj-v1:(\d+):(\d+):(\d+)/);
    if (m) return [m[1], m[2], m[3]];
    const nums = s.match(/\d+/g) || [];
    if (nums.length >= 3) return [nums[nums.length - 3], nums[nums.length - 2], nums[nums.length - 1]];
    if (nums.length === 1) return [nums[0], "1", "1"];
    return ["", "", ""];
}
function _pagecount(total) {
    let t = parseInt(total, 10);
    if (isNaN(t) || t <= 0) return 1;
    return Math.max(1, Math.ceil(t / CFG.pageLimit));
}
function _listItem(row) {
    row = row || {};
    const vid = String(row.vod_id != null ? row.vod_id : (row.id != null ? row.id : "")).trim();
    const name = _clean(row.vod_name || row.name || "");
    if (!vid || !name) return null;
    return {
        vod_id: vid,
        vod_name: name,
        vod_pic: _abs(row.vod_pic || row.pic || ""),
        vod_remarks: _clean(row.vod_remarks || row.remarks || "")
    };
}
function _rowsOf(info) {
    if (info && typeof info === "object" && Array.isArray(info.rows)) return [info.rows, info.total];
    if (Array.isArray(info)) return [info, 0];
    return [[], 0];
}

// ==================== 网络请求 ====================
async function _get(url) {
    let lastErr = null;
    for (let i = 0; i < 2; i++) {
        try {
            const r = await req(url, { headers: BASE_HEADERS, timeout: CFG.timeout });
            if (!r) { lastErr = "empty resp"; continue; }
            if (r.code !== undefined && r.code !== 200) { lastErr = "HTTP " + r.code; continue; }
            if (!r.content) { lastErr = "empty body"; continue; }
            return r.content;
        } catch (e) { lastErr = String(e); }
    }
    throw new Error("fetch failed: " + lastErr);
}
async function _apiJson(path, params) {
    let url = CFG.api + path;
    const q = _qs(params);
    if (q) url = url + "?" + q;
    const text = await _get(url);
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error("bad json"); }
    if (!data || typeof data !== "object" || String(data.code) !== "1") {
        throw new Error("api code != 1");
    }
    return data.info || {};
}

// ==================== 首页列表（共享） ====================
async function _homeList() {
    try {
        const info = await _apiJson("/vod/get_list", { limit: CFG.pageLimit, offset: 0, orderby: CFG.orderby });
        const rows = _rowsOf(info)[0];
        const items = [];
        for (const r of rows) {
            const it = _listItem(r);
            if (it) items.push(it);
        }
        return items;
    } catch (e) {
        return [];
    }
}

// ==================== 详情与播放地址解析 ====================
async function _fetchDetail(vid) {
    return _apiJson("/vod/get_detail", { vod_id: vid });
}
function _playUrlOf(info, vid, sid, nid) {
    const playList = (info && info.vod_play_list) || [];
    if (!Array.isArray(playList)) return "";
    let nidI = parseInt(nid, 10);
    if (isNaN(nidI)) nidI = 1;
    let sidI = parseInt(sid, 10);
    if (isNaN(sidI)) sidI = 1;
    for (const line of playList) {
        if (!line || typeof line !== "object") continue;
        const lsid = parseInt(line.sid, 10);
        if (isNaN(lsid) || lsid !== sidI) continue;
        const urls = Array.isArray(line.urls) ? line.urls : [];
        if (nidI >= 1 && nidI <= urls.length) {
            const u = urls[nidI - 1];
            if (u && typeof u === "object") return String(u.url || "").trim();
        }
    }
    for (const line of playList) {
        if (!line || typeof line !== "object") continue;
        const urls = Array.isArray(line.urls) ? line.urls : [];
        if (nidI >= 1 && nidI <= urls.length) {
            const u = urls[nidI - 1];
            if (u && typeof u === "object") return String(u.url || "").trim();
        }
    }
    return "";
}

// ==================== TVBox 接口 ====================
function init(ext) {
    // 配置已固化，无需 ext
}

async function home(filter) {
    const classList = CATEGORY_TREE.map(c => ({ type_id: c.type_id, type_name: c.type_name }));
    const filters = {};
    for (const c of CATEGORY_TREE) {
        const groups = [];
        const sourceGroups = [];
        if (c.subcategories) sourceGroups.push(c.subcategories);
        if (Array.isArray(c.groups)) sourceGroups.push.apply(sourceGroups, c.groups);
        for (const g of sourceGroups) {
            const vals = g.value || [];
            const opts = [];
            for (const nv of vals) opts.push({ n: nv[0], v: nv[1] });
            if (!opts.length) continue;
            const values = [{ n: "全部", v: "" }].concat(opts);
            groups.push({ key: g.key, name: g.name, value: values });
        }
        filters[c.type_id] = groups;
    }
    let list = [];
    try { list = await _homeList(); } catch (e) { list = []; }
    return JSON.stringify({ class: classList, filters: filters, list: list });
}

async function homeVod() {
    try { return JSON.stringify({ list: await _homeList() }); }
    catch (e) { return JSON.stringify({ list: [] }); }
}

async function category(tid, pg, filter, extend) {
    let page = parseInt(pg, 10);
    if (isNaN(page) || page < 1) page = 1;
    const raw = String(tid || "").trim();
    const base = LEGACY_TID[raw] != null ? LEGACY_TID[raw] : raw;
    if (typeof extend === "string" && extend) {
        try { extend = JSON.parse(extend); } catch (e) { extend = {}; }
    }
    if (!extend || typeof extend !== "object") extend = {};
    let chosen = base;
    let childIds = {};
    for (const c of CATEGORY_TREE) {
        if (c.type_id === base) {
            if (c.subcategories) {
                for (const nv of (c.subcategories.value || [])) childIds[nv[1]] = true;
            }
            break;
        }
    }
    const sub = String(extend.sub || "").trim();
    if (childIds[sub]) chosen = sub;
    const known = {};
    for (const c of CATEGORY_TREE) known[c.type_id] = true;
    for (const k in childIds) known[k] = true;
    if (!known[chosen]) chosen = "1";
    const offset = (page - 1) * CFG.pageLimit;
    let items = [], total = 0;
    try {
        const info = await _apiJson("/vod/get_list", { type_id: chosen, limit: CFG.pageLimit, offset: offset, orderby: CFG.orderby });
        const rows = _rowsOf(info)[0];
        total = _rowsOf(info)[1];
        for (const r of rows) {
            const it = _listItem(r);
            if (it) items.push(it);
        }
    } catch (e) {
        items = []; total = 0;
    }
    return JSON.stringify({
        page: page,
        pagecount: _pagecount(total),
        limit: CFG.pageLimit,
        total: parseInt(total, 10) || 0,
        list: items
    });
}

async function search(key, quick, pg) {
    let page = parseInt(pg, 10);
    if (isNaN(page) || page < 1) page = 1;
    const word = String(key || "").trim();
    if (!word) return JSON.stringify({ page: page, pagecount: 1, limit: CFG.pageLimit, total: 0, list: [] });
    let items = [], total = 0;
    try {
        const info = await _apiJson("/search/index", { module: "all", limit: CFG.pageLimit, page: page, wd: word });
        let vod = (info && typeof info === "object") ? info.vod : null;
        if (!vod || typeof vod !== "object") vod = {};
        const rows = vod.list || [];
        total = vod.total;
        for (const r of rows) {
            const it = _listItem(r);
            if (it) items.push(it);
        }
    } catch (e) {
        items = []; total = 0;
    }
    return JSON.stringify({
        page: page,
        pagecount: _pagecount(total),
        limit: CFG.pageLimit,
        total: parseInt(total, 10) || 0,
        list: items
    });
}

async function detail(ids) {
    const raw = String(Array.isArray(ids) ? ids[0] : ids);
    let vid = _parseToken(raw)[0];
    if (!vid) {
        const m = raw.match(/\d+/);
        vid = m ? m[0] : "";
    }
    const result = {
        vod_id: vid, vod_name: "", vod_pic: "", vod_year: "", vod_area: "",
        vod_director: "", vod_actor: "", vod_content: "", vod_remarks: "",
        vod_play_from: "", vod_play_url: ""
    };
    let info = {};
    try { info = await _fetchDetail(vid); } catch (e) { info = {}; }
    result.vod_name = _clean(info.vod_name || info.name || "");
    result.vod_pic = _abs(info.vod_pic || info.pic || "");
    result.vod_year = _clean(info.vod_year || info.year || "");
    result.vod_area = _clean(info.vod_area || info.area || "");
    result.vod_director = _clean(info.vod_director || info.director || "");
    result.vod_actor = _clean(info.vod_actor || info.actor || "");
    result.vod_remarks = _clean(info.vod_remarks || info.remarks || "");
    let content = _clean(info.vod_blurb || info.blurb || info.vod_content || "").slice(0, 600);
    if (content.indexOf(INTRO_PREFIX) !== 0) content = INTRO_PREFIX + content;
    result.vod_content = content;
    const playList = Array.isArray(info.vod_play_list) ? info.vod_play_list : [];
    const froms = [], urls = [];
    for (let idx = 0; idx < playList.length; idx++) {
        const line = playList[idx];
        if (!line || typeof line !== "object") continue;
        const sid = String(line.sid != null ? line.sid : (idx + 1));
        const pi = (line.player_info && typeof line.player_info === "object") ? line.player_info : {};
        const lineName = _clean(pi.show || pi.from || line.from || "") || ("线路" + (idx + 1));
        const eps = [];
        const lineUrls = Array.isArray(line.urls) ? line.urls : [];
        for (let uidx = 0; uidx < lineUrls.length; uidx++) {
            const u = lineUrls[uidx];
            if (!u || typeof u !== "object") continue;
            const epName = _clean(u.name || "") || ("第" + (uidx + 1) + "集");
            eps.push(epName + "$" + _playToken(vid, sid, uidx + 1));
        }
        if (eps.length) { froms.push(lineName); urls.push(eps.join("#")); }
    }
    result.vod_play_from = froms.join("$$$");
    result.vod_play_url = urls.join("$$$");
    return JSON.stringify({ list: [result] });
}

async function play(flag, id, vipFlags) {
    const mediaHeader = { "User-Agent": CFG.ua, "Referer": CFG.site + "/" };
    const parsed = _parseToken(id);
    const vid = parsed[0], sid = parsed[1], nid = parsed[2];
    if (!vid) return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": CFG.ua } });

    // 1) 优先从详情接口取直链
    let direct = "";
    try {
        const info = await _fetchDetail(vid);
        direct = _playUrlOf(info, vid, sid, nid);
    } catch (e) { direct = ""; }
    direct = String(direct || "").trim();
    if (direct.indexOf("http://") === 0 || direct.indexOf("https://") === 0) {
        return JSON.stringify({ parse: 0, jx: 0, playUrl: "", url: direct, header: mediaHeader });
    }

    // 2) 兜底：抓取播放页 HTML，正则提取 contentUrl
    try {
        const html = await _get(CFG.site + "/index.php/vod/play/id/" + vid + "/sid/" + (sid || "1") + "/nid/" + (nid || "1") + ".html");
        const m = html.match(/"contentUrl"\s*:\s*"([^"]+)"/);
        if (m) {
            const u = m[1].replace(/\\\//g, "/");
            const low = u.toLowerCase();
            if ((u.indexOf("http://") === 0 || u.indexOf("https://") === 0) && (low.indexOf(".m3u8") >= 0 || low.indexOf(".mp4") >= 0)) {
                return JSON.stringify({ parse: 0, jx: 0, playUrl: "", url: u, header: mediaHeader });
            }
        }
    } catch (e) {}

    // 3) 最后兜底：交给播放器解析播放页
    return JSON.stringify({
        parse: 1, jx: 0, playUrl: "",
        url: CFG.site + "/index.php/vod/play/id/" + (vid || "") + "/sid/" + (sid || "1") + "/nid/" + (nid || "1") + ".html",
        header: { "User-Agent": CFG.ua }
    });
}

const __api = { init: init, home: home, homeVod: homeVod, category: category, detail: detail, search: search, play: play };
export function __jsEvalReturn() { return __api; }
export default __api;
