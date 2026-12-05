// ================== 熊猫影视 · TVBox Quick琉芸JS版 ==================
// 列表/详情/播放：HTML 解析；搜索：免验证码的 suggest 接口
// 播放：player_aaaa 中 encrypt=0，url 为明文 m3u8 直链，直接返回
// =============================================================

const HOST = "https://www.xiongmaoysa.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const DESC_PREFIX = "\u3010\u7409\U0001f539\u82b8\u2764\u5e7f\u544a\u52ff\u4fe1\ud83d\udc49\u5267\u60c5\u3011\ud83d\udce2";

// 与原 csp_XBPQ ext 的「分类」一致：显示名$cateId
const CATEGORIES = [
    { type_id: "dianying", type_name: "电影" },
    { type_id: "lianxuju", type_name: "电视剧" },
    { type_id: "zongyi", type_name: "综艺" },
    { type_id: "dongman", type_name: "动漫" }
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

function ajaxHeaders() {
    return {
        "User-Agent": UA,
        "Referer": HOST + "/",
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json, text/javascript, */*; q=0.01",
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

async function fetchJson(url, timeout) {
    const txt = await fetchText(url, ajaxHeaders(), timeout);
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (e) { return null; }
}

// 去掉 HTML 标签，还原常见实体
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

// 解析「btcolor」标签字段：<span class="btcolor">标签：</span>值</li>
function pickField(html, label) {
    const re = new RegExp('<span class="btcolor">' + label + "：</span>([\\s\\S]*?)</li>");
    const m = re.exec(html);
    return m ? cleanText(m[1]) : "";
}

// 列表卡片解析：<article class="post-box ...">...</article>
function parseVodList(html) {
    const list = [];
    if (!html) return list;
    const re = /<article class="post-box[\s\S]*?<\/article>/g;
    let m;
    while ((m = re.exec(html))) {
        const block = m[0];
        const idM = /href="\/v\/(\d+)\.html"/.exec(block);
        if (!idM) continue;
        const nameM = /<h2><a[^>]*>([\s\S]*?)<\/a><\/h2>/.exec(block);
        const picM = /data-original="([^"]+)"/.exec(block) || /src="([^"]+)"/.exec(block);
        const remarkM = /<div class="version">([^<]*)<\/div>/.exec(block);
        const name = nameM ? cleanText(nameM[1]) : "";
        if (!name) continue;
        list.push({
            vod_id: idM[1],
            vod_name: name,
            vod_pic: picM ? picM[1] : "",
            vod_remarks: remarkM ? cleanText(remarkM[1]) : ""
        });
    }
    return list;
}

async function init(ext) {
    // 无需初始化；域名内置
}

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
    tid = String(tid || "dianying");
    const ext = extend || {};
    const area = ext.area ? encodeURIComponent(String(ext.area)) : "";
    const cls = ext.class ? encodeURIComponent(String(ext.class)) : "";
    const year = ext.year ? String(ext.year) : "";
    // 有筛选时走原 ext 模板；无筛选走简洁翻页（返回条数更多）
    let url;
    if (area || cls || year) {
        url = HOST + "/s/" + tid + "/area/" + area + "/class/" + cls + "/page/" + pg + "/year/" + year + ".html";
    } else {
        url = HOST + "/s/" + tid + "/page/" + pg + ".html";
    }
    const html = await fetchText(url);
    const list = parseVodList(html);
    let pagecount = pg;
    const tail = /尾页[^>]*href="[^"]*\/page\/(\d+)\.html"/.exec(html);
    if (tail) pagecount = parseInt(tail[1], 10) || pg;
    else if (list.length) pagecount = pg + 1;
    return JSON.stringify({ list: list, page: pg, pagecount: pagecount, total: 0 });
}

async function detail(id) {
    const vid = String(Array.isArray(id) ? id[0] : id);
    const html = await fetchText(HOST + "/v/" + vid + ".html");
    if (!html) return JSON.stringify({ list: [] });

    const nameM = /<h1 class="title">([\s\S]*?)<\/h1>/.exec(html);
    const picM = /<div class="poster">[\s\S]*?<img[^>]*src="([^"]+)"/.exec(html);
    const year = pickField(html, "上映日期") || (() => { const m = /<li class="postmeta">([^<]*)</.exec(html); return m ? (m[1].match(/\d{4}/) || [""])[0] : ""; })();
    const area = pickField(html, "地区");
    const actor = pickField(html, "演员");
    const director = pickField(html, "导演");
    const typeName = pickField(html, "类型");
    const remarks = pickField(html, "资源更新");

    let content = "";
    const descM = /<div class="movie_description">([\s\S]*?)<\/div>/.exec(html);
    if (descM) content = cleanText(descM[1]);

    // 线路：tab-menu 下的 <li> 名称
    const froms = [];
    const menuM = /<ul class="tab-menu"[\s\S]*?<\/ul>/.exec(html);
    if (menuM) {
        const liRe = /<li[^>]*>([\s\S]*?)<\/li>/g;
        let lm;
        while ((lm = liRe.exec(menuM[0]))) {
            const n = cleanText(lm[1]);
            if (n) froms.push(n);
        }
    }

    // 剧集：tab-content 下每个 <div class="movie_play"> 对应一条线路（顺序与 froms 一致）
    const epsList = [];
    const blockRe = /<div class="movie_play">([\s\S]*?)<\/div>/g;
    let bm;
    while ((bm = blockRe.exec(html))) {
        const eps = [];
        const aRe = /<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let am;
        while ((am = aRe.exec(bm[1]))) {
            const epName = cleanText(am[2]);
            const epUrl = am[1];
            if (epName && epUrl) eps.push(epName + "$" + epUrl);
        }
        epsList.push(eps.join("#"));
    }

    // 线路数与剧集块数对齐
    const n = Math.max(froms.length, epsList.length);
    const playFrom = [], playUrl = [];
    for (let i = 0; i < n; i++) {
        if (!epsList[i]) continue; // 跳过空线路
        playFrom.push(froms[i] || ("线路" + (i + 1)));
        playUrl.push(epsList[i]);
    }

    const vod = {
        vod_id: vid,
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
    const url = HOST + "/index.php/ajax/suggest?mid=1&wd=" + encodeURIComponent(key) + "&page=" + pg;
    const data = await fetchJson(url);
    const list = [];
    if (data && data.list) {
        for (let i = 0; i < data.list.length; i++) {
            const it = data.list[i];
            if (!it || it.id === undefined) continue;
            list.push({
                vod_id: String(it.id),
                vod_name: String(it.name || ""),
                vod_pic: String(it.pic || "")
            });
        }
    }
    const pc = data && data.pagecount ? parseInt(data.pagecount, 10) : (list.length ? 1 : 0);
    return JSON.stringify({ list: list, page: pg, pagecount: pc, total: (data && data.total) ? data.total : list.length });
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
            // encrypt=0 明文直链；encrypt=1 尝试标准 base64 兜底（失败则交壳）
            if (obj.encrypt == 1) {
                try {
                    if (typeof atob === "function") u = String(atob(u));
                } catch (e) { /* keep original */ }
            }
            if (u.indexOf("http") === 0) playUrl = u;
        } catch (e) { /* fallthrough */ }
    }
    if (!playUrl) {
        // 兜底：直接正则取 url 字段
        const um = /"url":"((?:[^"\\]|\\.)*)"/.exec(html);
        if (um) playUrl = um[1].replace(/\\\//g, "/").replace(/\\"/g, '"');
    }

    if (isVideoUrl(playUrl)) {
        return JSON.stringify({ jx: 0, parse: 0, url: playUrl, header: { "User-Agent": UA } });
    }
    // 非直链（解析失败/加密未解）交壳嗅探或解析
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
