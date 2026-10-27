// 青麦视频 (www.qingmaisp.com) - TVBox QuickJS, JSON API 琉芸JS版
var HOST = 'https://www.qingmaisp.com';
var UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
var DEVICE_ID = 'VFZCb3hRTVNQMDAwMDAwMDE='; // base64("TVBoxQMSP00000001")
var PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';
var CLASSES = [
    { type_id: 'M16', type_name: '电影' },
    { type_id: 'M15', type_name: '电视剧' },
    { type_id: 'M17', type_name: '动漫' },
    { type_id: 'M18', type_name: '综艺' },
    { type_id: 'M416', type_name: '纪录片' }
];
var _token = '';

function baseHeaders() {
    return {
        'User-Agent': UA,
        'Content-Type': 'application/json;charset=UTF-8',
        'client': 'pc',
        'devicetype': 'web',
        'useclient': 'pc',
        'Referer': HOST + '/'
    };
}

function getToken(force) {
    if (_token && !force) return _token;
    try {
        var r = req(HOST + '/api/auth/deviceIdLogin?deviceId=' + DEVICE_ID, {
            method: 'post',
            headers: { 'User-Agent': UA, 'client': 'pc', 'devicetype': 'web', 'useclient': 'pc' },
            timeout: 15000
        });
        var j = JSON.parse((r && r.content) || '{}');
        _token = j.data || '';
    } catch (e) {
        _token = '';
    }
    return _token;
}

function api(pth, pld, auth) {
    var h = baseHeaders();
    if (auth) {
        h['token'] = getToken(0);
        h['deviceId'] = DEVICE_ID;
    }
    for (var i = 0; i < 2; i++) {
        try {
            var r = req(HOST + pth, {
                method: 'post',
                data: pld || {},
                postType: 'json',
                headers: h,
                timeout: 15000
            });
            if (r && r.content) {
                var j = JSON.parse(r.content);
                if (j && typeof j === 'object') return j;
            }
        } catch (e) { }
    }
    if (auth) {
        _token = '';
        return api(pth, pld, 0);
    }
    return {};
}

function vodify(l) {
    var r = [];
    if (!l) return r;
    for (var i = 0; i < l.length; i++) {
        var x = l[i];
        if (!x || typeof x !== 'object') continue;
        var t = x.typeId || 'M';
        var m = x.id || '';
        var k = x.remarks;
        if (!k) {
            if (typeof x.totalEpisode === 'number' && x.totalEpisode > 1) k = '全集' + x.totalEpisode + '集';
            else k = '高清';
        }
        r.push({
            vod_id: t + '@@' + m,
            vod_name: x.name || '',
            vod_pic: x.cover || '',
            vod_remarks: k,
            vod_year: String(x.year || '')
        });
    }
    return r;
}

// ================= 接口 =================
function homeContent(filter) {
    var d = api('/api/v1/pc/screen/screenMovie', { condition: { sreecnTypeEnum: 'HOT', typeId: 'M' }, pageNum: 1, pageSize: 30 }, 1);
    return { 'class': CLASSES, list: vodify(((d.data || {}).records) || []) };
}

function homeVideoContent() {
    var d = api('/api/v1/pc/screen/screenMovie', { condition: { sreecnTypeEnum: 'NEWEST', typeId: 'M' }, pageNum: 1, pageSize: 30 }, 1);
    return { list: vodify(((d.data || {}).records) || []) };
}

function categoryContent(tid, pg, filter, extend) {
    try {
        var p = parseInt(pg, 10) > 0 ? parseInt(pg, 10) : 1;
        var ext = extend;
        if (typeof ext === 'string') { try { ext = ext ? JSON.parse(ext) : {}; } catch (e) { ext = {}; } }
        ext = ext || {};
        var c = { typeId: String(tid), sreecnTypeEnum: ext.sort || 'HOT', source: '0' };
        if (ext.region) c.region = ext.region;
        if (ext['classify']) c.classify = ext['classify'];
        if (ext.year) c.year = ext.year;
        var d = api('/api/v1/pc/screen/screenMovie', { condition: c, pageNum: p, pageSize: 30 }, 1).data || {};
        var recs = d.records || [];
        var total = d.total || 0;
        var n = total ? Math.ceil(total / 30) : 1;
        if (!recs.length && p > 1) n = p - 1;
        return { list: vodify(recs), page: p, pagecount: Math.max(n, p), limit: 30, total: total };
    } catch (e) {
        return { list: [], page: 1, pagecount: 1, limit: 30, total: 0 };
    }
}

function detailContent(ids) {
    var v = String(ids).split(',')[0];
    var parts = v.split('@@');
    var t = parts[0], m = parts[1];
    var d = api('/api/v1/pc/play/movieDesc', { id: m, playerId: 90, typeId: t }, 1).data || {};
    var e = api('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: null, typeId: t }, 1).data || {};
    var l = e.episodeList || [];
    var content = String(d.introduce || '').replace(/&/g, '／');
    if (content.indexOf(PREFIX) !== 0) content = PREFIX + content;
    var o = {
        vod_id: v,
        vod_name: d.name || e.name || '',
        vod_pic: d.cover || '',
        vod_year: d.year || '',
        vod_area: d.area || '',
        vod_score: String(d.score || ''),
        vod_actor: d.star || '',
        vod_director: d.director || '',
        vod_content: content,
        type_name: d.classify || ''
    };
    if (l.length) {
        var eps = [];
        for (var i = 0; i < l.length; i++) {
            var x = l[i];
            var nm = x.episode || ('第' + (x.episodeNum || '?') + '集');
            nm = String(nm).replace(/\$/g, ' ').replace(/#/g, ' ');
            eps.push(nm + '$' + t + '@@' + m + '@@' + (x.id || ''));
        }
        o.vod_play_from = '青鸟视频';
        o.vod_play_url = eps.join('#');
    } else {
        o.vod_play_from = '青麦视频';
        o.vod_play_url = '正片$' + t + '@@' + m + '@@';
    }
    return { list: [o] };
}

function searchContent(key, quick, pg) {
    var q = String(key || '').replace(/^\s+|\s+$/g, '');
    if (!q) return { list: [], page: 1, pagecount: 1, limit: 30, total: 0 };
    try {
        var d = api('/api/v1/pc/search/searchMovie', { condition: { value: q }, pageNum: 1, pageSize: 30 }, 1).data || {};
        var recs = d.records || [];
        return { list: vodify(recs), page: 1, pagecount: d.pages || 1, limit: 30, total: d.total || recs.length };
    } catch (e) {
        return { list: [], page: 1, pagecount: 1, limit: 30, total: 0 };
    }
}

function playerContent(flag, id, vipFlags) {
    var p = String(id).split('@@');
    var t = p[0], m = p[1];
    var ep = null;
    if (p.length > 2 && p[2] && p[2] !== 'null') {
        var n = parseInt(p[2], 10);
        if (!isNaN(n)) ep = n;
    }
    var u = (api('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: ep, typeId: t }, 1).data || {}).url || '';
    if (!u && t !== 'M') {
        u = (api('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: ep, typeId: 'M' }, 1).data || {}).url || '';
    }
    var seps = ['～', '~'];
    for (var i = 0; i < seps.length; i++) {
        if (u.indexOf(seps[i]) !== -1) { u = u.split(seps[i])[0]; break; }
    }
    if (u.indexOf('*') !== -1) u = u.split('*').slice(1).join('*');
    return { parse: 0, playUrl: '', url: u.replace(/^\s+|\s+$/g, ''), header: { 'User-Agent': UA, 'Referer': HOST + '/' } };
}

var spider = {
    init: function (extend) { },
    home: function (filter) { return JSON.stringify(homeContent(filter)); },
    homeVod: function () { return JSON.stringify(homeVideoContent()); },
    category: function (tid, pg, filter, extend) { return JSON.stringify(categoryContent(tid, pg, filter, extend)); },
    detail: function (ids) { return JSON.stringify(detailContent(ids)); },
    play: function (flag, id, vipFlags) { return JSON.stringify(playerContent(flag, id, vipFlags)); },
    search: function (key, quick, pg) { return JSON.stringify(searchContent(key, quick, pg)); }
};

export default spider;
