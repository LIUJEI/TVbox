// 青麦视频 qingmaisp.com —— 由 青麦.py 移植为 qjs 单文件
// 纯 JSON REST API：deviceId 登录拿 token → 各业务接口
const HOST = 'https://www.qingmaisp.com';
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DEVICE_ID = b64encAscii('TVBoxQMSP00000001');
const DESC_PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';

const TYPES = [
    ['M16', '电影'], ['M15', '电视剧'], ['M17', '动漫'], ['M18', '综艺'], ['M416', '纪录片']
];

let _tk = '';

// ---------------- base64 ----------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64encAscii(s) {
    let out = '';
    const bytes = [];
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff);
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
        out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
        out += i + 2 < bytes.length ? B64[c & 63] : '=';
    }
    return out;
}

// ---------------- helper ----------------

function withPrefix(s) {
    s = String(s == null ? '' : s).trim();
    if (!s || s.indexOf(DESC_PREFIX) === 0) return s;
    return DESC_PREFIX + s.replace(/&/g, '／');
}

async function getToken(force) {
    if (_tk && !force) return _tk;
    try {
        const url = HOST + '/api/auth/deviceIdLogin?deviceId=' + encodeURIComponent(DEVICE_ID);
        const r = await req(url, {
            method: 'POST',
            headers: { 'User-Agent': UA, 'client': 'pc', 'devicetype': 'web', 'useclient': 'pc' },
            timeout: 15000
        });
        const obj = JSON.parse(String((r && r.content != null) ? r.content : '{}'));
        _tk = String((obj && obj.data) || '');
        return _tk;
    } catch (e) { return ''; }
}

async function post(path, payload, needAuth) {
    needAuth = (needAuth !== false);
    const body = JSON.stringify(payload || {});
    const headers = {
        'User-Agent': UA,
        'Content-Type': 'application/json;charset=UTF-8',
        'client': 'pc', 'devicetype': 'web', 'useclient': 'pc',
        'Referer': HOST + '/'
    };
    if (needAuth) { headers.token = await getToken(); headers.deviceId = DEVICE_ID; }
    try {
        const r = await req(HOST + path, {
            method: 'POST', headers: headers, body: body, timeout: 15000
        });
        const text = String((r && r.content != null) ? r.content : '');
        if (text) return JSON.parse(text);
    } catch (e) {}
    if (needAuth) {
        _tk = '';
        try {
            await getToken(true);
            const headers2 = Object.assign({}, headers, { token: _tk, deviceId: DEVICE_ID });
            const r2 = await req(HOST + path, { method: 'POST', headers: headers2, body: body, timeout: 15000 });
            const text2 = String((r2 && r2.content != null) ? r2.content : '');
            if (text2) return JSON.parse(text2);
        } catch (e) {}
    }
    return {};
}

function itemToVod(x) {
    if (!x || typeof x !== 'object') return null;
    const t = String(x.typeId || 'M');
    const mid = String(x.id || '');
    let remarks = x.remarks;
    if (!remarks && typeof x.totalEpisode === 'number' && x.totalEpisode > 1) remarks = '全集' + x.totalEpisode + '集';
    if (!remarks) remarks = '高清';
    return {
        vod_id: t + '@@' + mid,
        vod_name: String(x.name || ''),
        vod_pic: String(x.cover || ''),
        vod_remarks: String(remarks),
        vod_year: String(x.year || '')
    };
}

// ---------------- 接口 ----------------

async function init(cfg) {}

async function home(filter) {
    const classes = [];
    for (const t of TYPES) classes.push({ type_id: t[0], type_name: t[1] });
    const obj = await post('/api/v1/pc/screen/screenMovie', {
        condition: { sreecnTypeEnum: 'HOT', typeId: 'M' }, pageNum: 1, pageSize: 30
    });
    const records = (obj && obj.data && obj.data.records) || [];
    const list = records.map(itemToVod).filter(Boolean);
    return JSON.stringify({ class: classes, list: list });
}

async function homeVod() {
    const obj = await post('/api/v1/pc/screen/screenMovie', {
        condition: { sreecnTypeEnum: 'NEWEST', typeId: 'M' }, pageNum: 1, pageSize: 30
    });
    const records = (obj && obj.data && obj.data.records) || [];
    const list = records.map(itemToVod).filter(Boolean);
    return JSON.stringify({ list: list });
}

async function category(tid, pg, filter, extend) {
    let ext = extend || {};
    if (typeof ext === 'string' && ext) { try { ext = JSON.parse(ext); } catch (e) { ext = {}; } }
    let p = parseInt(pg || 1, 10);
    if (!p || p < 1) p = 1;
    const cond = {
        typeId: String(tid),
        sreecnTypeEnum: ext.sort || 'HOT',
        source: '0'
    };
    for (const k of ['region', 'classify', 'year']) {
        if (ext[k]) cond[k] = ext[k];
    }
    const obj = await post('/api/v1/pc/screen/screenMovie', { condition: cond, pageNum: p, pageSize: 30 });
    const data = (obj && obj.data) || {};
    const records = data.records || [];
    const total = parseInt(data.total || 0, 10) || 0;
    let pagecount = total > 0 ? Math.floor((total + 29) / 30) : 1;
    if (!records.length && p > 1) pagecount = p - 1;
    return JSON.stringify({
        list: records.map(itemToVod).filter(Boolean),
        page: p, pagecount: Math.max(pagecount, p),
        limit: 30, total: total
    });
}

async function search(wd, quick, pg) {
    const q = String(wd || '').trim();
    if (!q) return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 30, total: 0 });
    const obj = await post('/api/v1/pc/search/searchMovie', {
        condition: { value: q }, pageNum: 1, pageSize: 30
    });
    const data = (obj && obj.data) || {};
    const records = data.records || [];
    return JSON.stringify({
        list: records.map(itemToVod).filter(Boolean),
        page: 1,
        pagecount: parseInt(data.pages || 1, 10) || 1,
        limit: 30, total: parseInt(data.total || records.length, 10)
    });
}

async function detail(id) {
    const v = String(id || '').trim();
    const parts = v.split('@@');
    const t = parts[0] || '';
    const m = parts[1] || '';

    const d = (await post('/api/v1/pc/play/movieDesc', { id: m, playerId: 90, typeId: t })).data || {};
    const e = (await post('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: null, typeId: t })).data || {};

    const episodeList = e.episodeList || [];
    const vod = {
        vod_id: v,
        vod_name: String(d.name || e.name || ''),
        vod_pic: String(d.cover || ''),
        vod_year: String(d.year || ''),
        vod_area: String(d.area || ''),
        vod_score: String(d.score || ''),
        vod_actor: String(d.star || ''),
        vod_director: String(d.director || ''),
        vod_content: withPrefix(String(d.introduce || '')),
        type_name: String(d.classify || ''),
        vod_play_from: '青麦视频',
        vod_play_url: ''
    };

    if (episodeList.length) {
        const epList = [];
        for (const x of episodeList) {
            let epName = String(x.episode || '').trim();
            if (!epName && x.episodeNum != null) epName = '第' + x.episodeNum + '集';
            if (!epName) epName = '?';
            epList.push(epName + '$' + t + '@@' + m + '@@' + String(x.id || ''));
        }
        vod.vod_play_url = epList.join('#');
    } else {
        vod.vod_play_url = '正片$' + t + '@@' + m + '@@';
    }

    return JSON.stringify({ list: [vod] });
}

async function play(flag, id, vipFlags) {
    const parts = String(id || '').split('@@');
    const t = parts[0] || '';
    const m = parts[1] || '';
    let e = (parts[2] && parts[2] !== 'null' && parts[2] !== '') ? parseInt(parts[2], 10) : null;

    let u = '';
    const e1 = (await post('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: e, typeId: t })).data || {};
    u = String(e1.url || '');
    if (!u && t !== 'M') {
        const e2 = (await post('/api/v1/pc/play/movieDetails', { id: m, playerId: 90, episodeId: e, typeId: 'M' })).data || {};
        u = String(e2.url || '');
    }
    // 去掉 ～|~ 后面的附加，去掉 * 前缀
    if (u) {
        u = u.replace(/[~～].*$/, '');
        const starIdx = u.indexOf('*');
        if (starIdx >= 0) u = u.substring(starIdx + 1);
        u = u.trim();
    }

    return JSON.stringify({
        parse: 0, playUrl: '', url: u,
        header: { 'User-Agent': UA, 'Referer': HOST + '/' }
    });
}

export default { init, home, homeVod, category, detail, search, play };
