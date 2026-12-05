// ================== 可视影院 · TVBox Quick琉芸JS版 ==================
// 列表：HTML 解析 <li class="...item..."> 卡片，详情链接 /v_{token}.html
// 搜索：/search/{wd}-------------.html（GET）解析结果页，免验证码
// 播放：player_aaaa encrypt=2 → base64decode → decodeURIComponent → 明文 m3u8 直链
// =============================================================

const HOST = "https://www.ketv.cc";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const DESC_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

const CATEGORIES = [
    { type_id: "movie", type_name: "电影" },
    { type_id: "series", type_name: "连续剧" },
    { type_id: "variety", type_name: "综艺" },
    { type_id: "anime", type_name: "动漫" },
    { type_id: "documentary", type_name: "纪录片" },
    { type_id: "skit", type_name: "网络短剧" },
    { type_id: "sports", type_name: "体育" }
];

function withPrefix(s) {
    s = s || "";
    if (!s || s.indexOf(DESC_PREFIX) === 0) return s;
    return DESC_PREFIX + s;
}

function defHeaders() {
    return {
        "User-Agent": UA,
        "Referer": HOST + "/",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9"
    };
}

async function fetchText(url, headers, timeout) {
    try {
        const res = await req(url, { method: "GET", headers: headers || defHeaders(), timeout: timeout || 10000 });
        if (!res || res.code !== 200) return "";
        return String(res.content || "");
    } catch (e) {
        return "";
    }
}

function cleanText(s) {
    if (!s) return "";
    return String(s)
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

// 字段提取：兼容 <span class="text_muted hidden_xs">年份：</span> 和 <span>主演：</span>
function pickField(html, label) {
    const re = new RegExp(label + "：</span>([\\s\\S]*?)(?=<span|</li>)");
    const m = re.exec(html);
    return m ? cleanText(m[1]) : "";
}

// 通用列表解析：分类页(vodlist_item) / 搜索页(searchlist_item) 卡片
function parseVodList(html) {
    const list = [], seen = {};
    if (!html) return list;
    const re = /<li[^>]*class="[^"]*(?:vodlist_item|searchlist_item)[^"]*"[\s\S]*?<\/li>/g;
    let m;
    while ((m = re.exec(html))) {
        const block = m[0];
        const linkM = /href="\/v_([A-Za-z0-9]+)\.html"/.exec(block);
        if (!linkM) continue;
        const token = linkM[1];
        if (seen[token]) continue;
        seen[token] = 1;
        const titleM = /title="([^"]+)"/.exec(block);
        const picM = /data-original="([^"]+)"/.exec(block);
        const subM = /class="vodlist_sub[^"]*"[^>]*>([\s\S]*?)<\//.exec(block);
        list.push({
            vod_id: token,
            vod_name: titleM ? cleanText(titleM[1]) : "",
            vod_pic: picM ? picM[1] : "",
            vod_remarks: subM ? cleanText(subM[1]) : ""
        });
    }
    // 兜底：部分页面卡片容器无 item class，直接按 /v_ 链接 + title + data-original 提取
    if (list.length === 0) {
        const re2 = /<a[^>]*href="\/v_([A-Za-z0-9]+)\.html"[^>]*title="([^"]+)"[^>]*data-original="([^"]+)"/g;
        let m2;
        while ((m2 = re2.exec(html))) {
            const token = m2[1];
            if (seen[token]) continue;
            seen[token] = 1;
            list.push({ vod_id: token, vod_name: cleanText(m2[2]), vod_pic: m2[3], vod_remarks: "" });
        }
    }
    return list;
}

// base64 解码（兼容 URL-safe，QuickJS 无 Buffer 时用纯实现）
function b64decode(s) {
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    try {
        if (typeof atob === "function") return atob(s);
    } catch (e) { /* fallthrough */ }
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "", i = 0;
    while (i < s.length) {
        const e1 = chars.indexOf(s[i++]), e2 = chars.indexOf(s[i++]), e3 = chars.indexOf(s[i++]), e4 = chars.indexOf(s[i++]);
        if (e1 < 0 || e2 < 0) break;
        const c1 = (e1 << 2) | (e2 >> 4);
        out += String.fromCharCode(c1);
        if (e3 !== 64 && e3 >= 0) out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
        if (e4 !== 64 && e4 >= 0) out += String.fromCharCode(((e3 & 3) << 6) | e4);
    }
    return out;
}

async function init(ext) { /* 域名内置，无需初始化 */ }

async function home(filter) {
    const html = await fetchText(HOST + "/");
    return JSON.stringify({ class: CATEGORIES, filters: {}, list: parseVodList(html) });
}

async function homeVod() {
    const html = await fetchText(HOST + "/");
    return JSON.stringify({ list: parseVodList(html) });
}

async function category(tid, pg, filter, extend) {
    pg = parseInt(pg || 1, 10) || 1;
    tid = String(tid || "movie");
    const ext = extend || {};
    // 无筛选：基础 URL + ?page 翻页（站点实测可靠）
    let url = HOST + "/s/" + tid + "-----------.html?page=" + pg;
    // 带筛选时按站点原生规则拼接（area / class / year）
    const area = ext.area ? encodeURIComponent(String(ext.area)) : "";
    const cls = ext.class ? encodeURIComponent(String(ext.class)) : "";
    const year = ext.year ? String(ext.year) : "";
    if (area || cls || year) {
        const parts = [tid, area, cls, "", "", "", "", year].join("-");
        url = HOST + "/s/" + tid + "-" + area + "----------.html?page=" + pg;
        if (year) url = HOST + "/s/" + tid + "-----------" + year + ".html?page=" + pg;
    }
    const html = await fetchText(url);
    const list = parseVodList(html);
    // 从尾页链接取总页数：/s/{cateId}--------(\d+)---.html
    let pagecount = pg;
    const tail = new RegExp('/s/' + tid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '--------(\\d+)---\\.html').exec(html);
    if (tail) pagecount = parseInt(tail[1], 10) || pg;
    else if (list.length) pagecount = pg + 1;
    return JSON.stringify({ list: list, page: pg, pagecount: pagecount, total: 0 });
}

async function detail(id) {
    const token = String(Array.isArray(id) ? id[0] : id);
    const html = await fetchText(HOST + "/v_" + token + ".html");
    if (!html) return JSON.stringify({ list: [] });

    const nameM = /<h2 class="title">([\s\S]*?)<\/h2>/.exec(html);
    const picM = /<div class="content_thumb[\s\S]*?data-original="([^"]+)"/.exec(html);
    const year = pickField(html, "年份");
    const area = pickField(html, "地区");
    const actor = pickField(html, "主演");
    const director = pickField(html, "导演");
    const typeName = pickField(html, "类型");
    const remarks = pickField(html, "状态");

    let content = "";
    const descM = /<div class="content_desc[\s\S]*?<span>([\s\S]*?)<\/span>/.exec(html);
    if (descM) content = cleanText(descM[1]);

    // 线路：play_source_tab 内 <a ... alt="海外GQ">，取 alt（无 alt 取文本去掉图标）
    const froms = [];
    const tabM = /<div class="play_source_tab[\s\S]*?<\/div>/.exec(html);
    if (tabM) {
        const aRe = /<a[^>]*>([\s\S]*?)<\/a>/g;
        let am;
        while ((am = aRe.exec(tabM[0]))) {
            const altM = /alt="([^"]+)"/.exec(am[0]);
            const n = altM ? altM[1] : cleanText(am[1].replace(/<i[\s\S]*?<\/i>/g, "").replace(/&nbsp;/g, ""));
            if (n) froms.push(n);
        }
    }

    // 剧集：每个 play_list_box 对应一条线路，内部 <a href="/p/{token}-{line}-{ep}.html">第01集</a>
    const epsList = [];
    const boxRe = /<div class="play_list_box[\s\S]*?<\/div>\s*<\/div>/g;
    let bm;
    while ((bm = boxRe.exec(html))) {
        const eps = [];
        const aRe = /<a href="(\/p\/[^"]+\.html)"[^>]*>([\s\S]*?)<\/a>/g;
        let am;
        while ((am = aRe.exec(bm[0]))) {
            const epName = cleanText(am[2]);
            if (epName) eps.push(epName + "$" + am[1]);
        }
        if (eps.length) epsList.push(eps.join("#"));
    }

    const n = Math.max(froms.length, epsList.length);
    const playFrom = [], playUrl = [];
    for (let i = 0; i < n; i++) {
        if (!epsList[i]) continue;
        playFrom.push(froms[i] || ("线路" + (i + 1)));
        playUrl.push(epsList[i]);
    }

    const vod = {
        vod_id: token,
        vod_name: nameM ? cleanText(nameM[1]) : "",
        vod_pic: picM ? picM[1] : "",
        vod_remarks: remarks,
        type_name: typeName,
        vod_year: year,
        vod_area: area,
        vod_actor: actor,
        vod_director: director,
        vod_content: withPrefix(content),
        vod_play_from: playFrom.join("$$$"),
        vod_play_url: playUrl.join("$$$")
    };
    return JSON.stringify({ list: [vod] });
}

async function search(key, quick, pg) {
    pg = parseInt(pg || 1, 10) || 1;
    const url = HOST + "/search/" + encodeURIComponent(key) + "-------------.html?page=" + pg;
    const html = await fetchText(url);
    const list = parseVodList(html);
    // 搜索页总页数：取尾页 / 最大页码链接
    let pagecount = pg;
    const tail = /\/search\/[^"]*--------(\d+)---\.html/.exec(html);
    if (tail) pagecount = parseInt(tail[1], 10) || pg;
    else if (list.length) pagecount = pg + 1;
    return JSON.stringify({ list: list, page: pg, pagecount: pagecount, total: list.length });
}

function isVideoUrl(u) {
    return /^https?:\/\/.+\.(m3u8|mp4|flv|mkv)(\?|$)/i.test(u);
}

async function play(flag, id, flags) {
    let url = String(id || "");
    if (url.indexOf("http") !== 0) url = HOST + url;
    const html = await fetchText(url);

    let playUrl = "";
    const m = /var player_aaaa=(\{[\s\S]*?\})\s*<\/script>/.exec(html);
    if (m) {
        try {
            const obj = JSON.parse(m[1]);
            let u = String(obj.url || "");
            const enc = parseInt(obj.encrypt, 10) || 0;
            if (enc === 2 || enc === 1) {
                try { u = decodeURIComponent(b64decode(u)); } catch (e) { /* keep */ }
            }
            if (u.indexOf("http") === 0) playUrl = u;
        } catch (e) { /* fallthrough */ }
    }
    if (!playUrl) {
        const um = /"url":"((?:[^"\\]|\\.)*)"/.exec(html);
        if (um) {
            let raw = um[1].replace(/\\\//g, "/").replace(/\\"/g, '"');
            try { playUrl = decodeURIComponent(b64decode(raw)); } catch (e) { playUrl = raw; }
            if (playUrl.indexOf("http") !== 0) playUrl = "";
        }
    }

    if (isVideoUrl(playUrl)) {
        return JSON.stringify({ jx: 0, parse: 0, url: playUrl, header: { "User-Agent": UA } });
    }
    return JSON.stringify({ jx: 1, parse: 0, url: playUrl, header: { "User-Agent": UA } });
}

export default {
    init: init,
    home: home,
    homeVod: homeVod,
    category: category,
    search: search,
    detail: detail,
    play: play
};
