// ================== 枫叶4K影院 · TVBox QuickJS ==================
// 站：https://www.cd-zj.com（原 XYQ/枫叶.php XBPQ 规则转换）
// 注意：该站 /type、/cupfox-search 均被图形验证码墙拦截（QuickJS 无法过），
//       可用分类为 3 个 VIP 精选 label 页；搜索采用片库扫描兜底（12s 预算 + 内存缓存）
// 播放：自营t/y/r 为 m3u8 直链 parse:0（排最前）；蓝光2k/至臻4k 为令牌源回退嗅探
// ==============================================================

const SITE = "https://www.cd-zj.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const DESC_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";
function withPrefix(s) {
    s = s || "";
    if (!s || s.indexOf(DESC_PREFIX) === 0) return s;
    return DESC_PREFIX + s;
}

const classList = [
    { type_id: "qq", type_name: "腾讯VIP精选" },
    { type_id: "bli", type_name: "B站VIP精选" },
    { type_id: "youku", type_name: "优酷VIP精选" }
];
// 直链线路优先（自营为 m3u8 直链），令牌线路垫底
const LINE_PRIORITY = ["自营"];
const SEARCH_BUDGET_MS = 12000;
let searchIndex = null;
let searchIndexTime = 0;

function headers() {
    return { "User-Agent": UA, "Referer": SITE + "/", "Accept-Encoding": "identity" };
}

async function fetchText(url, timeout) {
    for (let k = 0; k < 3; k++) {
        try {
            const res = await req(url, { method: "GET", headers: headers(), timeout: timeout || 15000 });
            if (res && res.code === 200 && res.content && String(res.content).indexOf("type=verify") < 0) {
                return String(res.content);
            }
        } catch (e) {}
    }
    return "";
}

function esc(s) {
    return String(s || "").replace(/#/g, "%23").replace(/\$/g, "%24");
}

function stripTags(s) {
    return String(s || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function parseCards(html) {
    const list = [];
    const seen = {};
    const re = /<a class="public-list-exp" href="\/detail\/(\d+)\.html" title="([^"]+)"[\s\S]*?(?:data-src|src)="([^"]+)"[\s\S]*?<\/a>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        if (seen[m[1]]) continue;
        seen[m[1]] = true;
        const block = m[0];
        const rm = block.match(/public-list-prb[^>]*>\s*<i[^>]*>([^<]*)<\/i>/) || block.match(/<span class="public-list-prb[^"]*">([^<]*)/);
        list.push({
            vod_id: m[1],
            vod_name: m[2],
            vod_pic: String(m[3]).replace(/&amp;/g, "&"),
            vod_remarks: rm ? stripTags(rm[1]) : ""
        });
    }
    return list;
}

function labelUrl(slug, pg) {
    return SITE + "/label/" + slug + "/page/" + pg + ".html";
}

async function init(ext) {
    console.log("[枫叶4K] init");
}

async function home(filter) {
    const html = await fetchText(labelUrl("qq", 1));
    return JSON.stringify({ class: classList, filters: {}, list: parseCards(html).slice(0, 24) });
}

async function homeVod() {
    const html = await fetchText(labelUrl("qq", 1));
    return JSON.stringify({ list: parseCards(html).slice(0, 24) });
}

async function category(tid, pg, filter, extend) {
    pg = parseInt(pg || 1, 10) || 1;
    const html = await fetchText(labelUrl(tid, pg));
    const list = parseCards(html);
    let pagecount = pg;
    const pn = html.match(new RegExp("/label/" + tid + "/page/(\\d+)\\.html", "g")) || [];
    pn.forEach(h => {
        const n = parseInt((h.match(/page\/(\d+)\.html/) || [])[1] || 0, 10);
        if (n > pagecount) pagecount = n;
    });
    if (list.length >= 24 && pagecount === pg) pagecount = pg + 1;
    return JSON.stringify({ list: list, page: pg, pagecount: pagecount, limit: 24, total: 0 });
}

// 搜索：验证码墙不可过，改为扫描 3 个 label 片库（带时间预算 + 30 分钟缓存）
async function buildSearchIndex() {
    const now = Date.now();
    if (searchIndex && now - searchIndexTime < 1800000) return searchIndex;
    const idx = [];
    const seen = {};
    const deadline = now + SEARCH_BUDGET_MS;
    for (let s = 0; s < classList.length; s++) {
        const slug = classList[s].type_id;
        for (let pg = 1; pg <= 20; pg++) {
            if (Date.now() > deadline) break;
            const html = await fetchText(labelUrl(slug, pg), 8000);
            const cards = parseCards(html);
            if (!cards.length) break;
            for (let i = 0; i < cards.length; i++) {
                if (!seen[cards[i].vod_id]) { seen[cards[i].vod_id] = true; idx.push(cards[i]); }
            }
        }
    }
    searchIndex = idx;
    searchIndexTime = Date.now();
    return idx;
}

async function search(key, quick, pg) {
    const idx = await buildSearchIndex();
    const kw = String(key || "").toLowerCase();
    const list = idx.filter(v => v.vod_name.toLowerCase().indexOf(kw) >= 0);
    return JSON.stringify({ list: list, page: 1, pagecount: 1, limit: list.length || 10, total: list.length });
}

function lineRank(name) {
    for (let i = 0; i < LINE_PRIORITY.length; i++) if (name.indexOf(LINE_PRIORITY[i]) === 0) return i;
    return 10;
}

async function detail(id) {
    const vid = String(Array.isArray(id) ? id[0] : id);
    const html = await fetchText(SITE + "/detail/" + vid + ".html", 15000);
    if (!html) return JSON.stringify({ list: [] });

    const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
    const nameM = title.match(/《([^》]+)》/);
    const pic = (html.match(/og:image" content="([^"]+)"/) || [])[1] || "";
    const infos = {};
    const infoRe = /<div class="slide-info hide"><strong class="r6">([^<]+)<\/strong>([\s\S]*?)<\/div>/g;
    let im;
    while ((im = infoRe.exec(html)) !== null) infos[im[1].replace(/[：:\s]/g, "")] = stripTags(im[2]);
    const descM = html.match(/og:description" content="([^"]+)"/) || html.match(/简介[：:]([\s\S]{0,600}?)</);

    const lineNames = [];
    const lnRe = /<i class="fa ds-dianying"><\/i>([^<]{1,20})/g;
    let lm;
    while ((lm = lnRe.exec(html)) !== null) lineNames.push(lm[1].replace(/&nbsp;/g, "").trim());

    const lines = [];
    const ulRe = /anthology-list-play size[^>]*>([\s\S]*?)<\/ul>/g;
    let um, li = 0;
    while ((um = ulRe.exec(html)) !== null) {
        const eps = [];
        const epRe = /href="(\/play\/[^"]+)"[^>]*>([^<]*)</g;
        let em;
        while ((em = epRe.exec(um[1])) !== null) {
            eps.push({ name: stripTags(em[2]) || ("第" + (eps.length + 1) + "集"), url: em[1] });
        }
        if (eps.length) {
            lines.push({ name: lineNames[li] || ("线路" + (li + 1)), eps: eps });
            li++;
        }
    }
    lines.sort((a, b) => lineRank(a.name) - lineRank(b.name));

    return JSON.stringify({
        list: [{
            vod_id: vid,
            vod_name: nameM ? nameM[1] : title,
            vod_pic: pic,
            vod_remarks: infos["连载"] || "",
            vod_year: "",
            vod_area: "",
            vod_actor: infos["主演"] || "",
            vod_director: infos["导演"] || "",
            vod_content: withPrefix(stripTags(descM ? descM[1] : "")),
            vod_play_from: lines.map(l => l.name).join("$$$"),
            vod_play_url: lines.map(l => l.eps.map(e => esc(e.name) + "$" + esc(e.url)).join("#")).join("$$$")
        }]
    });
}

async function play(flag, id, flags) {
    let pageUrl = String(id || "");
    if (pageUrl.indexOf("http") !== 0) pageUrl = SITE + pageUrl;
    const head = { "User-Agent": UA, "Referer": SITE + "/" };
    const html = await fetchText(pageUrl, 12000);
    const m = html.match(/var player_aaaa=(\{[\s\S]*\})<\/script>/);
    if (m) {
        try {
            const j = JSON.parse(m[1]);
            let u = String(j.url || "");
            if (j.encrypt == 1) u = unescape(u);
            else if (j.encrypt == 2) u = unescape(b64decode(u));
            if (/^https?:\/\/.*\.(m3u8|mp4|flv|mkv)/i.test(u)) {
                return JSON.stringify({ parse: 0, url: u, header: head });
            }
        } catch (e) {}
    }
    return JSON.stringify({ parse: 1, url: pageUrl, header: head });
}

// 手写 base64 解码（player encrypt:2 用）
function b64decode(str) {
    const C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "", i = 0;
    str = String(str).replace(/[^A-Za-z0-9+/=]/g, "");
    while (i < str.length) {
        const e1 = C.indexOf(str[i++]), e2 = C.indexOf(str[i++]);
        const c3 = str[i++], c4 = str[i++];
        const e3 = c3 === "=" ? 64 : C.indexOf(c3), e4 = c4 === "=" ? 64 : C.indexOf(c4);
        const n = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
        out += String.fromCharCode((n >> 16) & 255);
        if (e3 !== 64) out += String.fromCharCode((n >> 8) & 255);
        if (e4 !== 64) out += String.fromCharCode(n & 255);
    }
    return out;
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
