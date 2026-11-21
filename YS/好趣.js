// ================== 好趣网 · TVBox QuickJS ==================
// 源：tv.haoqu99.com（电视直播）& m.haoqu99.com（播放页）
// 编码：GBK；播放链路：详情页 playlist option → tv.php?id → signal → 多层嗅探 → m3u8
// ==========================================================

const PC_HOST = "http://tv.haoqu99.com";
const MOBILE_HOST = "http://m.haoqu99.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const MOBILE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1";
const TIMEOUT = 15000;

const PLAY_HEADER = {
    "User-Agent": MOBILE_UA,
    "Accept": "*/*",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Referer": MOBILE_HOST + "/"
};

// 固定分类（对应原 rule 的 class_name / class_url）
const CLASSES = [
    { type_id: "1", type_name: "央视" },
    { type_id: "2", type_name: "卫视" },
    { type_id: "4", type_name: "港澳台" },
    { type_id: "5", type_name: "国外" },
    { type_id: "3/guangdong", type_name: "广东" },
    { type_id: "3/hunan", type_name: "湖南" },
    { type_id: "3/jiangsu", type_name: "江苏" },
    { type_id: "3/anhui", type_name: "安徽" },
    { type_id: "3/zhejiang", type_name: "浙江" },
    { type_id: "3/beijing", type_name: "北京" },
    { type_id: "3/liaoning", type_name: "辽宁" },
    { type_id: "3/jiangxi", type_name: "江西" },
    { type_id: "3/shandong", type_name: "山东" },
    { type_id: "3/heilongjiang", type_name: "黑龙江" },
    { type_id: "3/shanghai", type_name: "上海" },
    { type_id: "3/yunnan", type_name: "云南" },
    { type_id: "3/sichuan", type_name: "四川" },
    { type_id: "3/henan", type_name: "河南" },
    { type_id: "3/hubei", type_name: "湖北" },
    { type_id: "3/fujian", type_name: "福建" },
    { type_id: "3/zhongqing", type_name: "重庆" },
    { type_id: "3/hebei", type_name: "河北" },
    { type_id: "3/jilin", type_name: "吉林" },
    { type_id: "3/guangxi", type_name: "广西" },
    { type_id: "3/shan-xi", type_name: "山西" },
    { type_id: "3/shanxi", type_name: "陕西" },
    { type_id: "3/ningxia", type_name: "宁夏" },
    { type_id: "3/hainan", type_name: "海南" },
    { type_id: "3/gansu", type_name: "甘肃" },
    { type_id: "3/xinjiang", type_name: "新疆" },
    { type_id: "3/neimenggu", type_name: "内蒙古" },
    { type_id: "3/tianjin", type_name: "天津" },
    { type_id: "3/guizhou", type_name: "贵州" },
    { type_id: "3/qinghai", type_name: "青海" },
    { type_id: "3/xizang", type_name: "西藏" }
];

function strip(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
}

async function fetchText(url, headers, timeout) {
    try {
        const res = await req(url, {
            method: "GET",
            headers: Object.assign({ "User-Agent": UA }, headers || {}),
            timeout: timeout || TIMEOUT
        });
        if (!res || res.code !== 200) return "";
        return String(res.content || "");
    } catch (e) {
        return "";
    }
}

// -------------- 首页/分类 列表解析 --------------
// 好趣网页面里节目卡片是 .p-item 或各 t-list-sya/t-list-box 里的 a 标签
// PC 版 HTML 结构：<li class="p-item"><a href="/1/cctv1.html"><img src="..."/><span class="t"><i class="s">CCTV1</i></span></a></li>
function parseChannelList(html) {
    const out = [];
    const seen = {};

    // 方式 1：.p-list-sya / .bx-sya 区域（热门推荐）
    const re1 = /<li[^>]*class="[^"]*p-item[^"]*"[^>]*>[\s\S]*?<a[^>]*href="(\/[^"]+\.html)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re1.exec(html)) !== null) {
        const href = m[1];
        const titleAttr = m[2];
        const block = m[3];
        const imgM = /<img[^>]+src="([^"]+)"/.exec(block);
        const nameM = /<i[^>]*class="s"[^>]*>([\s\S]*?)<\/i>/.exec(block);
        let name = nameM ? strip(nameM[1]) : (titleAttr || "");
        if (!name) continue;
        const vod_id = href.replace(/^\//, "");
        if (seen[vod_id]) continue;
        seen[vod_id] = true;
        out.push({
            vod_id: vod_id,
            vod_name: name,
            vod_pic: imgM ? imgM[1] : "",
            vod_remarks: ""
        });
    }

    // 方式 2：t-list-sya / t-list-box 里的简单列表
    const re2 = /<a[^>]*href="(\/[^"]+\.html)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
    while ((m = re2.exec(html)) !== null) {
        const href = m[1];
        const titleAttr = m[2];
        const block = m[3];
        const nameM = /<[^>]*>([\s\S]*?)<\/[^>]*>/.exec(block);
        let name = nameM ? strip(nameM[1]) : strip(block);
        if (!name || name.length > 30) continue;
        const vod_id = href.replace(/^\//, "");
        if (seen[vod_id]) continue;
        seen[vod_id] = true;
        out.push({
            vod_id: vod_id,
            vod_name: name,
            vod_pic: "",
            vod_remarks: ""
        });
    }

    return out;
}

// -------------- 详情：获取手机版页面 + playlist 信号源 --------------
// 详情页走 m.haoqu99.com，里面有 sourid 变量 + <select class="playlist">
async function parseDetail(mobileHtml, vodId) {
    // 提取 sourid
    const souridM = /var\s+sourid\s*=\s*['"](\d+)['"]/.exec(mobileHtml);
    const defaultSourid = souridM ? souridM[1] : "";

    // 提取 playlist option 列表
    const options = [];
    const optRe = /<option[^>]*value="(\d+)"[^>]*>([\s\S]*?)<\/option>/g;
    let m;
    while ((m = optRe.exec(mobileHtml)) !== null) {
        const val = m[1];
        const name = strip(m[2]);
        if (val && name) options.push({ id: val, name: name });
    }

    // 如果没 playlist，至少用默认 sourid
    if (options.length === 0 && defaultSourid) {
        options.push({ id: defaultSourid, name: "默认线路" });
    }

    // 从 PC 版 URL 推断 vod_name 做兜底
    let vodName = "";
    const pathM = /\/([^\/]+)\.html$/.exec(vodId);
    if (pathM) vodName = pathM[1];

    return {
        vod_id: vodId,
        vod_name: vodName,
        sources: options
    };
}

// -------------- 播放链路 --------------
// 1. 请求 tv.php?id=sourid → 提取 signal 字符串 "名称$URL$类型"
// 2. 根据类型处理：m3u8 直返；iframe 则继续嗅探
async function fetchSignal(sourid) {
    const html = await fetchText(MOBILE_HOST + "/e/extend/tv.php?id=" + sourid, { "Referer": MOBILE_HOST + "/" });
    if (!html) return null;

    const m = /signal\s*=\s*['"]([^'"]+)['"]/.exec(html);
    if (!m) return null;
    const parts = m[1].split("$");
    if (parts.length < 3) return null;

    return { name: parts[0], url: parts[1], type: parts[2] };
}

// 判断 URL 是否是直链媒体
function isVideoUrl(u) {
    return /^https?:\/\/.*\.(m3u8|mp4|flv|mkv|ts)(\?|$)/i.test(u);
}

// 判断请求返回的内容是否像 m3u8
function looksLikeM3u8(s) {
    if (!s) return false;
    const head = s.substring(0, Math.min(s.length, 200)).trim();
    return head.indexOf("#EXTM3U") === 0 || head.indexOf("#EXT-X-VERSION") >= 0;
}

// hefei.html 特殊处理：里面用 XHR 去另一个站点抓 source src="..."
// 脚本逻辑：
//   n[vid] = 数字映射
//   GET https://app.hfbtc.cn/shows/2/{数字}.html
//   正则 data.match(/source src="(.*?)"/)[1]
async function tryHefeiPage(url) {
    // 解析 vid 参数
    const vidM = /[?&]id=([^&]+)/.exec(url);
    if (!vidM) return "";
    const vid = vidM[1];

    // 构建 vid → 数字 映射（硬编码常见的 CCTV1/5/13 等）
    // 从原始 hefei.html 脚本看到：
    //   cctv1 → 6（合肥公共频道）
    //   其他 CCTV 用类似映射或直接请求 shows/2/cctvX.html
    // 我们尝试直接用 vid 构造路径：https://app.hfbtc.cn/shows/2/{vid}.html
    const tryUrls = [
        "https://app.hfbtc.cn/shows/2/" + vid + ".html",
        "https://app.hfbtc.cn/shows/2/" + encodeURIComponent(vid) + ".html"
    ];

    for (let i = 0; i < tryUrls.length; i++) {
        const html = await fetchText(tryUrls[i], { "Referer": url });
        if (!html) continue;
        const m = /source\s+src\s*=\s*["']([^"']+)["']/.exec(html);
        if (m && isVideoUrl(m[1])) return m[1];
    }
    return "";
}

// 主播放嗅探函数（多层，最多 4 层防止死循环）
async function sniffPlayUrl(signalUrl, depth) {
    if (depth > 4) return "";

    if (!/^https?:\/\//i.test(signalUrl)) return "";

    // ---- Phase 0: 本身就是媒体直链（.m3u8/.mp4 结尾）直接请求验证 ----
    if (isVideoUrl(signalUrl)) {
        const txt = await fetchText(signalUrl);
        if (looksLikeM3u8(txt)) return signalUrl;
        if (txt && txt.indexOf("#EXTM3U") === 0) return signalUrl;
        if (txt && txt.indexOf("<") < 0 && txt.length > 50) return signalUrl;
    }

    // ---- Phase 1: 直接请求 signalUrl，看返回是不是 m3u8/HTML ----
    const txt = await fetchText(signalUrl, { "Referer": MOBILE_HOST + "/" });
    if (!txt) return "";

    // 1a: 返回就是 m3u8 内容 → 这个 URL 就是我们要的
    if (looksLikeM3u8(txt) || txt.indexOf("#EXTM3U") === 0) {
        return signalUrl;
    }

    // 1b: 返回看起来是媒体内容（没有 HTML 标签）→ 也认为是直链
    if (txt.indexOf("<") < 0 && txt.length > 100) {
        return signalUrl;
    }

    // ---- Phase 2: 返回 HTML，提取里面的线索递归 ----

    // 2a: hefei.html 特殊处理（XHR 抓 source src）
    if (/hefei\.html/i.test(signalUrl)) {
        const u = await tryHefeiPage(signalUrl);
        if (u) return u;
    }

    // 2b: xgplayer.php 里的 config.url（xgplayer 把 m3u8 URL 写在 config 里）
    const cfgRe = /config\s*=\s*\{[\s\S]*?"url"\s*:\s*["']([^"']+)["']/.exec(txt);
    if (cfgRe && cfgRe[1]) {
        const inner = cfgRe[1];
        const ok = await sniffPlayUrl(inner, depth + 1);
        if (ok) return ok;
    }

    // 2c: 提取所有 m3u8 URL（最常见情况）
    const m3u8Re = /(https?:\/\/[^\s"'<>)]+\.m3u8[^\s"'<>)]*)/g;
    let m;
    while ((m = m3u8Re.exec(txt)) !== null) {
        const ok = await sniffPlayUrl(m[1], depth + 1);
        if (ok) return ok;
    }

    // 2d: location.href / location.replace 跳转
    const locRe = /location\.(?:href|replace)\s*=\s*["']([^"']+)["']/.exec(txt);
    if (locRe && locRe[1] && locRe[1] !== signalUrl) {
        const redirectUrl = /^https?:\/\//i.test(locRe[1]) ? locRe[1] : (new URL(locRe[1], signalUrl)).href;
        const ok = await sniffPlayUrl(redirectUrl, depth + 1);
        if (ok) return ok;
    }

    // 2e: iframe src
    const ifrRe = /<iframe[^>]+src=["']([^"']+)["']/.exec(txt);
    if (ifrRe && ifrRe[1]) {
        const ifrUrl = /^https?:\/\//i.test(ifrRe[1]) ? ifrRe[1] : (new URL(ifrRe[1], signalUrl)).href;
        if (ifrUrl !== signalUrl) {
            const ok = await sniffPlayUrl(ifrUrl, depth + 1);
            if (ok) return ok;
        }
    }

    // 2f: XHR open('GET', 'URL') 里的 URL
    const xhrRe = /(?:\.open|open)\s*\(\s*['"](GET|POST)['"]\s*,\s*['"]([^'"]+)['"]/.exec(txt);
    if (xhrRe && xhrRe[2]) {
        const absUrl = /^https?:\/\//i.test(xhrRe[2]) ? xhrRe[2] : (new URL(xhrRe[2], signalUrl)).href;
        const ok = await sniffPlayUrl(absUrl, depth + 1);
        if (ok) return ok;
    }

    // 2g: $.ajax({ url: "..." }) 里的 URL
    const ajaxRe = /url\s*:\s*["']([^"']+)["']/.exec(txt);
    if (ajaxRe && ajaxRe[1]) {
        const absUrl = /^https?:\/\//i.test(ajaxRe[1]) ? ajaxRe[1] : (new URL(ajaxRe[1], signalUrl)).href;
        if (absUrl !== signalUrl) {
            const ok = await sniffPlayUrl(absUrl, depth + 1);
            if (ok) return ok;
        }
    }

    return "";
}

// ========================= 主入口 =========================

async function init(ext) {
    console.log("[好趣] 初始化完成");
}

async function home(filter) {
    const html = await fetchText(PC_HOST + "/");
    const list = parseChannelList(html);
    return JSON.stringify({ class: CLASSES, filters: {}, list: list });
}

async function homeVod() {
    const html = await fetchText(PC_HOST + "/");
    const list = parseChannelList(html);
    return JSON.stringify({ list: list });
}

async function category(tid, pg, filter, extend) {
    pg = parseInt(pg || 1, 10) || 1;
    let url = PC_HOST + "/" + String(tid).replace(/^\/+/, "");
    if (pg > 1) url += "-" + pg;
    url += "/";

    const html = await fetchText(url);
    const list = parseChannelList(html);

    // 好趣网分页是 /1/ /1-2/ 这种，无法从 HTML 直接知道总数，保守返回
    let pagecount = pg;
    if (list.length >= 30) pagecount = pg + 1;

    return JSON.stringify({ list: list, page: pg, pagecount: pagecount, limit: 30 });
}

async function search(key, quick, pg) {
    pg = parseInt(pg || 1, 10) || 1;
    // 原搜索 URL: /e/sch/index.php?page=fypage&keyboard=**&sear=1
    const url = PC_HOST + "/e/sch/index.php?page=fypage&keyboard=" + encodeURIComponent(key) + "&sear=1";
    const html = await fetchText(url);

    // 搜索结果也是卡片格式
    const list = parseChannelList(html);
    return JSON.stringify({ list: list, page: 1, pagecount: 1, limit: 30, total: list.length });
}

async function detail(id) {
    const vodId = String(Array.isArray(id) ? id[0] : id || "");
    if (!vodId) return JSON.stringify({ list: [] });

    // 手机版 URL：m.haoqu99.com/{vodId}（vodId 本身就是 "1/cctv1.html"）
    const mobileUrl = MOBILE_HOST + "/" + vodId;
    const html = await fetchText(mobileUrl, { "Referer": PC_HOST + "/" + vodId });
    if (!html) return JSON.stringify({ list: [] });

    const info = parseDetail(html, vodId);

    // 详情页只需要返回一条记录，所有信号源都存在 vod_play_url 里
    // 好趣网是直播，"episodes" 就是切换信号源线路
    const froms = [];
    const urls = [];
    for (let i = 0; i < info.sources.length; i++) {
        const s = info.sources[i];
        // 把 sourid 存到 vod_id 字段里，play 时用
        froms.push(s.name);
        // 格式： sourid 就是 "集数"，每个集的 href 就是 sourid
        urls.push("默认线路$" + s.id);
    }

    // 兜底
    if (froms.length === 0) {
        froms.push("默认线路");
        urls.push("默认线路$" + "");
    }

    const vod = {
        vod_id: vodId,
        vod_name: info.vod_name,
        vod_pic: "",
        vod_remarks: "",
        vod_content: "",
        type_name: "",
        vod_play_from: froms.join("$$$"),
        vod_play_url: urls.join("$$$")
    };

    return JSON.stringify({ list: [vod] });
}

async function play(flag, id, flags) {
    // id 格式： "默认线路$sourid"
    let raw = String(id || "");
    let sourid = "";
    const dollarIdx = raw.indexOf("$");
    if (dollarIdx >= 0) {
        sourid = raw.substring(dollarIdx + 1);
    } else {
        sourid = raw;
    }

    if (!sourid) return JSON.stringify({ jx: 1, parse: 0, url: "" });

    // Step 1: 获取 signal
    const signal = await fetchSignal(sourid);
    if (!signal) {
        console.log("[好趣] 获取 signal 失败，sourid=" + sourid);
        return JSON.stringify({ jx: 1, parse: 0, url: "" });
    }
    console.log("[好趣] signal:", signal.name, signal.url, signal.type);

    // Step 2: 统一走多层嗅探（sniffPlayUrl 内部会自动识别直链/播放器页）
    const signalUrl = signal.url;
    const finalUrl = await sniffPlayUrl(signalUrl, 0);

    if (!finalUrl) {
        console.log("[好趣] 嗅探失败，signalUrl=" + signalUrl);
        return JSON.stringify({ jx: 1, parse: 0, url: "" });
    }

    console.log("[好趣] 最终播放地址:", finalUrl);

    const hdr = Object.assign({}, PLAY_HEADER);
    // Referer 用 signalUrl 的来源
    try {
        hdr["Referer"] = new URL(signalUrl).origin + "/";
    } catch (e) {}

    return JSON.stringify({
        jx: 0,
        parse: 0,
        url: finalUrl,
        header: hdr
    });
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
