// 枫叶 maples —— 由 枫叶.py 移植为 qjs 单文件
// 多站点 HTML 爬虫 + 发布页动态探测 + /index.php/ajax/data JSON + player_aaaa + parse_map 二次解析
const PUBLISH_URL = 'https://www.vip1949.com/';
const DEFAULT_SITES = ['https://www.zzztool.com', 'https://maihaolian.com', 'https://www.cd-zj.com'];
const DEFAULT_COOKIE = 'verify_success=1';
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile';
const CACHE_DURATION = 300;

const PARSE_MAP = {
    YYNB: 'https://zzrs.mfdyvip.com',
    JD4K: 'https://fgsrg.hzqingshan.com'
};

const DESC_PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';

let baseUrl = DEFAULT_SITES[0];
let cookie = DEFAULT_COOKIE;
let parseMap = Object.assign({}, PARSE_MAP);
let cacheHost = '';
let cacheTime = 0;
let _lastCfg = null;       // 调试: 最终解析的 extend
let _lastCfgSrc = null;    // 调试: 原始 cfg
let _lastBase = '';        // 调试: 最终 baseUrl

// ---------------- helpers ----------------

function withPrefix(s) {
    s = String(s == null ? '' : s).trim();
    if (!s || s.indexOf(DESC_PREFIX) === 0) return s;
    return DESC_PREFIX + s;
}

async function reqGet(url, referer) {
    try {
        const h = {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9',
            'Referer': referer || (baseUrl + '/'),
            'Cookie': cookie
        };
        const r = await req(url, { headers: h, timeout: 15000 });
        return (r && r.content != null) ? String(r.content) : '';
    } catch (e) { return ''; }
}

async function reqPost(url, headers, bodyStr) {
    try {
        const r = await req(url, {
            method: 'POST', headers: headers || {}, body: bodyStr || '', timeout: 15000
        });
        return (r && r.content != null) ? String(r.content) : '';
    } catch (e) { return ''; }
}

function fixPic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('//') === 0) return 'https:' + u;
    return u.replace(/&amp;/g, '&');
}

function buildQuery(params) {
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v != null && String(v) !== '') parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    }
    return parts.join('&');
}

// ---------------- extend 解析 ----------------

function parseExtend(extend) {
    if (!extend) return {};
    if (typeof extend === 'object') return extend;
    let s = String(extend).trim();
    if (s.indexOf('%') >= 0) {
        try { s = decodeURIComponent(s); } catch (e) {}
    }
    try { return JSON.parse(s); } catch (e) {}
    if (s.indexOf('|') >= 0) {
        const keys = ['type', 'area', 'class', 'lang', 'letter', 'orderBy', 'year'];
        const parts = s.split('|');
        const out = {};
        for (let i = 0; i < parts.length && i < keys.length; i++) {
            if (parts[i]) out[keys[i]] = parts[i].trim();
        }
        return out;
    }
    if (s.indexOf('=') >= 0) {
        const sep = s.indexOf('&') >= 0 ? '&' : (s.indexOf(';') >= 0 ? ';' : null);
        const parts = sep ? s.split(sep) : [s];
        const out = {};
        for (const p of parts) {
            const eq = p.indexOf('=');
            if (eq > 0) out[p.substring(0, eq).trim()] = p.substring(eq + 1).trim();
        }
        if (Object.keys(out).length) return out;
    }
    return {};
}

// ---------------- 动态 host 探测 ----------------

async function checkUrlOnline(url) {
    try {
        const r = await req(url, { headers: { 'User-Agent': UA, 'Cookie': cookie }, timeout: 4000, followRedirects: true });
        const text = (r && r.content != null) ? String(r.content) : '';
        return text.length > 500;
    } catch (e) { return false; }
}

async function getOnlineHost() {
    const html = await reqGet(PUBLISH_URL);
    if (!html) return DEFAULT_SITES[0];
    // 抓 const domains = [{...}]
    const m = html.match(/const\s+domains\s*=\s*(\[[\s\S]*?\]);/);
    if (!m) return DEFAULT_SITES[0];
    let js = m[1];
    // fix JS 裸键 → {"key":...}
    js = js.replace(/([{,]\s*)(\w+)\s*:/g, '$1"$2":');
    let domains = [];
    try { domains = JSON.parse(js); } catch (e) { return DEFAULT_SITES[0]; }
    for (const item of domains) {
        const u = String((item && item.url) || '').replace(/\/+$/, '');
        if (u && await checkUrlOnline(u)) return u;
    }
    return DEFAULT_SITES[0];
}

// ---------------- BeautifulSoup → regex ----------------
// 每个站点的 CSS 选择器 → 对应的正则提取逻辑

// 公共：正则抓 class="xxx" / data-src / href
function attrMatch(html, tag, attr, classPattern) {
    // 简化：找 <tag class="...classPattern..." attr="val" ...>
    const re = new RegExp('<' + tag + '\\b[^>]*\\bclass\\s*=\\s*["\'][^"\']*' + classPattern + '[^"\']*["\'][^>]*\\b' + attr + '\\s*=\\s*["\']([^"\']+)["\']', 'i');
    return (html.match(re) || [])[1] || '';
}

/**
 * 找所有 <tag class="...pattern...">...</tag> 的文本内容
 */
function allTagText(html, tag, classPattern) {
    const re = new RegExp('<' + tag + '\\b[^>]*\\bclass\\s*=\\s*["\'][^"\']*' + classPattern + '[^"\']*["\'][^>]*>([\\s\\S]*?)</' + tag + '>', 'gi');
    const out = [];
    let m;
    while ((m = re.exec(html)) !== null) out.push(m[1]);
    return out.map(s => s.replace(/<[^>]+>/g, '').trim());
}

/**
 * 找所有 class 含指定 pattern 的元素块（depth 匹配闭合标签）
 * 核心：手动推进 regex.lastIndex（不能依赖 match.index，match 对象是 immutable）
 */
function allClassBlocks(html, classPattern, blockTag) {
    const tagName = blockTag || 'div';
    const openRe = new RegExp('<' + tagName + '\\b', 'gi');
    // 匹配 <tag class="...pattern..." ...>
    const clsRe = new RegExp('<' + tagName + '\\b[^>]*\\bclass\\s*=\\s*["\'][^"\']*' + classPattern + '[^"\']*["\'][^>]*>', 'gi');
    const blocks = [];
    let pos = 0;
    while (pos < html.length) {
        clsRe.lastIndex = pos;
        const m = clsRe.exec(html);
        if (!m) break;
        const start = m.index;
        const afterOpen = start + m[0].length;
        // 从 m.index 开始 depth 匹配闭合
        let depth = 1;
        let scan = afterOpen;
        let end = -1;
        while (scan < html.length && scan < start + 15000) {
            openRe.lastIndex = scan;
            const no = openRe.exec(html);
            const closeRe = new RegExp('</' + tagName + '>', 'i');
            closeRe.lastIndex = scan;
            const nc = closeRe.exec(html);
            if (no && (!nc || no.index <= nc.index)) {
                depth++;
                scan = no.index + no[0].length;
            } else if (nc) {
                depth--;
                if (depth === 0) { end = nc.index + nc[0].length; break; }
                scan = nc.index + nc[0].length;
            } else {
                break;
            }
        }
        if (end > 0) blocks.push(html.substring(start, end));
        pos = end > 0 ? end : afterOpen;
    }
    return blocks;
}

// ---------------- 视频列表解析 ----------------

function isZzz() { return baseUrl.indexOf('zzztool') >= 0; }

function parseAjaxList(lst) {
    const videos = [];
    const seen = {};
    for (const it of (lst || [])) {
        if (!it || typeof it !== 'object') continue;
        let vid = it.vod_id;
        if (!vid) {
            const m = String(it.detail_link || '').match(/\/detail\/(\d+)\.html/);
            if (!m) continue;
            vid = m[1];
        }
        vid = String(vid);
        if (seen[vid]) continue;
        seen[vid] = 1;
        videos.push({
            vod_id: vid,
            vod_name: String(it.vod_name || '').trim(),
            vod_pic: fixPic(it.vod_pic || ''),
            vod_remarks: String(it.vod_remarks || '').trim(),
            vod_year: String(it.vod_year || '').trim()
        });
    }
    return videos;
}

function parseVideoList(html, isHome, isSearch) {
    if (!html) return [];
    if (html.indexOf('系统安全验证') >= 0) return [];
    const videos = [];
    const seen = {};
    const zzz = isZzz();

    const cards = zzz 
        ? allClassBlocks(html, 'module-item', 'a')   // ← module-item 实际在 <a> 上不是 <div>
        : allClassBlocks(html, 'public-list-exp', 'a');

    for (const block of cards) {
        try {
            let vodId = '', vodName = '', vodPic = '', vodRemarks = '', vodYear = '';

            if (zzz) {
                // a.href
                const aHrefM = block.match(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i);
                vodId = aHrefM ? aHrefM[1] : '';
                const aTitleM = block.match(/<a\b[^>]*title\s*=\s*["']([^"']+)["'][^>]*>/i);
                vodName = aTitleM ? aTitleM[1].trim() : '';
                if (!vodName) {
                    const m = block.match(/class\s*=\s*["'][^"']*module-card-item-title[^"']*["'][^>]*>[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>/i);
                    vodName = m ? m[1].replace(/<[^>]+>/g, '').trim() : '';
                }
                const imgM = block.match(/class\s*=\s*["'][^"']*module-item-pic[^"']*["'][^>]*>[\s\S]*?<img[^>]+(?:data-src|src)\s*=\s*["']([^"']+)["']/i);
                vodPic = fixPic(imgM ? imgM[1] : '');
                const noteM = block.match(/class\s*=\s*["'][^"']*module-item-note[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
                vodRemarks = noteM ? noteM[1].replace(/<[^>]+>/g, '').trim() : '';
                vodYear = vodRemarks;
                const verM = block.match(/class\s*=\s*["'][^"']*module-item-version-left[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
                if (verM && verM[1].trim()) vodYear = '「' + verM[1].trim() + '」' + vodYear;
            } else {
                // cd-zj / maihaolian
                const aHrefM = block.match(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i);
                vodId = aHrefM ? aHrefM[1] : '';
                if (isSearch) {
                    // 在完整 html 里找对应的 thumb-txt
                    const selM = html.match(/<a\b[^>]*class\s*=\s*["'][^"']*thumb-txt[^"']*["'][^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
                    if (selM && selM[1] === vodId) vodName = selM[2].replace(/<[^>]+>/g, '').trim();
                }
                if (!vodName) {
                    const aTitleM = block.match(/<a\b[^>]*title\s*=\s*["']([^"']+)["'][^>]*>/i);
                    vodName = aTitleM ? aTitleM[1].trim() : '';
                }
                if (!vodName) {
                    const altM = block.match(/<img[^>]*alt\s*=\s*["']([^"']+)["']/i);
                    vodName = altM ? altM[1] : '';
                }
                const imgM = block.match(/<img[^>]+data-src\s*=\s*["']([^"']+)["']/i);
                vodPic = fixPic(imgM ? imgM[1] : '');
                let rmM = block.match(/class\s*=\s*["'][^"']*ft2[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
                if (!rmM) rmM = block.match(/class\s*=\s*["'][^"']*public-list-prb[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
                vodRemarks = rmM ? rmM[1].replace(/<[^>]+>/g, '').trim() : '';
                const prts = [];
                const prtRe = /<span\b[^>]*class\s*=\s*["'][^"']*public-prt[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;
                let sm;
                while ((sm = prtRe.exec(block)) !== null) prts.push(sm[1].replace(/<[^>]+>/g, '').trim());
                vodYear = prts.join(',');
            }

            if (!vodId || !vodName) continue;
            const idM = vodId.match(/\/detail\/(\d+)\.html/);
            if (!idM) continue;
            const vid = idM[1];
            if (seen[vid]) continue;
            seen[vid] = 1;
            videos.push({ vod_id: vid, vod_name: vodName.trim(), vod_pic: vodPic, vod_remarks: vodRemarks, vod_year: vodYear });
        } catch (e) { /* skip */ }
    }
    return videos;
}

// ---------------- home / category ----------------

const HOME_CLASSES = [
    { type_id: '/label/qq', type_name: '腾讯VIP精选' },
    { type_id: '/label/bli', type_name: 'B站VIP精选' },
    { type_id: '/label/youku', type_name: '优酷VIP精选' },
    { type_id: '2', type_name: '电视剧' },
    { type_id: '1', type_name: '电影' },
    { type_id: '4', type_name: '动漫' },
    { type_id: '3', type_name: '综艺' },
    { type_id: '5', type_name: '热门短剧' }
];

function currentYear() { return new Date().getFullYear(); }

function buildFilters() {
    const area = ['全部','大陆','香港','台湾','美国','韩国','日本','泰国','新加坡','马来西亚','印度','英国','法国','加拿大','西班牙','俄罗斯','其它'].map(n => ({ n, v: n === '全部' ? '' : n }));
    const cur = currentYear();
    const years = [{ n: '全部', v: '' }];
    for (let y = cur; y >= cur - 22; y--) years.push({ n: String(y), v: String(y) });
    const lang = ['全部','国语','英语','粤语','闽南语','韩语','日语','法语','德语','其它'].map(n => ({ n, v: n === '全部' ? '' : n }));
    const sort = [{ n: '时间', v: 'time' }, { n: '人气', v: 'hits' }, { n: '评分', v: 'score' }];
    let letters = [{ n: '全部', v: '' }];
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') letters.push({ n: c, v: c });
    letters.push({ n: '0-9', v: '0-9' });
    const opts = (pairs) => pairs.map(p => ({ n: p[0], v: p[1] }));
    return {
        '2': [
            { key: 'class', name: '类型', value: [{ n: '全部', v: '2' }, { n: '国产剧', v: '13' }, { n: '日韩剧', v: '15' }, { n: '海外剧', v: '16' }]},
            { key: 'area', name: '地区', value: area },
            { key: 'genre', name: '剧情', value: opts([['全部',''],['古装','古装'],['战争','战争'],['青春偶像','青春偶像'],['喜剧','喜剧'],['家庭','家庭'],['犯罪','犯罪'],['动作','动作'],['奇幻','奇幻'],['剧情','剧情'],['历史','历史'],['经典','经典'],['乡村','乡村'],['情景','情景'],['商战','商战'],['网剧','网剧'],['其他','其他']])},
            { key: 'year', name: '年份', value: years },
            { key: 'lang', name: '语言', value: lang },
            { key: 'letter', name: '字母', value: letters },
            { key: 'sort', name: '排序', value: sort }
        ],
        '1': [
            { key: 'class', name: '类型', value: [{ n: '全部', v: '1' }, { n: '动作片', v: '6' }, { n: '喜剧片', v: '7' }, { n: '恐怖片', v: '8' }, { n: '科幻片', v: '9' }, { n: '爱情片', v: '10' }, { n: '剧情片', v: '11' }, { n: '战争片', v: '12' }, { n: '纪录片', v: '20' }]},
            { key: 'area', name: '地区', value: area },
            { key: 'genre', name: '剧情', value: opts([['全部',''],['喜剧','喜剧'],['爱情','爱情'],['恐怖','恐怖'],['动作','动作'],['科幻','科幻'],['剧情','剧情'],['战争','战争'],['警匪','警匪'],['犯罪','犯罪'],['动画','动画'],['奇幻','奇幻'],['武侠','武侠'],['冒险','冒险'],['枪战','枪战'],['悬疑','悬疑'],['惊悚','惊悚'],['经典','经典'],['青春','青春'],['文艺','文艺'],['微电影','微电影'],['古装','古装'],['历史','历史'],['运动','运动'],['农村','农村'],['儿童','儿童'],['网络电影','网络电影']])},
            { key: 'year', name: '年份', value: years },
            { key: 'lang', name: '语言', value: lang },
            { key: 'letter', name: '字母', value: letters },
            { key: 'sort', name: '排序', value: sort }
        ],
        '4': [
            { key: 'class', name: '类型', value: [{ n: '全部', v: '4' }, { n: '国产动漫', v: '25' }, { n: '日韩动漫', v: '26' }]},
            { key: 'genre', name: '剧情', value: opts([['全部',''],['情感','情感'],['科幻','科幻'],['热血','热血'],['推理','推理'],['搞笑','搞笑'],['冒险','冒险'],['奇幻','奇幻'],['战斗','战斗'],['校园','校园'],['萝莉','萝莉'],['治愈','治愈'],['原创','原创'],['亲子','亲子'],['益智','益智'],['励志','励志'],['其他','其他']])},
            { key: 'area', name: '地区', value: area },
            { key: 'year', name: '年份', value: years },
            { key: 'lang', name: '语言', value: lang },
            { key: 'letter', name: '字母', value: letters },
            { key: 'sort', name: '排序', value: sort }
        ],
        '3': [
            { key: 'class', name: '类型', value: [{ n: '全部', v: '3' }, { n: '大陆综艺', v: '21' }, { n: '日韩综艺', v: '22' }]},
            { key: 'genre', name: '剧情', value: opts([['全部',''],['选秀','选秀'],['情感','情感'],['访谈','访谈'],['播报','播报'],['音乐','音乐'],['美食','美食'],['旅游','旅游'],['搞笑','搞笑'],['游戏','游戏'],['亲子','亲子'],['其它','其它']])},
            { key: 'area', name: '地区', value: area },
            { key: 'year', name: '年份', value: years },
            { key: 'lang', name: '语言', value: lang },
            { key: 'letter', name: '字母', value: letters },
            { key: 'sort', name: '排序', value: sort }
        ]
    };
}

// ---------------- 接口 ----------------

async function init(cfg) {
    // QuickJS (type=2) 的 cfg 可能格式:
    //   A) { extend: '{"sites":[...]}' }
    //   B) { sites: [...] }
    //   C) 直接就是 extend 字符串
    //   D) { extend: { sites: [...] } }  (已经被宿主 parse 好了)
    let ext = {};
    if (cfg == null) {
        ext = {};
    } else if (typeof cfg === 'string') {
        try { ext = JSON.parse(cfg); } catch (e) { ext = {}; }
    } else if (typeof cfg === 'object') {
        if (cfg.extend) {
            if (typeof cfg.extend === 'string') {
                try { ext = JSON.parse(cfg.extend); } catch (e) { ext = {}; }
            } else if (typeof cfg.extend === 'object') {
                ext = cfg.extend;
            }
        }
        // 把 cfg 本身合并进 ext (覆盖 extend 里没有的)
        for (const k in cfg) {
            if (k !== 'extend' && cfg[k] !== undefined) ext[k] = cfg[k];
        }
    }
    _lastCfg = ext;
    _lastCfgSrc = cfg;

    // 覆盖 parse_map
    if (ext.parse_map && typeof ext.parse_map === 'object') Object.assign(parseMap, ext.parse_map);

    // default_sites / sites
    let sitesArr = null;
    if (ext.sites && Array.isArray(ext.sites)) sitesArr = ext.sites;
    else if (ext.default_sites && Array.isArray(ext.default_sites)) sitesArr = ext.default_sites;

    if (sitesArr && sitesArr.length) {
        const cleaned = sitesArr.map(s => String(s).replace(/^`|`$/g, '').replace(/`/g, '').trim()).filter(Boolean);
        if (cleaned.length) {
            baseUrl = cleaned[0].replace(/\/+$/, '');
            _lastBase = baseUrl;
            return;
        }
    }

    if (ext.host) {
        baseUrl = String(ext.host).replace(/\/+$/, '');
        _lastBase = baseUrl;
        return;
    }

    // 尝试缓存 + 发布页探测
    const now = Math.floor(Date.now() / 1000);
    if (cacheHost && (now - cacheTime) < CACHE_DURATION) {
        baseUrl = cacheHost;
        _lastBase = baseUrl;
        return;
    }
    try {
        const host = await getOnlineHost();
        baseUrl = host;
        cacheHost = host;
        cacheTime = now;
    } catch (e) {
        baseUrl = DEFAULT_SITES[0];
    }
    _lastBase = baseUrl;
}

async function home(filter) {
    return JSON.stringify({ class: HOME_CLASSES, list: [], filters: buildFilters() });
}

async function homeVod() {
    const html = await reqGet(baseUrl + '/');
    return JSON.stringify({ list: parseVideoList(html, true, false) });
}

async function category(tid, pg, filter, extend) {
    try {
        let ext = parseExtend(extend);
        let args = {};
        if (filter && typeof filter === 'object') {
            for (const k in filter) if (filter[k]) args[k] = String(filter[k]);
        }
        for (const k in ext) if (ext[k] && !args[k]) args[k] = String(ext[k]);

        tid = String(tid);
        const isLabel = tid.indexOf('/label') === 0;
        let routeTid = args['class'] || tid;

        // /label/xxx VIP精选 走 HTML
        if (isLabel) {
            const page = parseInt(pg || 1, 10);
            const url = tid + '/page/' + page + '.html';
            const html = await reqGet(baseUrl + url);
            if (html && html.indexOf('系统安全验证') >= 0) {
                return JSON.stringify({ list: [], page, pagecount: 0, limit: 24, total: 0 });
            }
            const items = parseVideoList(html);
            const total = items.length < 24 ? page : page + 2;
            return JSON.stringify({ list: items, page, pagecount: total, limit: 24, total: total * 24 });
        }

        tid = routeTid;
        const page = parseInt(pg || 1, 10) || 1;
        const limit = 20;
        const qs = { mid: 1, tid, page, limit };
        if (args.area) qs.area = args.area;
        if (args.year) qs.year = args.year;
        if (args.lang) qs.lang = args.lang;
        if (args.letter) qs.letter = args.letter;
        if (args.sort) qs.by = args.sort;

        // 优先 ajax/data JSON 接口
        const ajaxUrl = baseUrl + '/index.php/ajax/data?' + buildQuery(qs);
        const ajaxText = await reqGet(ajaxUrl);
        if (ajaxText && ajaxText.indexOf('系统安全验证') < 0) {
            try {
                const data = JSON.parse(ajaxText);
                if (data && data.list) {
                    const items = parseAjaxList(data.list);
                    const pc = parseInt(data.pagecount || 0, 10) || page;
                    const total = parseInt(data.total || 0, 10);
                    return JSON.stringify({ list: items, page, pagecount: pc, limit: parseInt(data.limit || limit, 10), total });
                }
            } catch (e) {}
        }

        // 兜底 HTML 分类
        const prefix = isZzz() ? 'list' : 'cupfox-list';
        let url;
        const hasFilter = args.area || args.year || args.lang || args.letter || args.sort;
        if (!hasFilter) {
            url = '/' + prefix + '/' + tid + '--------' + page + '---.html';
        } else {
            url = '/' + prefix + '/' + tid + '-' + (args.area || '') + '-' + (args.sort || '') + '-' + (args.lang || '') + '-' + (args.letter || '') + '--' + page + '---' + (args.year || '') + '.html';
        }
        const html = await reqGet(baseUrl + url);
        const items = parseVideoList(html);
        let pagecount = page;
        if (html && html.indexOf('系统安全验证') < 0) {
            // 找尾页
            const tailM = html.match(/尾页[\s\S]*?href\s*=\s*["'][^"']*---(\d+)---[^"']*["']/);
            if (tailM) pagecount = parseInt(tailM[1], 10);
        }
        if (!items) pagecount = 0;
        return JSON.stringify({ list: items, page, pagecount, limit: 36, total: 9999 });
    } catch (e) {
        return JSON.stringify({ list: [], page: parseInt(pg || 1, 10) || 1, pagecount: 0 });
    }
}

async function search(wd, quick, pg) {
    try {
        const page = parseInt(pg || 1, 10) || 1;
        let kw = String(wd || '').trim();
        kw = encodeURIComponent(kw);

        // 1) suggest JSON
        const suggestUrl = baseUrl + '/index.php/ajax/suggest?mid=1&wd=' + kw + '&limit=50';
        const sugText = await reqGet(suggestUrl);
        if (sugText) {
            try {
                const data = JSON.parse(sugText);
                if (data && data.list && data.list.length) {
                    const items = data.list.filter(it => it && typeof it === 'object').map(it => ({
                        vod_id: String(it.id || ''),
                        vod_name: String(it.name || '').trim(),
                        vod_pic: fixPic(it.pic || ''),
                        vod_remarks: String(it.remarks || '').trim()
                    })).filter(v => v.vod_id && v.vod_name);
                    if (items.length) return JSON.stringify({ list: items, page, pagecount: 1, limit: 50, total: items.length });
                }
            } catch (e) {}
        }

        // 2) HTML 搜索兜底
        const prefix = isZzz() ? 'search' : 'cupfox-search';
        const html = await reqGet(baseUrl + '/' + prefix + '/-------------.html?wd=' + kw);
        if (html && html.indexOf('系统安全验证') < 0) {
            const items = parseVideoList(html, false, true);
            return JSON.stringify({ list: items, page, pagecount: 1, limit: 36, total: items.length });
        }
        return JSON.stringify({ list: [], page, pagecount: 1, limit: 50, total: 0 });
    } catch (e) {
        return JSON.stringify({ list: [], page: parseInt(pg || 1, 10) || 1, pagecount: 1 });
    }
}

async function detail(id) {
    const vid = String(id || '').split(',')[0].trim();
    if (!vid) return JSON.stringify({ list: [] });

    const html = await reqGet(baseUrl + '/detail/' + vid + '.html');
    if (!html) return JSON.stringify({ list: [] });

    const zzz = isZzz();
    let vodName = '', vodPic = '', director = '', actor = '', vodContent = '';
    const playFrom = [];
    const playUrl = [];

    if (zzz) {
        // .module-info-heading h1
        const h1M = html.match(/class\s*=\s*["'][^"']*module-info-heading[^"']*["'][^>]*>[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i);
        vodName = h1M ? h1M[1].replace(/<[^>]+>/g, '').trim() : '';
        const imgM = html.match(/class\s*=\s*["'][^"']*module-item-pic[^"']*["'][^>]*>[\s\S]*?<img[^>]+(?:data-src|src)\s*=\s*["']([^"']+)["']/i);
        vodPic = fixPic(imgM ? imgM[1] : '');

        // .module-info-item 多块
        const itemRe = /class\s*=\s*["'][^"']*module-info-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
        let im;
        while ((im = itemRe.exec(html)) !== null) {
            const block = im[1];
            const titleM = block.match(/class\s*=\s*["'][^"']*module-info-item-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
            const contentM = block.match(/class\s*=\s*["'][^"']*module-info-item-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
            const tt = titleM ? titleM[1].replace(/<[^>]+>/g, '').trim() : '';
            const cc = contentM ? contentM[1].replace(/<[^>]+>/g, '').trim() : '';
            if (tt.indexOf('导演') >= 0) director = cc;
            else if (tt.indexOf('主演') >= 0) actor = cc;
        }
        // .module-info-introduction-content p
        const contM = html.match(/class\s*=\s*["'][^"']*module-info-introduction-content[^"']*["'][^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
        vodContent = contM ? contM[1].replace(/<[^>]+>/g, '').trim() : '';

        // .mx-anthology-tab-label → play_from
        const tabRe = /class\s*=\s*["'][^"']*mx-anthology-tab-label[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/gi;
        let tabM;
        const nameCounts = {};
        while ((tabM = tabRe.exec(html)) !== null) {
            const raw = tabM[1].replace(/<[^>]+>/g, '').trim();
            if (raw) {
                nameCounts[raw] = (nameCounts[raw] || 0) + 1;
                playFrom.push(nameCounts[raw] > 1 ? raw + '-' + nameCounts[raw] : raw);
            }
        }
        // .mx-anthology-panel
        const panelRe = /class\s*=\s*["'][^"']*mx-anthology-panel[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
        let panelM;
        while ((panelM = panelRe.exec(html)) !== null) {
            const pBlock = panelM[1];
            const epRe = /class\s*=\s*["'][^"']*mx-anthology-item[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            let eM;
            const eps = [];
            while ((eM = epRe.exec(pBlock)) !== null) {
                const href = eM[1];
                const title = eM[2].replace(/<[^>]+>/g, '').trim();
                if (title && href) eps.push(title + '$' + href);
            }
            if (eps.length) playUrl.push(eps.reverse().join('#'));
        }
    } else {
        // cd-zj / maihaolian
        const h3M = html.match(/class\s*=\s*["'][^"']*slide-info-title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i);
        vodName = h3M ? h3M[1].replace(/<[^>]+>/g, '').trim() : '';
        const imgM = html.match(/class\s*=\s*["'][^"']*lazy[^"']*["'][^>]*>[\s\S]*?data-src\s*=\s*["']([^"']+)["']/i);
        vodPic = fixPic(imgM ? imgM[1] : '');

        // .slide-info 多块
        const slideRe = /class\s*=\s*["'][^"']*slide-info[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
        let sm;
        while ((sm = slideRe.exec(html)) !== null) {
            const t = sm[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
            if (t.indexOf('导演：') === 0) director = t.replace('导演：', '').trim();
            else if (t.indexOf('演员：') === 0) actor = t.replace('演员：', '').trim();
        }
        // #height_limit
        const contM = html.match(/id\s*=\s*["']height_limit["'][^>]*>([\s\S]*?)<\/div>/i);
        vodContent = contM ? contM[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';

        // .anthology-tab a.swiper-slide → play_from
        const tabRe = /class\s*=\s*["'][^"']*swiper-slide[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
        let tabM;
        const nameCounts = {};
        while ((tabM = tabRe.exec(html)) !== null) {
            const raw = tabM[1].replace(/<[^>]+>/g, '').trim();
            if (raw) {
                nameCounts[raw] = (nameCounts[raw] || 0) + 1;
                playFrom.push(nameCounts[raw] > 1 ? raw + '-' + nameCounts[raw] : raw);
            }
        }
        // .anthology-list-box
        const boxRe = /class\s*=\s*["'][^"']*anthology-list-box[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
        let boxM;
        while ((boxM = boxRe.exec(html)) !== null) {
            const bBlock = boxM[1];
            const liRe = /<li[^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            let lM;
            const eps = [];
            while ((lM = liRe.exec(bBlock)) !== null) {
                let href = lM[1];
                const epM = href.match(/\/play\/(.*?)\.html/);
                if (epM) {
                    let ep = epM[1];
                    if (ep.indexOf(vid + '-') !== 0) ep = vid + '-' + ep;
                    const title = lM[2].replace(/<[^>]+>/g, '').trim();
                    eps.push(title + '$' + ep);
                }
            }
            if (eps.length) playUrl.push(eps.reverse().join('#'));
        }
    }

    const validFrom = playFrom.filter((pf, i) => i < playUrl.length);
    return JSON.stringify({
        list: [{
            vod_id: vid,
            vod_name: vodName,
            vod_pic: vodPic,
            vod_director: director,
            vod_actor: actor,
            vod_content: withPrefix(vodContent),
            vod_play_from: validFrom.join('$$$'),
            vod_play_url: playUrl.join('$$$')
        }]
    });
}

// ---------------- player（核心：parse_map 二次解析）----------------

function extractPlayUrl(html) {
    // 1) player_aaaa=JSON
    const m1 = html.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
    if (m1) {
        try {
            const pd = JSON.parse(m1[1]);
            return { url: String(pd.url || ''), playId: String(pd.from || '') };
        } catch (e) {}
    }
    // 2) var player_aaaa { "url": "xxx" }
    const m2 = html.match(/"url"\s*:\s*"([^"]+)"/);
    if (m2) return { url: m2[1].replace(/\\/g, ''), playId: '' };
    // 3) <video src="xxx">
    const m3 = html.match(/<video[^>]+src\s*=\s*["']([^"']+)["']/i);
    if (m3) return { url: m3[1], playId: '' };
    // 4) <iframe src="xxx">
    const m4 = html.match(/<iframe[^>]+src\s*=\s*["']([^"']+)["']/i);
    if (m4) return { url: m4[1], playId: '' };
    // 5) 裸 m3u8/mp4
    const m5 = html.match(/(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*)/);
    if (m5) return { url: m5[1], playId: '' };
    return null;
}

async function resolveVideoUrl(videoUrl, playId) {
    const lineKey = playId || (String(videoUrl).split(/[-_]/)[0]);
    let baseDomain = parseMap[lineKey];
    if (!baseDomain) baseDomain = parseMap.JD4K || 'https://fgsrg.hzqingshan.com';

    // 1) 抓 token 页
    const tokenUrl = baseDomain + '/player/?url=' + encodeURIComponent(videoUrl);
    const tokenHtml = await reqGet(tokenUrl, baseUrl);
    if (!tokenHtml) throw new Error('token 获取失败');
    let token = '';
    const tM = tokenHtml.match(/data-te\s*=\s*["']([^"']+)["']/);
    if (tM) token = tM[1];
    if (!token) {
        const tM2 = tokenHtml.match(/id\s*=\s*["']player-data["'][^>]*data-te\s*=\s*["']([^"']+)["']/);
        if (tM2) token = tM2[1];
    }
    if (!token) throw new Error('未找到 token');

    // 2) POST mplayer.php 换真实地址
    const respText = await reqPost(baseDomain + '/player/mplayer.php', {
        'User-Agent': UA,
        'Referer': baseUrl + '/',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Cookie': cookie
    }, 'url=' + encodeURIComponent(videoUrl) + '&token=' + encodeURIComponent(token));
    if (!respText) throw new Error('解析接口无响应');
    let obj;
    try { obj = JSON.parse(respText); } catch (e) { throw new Error('解析结果非 JSON'); }
    let finalUrl = String((obj && obj.url) || '');
    if (!finalUrl) throw new Error('解析结果为空');
    if (finalUrl.indexOf('/playproxy.php') === 0) finalUrl = baseDomain + finalUrl;
    return finalUrl;
}

async function play(flag, id, vipFlags) {
    let playPath = String(id || '');
    try {
        if (playPath.indexOf('$') >= 0) playPath = playPath.split('$').pop();

        if (playPath.indexOf('http') === 0 && (playPath.indexOf('.m3u8') >= 0 || playPath.indexOf('.mp4') >= 0)) {
            return JSON.stringify({ parse: 0, url: playPath, header: { 'User-Agent': UA, 'Referer': baseUrl + '/' } });
        }

        let playUrl;
        if (playPath.indexOf('http') === 0) playUrl = playPath;
        else if (playPath.indexOf('/play/') === 0) playUrl = baseUrl + playPath;
        else playUrl = baseUrl + '/play/' + playPath + '.html';
        playUrl = playUrl.replace('.html.html', '.html');

        const html = await reqGet(playUrl);
        if (!html) return JSON.stringify({ parse: 0, url: '', msg: '播放页获取失败' });

        const extracted = extractPlayUrl(html);
        if (!extracted || !extracted.url) return JSON.stringify({ parse: 0, url: '', msg: '未找到视频地址' });

        const videoUrl = extracted.url;
        const playId = extracted.playId;
        if (videoUrl.indexOf('http') === 0 && (videoUrl.indexOf('.m3u8') >= 0 || videoUrl.indexOf('.mp4') >= 0)) {
            return JSON.stringify({ parse: 0, url: videoUrl, header: { 'User-Agent': UA, 'Referer': baseUrl + '/' } });
        }

        const finalUrl = await resolveVideoUrl(videoUrl, playId);
        return JSON.stringify({ parse: 0, url: finalUrl, header: { 'User-Agent': UA, 'Referer': baseUrl + '/' } });
    } catch (e) {
        return JSON.stringify({ parse: 1, url: playPath, msg: String(e.message || e) });
    }
}

export default { init, home, homeVod, category, detail, search, play };
