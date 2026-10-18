/**
 * 蝴蝶影视 TVBox QuickJS 爬虫
 * 移植自 蝴蝶.py：12 路采集 API 聚合 + 4 路解析器链 + 跨源线路聚合 + 画质分级排序
 * QuickJS 无线程，跨源搜索/聚合改为按画质优先级顺序串行探测，凑满 9 条线路即止
 * ext 可传 JSON 字符串：{"site":"源名","sort":"quality|playable"}
 */

var UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';
var BRAND = '蝴蝶影视';
var INTRO_PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';
var CARD_STYLE = { type: 'rect', ratio: 1.78 };

var SOURCES = [
    { name: '非凡', q: 'HD', kind: 'direct', parser: '',
      api: 'https://api.ffzyapi.com/api.php/provide/vod/from/ffm3u8?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://api.ffzyapi.com/api.php/provide/vod/from/ffm3u8?ac=detail&ids=[ID]' },
    { name: '极速', q: 'HD', kind: 'direct', parser: '',
      api: 'https://jszyapi.com/api.php/provide/vod/from/jsm3u8?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://jszyapi.com/api.php/provide/vod/from/jsm3u8?ac=detail&ids=[ID]' },
    { name: '豪华', q: 'HD', kind: 'direct', parser: '',
      api: 'https://hhzyapi.com/api.php/provide/vod/from/hhm3u8?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://hhzyapi.com/api.php/provide/vod/from/hhm3u8?ac=detail&ids=[ID]' },
    { name: '速播', q: 'HD', kind: 'direct', parser: '',
      api: 'https://subocaiji.com/api.php/provide/vod/from/subm3u8?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://subocaiji.com/api.php/provide/vod/from/subm3u8?ac=detail&ids=[ID]' },
    { name: '天堂', q: 'HD', kind: 'direct', parser: '',
      api: 'http://caiji.dyttzyapi.com/api.php/provide/vod/from/dyttm3u8?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'http://caiji.dyttzyapi.com/api.php/provide/vod/from/dyttm3u8?ac=detail&ids=[ID]' },
    { name: '极影4K', q: '4K', kind: 'parse', parser: '175.24.181.180', token: 'JYY',
      api: 'http://101.201.171.207:802/api.php/provide/vod/?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'http://101.201.171.207:802/api.php/provide/vod/?ac=detail&ids=[ID]' },
    { name: '绅士官采', q: 'HD', kind: 'parse', parser: '', token: '',
      api: 'https://cj.jusj.top/api.php/provide/vod/?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://cj.jusj.top/api.php/provide/vod/?ac=detail&ids=[ID]' },
    { name: '绅4K·P', q: '4K', kind: 'parse', parser: 'jx.meilinvps.com', token: '',
      api: 'https://cms.meilinvps.com/api.php/provide/vod/?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://cms.meilinvps.com/api.php/provide/vod/?ac=detail&ids=[ID]' },
    { name: '绅4K·C', q: '4K', kind: 'parse', parser: '123jx.vip', token: 'zijian',
      api: 'https://cms.123jx.vip/api.php/provide/vod/?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://cms.123jx.vip/api.php/provide/vod/?ac=detail&ids=[ID]' },
    { name: '绅2K·P', q: '2K', kind: 'parse', parser: 'tvapp.eu.org', token: 'co',
      api: 'http://down-hk1.1ljx.com:10800/c_api/co_cj/?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'http://down-hk1.1ljx.com:10800/c_api/co_cj/?ac=detail&ids=[ID]' },
    { name: '绅4K·E', q: '4K', kind: 'parse', parser: '175.24.181.180', token: 'CO4K',
      api: 'https://co4k.1ljx.com:32010/c_api/co4k_cj?ac=detail&pg=[Page]&wd=[Query]',
      api2: 'https://co4k.1ljx.com:32010/c_api/co4k_cj?ac=detail&ids=[ID]' },
    { name: '灵虎', q: 'HD', kind: 'parse', parser: '', token: '',
      api: 'https://app7.555618.xyz/api.php/getappapi.index/searchList',
      api2: '' }
];

var PARSERS = [
    { name: '组豪富英', api: 'https://coffee-5c93e1f751eb.edge.tvapp.eu.org:31000/api/?key=6f8622b2-8402-43c9-ae29-0adaa292bc71&url=' },
    { name: '组4K·P', api: 'https://jx.meilinvps.com/api/?key=7dba17e4cc9b887faf7afaf9a20fd391&url=' },
    { name: '组4K·C', api: 'https://vip1.123jx.vip/api/?key=f60311e9bc7c1eac9dcaf5e336647b65&url=' },
    { name: '组C4K·E', api: 'http://175.24.181.180:5000/api/jiexi/common?Key=Dg3tqWmzSgcKGlZY2c&url=' }
];

var RANK = { '4K': 5, '2K': 4, '1080P': 3, '720P': 2, 'HD': 1, '': 0 };

var STANDARD_TABS = [
    { id: 'movie', name: '电影', exact: ['电影', '电影片'], first_subs: ['动作片', '动作', '喜剧片', '剧情片'] },
    { id: 'tv', name: '电视剧', exact: ['电视剧', '连续剧', '剧集'], first_subs: ['国产剧', '国产', '欧美剧', '香港剧'] },
    { id: 'va', name: '综艺', exact: ['综艺', '综艺片', '大陆综艺'], first_subs: ['大陆综艺', '港台综艺', '日韩综艺'] },
    { id: 'ct', name: '动漫', exact: ['动漫', '动漫片', '动画片'], first_subs: ['国产动漫', '日本动漫', '欧美动漫', '番剧'] },
    { id: 'short', name: '短剧', exact: ['短剧', '微短剧', '爽剧'], first_subs: ['微短剧', '古装短剧', '都市短剧'] },
    { id: 'doc', name: '纪录片', exact: ['纪录片', '记录片', '纪实'], first_subs: ['历史', '自然', '人物'] }
];

var SUB_CLASSES = {
    movie: ['全部', '动作片', '喜剧片', '爱情片', '科幻片', '恐怖片', '剧情片', '战争片', '惊悚片', '犯罪片', '悬疑片', '动画片'],
    tv: ['全部', '国产剧', '香港剧', '台湾剧', '韩国剧', '日本剧', '欧美剧', '泰国剧', '海外剧'],
    va: ['全部', '大陆综艺', '港台综艺', '日韩综艺', '欧美综艺', '真人秀', '脱口秀'],
    ct: ['全部', '国产动漫', '日本动漫', '欧美动漫', '海外动漫', '热血', '科幻', '恋爱'],
    short: ['全部', '微短剧', '爽剧', '古装短剧', '都市短剧', '反转短剧'],
    doc: ['全部', '历史', '自然', '地理', '人物', '军事', '探索']
};

var AREAS = ['', '大陆', '香港', '台湾', '美国', '韩国', '日本', '泰国', '英国', '法国', '其它'];
var YEARS = ['', '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2010-2016', '更早'];
var SORTS = [
    { n: '按更新', v: 'time' },
    { n: '按热度', v: 'hits' },
    { n: '按评分', v: 'score' }
];

var _prefer = '';
var _sortMode = 'quality';
var _homeCache = { t: 0, data: null };
var _classMaps = {};

function _headers(extra) {
    var h = { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Accept-Encoding': 'identity' };
    if (extra) { for (var k in extra) h[k] = extra[k]; }
    return h;
}

function _get(url, timeoutMs, extraHeaders) {
    try {
        var res = req(url, { method: 'get', headers: _headers(extraHeaders), timeout: timeoutMs || 12000 });
        if (!res || !res.content) return '';
        return res.content;
    } catch (e) {
        return '';
    }
}

function _json(url, timeoutMs) {
    var txt = _get(url, timeoutMs);
    if (!txt) return null;
    try {
        return JSON.parse(txt);
    } catch (e) {
        var m = /\{[\s\S]*\}/.exec(txt);
        if (m) {
            try { return JSON.parse(m[0]); } catch (e2) { return null; }
        }
        return null;
    }
}

function _fill(tpl, page, query, tid) {
    var u = tpl.replace('[Page]', String(page))
               .replace('[Query]', query ? encodeURIComponent(query) : '')
               .replace('[ID]', String(tid || ''));
    if (tpl.indexOf('[Query]') < 0 && query) u += '&wd=' + encodeURIComponent(query);
    return u;
}

function _formatRemarks(meta) {
    var clean = String(meta || '').replace(/[\r\n\t]+/g, ' ').trim();
    return clean ? (BRAND + ' | ' + clean) : BRAND;
}

function _fixPic(pic) {
    var p = (pic || '').trim();
    if (!p) return 'https://dummyimage.com/600x338/222222/ffffff.png&text=NO_COVER';
    if (p.indexOf('puui.qpic.cn') >= 0) return p + '@Referer=https://v.qq.com/';
    if (p.indexOf('hdslb.com') >= 0) return p + '@Referer=https://www.bilibili.com/';
    if (p.indexOf('hitv.com') >= 0) return p + '@Referer=https://www.mgtv.com/';
    if (p.indexOf('iqiyipic.com') >= 0) return p + '@Referer=https://www.iqiyi.com/';
    if (p.indexOf('youku.com') >= 0) return p + '@Referer=https://www.youku.com/';
    return p;
}

function _vodDict(it, src) {
    var year = String(it.vod_year || '').trim();
    var remarks = it.vod_remarks || '';
    var meta = (year + ' ' + remarks).trim();
    return {
        vod_id: src.name + '@' + it.vod_id,
        vod_name: (it.vod_name || '').trim(),
        vod_pic: _fixPic(it.vod_pic || it.vod_pic_thumb || ''),
        vod_remarks: _formatRemarks(meta),
        vod_year: year,
        type_name: it.type_name || '',
        style: CARD_STYLE
    };
}

function _splitGroups(fromS, urlS) {
    var fs = String(fromS || '').split('$$$');
    for (var i = 0; i < fs.length; i++) fs[i] = fs[i].trim();
    var us = String(urlS || '').split('$$$');
    var out = [];
    for (var j = 0; j < us.length; j++) {
        if (!us[j] || !us[j].trim()) continue;
        out.push([j < fs.length ? fs[j] : '', us[j].trim()]);
    }
    if (out.length === 0) out.push(['', String(urlS || '')]);
    return out;
}

function _tier(src, note, sample) {
    var best = src.q || 'HD';
    var up = ((note || '') + ' ' + (sample || '') + ' ' + (src.name || '')).toUpperCase();
    var pairs = [['4K', '4K'], ['2160P', '4K'], ['2K', '2K'], ['1440P', '2K'],
                 ['1080P', '1080P'], ['720P', '720P'], ['FHD', '1080P'], ['HD', 'HD']];
    for (var i = 0; i < pairs.length; i++) {
        var key = pairs[i][0], tag = pairs[i][1];
        if (up.indexOf(key) >= 0 && (RANK[tag] || 0) > (RANK[best] || 0)) best = tag;
    }
    return best;
}

function _isDirect(sample) {
    return /\.(m3u8|mp4|flv|mkv)(\?|$)/i.test(sample || '');
}

function _norm(t) {
    return String(t || '').replace(/[\s\-_·:：,，.。()（）\[\]【】!！?？'"]+/g, '').toLowerCase();
}

function _score(want, got, wy, gy) {
    var a = _norm(want), b = _norm(got);
    if (!a || !b) return -1;
    var s;
    if (a === b) s = 100;
    else if (b.indexOf(a) === 0 || a.indexOf(b) === 0) s = 85;
    else if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) s = 70;
    else return -1;
    if (wy && gy) {
        var dy = Math.abs(parseInt(wy, 10) - parseInt(gy, 10));
        if (!isNaN(dy)) {
            if (dy === 0) s += 8;
            else if (dy <= 1) s += 4;
            else s -= 25;
        }
    }
    return s;
}

function _ordered() {
    if (_prefer) {
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].name === _prefer) {
                return [SOURCES[i]].concat(SOURCES.slice(0, i), SOURCES.slice(i + 1));
            }
        }
    }
    return SOURCES;
}

function _splitId(vid) {
    var s = String(vid);
    var at = s.indexOf('@');
    if (at >= 0) {
        var name = s.substring(0, at), rest = s.substring(at + 1);
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].name === name) return [SOURCES[i], rest];
        }
        return [SOURCES[0], rest];
    }
    return [SOURCES[0], s];
}

function _loadSourceClasses(src) {
    if (_classMaps[src.name]) return _classMaps[src.name];
    var u = src.api.replace('[Page]', '1').replace('[Query]', '').replace('&wd=', '');
    u = u.replace('ac=detail', 'ac=list');
    var d = _json(u, 8000);
    var classes = (d && d['class']) || [];

    var tabToTid = {}, tabToFirstSub = {}, subNameToTid = {};
    var names = [];
    for (var i = 0; i < classes.length; i++) {
        var cid = String(classes[i].type_id || '');
        var cname = String(classes[i].type_name || '').trim();
        if (!cid || !cname) continue;
        subNameToTid[cname] = cid;
        names.push(cname);
        for (var t = 0; t < STANDARD_TABS.length; t++) {
            var tab = STANDARD_TABS[t];
            if (!(tab.id in tabToTid) && tab.exact.indexOf(cname) >= 0) {
                tabToTid[tab.id] = cid;
            }
        }
    }
    for (var t2 = 0; t2 < STANDARD_TABS.length; t2++) {
        var tab2 = STANDARD_TABS[t2];
        for (var c = 0; c < tab2.first_subs.length; c++) {
            var cand = tab2.first_subs[c];
            for (var n = 0; n < names.length; n++) {
                if (cand === names[n] || names[n].indexOf(cand) >= 0) {
                    tabToFirstSub[tab2.id] = subNameToTid[names[n]];
                    break;
                }
            }
            if (tab2.id in tabToFirstSub) break;
        }
    }
    for (var t3 = 0; t3 < STANDARD_TABS.length; t3++) {
        var tab3 = STANDARD_TABS[t3];
        if (!(tab3.id in tabToTid) && (tab3.id in tabToFirstSub)) {
            tabToTid[tab3.id] = tabToFirstSub[tab3.id];
        }
    }
    _classMaps[src.name] = [tabToTid, tabToFirstSub, subNameToTid];
    return _classMaps[src.name];
}

function _mkLines(src, item, score) {
    var lines = [];
    var pu = item.vod_play_url || '';
    var pf = item.vod_play_from || '';
    var groups = _splitGroups(pf, pu);
    for (var i = 0; i < groups.length; i++) {
        var note = groups[i][0], grp = groups[i][1];
        var sample = '';
        var m = /\$([^$#]+)/.exec(grp);
        if (m) sample = m[1];
        var tier = _tier(src, note, sample);
        var direct = _isDirect(sample);
        lines.push({ nm: tier + '·' + src.name, grp: grp, tier: tier, direct: direct, score: score });
    }
    return lines;
}

function init(extend) {
    var cfg = null;
    try {
        if (extend && typeof extend === 'object') cfg = extend;
        else if (typeof extend === 'string' && extend.trim().charAt(0) === '{') cfg = JSON.parse(extend);
    } catch (e) { cfg = null; }
    if (cfg) {
        _prefer = cfg.site || '';
        _sortMode = String(cfg.sort || 'quality').toLowerCase();
    }
}

function home(filter) {
    var classes = [];
    for (var i = 0; i < STANDARD_TABS.length; i++) {
        classes.push({ type_id: STANDARD_TABS[i].id, type_name: STANDARD_TABS[i].name });
    }
    var siteVals = [{ n: '默认最优', v: '' }];
    for (var s = 0; s < SOURCES.length; s++) siteVals.push({ n: SOURCES[s].name, v: SOURCES[s].name });

    var filters = {};
    for (var t = 0; t < STANDARD_TABS.length; t++) {
        var tid = STANDARD_TABS[t].id;
        var subItems = SUB_CLASSES[tid] || ['全部'];
        var subVals = [];
        for (var si = 0; si < subItems.length; si++) {
            subVals.push({ n: subItems[si], v: subItems[si] === '全部' ? '' : subItems[si] });
        }
        var areaVals = [], yearVals = [];
        for (var a = 0; a < AREAS.length; a++) areaVals.push({ n: AREAS[a] || '全部', v: AREAS[a] });
        for (var y = 0; y < YEARS.length; y++) yearVals.push({ n: YEARS[y] || '全部', v: YEARS[y] });
        filters[tid] = [
            { key: 'sub', name: '剧情', init: '', value: subVals },
            { key: 'site', name: '线路', init: '', value: siteVals },
            { key: 'area', name: '地区', init: '', value: areaVals },
            { key: 'year', name: '年份', init: '', value: yearVals },
            { key: 'by', name: '排序', init: 'time', value: SORTS }
        ];
    }
    var lst = JSON.parse(homeVod()).list;
    return JSON.stringify({ 'class': classes, filters: filters, list: lst });
}

function homeVod() {
    var now = Date.now();
    if (_homeCache.data && now - _homeCache.t < 600000) return _homeCache.data;
    var lst = [];
    var ordered = _ordered();
    for (var i = 0; i < ordered.length; i++) {
        var src = ordered[i];
        var d = _json(_fill(src.api, 1, ''), 10000);
        if (d && d.list && d.list.length) {
            for (var j = 0; j < d.list.length && j < 20; j++) lst.push(_vodDict(d.list[j], src));
            break;
        }
    }
    _homeCache = { t: now, data: JSON.stringify({ list: lst }) };
    return _homeCache.data;
}

function category(tid, pg, filter, extend) {
    var ext = {};
    try {
        if (extend && typeof extend === 'object') ext = extend;
        else if (typeof extend === 'string' && extend) ext = JSON.parse(extend);
    } catch (e) { ext = {}; }
    var page = /^\d+$/.test(String(pg)) ? parseInt(pg, 10) : 1;

    var src = _ordered()[0];
    var wantSite = ext.site || '';
    if (wantSite) {
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].name === wantSite) { src = SOURCES[i]; break; }
        }
    }

    var maps = _loadSourceClasses(src);
    var tabToTid = maps[0], tabToFirstSub = maps[1], subNameToTid = maps[2];

    var realT = '';
    var subName = ext.sub || '';
    if (subName) {
        if (subName in subNameToTid) {
            realT = subNameToTid[subName];
        } else {
            for (var k in subNameToTid) {
                if (k.indexOf(subName) >= 0 || subName.indexOf(k) >= 0) { realT = subNameToTid[k]; break; }
            }
        }
    } else {
        realT = tabToTid[String(tid)] || '';
    }

    function fetchPage(targetT) {
        var u = _fill(src.api, page, '');
        if (targetT) u += '&t=' + targetT;
        else if (subName) u += '&class=' + encodeURIComponent(subName);
        if (ext.area) u += '&area=' + encodeURIComponent(String(ext.area));
        if (ext.year) u += '&year=' + encodeURIComponent(String(ext.year));
        if (ext.by) u += '&by=' + encodeURIComponent(String(ext.by));
        return _json(u, 12000);
    }

    var d = fetchPage(realT);
    if (!(d && d.list && d.list.length)) {
        var fb = tabToFirstSub[String(tid)] || '';
        if (fb && fb !== realT) d = fetchPage(fb);
    }
    if (!(d && d.list && d.list.length)) {
        d = _json(_fill(src.api, page, ''), 12000);
    }

    var lst = [];
    if (d && d.list) {
        for (var j = 0; j < d.list.length; j++) lst.push(_vodDict(d.list[j], src));
    }
    var pc = 1;
    if (d && d.pagecount) {
        pc = parseInt(d.pagecount, 10);
        if (isNaN(pc)) pc = 1;
    }
    return JSON.stringify({
        page: page,
        pagecount: Math.max(pc, page),
        limit: lst.length || 20,
        total: (d && d.total) || lst.length,
        list: lst
    });
}

function detail(ids) {
    var vid = Array.isArray(ids) ? String(ids[0]) : String(ids);
    var sp = _splitId(vid);
    var src = sp[0], real = sp[1];
    var d = src.api2 ? _json(src.api2.replace('[ID]', real), 15000) : null;
    if (!d || !d.list || !d.list.length) return JSON.stringify({ list: [] });
    var main = d.list[0];
    var name = main.vod_name || '';
    var year = String(main.vod_year || '');

    var lines = _mkLines(src, main, 100);

    // 跨源聚合：按画质优先级顺序串行探测，凑满 9 条线路即止
    var probes = [];
    for (var i = 0; i < SOURCES.length; i++) {
        var s = SOURCES[i];
        if (s.name === src.name || !s.api2) continue;
        probes.push(s);
    }
    probes.sort(function (a, b) { return (RANK[b.q] || 0) - (RANK[a.q] || 0); });

    var probed = 0;
    var t0 = Date.now();
    for (var p = 0; p < probes.length && lines.length < 9 && probed < 5; p++) {
        if (Date.now() - t0 > 20000) break; // 聚合时间预算
        var ps = probes[p];
        probed++;
        try {
            var r = _json(_fill(ps.api, 1, name), 5000);
            if (!r || !r.list) continue;
            var best = null, bs = 0;
            for (var j = 0; j < r.list.length && j < 20; j++) {
                var it = r.list[j];
                var sc = _score(name, it.vod_name || '', year, String(it.vod_year || ''));
                if (sc > bs) { bs = sc; best = it; }
            }
            if (best === null || bs < 70) continue;
            var det = _json(ps.api2.replace('[ID]', String(best.vod_id)), 5000);
            if (!det || !det.list || !det.list.length) continue;
            var pu = det.list[0].vod_play_url || '';
            if (!pu) continue;
            var more = _mkLines(ps, { vod_play_from: det.list[0].vod_play_from || '', vod_play_url: pu }, bs);
            for (var m2 = 0; m2 < more.length; m2++) lines.push(more[m2]);
        } catch (e) {}
    }

    if (_sortMode === 'playable') {
        lines.sort(function (x, y) {
            return (x.direct ? 0 : 1) - (y.direct ? 0 : 1) || (RANK[y.tier] || 0) - (RANK[x.tier] || 0) || y.score - x.score;
        });
    } else {
        lines.sort(function (x, y) {
            return (RANK[y.tier] || 0) - (RANK[x.tier] || 0) || (x.direct ? 0 : 1) - (y.direct ? 0 : 1) || y.score - x.score;
        });
    }
    lines = lines.slice(0, 9);

    var froms = [], urls = [];
    for (var l = 0; l < lines.length; l++) {
        var ln = lines[l];
        var eps = [];
        var segs = String(ln.grp || '').split('#');
        for (var g = 0; g < segs.length; g++) {
            var seg = segs[g].trim();
            if (!seg) continue;
            var t, u;
            var di = seg.indexOf('$');
            if (di >= 0) { t = seg.substring(0, di); u = seg.substring(di + 1); }
            else { t = '正片'; u = seg; }
            u = (u || '').trim();
            if (!u) continue;
            u = u.replace(/#/g, '%23').replace(/\$/g, '%24');
            eps.push((t.trim() || '正片') + '$' + ln.nm + '@@' + u);
        }
        if (eps.length) {
            froms.push(ln.nm);
            urls.push(eps.join('#'));
        }
    }

    var meta2 = (year + ' ' + (main.vod_remarks || '')).trim();
    var rawContent = String(main.vod_content || '').replace(/<[^>]+>/g, '').trim();
    var fullContent = rawContent;
    if (fullContent.indexOf(INTRO_PREFIX) !== 0) fullContent = INTRO_PREFIX + fullContent;

    var vod = {
        vod_id: vid,
        vod_name: name,
        vod_pic: _fixPic(main.vod_pic || ''),
        vod_year: year,
        vod_area: main.vod_area || '',
        vod_actor: '',
        vod_director: ' ',
        vod_remarks: _formatRemarks(meta2),
        vod_content: fullContent,
        type_name: main.type_name || '',
        vod_play_from: froms.join('$$$'),
        vod_play_url: urls.join('$$$'),
        style: CARD_STYLE
    };
    return JSON.stringify({ list: [vod] });
}

function search(key, quick, pg) {
    var wd = String(key || '').trim();
    if (!wd) return JSON.stringify({ page: 1, pagecount: 1, limit: 0, total: 0, list: [] });
    var page = /^\d+$/.test(String(pg)) ? parseInt(pg, 10) : 1;
    var out = [];
    var seen = {};
    var t0 = Date.now();
    for (var i = 0; i < SOURCES.length; i++) {
        if (Date.now() - t0 > 14000) break; // 全局时间预算，对齐原版线程 join 14s
        var src = SOURCES[i];
        try {
            var d = _json(_fill(src.api, page, wd), 5000);
            if (!d || !d.list) continue;
            for (var j = 0; j < d.list.length; j++) {
                var v = _vodDict(d.list[j], src);
                var k = (v.vod_name || '') + '|' + (v.vod_year || '');
                if (seen[k]) continue;
                seen[k] = true;
                out.push(v);
            }
        } catch (e) {}
        if (out.length >= 20 && i >= 2) break; // 已有足够结果，避免长尾源拖慢
    }
    return JSON.stringify({ page: page, pagecount: page + 1, limit: out.length, total: out.length, list: out });
}

function _parseUrl(tokenUrl, prefer) {
    var cands = [];
    var i;
    if (prefer) {
        for (i = 0; i < PARSERS.length; i++) {
            if (PARSERS[i].api.indexOf(prefer) >= 0) cands.push(PARSERS[i]);
        }
    }
    for (i = 0; i < PARSERS.length; i++) {
        if (cands.indexOf(PARSERS[i]) < 0) cands.push(PARSERS[i]);
    }
    for (i = 0; i < cands.length; i++) {
        var txt = _get(cands[i].api + tokenUrl, 15000);
        if (!txt) continue;
        var re = /"(?:url|Url|URL|play_url|data)"\s*:\s*"([^"]+)"/g, m;
        while ((m = re.exec(txt)) !== null) {
            var v = m[1].replace(/\\\//g, '/');
            if (/\.(m3u8|mp4)/i.test(v)) return v;
        }
        var g2 = /https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4)[^"'\s<>]*/.exec(txt.replace(/\\\//g, '/'));
        if (g2) return g2[0];
    }
    return '';
}

function play(flag, id, vipFlags) {
    var raw = String(id || '').trim();
    var srcname = '';
    var at = raw.indexOf('@@');
    if (at >= 0) {
        srcname = raw.substring(0, at).trim();
        raw = raw.substring(at + 2);
    }
    var url = raw.trim();
    var head = { 'User-Agent': UA };
    try {
        head['Referer'] = url.split('/').slice(0, 3).join('/') + '/';
    } catch (e) {}

    if (/\.(m3u8|mp4|flv|mkv)(\?|$)/i.test(url)) {
        return JSON.stringify({
            parse: 0, jx: 0, url: url, header: head,
            format: url.indexOf('.m3u8') >= 0 ? 'application/x-mpegURL' : 'video/mp4'
        });
    }

    var prefer = '';
    for (var i = 0; i < SOURCES.length; i++) {
        if (SOURCES[i].name === srcname && SOURCES[i].parser) { prefer = SOURCES[i].parser; break; }
    }
    if (!prefer) {
        var tkMap = [['CO4K', '175.24.181.180'], ['co_egg', 'tvapp.eu.org'], ['co_', 'tvapp.eu.org'],
                     ['zijian', '123jx.vip'], ['JYY', '175.24.181.180']];
        for (var t = 0; t < tkMap.length; t++) {
            if (url.indexOf(tkMap[t][0]) === 0) { prefer = tkMap[t][1]; break; }
        }
    }
    var realUrl = _parseUrl(url, prefer);
    if (realUrl) {
        return JSON.stringify({ parse: 0, jx: 0, url: realUrl, header: head, format: 'application/x-mpegURL' });
    }
    return JSON.stringify({ parse: 1, jx: 0, url: url, header: head, format: 'application/x-mpegURL' });
}

export default {
    name: '蝴蝶影视',
    init: init,
    home: home,
    homeVod: homeVod,
    category: category,
    detail: detail,
    search: search,
    play: play
};
