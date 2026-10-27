// 开心影院 (www.kxyy2.cc) - TVBox QuickJS, MacCMS模板聚合站 琉芸JS版
var HOST = 'https://www.kxyy2.cc';
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
var PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';
var _lastSearch = 0;

var FILTERS = {"1": [{"key": "class", "name": "类型", "value": [{"n": "全部", "v": ""}, {"n": "科幻", "v": "科幻"}, {"n": "剧情", "v": "剧情"}, {"n": "惊悚", "v": "惊悚"}, {"n": "爱情", "v": "爱情"}, {"n": "古装", "v": "古装"}, {"n": "动作", "v": "动作"}, {"n": "悬疑", "v": "悬疑"}, {"n": "犯罪", "v": "犯罪"}, {"n": "谍战", "v": "谍战"}, {"n": "历史", "v": "历史"}, {"n": "喜剧", "v": "喜剧"}, {"n": "奇幻", "v": "奇幻"}, {"n": "家庭", "v": "家庭"}, {"n": "青春", "v": "青春"}, {"n": "冒险", "v": "冒险"}, {"n": "纪录", "v": "纪录"}, {"n": "动画", "v": "动画"}, {"n": "人物", "v": "人物"}, {"n": "文化", "v": "文化"}, {"n": "其他", "v": "其他"}]}, {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}, {"n": "中国大陆", "v": "中国大陆"}, {"n": "中国香港", "v": "中国香港"}, {"n": "中国台湾", "v": "中国台湾"}, {"n": "美国", "v": "美国"}, {"n": "日本", "v": "日本"}, {"n": "韩国", "v": "韩国"}, {"n": "泰国", "v": "泰国"}, {"n": "英国", "v": "英国"}, {"n": "法国", "v": "法国"}, {"n": "德国", "v": "德国"}, {"n": "意大利", "v": "意大利"}, {"n": "印度", "v": "印度"}, {"n": "马来西亚", "v": "马来西亚"}]}, {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}, {"n": "2026", "v": "2026"}, {"n": "2025", "v": "2025"}, {"n": "2024", "v": "2024"}, {"n": "2023", "v": "2023"}, {"n": "2022", "v": "2022"}, {"n": "2021", "v": "2021"}, {"n": "2020", "v": "2020"}, {"n": "2019", "v": "2019"}, {"n": "2018", "v": "2018"}, {"n": "2017", "v": "2017"}, {"n": "2016", "v": "2016"}, {"n": "2015", "v": "2015"}, {"n": "2014", "v": "2014"}, {"n": "2013", "v": "2013"}, {"n": "2012", "v": "2012"}, {"n": "2011", "v": "2011"}, {"n": "2010", "v": "2010"}, {"n": "2009", "v": "2009"}, {"n": "2008", "v": "2008"}, {"n": "2007", "v": "2007"}, {"n": "2006", "v": "2006"}, {"n": "2005", "v": "2005"}, {"n": "2004", "v": "2004"}, {"n": "2003", "v": "2003"}, {"n": "2002", "v": "2002"}, {"n": "2001", "v": "2001"}, {"n": "2000", "v": "2000"}, {"n": "90年代", "v": "90年代"}, {"n": "80年代", "v": "80年代"}, {"n": "70年代", "v": "70年代"}, {"n": "更早", "v": "其他"}]}, {"key": "by", "name": "排序", "value": [{"n": "最新", "v": "time"}, {"n": "最热", "v": "hits_week"}, {"n": "评分", "v": "douban_score"}]}], "2": [{"key": "class", "name": "类型", "value": [{"n": "全部", "v": ""}, {"n": "爱情", "v": "爱情"}, {"n": "古装", "v": "古装"}, {"n": "悬疑", "v": "悬疑"}, {"n": "都市", "v": "都市"}, {"n": "喜剧", "v": "喜剧"}, {"n": "战争", "v": "战争"}, {"n": "剧情", "v": "剧情"}, {"n": "青春", "v": "青春"}, {"n": "历史", "v": "历史"}, {"n": "网剧", "v": "网剧"}, {"n": "奇幻", "v": "奇幻"}, {"n": "冒险", "v": "冒险"}, {"n": "励志", "v": "励志"}, {"n": "犯罪", "v": "犯罪"}, {"n": "商战", "v": "商战"}, {"n": "恐怖", "v": "恐怖"}, {"n": "穿越", "v": "穿越"}, {"n": "农村", "v": "农村"}, {"n": "人物", "v": "人物"}, {"n": "商业", "v": "商业"}, {"n": "生活", "v": "生活"}, {"n": "其他", "v": "其他"}]}, {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}, {"n": "中国大陆", "v": "中国大陆"}, {"n": "中国香港", "v": "中国香港"}, {"n": "中国台湾", "v": "中国台湾"}, {"n": "美国", "v": "美国"}, {"n": "日本", "v": "日本"}, {"n": "韩国", "v": "韩国"}, {"n": "泰国", "v": "泰国"}, {"n": "英国", "v": "英国"}, {"n": "法国", "v": "法国"}, {"n": "德国", "v": "德国"}, {"n": "意大利", "v": "意大利"}]}, {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}, {"n": "2026", "v": "2026"}, {"n": "2025", "v": "2025"}, {"n": "2024", "v": "2024"}, {"n": "2023", "v": "2023"}, {"n": "2022", "v": "2022"}, {"n": "2021", "v": "2021"}, {"n": "2020", "v": "2020"}, {"n": "2019", "v": "2019"}, {"n": "2018", "v": "2018"}, {"n": "2017", "v": "2017"}, {"n": "2016", "v": "2016"}, {"n": "2015", "v": "2015"}, {"n": "2014", "v": "2014"}, {"n": "2013", "v": "2013"}, {"n": "2012", "v": "2012"}, {"n": "2011", "v": "2011"}, {"n": "2010", "v": "2010"}, {"n": "2009", "v": "2009"}, {"n": "2008", "v": "2008"}, {"n": "2007", "v": "2007"}, {"n": "2006", "v": "2006"}, {"n": "2005", "v": "2005"}, {"n": "2004", "v": "2004"}, {"n": "2003", "v": "2003"}, {"n": "2002", "v": "2002"}, {"n": "2001", "v": "2001"}, {"n": "2000", "v": "2000"}, {"n": "90年代", "v": "90年代"}, {"n": "80年代", "v": "80年代"}, {"n": "70年代", "v": "70年代"}, {"n": "更早", "v": "其他"}]}, {"key": "by", "name": "排序", "value": [{"n": "最新", "v": "time"}, {"n": "最热", "v": "hits_week"}, {"n": "评分", "v": "douban_score"}]}], "3": [{"key": "class", "name": "类型", "value": [{"n": "全部", "v": ""}, {"n": "真人秀", "v": "真人秀"}, {"n": "脱口秀", "v": "脱口秀"}, {"n": "喜剧", "v": "喜剧"}, {"n": "音乐", "v": "音乐"}, {"n": "爱情", "v": "爱情"}, {"n": "家庭", "v": "家庭"}, {"n": "歌舞", "v": "歌舞"}]}, {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}, {"n": "中国大陆", "v": "中国大陆"}, {"n": "港台", "v": "港台"}, {"n": "韩国", "v": "韩国"}, {"n": "欧美", "v": "欧美"}, {"n": "其他", "v": "其他"}]}, {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}, {"n": "2026", "v": "2026"}, {"n": "2025", "v": "2025"}, {"n": "2024", "v": "2024"}, {"n": "2023", "v": "2023"}, {"n": "2022", "v": "2022"}, {"n": "2021", "v": "2021"}, {"n": "2020", "v": "2020"}, {"n": "2019", "v": "2019"}, {"n": "2018", "v": "2018"}, {"n": "2017", "v": "2017"}, {"n": "2016", "v": "2016"}, {"n": "2015", "v": "2015"}, {"n": "2014", "v": "2014"}, {"n": "2013", "v": "2013"}, {"n": "2012", "v": "2012"}, {"n": "2011", "v": "2011"}, {"n": "2010", "v": "2010"}, {"n": "2009", "v": "2009"}, {"n": "2008", "v": "2008"}, {"n": "2007", "v": "2007"}, {"n": "2006", "v": "2006"}, {"n": "2005", "v": "2005"}, {"n": "2004", "v": "2004"}, {"n": "2003", "v": "2003"}, {"n": "2002", "v": "2002"}, {"n": "2001", "v": "2001"}, {"n": "2000", "v": "2000"}, {"n": "90年代", "v": "90年代"}, {"n": "80年代", "v": "80年代"}, {"n": "70年代", "v": "70年代"}, {"n": "更早", "v": "其他"}]}, {"key": "by", "name": "排序", "value": [{"n": "最新", "v": "time"}, {"n": "最热", "v": "hits_week"}, {"n": "评分", "v": "douban_score"}]}], "4": [{"key": "class", "name": "类型", "value": [{"n": "全部", "v": ""}, {"n": "少年", "v": "少年"}, {"n": "热血", "v": "热血"}, {"n": "科幻", "v": "科幻"}, {"n": "冒险", "v": "冒险"}, {"n": "动画", "v": "动画"}, {"n": "爱情", "v": "爱情"}, {"n": "奇幻", "v": "奇幻"}, {"n": "武侠", "v": "武侠"}, {"n": "悬疑", "v": "悬疑"}, {"n": "惊悚", "v": "惊悚"}, {"n": "剧情", "v": "剧情"}, {"n": "音乐", "v": "音乐"}, {"n": "恐怖", "v": "恐怖"}, {"n": "喜剧", "v": "喜剧"}, {"n": "儿童", "v": "儿童"}]}, {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}, {"n": "中国大陆", "v": "中国大陆"}, {"n": "日本", "v": "日本"}]}, {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}, {"n": "2026", "v": "2026"}, {"n": "2025", "v": "2025"}, {"n": "2024", "v": "2024"}, {"n": "2023", "v": "2023"}, {"n": "2022", "v": "2022"}, {"n": "2021", "v": "2021"}, {"n": "2020", "v": "2020"}, {"n": "2019", "v": "2019"}, {"n": "2018", "v": "2018"}, {"n": "2017", "v": "2017"}, {"n": "2016", "v": "2016"}, {"n": "2015", "v": "2015"}, {"n": "2014", "v": "2014"}, {"n": "2013", "v": "2013"}, {"n": "2012", "v": "2012"}, {"n": "2011", "v": "2011"}, {"n": "2010", "v": "2010"}, {"n": "2009", "v": "2009"}, {"n": "2008", "v": "2008"}, {"n": "2007", "v": "2007"}, {"n": "2006", "v": "2006"}, {"n": "2005", "v": "2005"}, {"n": "2004", "v": "2004"}, {"n": "2003", "v": "2003"}, {"n": "2002", "v": "2002"}, {"n": "2001", "v": "2001"}, {"n": "2000", "v": "2000"}, {"n": "90年代", "v": "90年代"}, {"n": "80年代", "v": "80年代"}, {"n": "70年代", "v": "70年代"}, {"n": "更早", "v": "其他"}]}, {"key": "by", "name": "排序", "value": [{"n": "最新", "v": "time"}, {"n": "最热", "v": "hits_week"}, {"n": "评分", "v": "douban_score"}]}], "26": [{"key": "class", "name": "类型", "value": [{"n": "全部", "v": ""}, {"n": "短剧", "v": "短剧"}]}, {"key": "area", "name": "地区", "value": [{"n": "全部", "v": ""}, {"n": "中国大陆", "v": "中国大陆"}]}, {"key": "year", "name": "年份", "value": [{"n": "全部", "v": ""}, {"n": "2026", "v": "2026"}, {"n": "2025", "v": "2025"}, {"n": "2024", "v": "2024"}, {"n": "2023", "v": "2023"}, {"n": "2022", "v": "2022"}, {"n": "2021", "v": "2021"}, {"n": "2020", "v": "2020"}, {"n": "2019", "v": "2019"}, {"n": "2018", "v": "2018"}, {"n": "2017", "v": "2017"}, {"n": "2016", "v": "2016"}, {"n": "2015", "v": "2015"}, {"n": "2014", "v": "2014"}]}, {"key": "by", "name": "排序", "value": [{"n": "最新", "v": "time"}, {"n": "最热", "v": "hits_week"}, {"n": "评分", "v": "douban_score"}]}]};

function hdrs() {
    return {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': HOST + '/'
    };
}

function fetchHtml(url, timeout) {
    try {
        var r = req(url, { headers: hdrs(), timeout: timeout || 15000 });
        var c = (r && r.content) || '';
        return c.length > 100 ? c : '';
    } catch (e) {
        return '';
    }
}

function fixUrl(u) {
    if (!u) return '';
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return HOST + u;
    return u;
}

function decodeEntities(s) {
    return (s || '').replace(/&nbsp;/g, ' ').replace(/&ensp;/g, '').replace(/&emsp;/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function cleanText(s) {
    return decodeEntities((s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
}

function getAttr(tag, name) {
    var m = tag.match(new RegExp(name + '\\s*=\\s*"([^"]*)"', 'i'));
    if (m) return m[1];
    m = tag.match(new RegExp(name + "\\s*=\\s*'([^']*)'", 'i'));
    return m ? m[1] : '';
}

function isVideoFormat(url) {
    if (!url) return false;
    var u = url.split('?')[0].split('#')[0].toLowerCase();
    return /\.(m3u8|mp4|flv|ts|mkv|avi|mov|webm|mpd)$/.test(u);
}

// 列表: 锚驱动 /voddetail/{id}
function parseList(html) {
    var out = [], seen = {};
    if (!html) return out;
    var re = /<a\b[^>]*href\s*=\s*"[^"]*?\/voddetail\/(\d+)\.html"[^>]*>/gi;
    var matches = [], m;
    while ((m = re.exec(html)) !== null) matches.push({ id: m[1], tag: m[0], idx: m.index });
    for (var i = 0; i < matches.length; i++) {
        var cur = matches[i];
        if (seen[cur.id]) continue;
        var to = i < matches.length - 1 ? matches[i + 1].idx : Math.min(html.length, cur.idx + 1500);
        var block = html.substring(cur.idx, to);
        var name = getAttr(cur.tag, 'title');
        if (!name) {
            var tm = /<h3[^>]*class\s*=\s*"[^"]*card-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i.exec(block);
            if (tm) name = cleanText(tm[1]);
        }
        var im = /<img\b[^>]*>/i.exec(block);
        if (!name && im) name = getAttr(im[0], 'alt');
        if (!name) continue;
        var pic = '';
        if (im) {
            pic = getAttr(im[0], 'data-src') || getAttr(im[0], 'src');
            if (pic && pic.indexOf('load') !== -1) pic = getAttr(im[0], 'data-src') || '';
            pic = fixUrl(pic);
        }
        var remark = '';
        var bm = /<span[^>]*class\s*=\s*"[^"]*badge[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(block);
        if (bm) remark = cleanText(bm[1]);
        seen[cur.id] = 1;
        out.push({ vod_id: cur.id, vod_name: decodeEntities(name).replace(/^\s+|\s+$/g, ''), vod_pic: pic, vod_remarks: remark });
    }
    return out;
}

function pagecount(html, def) {
    var total = 0, m;
    var re = /\/vodshow\/[\d\-]+-(\d+)\.html/g;
    while ((m = re.exec(html)) !== null) {
        var n = parseInt(m[1], 10);
        if (n > total) total = n;
    }
    return total || def || 1;
}

function buildCategoryUrl(tid, pg, extend) {
    var area = '', by = '', cls = '', year = '';
    if (extend && typeof extend === 'object') {
        area = extend.area || '';
        by = extend.by || '';
        cls = extend['class'] || '';
        year = extend.year || '';
    }
    var segs = [String(tid), area, by, cls, '', '', '', '', String(pg), '', '', year];
    var enc = [];
    for (var i = 0; i < segs.length; i++) enc.push(encodeURIComponent(segs[i]));
    return HOST + '/vodshow/' + enc.join('-') + '.html';
}

// base64 → utf8字符串 (MacCMS encrypt:2 解密用)
var B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64ToUtf8(s) {
    s = (s || '').replace(/[^A-Za-z0-9+\/=]/g, '');
    while (s.length % 4) s += '=';
    var bytes = [], i = 0;
    while (i < s.length) {
        var e1 = B64C.indexOf(s.charAt(i++));
        var e2 = B64C.indexOf(s.charAt(i++));
        var c3 = s.charAt(i++), c4 = s.charAt(i++);
        var e3 = c3 === '=' ? 64 : B64C.indexOf(c3);
        var e4 = c4 === '=' ? 64 : B64C.indexOf(c4);
        if (e1 < 0 || e2 < 0) return '';
        var n = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
        bytes.push((n >> 16) & 255);
        if (e3 !== 64) bytes.push((n >> 8) & 255);
        if (e4 !== 64) bytes.push(n & 255);
    }
    var out = '', k = 0;
    while (k < bytes.length) {
        var b = bytes[k++];
        if (b < 128) out += String.fromCharCode(b);
        else if (b < 224) out += String.fromCharCode(((b & 31) << 6) | (bytes[k++] & 63));
        else if (b < 240) out += String.fromCharCode(((b & 15) << 12) | ((bytes[k++] & 63) << 6) | (bytes[k++] & 63));
        else { var cp = ((b & 7) << 18) | ((bytes[k++] & 63) << 12) | ((bytes[k++] & 63) << 6) | (bytes[k++] & 63); cp -= 0x10000; out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023)); }
    }
    return out;
}

// MacCMS player_data url 解密: encrypt 0原文 1=urlencode 2=base64+urlencode
function decryptPlayUrl(config) {
    var u = String(config.url || '');
    var enc = parseInt(config.encrypt, 10) || 0;
    if (enc === 1) {
        try { u = decodeURIComponent(u); } catch (e) { }
    } else if (enc === 2) {
        u = b64ToUtf8(u);
        if (u.indexOf('%') !== -1) { try { u = decodeURIComponent(u); } catch (e) { } }
    }
    return u.replace(/^\s+|\s+$/g, '');
}

// player_xxxx={...} 平衡括号提取
function extractPlayerJson(html, startIdx) {
    var start = html.indexOf('{', startIdx);
    if (start < 0) return null;
    var depth = 0, inStr = false, esc = false, q = '';
    for (var i = start; i < html.length; i++) {
        var c = html.charAt(i);
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === q) inStr = false;
        } else {
            if (c === '"' || c === "'") { inStr = true; q = c; }
            else if (c === '{') depth++;
            else if (c === '}') {
                depth--;
                if (depth === 0) {
                    try { return JSON.parse(html.substring(start, i + 1)); } catch (e) { return null; }
                }
            }
        }
    }
    return null;
}

// ================= 接口 =================
function homeContent(filter) {
    return {
        'class': [
            { type_id: '1', type_name: '电影' },
            { type_id: '2', type_name: '电视剧' },
            { type_id: '3', type_name: '综艺' },
            { type_id: '4', type_name: '动漫' },
            { type_id: '26', type_name: '短剧' }
        ],
        filters: FILTERS,
        list: homeVideoContent().list,
        parse: 0,
        jx: 0
    };
}

function homeVideoContent() {
    var html = fetchHtml(HOST + '/');
    var vlist = parseList(html);
    if (!vlist.length) {
        html = fetchHtml(HOST + '/vodshow/1-----------.html');
        vlist = parseList(html);
    }
    return { list: vlist.slice(0, 30), parse: 0, jx: 0 };
}

function categoryContent(tid, pg, filter, extend) {
    var page = parseInt(pg, 10) > 0 ? parseInt(pg, 10) : 1;
    try {
        if (typeof extend === 'string') {
            try { extend = extend ? JSON.parse(extend) : {}; } catch (e) { extend = {}; }
        }
        if (!extend || typeof extend !== 'object') extend = {};
        var html = fetchHtml(buildCategoryUrl(tid, page, extend));
        var vlist = parseList(html);
        var pc = pagecount(html, vlist.length ? page : 1);
        return { list: vlist, page: page, pagecount: pc, limit: vlist.length || 40, total: vlist.length ? pc * vlist.length : 0 };
    } catch (e) {
        return { list: [], page: page, pagecount: 1, limit: 40, total: 0 };
    }
}

function detailContent(ids) {
    try {
        var vid = String(ids).split(',')[0].replace(/^\s+|\s+$/g, '');
        var dm = /(\d+)/.exec(vid);
        if (!dm) return { list: [], parse: 0, jx: 0 };
        vid = dm[1];

        var urlsToTry = [HOST + '/voddetail/' + vid + '.html', HOST + '/voddetail/' + vid + '/', HOST + '/detail/' + vid + '.html'];
        var html = '';
        for (var u = 0; u < urlsToTry.length; u++) {
            html = fetchHtml(urlsToTry[u]);
            if (html && (html.indexOf('vodplay') !== -1 || html.indexOf('播放') !== -1)) break;
            html = '';
        }
        if (!html) return { list: [], parse: 0, jx: 0 };

        // 播放链接: 聚合站详情页直接包含 vodplay 链接
        var playLinks = [], seenL = {};
        var reL = /href="([^"]*vodplay[^"]*)"/g;
        var lm;
        while ((lm = reL.exec(html)) !== null) {
            var pu = lm[1];
            if (pu.indexOf('http') !== 0) pu = fixUrl(pu);
            if (!seenL[pu]) { seenL[pu] = 1; playLinks.push(pu); }
        }
        if (!playLinks.length) {
            var reF = /<iframe[^>]*src="([^"]*)"/g;
            while ((lm = reF.exec(html)) !== null) {
                var fu = lm[1];
                if (fu.indexOf('player') !== -1 || fu.indexOf('play') !== -1) {
                    if (fu.indexOf('http') !== 0) fu = fixUrl(fu);
                    if (!seenL[fu]) { seenL[fu] = 1; playLinks.push(fu); }
                }
            }
        }

        var name = '';
        var nm = /<h1[^>]*>([^<]+)<\/h1>/.exec(html) || /<title>([^<]+)<\/title>/.exec(html);
        if (nm) name = decodeEntities(nm[1]).replace(/^\s+|\s+$/g, '');
        name = name.replace(/\s*[-_|]\s*开心影院.*$/, '').replace(/\s*\(\d{4}\)\s*$/, '').replace(/^\s+|\s+$/g, '');
        if (!name) name = '影片' + vid;

        var pic = '';
        var pm = /<img[^>]*data-src="([^"]*)"[^>]*class="[^"]*poster[^"]*"/.exec(html) || /<img[^>]*src="([^"]*)"[^>]*class="[^"]*poster[^"]*"/.exec(html);
        if (pm) pic = fixUrl(pm[1]);

        var content = '';
        var cm = /<div[^>]*class="[^"]*introduction[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(html);
        if (cm) content = cleanText(cm[1]).slice(0, 500);
        if (!content) {
            var mm = /<meta[^>]+property="og:description"[^>]*>/i.exec(html) || /<meta[^>]+name="description"[^>]*>/i.exec(html);
            if (mm) {
                content = decodeEntities(getAttr(mm[0], 'content'));
                content = content.replace(/^.*?剧情(?:简介)?[：:]/, '').replace(/^\s+|\s+$/g, '').slice(0, 500);
            }
        }
        content = PREFIX + (content || '暂无简介');

        var playFrom, playUrl;
        if (playLinks.length) {
            var eps = [];
            for (var i = 0; i < playLinks.length; i++) {
                var epName = playLinks.length > 1 ? ('第' + (i + 1) + '集') : '正片';
                eps.push(epName + '$' + playLinks[i]);
            }
            playFrom = '默认线路';
            playUrl = eps.join('#');
        } else {
            playFrom = '默认线路';
            playUrl = '暂无播放地址$' + vid;
        }

        return {
            list: [{
                vod_id: vid,
                vod_name: name,
                vod_pic: pic,
                vod_content: content,
                vod_play_from: playFrom,
                vod_play_url: playUrl
            }],
            parse: 0, jx: 0
        };
    } catch (e) {
        return { list: [], parse: 0, jx: 0 };
    }
}

function playerContent(flag, id, vipFlags) {
    var playUrl = String(id).indexOf('http') === 0 ? String(id) : fixUrl(String(id));
    var header = { 'User-Agent': UA, 'Referer': HOST + '/' };

    if (isVideoFormat(playUrl)) {
        return { parse: 0, url: playUrl, playUrl: '', header: header };
    }
    var result = { parse: 1, url: playUrl, playUrl: '', header: header };
    try {
        var html = fetchHtml(playUrl, 10000);
        if (html) {
            // 优先 player_data / player_aaaa JSON (站内url带\/转义, 直接正则扫不到)
            var paIdx = html.search(/player_(?:data|aaaa)\s*=/);
            if (paIdx >= 0) {
                var config = extractPlayerJson(html, paIdx);
                if (config && config.url) {
                    var real = decryptPlayUrl(config);
                    if (real) {
                        if (isVideoFormat(real)) return { parse: 0, url: real, playUrl: '', header: header };
                        result.url = real;
                    }
                }
            }
            var m8 = /(https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/.exec(html);
            if (m8) return { parse: 0, url: m8[1], playUrl: '', header: header };
            var m4 = /(https?:\/\/[^\s"'<>]+\.mp4[^\s"'<>]*)/.exec(html);
            if (m4) return { parse: 0, url: m4[1], playUrl: '', header: header };
        }
    } catch (e) { }
    return result;
}

function searchContent(key, quick, pg) {
    var page = parseInt(pg, 10) > 0 ? parseInt(pg, 10) : 1;
    try {
        var kw = String(key || '').replace(/^\s+|\s+$/g, '');
        if (!kw) return { list: [], page: page, pagecount: 1, limit: 20, total: 0 };
        // 时间戳守卫: 1.5s 节流 (QuickJS无法sleep)
        var now = Date.now();
        if (now - _lastSearch < 1500) return { list: [], page: page, pagecount: 1, limit: 20, total: 0 };
        _lastSearch = now;
        var url = HOST + '/index.php/ajax/suggest?mid=1&wd=' + encodeURIComponent(kw) + '&limit=20&page=' + page;
        var r = req(url, { headers: hdrs(), timeout: 15000 });
        var data = JSON.parse((r && r.content) || '{}');
        var vlist = [];
        var items = data.list || [];
        for (var i = 0; i < items.length; i++) {
            vlist.push({
                vod_id: 'voddetail/' + (items[i].id || '') + '.html',
                vod_name: items[i].name || '',
                vod_pic: fixUrl(items[i].pic || ''),
                vod_remarks: ''
            });
        }
        var pc = data.pagecount || (vlist.length ? 1 : 0);
        return { list: vlist, page: page, pagecount: pc, limit: vlist.length || 20, total: pc * (vlist.length || 20) };
    } catch (e) {
        return { list: [], page: page, pagecount: 1, limit: 20, total: 0 };
    }
}

var spider = {
    init: function (extend) {
        try {
            if (extend && typeof extend === 'string' && extend.indexOf('http') === 0) {
                HOST = extend.replace(/\/+$/, '');
            }
        } catch (e) { }
    },
    home: function (filter) { return JSON.stringify(homeContent(filter)); },
    homeVod: function () { return JSON.stringify(homeVideoContent()); },
    category: function (tid, pg, filter, extend) { return JSON.stringify(categoryContent(tid, pg, filter, extend)); },
    detail: function (ids) { return JSON.stringify(detailContent(ids)); },
    play: function (flag, id, vipFlags) { return JSON.stringify(playerContent(flag, id, vipFlags)); },
    search: function (key, quick, pg) { return JSON.stringify(searchContent(key, quick, pg)); }
};

export default spider;
