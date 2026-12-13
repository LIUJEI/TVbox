
// ==================  酷我音乐 · TVBox QuickJS ==================
// 支持：歌曲搜索、歌手搜索、榜单、歌单、歌手、MV、多音质、封面、LRC/逐字歌词
// 可选 ext：{"lyric_mode":"line|word","default_quality":"lossless|high|standard","fake_word_lyric":true}

const SITE_NAME = '';
const UA = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const OKHTTP_UA = 'okhttp/3.10.0';
const MV_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = 'https://www.kuwo.cn/';
const INTRO_PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';
const PIC_SEP = '@@';
const PAGE_SIZE = 30;

const AUDIO_TIERS = [
    ['母带192kHz无损', ['20900kmflac'], 'flac'],
    ['环绕声5.1无损', ['20501kmflac'], 'flac'],
    ['立体声无损', ['20201kmflac'], 'flac'],
    ['Hi-Res无损', ['4000kflac'], 'flac'],
    ['无损FLAC', ['2000kflac'], 'flac'],
    ['高品质320K', ['320kmp3'], 'mp3'],
    ['标准128K', ['128kmp3'], 'mp3']
];
const LEGACY_BR = { '2000kflac': 2000, '320kmp3': 320, '128kmp3': 128 };
const MV_CLIENT_VERSION = '12.2.2.4';
const MV_CLIENT_SOURCE = 'kwplayer_ar_12.2.2.4_kuwoH5.apk';
const TRACK_SOURCE = 'kwplayer_ar_8.5.5.0_keluze.apk';

const CLASSES = [
    ['kw_bang_list', '排行榜'],
    ['kw_gedan_list', '歌单'],
    ['kw_artist', '歌手'],
    ['kw_mv', 'MV'],
    ['kw_search', '搜索歌曲'],
    ['kw_settings', '歌词设置']
];

const AREA_OPTIONS = [
    ['全部', '0'], ['华语男', '1'], ['华语女', '2'], ['华语组合', '3'],
    ['日韩男', '4'], ['日韩女', '5'], ['日韩组合', '6'],
    ['欧美男', '7'], ['欧美女', '8'], ['欧美组合', '9'], ['其他', '0']
];

let _kwSearchKeyword = '';
let _kwToken = '';
let _songPicCache = {};
let _mvInfoCache = {};
let _settings = { lyricMode: 'line', quality: 'lossless', fakeWordLyric: true };

// ==================== 基础工具 ====================
function toInt(v, def) {
    if (def === undefined) def = 0;
    const n = parseInt(String(v === undefined || v === null ? '' : v), 10);
    return isNaN(n) ? def : n;
}

function trim(v) {
    return String(v === undefined || v === null ? '' : v).replace(/^\s+|\s+$/g, '');
}

function cleanText(v) {
    return trim(v).replace(/[$#]/g, '');
}

function safeJSONParse(str, def) {
    if (def === undefined) def = {};
    if (!str) return def;
    if (typeof str === 'object') return str;
    let s = String(str).replace(/^\uFEFF/, '').trim();
    try { return JSON.parse(s); } catch (e) {}
    const m = /^data=([\s\S]+)$/.exec(s);
    if (m) {
        try { return JSON.parse(m[1].trim()); } catch (e) {}
    }
    return def;
}

function withIntro(text) {
    let s = trim(text);
    if (s.indexOf(INTRO_PREFIX) === 0) {
        s = INTRO_PREFIX + '\n' + s.substring(INTRO_PREFIX.length).replace(/^\r?\n/, '');
    } else {
        s = INTRO_PREFIX + '\n' + s;
    }
    return s;
}

function withQuery(url, params) {
    const parts = [];
    if (params) {
        for (const k in params) {
            const v = params[k];
            if (v === undefined || v === null) continue;
            parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
        }
    }
    if (!parts.length) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + parts.join('&');
}

function randUser() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 16; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
}

function randomToken() {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let s = '';
    for (let i = 0; i < 32; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
}

function cleanPic(pic) {
    let p = trim(pic);
    if (!p) return '';
    if (p.indexOf('//') === 0) p = 'https:' + p;
    else if (!/^https?:/i.test(p)) p = 'https://img1.kuwo.cn/star/albumcover/' + p.replace(/^\/+/, '');
    return p.replace(/[#$]/g, '').trim();
}

function hd(pic) {
    let p = cleanPic(pic);
    if (!p) return '';
    return p.replace('/120/', '/500/').replace('/300/', '/500/');
}

function normalizeRid(rid) {
    let s = trim(rid);
    if (s.indexOf('MUSIC_') === 0) s = s.substring(6);
    return s;
}

function parseDuration(v) {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v === 'string' && /^\d+:\d{2}$/.test(v)) return v;
    const sec = toInt(v, 0);
    if (!sec) return typeof v === 'string' ? v : '';
    const m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function artistText(artist) {
    if (Array.isArray(artist)) {
        const out = [];
        for (const a of artist) out.push(trim(a && typeof a === 'object' ? a.name : a));
        return out.filter(Boolean).join('、');
    }
    return trim(artist);
}

function parseExtend(ext) {
    let cfg = {};
    if (ext && typeof ext === 'object') cfg = ext;
    else if (typeof ext === 'string' && trim(ext).charAt(0) === '{') {
        try { cfg = JSON.parse(ext); } catch (e) { cfg = {}; }
    }
    if (cfg.word_lyrics === false || cfg.lyric_mode === 'line') _settings.lyricMode = 'line';
    if (cfg.lyric_mode && /word|字/i.test(String(cfg.lyric_mode))) _settings.lyricMode = 'word';
    if (['lossless', 'high', 'standard'].indexOf(cfg.default_quality) >= 0) _settings.quality = cfg.default_quality;
    if (cfg.fake_word_lyric === false || cfg.fake_word_lyric === 'false') _settings.fakeWordLyric = false;
}

function init(cfg) {
    _kwSearchKeyword = '';
    _kwToken = '';
    _songPicCache = {};
    _mvInfoCache = {};
    _settings = { lyricMode: 'line', quality: 'lossless', fakeWordLyric: true };
    parseExtend(cfg);
}

function getName() { return SITE_NAME; }
function isVideoFormat() { return false; }
function manualVideoCheck() { return false; }
function destroy() {}
function localProxy() { return null; }

// ==================== HTTP ====================
function headers(csrf, extra) {
    const h = {
        'User-Agent': UA,
        'Referer': REFERER,
        'Accept': 'application/json, text/plain, */*'
    };
    if (csrf) {
        if (!_kwToken) _kwToken = randomToken();
        h.csrf = _kwToken;
        h.Cookie = 'kw_token=' + _kwToken;
    }
    if (extra) for (const k in extra) h[k] = extra[k];
    return h;
}

async function requestText(url, params, opt) {
    opt = opt || {};
    const full = withQuery(url, params);
    try {
        const r = await req(full, {
            method: opt.method || 'GET',
            headers: opt.headers || headers(!!opt.csrf),
            timeout: opt.timeout || 12000
        });
        if (!r) return '';
        const c = r.content;
        if (typeof c === 'string') return c;
        if (c && typeof c === 'object') return JSON.stringify(c);
        if (r.data && typeof r.data === 'string') return r.data;
        return '';
    } catch (e) {
        return '';
    }
}

async function getJSON(url, params, csrf, timeout) {
    const text = await requestText(url, params, { csrf: !!csrf, timeout: timeout || 12000 });
    if (!text) return null;
    const j = safeJSONParse(text, null);
    return j && typeof j === 'object' ? j : null;
}

async function kwGet(url, params, extraHeaders, timeout) {
    const h = { 'User-Agent': OKHTTP_UA };
    if (extraHeaders) for (const k in extraHeaders) h[k] = extraHeaders[k];
    const text = await requestText(url, params, { headers: h, timeout: timeout || 10000 });
    return { text: text, json: safeJSONParse(text, null) };
}

// ==================== MV 信息 ====================
function rememberMvInfo(raw, rid) {
    if (!raw || typeof raw !== 'object') return {};
    rid = normalizeRid(rid || raw.rid || raw.MUSICRID || raw.musicrid || raw.id || '');
    if (!/^\d+$/.test(rid)) return {};
    const old = _mvInfoCache[rid] || {};
    const info = {
        vid: old.vid || '', name: old.name || '', artist: old.artist || ''
    };
    let pay = raw.mvpayinfo || raw.mvPayInfo || {};
    if (typeof pay === 'string') pay = safeJSONParse(pay, {});
    const vids = [raw.vid, raw.mvid, pay && pay.vid];
    for (const v of vids) {
        if (/^\d+$/.test(String(v || '')) && toInt(v, 0) > 0) {
            info.vid = String(v);
            break;
        }
    }
    const name = raw.name || raw.SONGNAME || raw.NAME || raw.songname || '';
    const artist = artistText(raw.artist || raw.ARTIST || raw.singer || '');
    if (name && String(name) !== rid) info.name = String(name);
    if (artist) info.artist = artist;
    _mvInfoCache[rid] = info;
    return info;
}

async function fetchSongDetail(rid, cover) {
    rid = normalizeRid(rid);
    if (!rid) return null;
    const j = await getJSON('https://wapi.kuwo.cn/api/www/music/musicInfo', {
        mid: rid, httpsStatus: '1'
    }, false, 9000);
    if (j && j.code === 200 && j.data && typeof j.data === 'object') {
        const info = j.data;
        if (!info.rid) info.rid = rid;
        if (cover && !info.pic && !info.albumpic) info.pic = cover;
        rememberMvInfo(info, rid);
        return info;
    }
    if (cover) return { rid: rid, name: rid, artist: '', album: '', pic: cover };
    return null;
}

async function fetchSongPic(rid) {
    rid = normalizeRid(rid);
    if (!rid) return '';
    if (_songPicCache[rid]) return _songPicCache[rid];
    const info = await fetchSongDetail(rid, '');
    const pic = cleanPic(info && (info.pic || info.albumpic || info.web_albumpic_short));
    if (pic) _songPicCache[rid] = pic;
    return pic;
}

function mvNameKey(text) {
    return String(text || '').toLowerCase().replace(/[\W_]+/g, '');
}

async function mvClientInfo(rid) {
    rid = normalizeRid(rid);
    let info = Object.assign({}, _mvInfoCache[rid] || {});
    if (info.vid) return info;
    if (!info.name || !info.artist) {
        const song = await fetchSongDetail(rid, '');
        if (song) info = Object.assign({}, _mvInfoCache[rid] || {});
    }
    if (info.vid || !info.name || !info.artist) return info;
    try {
        const r = await kwGet('https://search.kuwo.cn/r.s', {
            client: 'kt', all: info.name, ft: 'video', pn: 0, rn: 100,
            mobi: '1', rformat: 'json', encoding: 'utf8'
        }, headers(false), 8000);
        const rows = r.json && r.json.abslist || [];
        let best = null;
        for (const row of rows) {
            const crid = normalizeRid(row.MUSICRID || row.rid || row.id || '');
            const cand = rememberMvInfo(row, crid);
            if (!cand.vid) continue;
            const sameId = crid === rid;
            const sameName = mvNameKey(cand.name) === mvNameKey(info.name);
            const sameArtist = mvNameKey(cand.artist) === mvNameKey(info.artist);
            if (sameId || (sameName && sameArtist)) {
                best = cand;
                if (sameId) break;
            }
        }
        if (best) {
            info = Object.assign(info, best);
            _mvInfoCache[rid] = info;
        }
    } catch (e) {}
    return info;
}

// ==================== 搜索与歌曲模型 ====================
function parseSearchItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let rid = normalizeRid(raw.rid || raw.musicrid || raw.DC_TARGETID || raw.MUSICRID || raw.id || '');
    if (!rid) return null;
    let name = cleanText(raw.name || raw.songname || raw.SONGNAME || raw.title || '未知歌曲') || '未知歌曲';
    const artist = cleanText(artistText(raw.artist || raw.ARTIST || raw.singer || ''));
    let album = raw.album || raw.ALBUM || raw.albumname || '';
    if (album && typeof album === 'object') album = album.name || '';
    album = cleanText(album);
    let pic = raw.pic || raw.hts_PICPATH || raw.albumpic || raw.img || raw.web_albumpic_short || '';
    if (pic && typeof pic === 'object') pic = pic.url || '';
    pic = cleanPic(pic);
    const duration = parseDuration(raw.duration || raw.DURATION || '');
    rememberMvInfo(raw, rid);
    return { rid, name, artist, album, pic, duration };
}

async function searchSongsAndMv(keyword, pg) {
    const page = Math.max(1, toInt(pg, 1));
    keyword = trim(keyword);
    if (!keyword) return [];
    const results = [];
    let songs = [];
    const j = await getJSON('https://wapi.kuwo.cn/api/www/search/searchMusicBykeyWord', {
        key: keyword, pn: page, rn: 15, httpsStatus: '1'
    }, false, 12000);
    if (j && j.code === 200 && j.data && Array.isArray(j.data.list)) songs = j.data.list;
    if (!songs.length) {
        const r = await kwGet('https://search.kuwo.cn/r.s', {
            client: 'kt', pn: (page - 1) * 15, rn: 15, all: keyword,
            vipver: '1', ft: 'music', encoding: 'utf8', rformat: 'json', mobi: '1'
        }, headers(false), 12000);
        if (r.json && Array.isArray(r.json.abslist)) songs = r.json.abslist;
    }
    for (const raw of songs) {
        const s = parseSearchItem(raw);
        if (s) {
            s.playId = 'song_' + s.rid;
            s.isMv = false;
            results.push(s);
        }
    }
    const vr = await kwGet('https://search.kuwo.cn/r.s', {
        client: 'kt', all: keyword, ft: 'video', pn: page - 1, rn: 15,
        mobi: '1', rformat: 'json', encoding: 'utf8'
    }, headers(false), 12000);
    const mvs = vr.json && vr.json.abslist || [];
    for (const raw of mvs) {
        const s = parseSearchItem(raw);
        if (s) {
            s.playId = 'mv_' + s.rid;
            s.isMv = true;
            results.push(s);
        }
    }
    return results;
}

function searchCard(s) {
    const remarks = [s.artist, s.album, s.duration].filter(Boolean).join(' · ') || '歌曲';
    let playId = s.playId;
    if (s.pic && playId.indexOf(PIC_SEP) < 0) {
        playId += PIC_SEP + s.pic;
        _songPicCache[s.rid] = s.pic;
    }
    return {
        vod_id: playId,
        vod_name: (s.isMv ? '🎬 [MV] ' : '') + s.name,
        vod_pic: s.pic,
        vod_remarks: remarks,
        vod_actor: s.artist,
        vod_content: withIntro(remarks),
        style: { type: 'rect', ratio: 1.0 }
    };
}

async function searchSongsResult(keyword, pg) {
    const page = Math.max(1, toInt(pg, 1));
    const songs = await searchSongsAndMv(keyword, page);
    const list = songs.map(searchCard);
    return {
        list, page, pagecount: 9999,
        limit: Math.max(list.length, 1), total: list.length
    };
}

async function searchArtists(key, pg) {
    const page = Math.max(1, toInt(pg, 1));
    const pn = (page - 1) * 30;
    const r = await kwGet('https://search.kuwo.cn/r.s', {
        client: 'kt', pn, rn: 30, all: key, vipver: 1,
        ft: 'artist', encoding: 'utf8', rformat: 'json', mobi: 1
    }, headers(false), 12000);
    const list = [];
    const data = r.json;
    if (data && Array.isArray(data.abslist)) {
        const base = data.BASEPICPATH || 'http://img1.kuwo.cn/star/starheads/';
        for (const it of data.abslist) {
            const aid = String(it.ARTISTID || it.DC_TARGETID || '');
            if (!aid) continue;
            let pic = it.hts_PICPATH || (it.PICPATH ? base + it.PICPATH : '');
            list.push({
                vod_id: aid,
                vod_name: it.ARTIST || '未知歌手',
                vod_pic: cleanPic(pic),
                vod_remarks: '歌曲 :  ' + (it.SONGNUM || 0) + '首'
            });
        }
    }
    return { list, page, pagecount: 9999, limit: Math.max(list.length, 1), total: list.length || 999999 };
}

// ==================== 分类 ====================
function home(filter) {
    const classes = CLASSES.map(function (c) { return { type_id: c[0], type_name: c[1] }; });
    const areaValues = AREA_OPTIONS.map(function (a) { return { n: a[0], v: a[1] }; });
    return JSON.stringify({
        class: classes,
        filters: {
            kw_gedan_list: [{
                key: 'order', name: '排序',
                value: [{ n: '最热', v: 'hot' }, { n: '最新', v: 'new' }, { n: '推荐', v: 'rec' }]
            }],
            kw_artist: [{ key: 'area', name: '分类', value: areaValues }],
            kw_mv: [{
                key: 'area', name: '分类',
                value: [
                    { n: 'MV排行榜', v: 'bang' }, { n: 'MV歌单', v: 'gedan' },
                    { n: '全部', v: '0' }
                ].concat(areaValues.slice(1))
            }]
        }
    });
}

async function homeVod() { return JSON.stringify({ list: [] }); }

async function catArtistList(pg, area, mv) {
    const page = Math.max(1, toInt(pg, 1));
    const j = await getJSON('https://wapi.kuwo.cn/api/www/artist/artistInfo', {
        category: area || '0', prefix: '', pn: page, rn: 30
    }, false, 12000);
    const list = [];
    const rows = j && j.data && j.data.artistList || [];
    for (const it of rows) {
        let vid = String(it.id || '');
        if (mv) vid = 'mvartist_' + vid;
        list.push({
            vod_id: vid,
            vod_name: it.name || '未知歌手',
            vod_pic: hd(it.pic300 || it.pic || it.pic120),
            vod_remarks: ''
        });
    }
    return { list, page, pagecount: 9999, limit: 30, total: 999999 };
}

async function catBangList(pg, mv) {
    const j = await getJSON('https://wapi.kuwo.cn/api/www/bang/bang/bangMenu', {}, false, 12000);
    const items = [];
    const groups = j && j.code === 200 && Array.isArray(j.data) ? j.data : [];
    for (const g of groups) {
        if (g && Array.isArray(g.list)) items.push.apply(items, g.list);
    }
    const list = [];
    for (const it of items) {
        const sourceId = trim(it.sourceid);
        if (!sourceId) continue;
        const name = trim(it.name) || '排行榜';
        const intro = trim(it.intro);
        let vid = 'bang_' + sourceId + '::' + encodeURIComponent(name);
        if (mv) vid = 'mvbang_' + vid;
        list.push({
            vod_id: vid, vod_name: name, vod_pic: cleanPic(it.pic),
            vod_remarks: intro.slice(0, 25) || '排行榜'
        });
    }
    return { list, page: 1, pagecount: 1, limit: list.length, total: list.length };
}

async function catGedanList(pg, order, mv) {
    const page = Math.max(1, toInt(pg, 1));
    let items = [];
    const candidates = [
        ['https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList', {
            pn: page, rn: 30, order: order || 'hot', tagId: '', total: 0
        }, false],
        ['https://kuwo.cn/api/www/rcm/index/playlist', { httpsStatus: '1' }, true],
        ['https://kuwo.cn/api/www/classify/playlist/getRcmPlayList', {
            pn: page, rn: 30, order: order || 'hot', httpsStatus: '1'
        }, true]
    ];
    for (const c of candidates) {
        if (items.length) break;
        const j = await getJSON(c[0], c[1], c[2], 12000);
        if (!j || typeof j !== 'object') continue;
        let raw = j.data || {};
        if (raw && !Array.isArray(raw) && typeof raw === 'object') items = raw.list || raw.data || [];
        else if (Array.isArray(raw)) items = raw;
    }
    const list = [];
    for (const it of items) {
        let pid = normalizeRid(it.id || it.playlistid || it.pid || it.itemid || '');
        if (!pid) continue;
        const name = trim(it.name) || '歌单';
        const bits = [];
        if (it.uname) bits.push(String(it.uname));
        const plays = it.listenerNum || it.playCount || it.listencnt;
        if (plays) bits.push(plays + '次播放');
        if (it.total) bits.push(it.total + '首');
        let vid = 'gedan_' + pid + '::' + encodeURIComponent(name);
        if (mv) vid = 'mvgedan_' + vid;
        list.push({
            vod_id: vid, vod_name: name,
            vod_pic: cleanPic(it.pic || it.img),
            vod_remarks: bits.join(' · ') || '歌单'
        });
    }
    return { list, page, pagecount: 99, limit: 30, total: 999999 };
}

async function hotWords() {
    const j = await getJSON('https://wapi.kuwo.cn/api/www/search/searchKey', {
        key: '', httpsStatus: '1'
    }, false, 8000);
    let words = [];
    const raw = j && j.code === 200 ? j.data : null;
    const list = raw && (raw.list || raw.keyList) || [];
    for (const it of list) {
        const w = typeof it === 'string' ? it : (it.key || it.name || it.word);
        if (w) words.push(String(w));
    }
    if (!words.length) words = ['周杰伦', '林俊杰', '邓紫棋', '告白气球', '晴天', '孤勇者', '起风了', '海阔天空', '夜曲', '稻香'];
    return words.slice(0, 20);
}

async function coverForKeyword(keyword) {
    const j = await getJSON('https://wapi.kuwo.cn/api/www/search/searchMusicBykeyWord', {
        key: keyword, pn: 1, rn: 1, httpsStatus: '1'
    }, false, 5000);
    const first = j && j.code === 200 && j.data && j.data.list && j.data.list[0];
    return first ? cleanPic(first.pic || first.web_albumpic_short) : '';
}

async function searchRoot(pg) {
    const page = Math.max(1, toInt(pg, 1));
    const items = [{
        vod_id: JSON.stringify({
            actionId: 'kw_input_search', type: 'multiInput', title: '搜索歌曲',
            msg: '当前平台：酷我音乐',
            input: [{ id: 'keyword', name: '关键词', tip: '例如：周杰伦、晴天、七里香', value: _kwSearchKeyword }]
        }),
        vod_name: '🔍 输入关键词搜索 (酷我音乐)',
        vod_pic: 'https://img.icons8.com/color/96/search--v1.png',
        vod_remarks: '当前平台：酷我音乐，点击输入搜索词',
        vod_tag: 'action'
    }];
    if (_kwSearchKeyword) {
        const songs = await searchSongsAndMv(_kwSearchKeyword, page);
        for (const s of songs) items.push(searchCard(s));
        if (items.length === 1) items.push({
            vod_id: 'kw_no_result', vod_name: '😅 未找到相关歌曲或MV',
            vod_remarks: '换个关键词试试', vod_tag: 'action', vod_pic: ''
        });
        return {
            list: items, page, pagecount: songs.length >= 30 ? 9999 : page,
            limit: 30, total: (page - 1) * 30 + songs.length
        };
    }
    if (page === 1) {
        const words = await hotWords();
        if (words.length) {
            items.push({
                vod_id: 'kw_hot_title', vod_name: '🔥 热门搜索 [酷我音乐]',
                vod_pic: 'https://img.icons8.com/color/96/fire-element.png',
                vod_remarks: '点击关键词快速搜索', vod_tag: 'folder',
                cate: { land: 1, ratio: 1.0 }
            });
        }
        for (const w of words) {
            const pic = await coverForKeyword(w);
            items.push({
                vod_id: 'kw_hot_word::' + encodeURIComponent(w),
                vod_name: w, vod_pic: pic, vod_remarks: '在酷我音乐 搜索',
                vod_tag: 'folder', cate: { land: 1, ratio: 1.78 }
            });
        }
    }
    return { list: items, page, pagecount: 1, limit: Math.max(items.length, 1), total: items.length };
}

function settingsPage() {
    const word = _settings.lyricMode === 'word';
    const q = _settings.quality;
    const qName = q === 'high' ? '高品质 320K' : q === 'standard' ? '标准 128K' : '无损优先';
    const items = [
        {
            vod_id: 'kw_set_title', vod_name: '🎵 歌词显示设置',
            vod_pic: 'https://img.icons8.com/color/96/settings--v1.png',
            vod_remarks: '点击下方按钮切换', vod_tag: 'folder', cate: { land: 1, ratio: 1.0 }
        },
        {
            vod_id: JSON.stringify({ actionId: 'kw_toggle_lyric_mode' }),
            vod_name: '当前：' + (word ? '逐字歌词' : '逐句歌词') + '（点击切换为' + (word ? '逐句歌词' : '逐字歌词') + '）',
            vod_pic: word ? 'https://img.icons8.com/color/96/microphone.png' : 'https://img.icons8.com/color/96/music.png',
            vod_remarks: word ? '每个字独立时间轴，卡拉OK效果' : '每行一个时间点，传统LRC，兼容性好',
            vod_tag: 'action'
        },
        {
            vod_id: 'kw_set_title_quality', vod_name: '🎧 默认音质设置',
            vod_pic: 'https://img.icons8.com/color/96/headphones.png',
            vod_remarks: '当前：' + qName, vod_tag: 'folder', cate: { land: 1, ratio: 1.0 }
        }
    ];
    const qualities = [
        ['kw_quality_lossless', '无损优先', 'FLAC 无损 / Hi-Res', 'cd.png', 'lossless'],
        ['kw_quality_high', '高品质 320K', 'MP3 320K', 'music.png', 'high'],
        ['kw_quality_standard', '标准 128K', 'MP3 128K', 'audio-file.png', 'standard']
    ];
    for (const qq of qualities) {
        items.push({
            vod_id: JSON.stringify({ actionId: qq[0] }),
            vod_name: (q === qq[4] ? '✅ ' : '') + qq[1],
            vod_pic: 'https://img.icons8.com/color/96/' + qq[3],
            vod_remarks: qq[2], vod_tag: 'action'
        });
    }
    return { list: items, page: 1, pagecount: 1, limit: items.length, total: items.length };
}

function parseExtendValue(extend) {
    if (!extend) return {};
    if (typeof extend === 'object') return extend;
    if (typeof extend === 'string') {
        try { return JSON.parse(extend); } catch (e) { return {}; }
    }
    return {};
}

async function category(tid, pg, filter, extend) {
    const id = String(tid || '');
    const page = Math.max(1, toInt(pg, 1));
    const ex = parseExtendValue(extend);
    if (id === 'kw_settings') return JSON.stringify(settingsPage());
    if (id === 'kw_search') return JSON.stringify(await searchRoot(page));
    if (id.indexOf('kw_hot_word::') === 0) {
        try { _kwSearchKeyword = decodeURIComponent(id.substring(13)); } catch (e) { _kwSearchKeyword = id.substring(13); }
        return JSON.stringify(await searchRoot(page));
    }
    if (id === 'kw_bang_list') return JSON.stringify(await catBangList(page, false));
    if (id === 'kw_gedan_list') return JSON.stringify(await catGedanList(page, ex.order || 'hot', false));
    if (id === 'kw_artist') return JSON.stringify(await catArtistList(page, ex.area || '0', false));
    if (id === 'kw_mv') {
        const area = ex.area || '0';
        let result;
        if (area === 'bang') result = await catBangList(page, true);
        else if (area === 'gedan') result = await catGedanList(page, 'hot', true);
        else result = await catArtistList(page, area, true);
        return JSON.stringify(result);
    }
    return JSON.stringify({ list: [], page, pagecount: 9999, limit: 30, total: 999999 });
}

// ==================== 榜单、歌单、歌手 ====================
async function fetchBangSongs(bangId, rn) {
    rn = rn || 200;
    const j = await getJSON('https://wapi.kuwo.cn/api/www/bang/bang/musicList', {
        bangId, pn: 1, rn, httpsStatus: '1'
    }, false, 12000);
    if (j && j.code === 200 && j.data) {
        const list = j.data.musicList || j.data.list || [];
        if (list.length) return list;
    }
    const r = await kwGet('http://kbangserver.kuwo.cn/ksong.s', {
        from: 'pc', fmt: 'json', type: 'bang', data: 'content', id: bangId,
        pn: 0, rn, isbang: 1, show_copyright_off: 0, pcmp4: 1,
        bangid: 0, vipver: 'MUSIC_8.7.7.0_PQ'
    }, headers(false), 12000);
    if (r.json) {
        const list = r.json.musiclist || r.json.data || r.json.list || [];
        if (Array.isArray(list)) return list;
    }
    return [];
}

async function fetchGedanSongs(pid, rn) {
    pid = normalizeRid(pid);
    rn = rn || 30;
    if (!pid) return [];
    const attempts = [
        ['https://wapi.kuwo.cn/api/www/playlist/playListInfo', { pid, pn: 1, rn, httpsStatus: '1' }, false],
        ['https://wapi.kuwo.cn/api/www/playlist/playListInfo', { pid, pn: 1, rn, httpsStatus: '1' }, true],
        ['https://kuwo.cn/api/www/playlist/playListInfo', { pid, pn: 1, rn, httpsStatus: '1' }, true],
        ['http://nplserver.kuwo.cn/pl.svc', { op: 'getlistinfo', pid, pn: 1, rn }, false],
        ['https://mobi.kuwo.cn/mobi.s', {
            f: 'web', source: 'kwplayer_ar_5.1.0.0_B_jiakong_vh.apk',
            type: 'playlist', data: 'content', id: pid, pn: 0, rn
        }, false],
        ['https://mobi.kuwo.cn/mobi.s', {
            f: 'web', source: 'kwplayer_ar_5.1.0.0_B_jiakong_vh.apk',
            type: 'playlist', data: 'content', pid, pn: 0, rn
        }, false]
    ];
    const fields = ['musicList', 'musiclist', 'list', 'songs'];
    for (const a of attempts) {
        const j = await getJSON(a[0], a[1], a[2], 10000);
        if (!j || typeof j !== 'object') continue;
        let raw = j.data;
        if (!raw || (typeof raw !== 'object')) raw = j;
        if (Array.isArray(raw) && raw.length && raw[0] && typeof raw[0] === 'object' && (raw[0].rid || raw[0].name)) return raw.slice(0, rn);
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            for (const f of fields) {
                if (Array.isArray(raw[f]) && raw[f].length) return raw[f].slice(0, rn);
            }
        }
    }
    return [];
}

async function getArtistSongs(rid) {
    const songs = [];
    for (let page = 1; page <= 10; page++) {
        const j = await getJSON('https://wapi.kuwo.cn/api/www/artist/artistMusic', {
            artistid: rid, pn: page, rn: 30
        }, false, 12000);
        const list = j && j.code === 200 && j.data && j.data.list || [];
        if (!list.length) break;
        for (const song of list) {
            const name = trim(song.name);
            if (!name) continue;
            rememberMvInfo(song, song.rid);
            songs.push({
                name, rid: song.rid, album: song.album || '',
                duration: song.duration || '', pic: song.pic || song.albumpic || ''
            });
        }
        if (songs.length >= 300) return songs.slice(0, 300);
    }
    return songs;
}

function parseSong(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rid = normalizeRid(raw.rid || raw.MUSICRID || raw.musicrid || raw.id || raw.DC_TARGETID || '');
    if (!rid) return null;
    const name = cleanText(raw.name || raw.SONGNAME || raw.NAME || raw.songname || raw.title || '未知') || '未知';
    const artist = cleanText(artistText(raw.artist || raw.ARTIST || raw.singer || raw.artists || ''));
    let album = raw.album || raw.albumname || '';
    if (album && typeof album === 'object') album = album.name || '';
    album = trim(album);
    let pic = raw.pic || raw.albumpic || raw.img || raw.web_albumpic_short || '';
    if (pic && typeof pic === 'object') pic = pic.url || '';
    pic = cleanPic(pic);
    rememberMvInfo(raw, rid);
    return { rid, name, artist, album, pic };
}

function wrapSongs(fromName, songs) {
    const play = [], pics = [];
    let firstPic = '';
    for (const raw of songs || []) {
        const s = parseSong(raw);
        if (!s) continue;
        if (!firstPic && s.pic) firstPic = s.pic;
        let label = s.name;
        if (s.artist) label += ' - ' + s.artist;
        label = label.replace(/[$#]/g, ' ').trim();
        let id = s.rid;
        if (s.pic) {
            id += PIC_SEP + s.pic;
            _songPicCache[s.rid] = s.pic;
            pics.push(s.pic);
        } else pics.push('');
        play.push(label + '$' + id);
    }
    return {
        list: [{
            vod_id: '', vod_name: fromName, vod_pic: firstPic,
            vod_content: withIntro(fromName), vod_remarks: '共' + play.length + '首',
            vod_actor: '', vod_play_from: '酷我', vod_play_url: play.join('#'),
            vod_play_pic: pics.join('#'), vod_play_pic_ratio: 1.0
        }]
    };
}

function wrapMvSongs(fromName, songs) {
    const play = [], pics = [];
    let firstPic = '';
    for (const raw of songs || []) {
        const s = parseSong(raw);
        if (!s) continue;
        if (!firstPic && s.pic) firstPic = s.pic;
        let label = s.name;
        if (s.artist) label += ' - ' + s.artist;
        label = label.replace(/[$#]/g, ' ').trim();
        let id = 'mv_' + s.rid;
        if (s.pic) {
            id += PIC_SEP + s.pic;
            _songPicCache[s.rid] = s.pic;
            pics.push(s.pic);
        } else pics.push('');
        play.push(label + '$' + id);
    }
    return {
        list: [{
            vod_id: '', vod_name: fromName, vod_pic: firstPic,
            vod_content: withIntro(fromName), vod_remarks: '共' + play.length + '首MV',
            vod_actor: '', vod_play_from: 'MV', vod_play_url: play.join('#'),
            vod_play_pic: pics.join('#'), vod_play_pic_ratio: 1.0
        }]
    };
}

async function detail(ids) {
    const input = String(Array.isArray(ids) ? ids[0] : ids || '');
    let body = input;
    try {
        if (input.indexOf('mvbang_') === 0) {
            const songs = await kwGet('https://search.kuwo.cn/r.s', {
                client: 'kt', all: '热门MV', ft: 'video', pn: 0, rn: 30,
                mobi: '1', rformat: 'json', encoding: 'utf8'
            }, headers(false), 12000);
            return JSON.stringify(wrapMvSongs('MV排行榜', songs.json && songs.json.abslist || []));
        }
        if (input.indexOf('mvgedan_') === 0) {
            const songs = await kwGet('https://search.kuwo.cn/r.s', {
                client: 'kt', all: '经典MV', ft: 'video', pn: 0, rn: 30,
                mobi: '1', rformat: 'json', encoding: 'utf8'
            }, headers(false), 12000);
            return JSON.stringify(wrapMvSongs('MV歌单', songs.json && songs.json.abslist || []));
        }
        if (input.indexOf('mv_') === 0) {
            body = input.substring(3);
            const split = splitPlayId(body);
            const mid = split.rid;
            const info = await mvClientInfo(mid);
            const cover = split.cover || await fetchSongPic(mid);
            const name = info.name || '未知MV';
            const artist = info.artist || '未知歌手';
            return JSON.stringify({ list: [{
                vod_id: input, vod_name: name, vod_pic: cover,
                vod_content: withIntro('MV：' + name + ' - ' + artist),
                vod_remarks: '🎬 纯MV线路 · ' + artist, vod_actor: artist,
                vod_play_from: 'MV', vod_play_url: name + '$' + input
            }] });
        }
        if (input.indexOf('mvartist_') === 0) {
            const aid = input.substring(9);
            const ij = await getJSON('https://wapi.kuwo.cn/api/www/artist/artist', { artistid: aid }, false, 12000);
            const info = ij && ij.data || {};
            const artistName = info.name || '未知歌手';
            const r = await kwGet('https://search.kuwo.cn/r.s', {
                client: 'kt', all: artistName, ft: 'video', pn: 0, rn: 50,
                mobi: '1', rformat: 'json', encoding: 'utf8'
            }, headers(false), 12000);
            return JSON.stringify(wrapMvSongs(artistName, r.json && r.json.abslist || []));
        }
        if (input.indexOf('song_') === 0) {
            const split = splitPlayId(input.substring(5));
            const song = await fetchSongDetail(split.rid, split.cover);
            if (song) return JSON.stringify(wrapSongs('酷我搜索', [song]));
            return JSON.stringify({ list: [{
                vod_id: input, vod_name: '加载失败', vod_content: withIntro('无法获取歌曲信息'),
                vod_remarks: '加载失败', vod_play_from: '酷我', vod_play_url: ''
            }] });
        }
        if (input.indexOf('bang_') === 0) {
            const bangId = input.substring(5).split('::')[0];
            return JSON.stringify(wrapSongs('酷我排行榜', await fetchBangSongs(bangId, 200)));
        }
        if (input.indexOf('gedan_') === 0) {
            const pid = input.substring(6).split('::')[0];
            return JSON.stringify(wrapSongs('酷我歌单', await fetchGedanSongs(pid, 30)));
        }
        if (/^\d+$/.test(input)) {
            const ij = await getJSON('https://wapi.kuwo.cn/api/www/artist/artist', { artistid: input }, false, 12000);
            const info = ij && ij.data || {};
            const songs = await getArtistSongs(input);
            const artistInfo = trim(String(info.info || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '));
            const play = [], pics = [];
            for (const song of songs) {
                let label = song.name;
                if (song.album) label += ' - ' + song.album;
                label = label.replace(/[$#]/g, ' ').trim();
                let id = song.rid;
                const pic = cleanPic(song.pic || song.albumpic);
                if (pic) id += PIC_SEP + pic;
                pics.push(pic);
                play.push(label + '$' + id);
            }
            return JSON.stringify({ list: [{
                vod_id: input, vod_name: info.name || '未知歌手',
                vod_pic: hd(info.pic300 || info.pic),
                vod_content: withIntro(artistInfo || '暂无歌手简介'),
                vod_remarks: '歌曲 :   ' + songs.length + '首',
                vod_actor: info.name || '', vod_play_from: '酷我',
                vod_play_url: play.join('#'), vod_play_pic: pics.join('#'), vod_play_pic_ratio: 1.0
            }] });
        }
        // 兼容直接传入的 rid@@pic 或旧版 rid&&pic&&pic。
        const split = splitPlayId(input);
        const song = await fetchSongDetail(split.rid, split.cover);
        if (song) return JSON.stringify(wrapSongs('酷我音乐', [song]));
        return JSON.stringify({ list: [] });
    } catch (e) {
        return JSON.stringify({ list: [{
            vod_id: input, vod_name: '加载失败', vod_content: withIntro('加载详情失败'),
            vod_remarks: '加载失败', vod_actor: '', vod_play_from: '酷我', vod_play_url: ''
        }] });
    }
}

// ==================== 音频解析 ====================
async function trackInfo(rid, br) {
    const r = await kwGet('https://changenotice.kuwo.cn/mobi.s', {
        f: 'web', source: TRACK_SOURCE, type: 'convert_url_with_sign',
        rid, br, user: randUser()
    }, { 'User-Agent': OKHTTP_UA }, 10000);
    const j = r.json;
    if (!j || j.code !== 200 || !j.data) return null;
    const url = trim(j.data.url);
    if (!/^https?:/i.test(url)) return null;
    return {
        url, ekey: String(j.data.ekey || ''), bitrate: toInt(j.data.bitrate, 0),
        format: String(j.data.format || '').toLowerCase()
    };
}

async function legacyInfo(rid, br, fmt) {
    const kbps = LEGACY_BR[br];
    if (!kbps) return null;
    const j = await getJSON('https://nmobi.kuwo.cn/mobi.s', {
        f: 'web', user: '0', source: 'kwplayer_ar_4.4.2.7_B_nuoweida_vh.apk',
        type: 'convert_url_with_sign', rid, bitrate: kbps, format: fmt
    }, false, 10000);
    if (j && j.code === 200 && j.data && j.data.url) {
        return { url: trim(j.data.url), ekey: '', bitrate: kbps, format: fmt };
    }
    return null;
}

function urlKey(url) {
    const u = String(url || '').split('?')[0];
    const m = /\/resource\/(.+)$/.exec(u);
    return m ? m[1] : u;
}

function brNum(br) {
    const m = /^(\d+)/.exec(String(br));
    return m ? toInt(m[1], 0) : 0;
}

async function resolveAudio(rid, br, fmt) {
    let info = await trackInfo(rid, br);
    if (!info) info = await legacyInfo(rid, br, fmt);
    if (!info) return '';
    const want = brNum(br);
    if (want >= 2000 && info.bitrate && info.bitrate !== want) return '';
    const path = info.url.split('?')[0].toLowerCase();
    const encrypted = info.format === 'mflac' || /\.mflac$/.test(path) || /\.(mgg|mmp4|mqc)$/.test(path);
    // Python 版通过本地 HTTP 代理解密；QuickJS 无该本地服务，加密档位直接跳过，尝试其他明文音质。
    if (encrypted || (info.format === 'mflac' && !info.ekey)) return '';
    return info.url;
}

function orderedTiers() {
    const tiers = AUDIO_TIERS.slice();
    const q = _settings.quality;
    const master = t => t[0].indexOf('母带') >= 0;
    const surround = t => t[0].indexOf('环绕') >= 0;
    const lossless = t => (String(t[2]).toLowerCase().indexOf('flac') >= 0 || t[0].indexOf('无损') >= 0) && !master(t) && !surround(t);
    const by320 = t => String(t[1][0]).indexOf('320') >= 0;
    const by128 = t => String(t[1][0]).indexOf('128') >= 0;
    function group(fn) { return tiers.filter(fn); }
    if (q === 'high') {
        return group(by320).concat(group(lossless), group(t => master(t) || surround(t)), group(t => !(by320(t) || lossless(t) || master(t) || surround(t))));
    }
    if (q === 'standard') {
        return group(by128).concat(group(by320), group(lossless), group(t => master(t) || surround(t)));
    }
    return group(lossless).concat(group(master), group(surround), group(t => !(lossless(t) || master(t) || surround(t))));
}

function splitPlayId(s) {
    let value = trim(s);
    let cover = '';
    // 兼容旧模板的 rid&&pic&&pic。
    if (value.indexOf('&&') >= 0) {
        const pp = value.split('&&');
        value = pp[0];
        cover = pp[1] || '';
    }
    if (value.indexOf(PIC_SEP) >= 0) {
        const pp = value.split(PIC_SEP);
        value = pp[0];
        cover = pp[1] || cover;
    }
    if (value.indexOf('$') >= 0) value = value.substring(value.lastIndexOf('$') + 1);
    value = normalizeRid(value);
    if (value.indexOf('mv_') === 0) value = value.substring(3);
    if (value.indexOf('song_') === 0) value = value.substring(5);
    if (!cover) cover = _songPicCache[value] || '';
    return { rid: value, cover: cleanPic(cover) };
}

// ==================== 歌词 ====================
function lrcStamp(ms) {
    ms = Math.max(0, toInt(ms, 0));
    const min = Math.floor(ms / 60000);
    const sec = Math.floor(ms / 1000) % 60;
    const milli = ms % 1000;
    return (min < 10 ? '0' : '') + min + ':' + (sec < 10 ? '0' : '') + sec + '.' + String(milli).padStart(3, '0');
}

function formatLrcTime(seconds) {
    const ms = Math.round((Number(seconds) || 0) * 1000);
    return lrcStamp(ms);
}

function lxLineLyric(text) {
    const out = [];
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    for (const line of lines) {
        const re = /\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g;
        let end = 0, m;
        while ((m = re.exec(line)) && m.index === end) end = re.lastIndex;
        const prefix = line.substring(0, end);
        let body = line.substring(end)
            .replace(/<\d+:\d{2}(?:[.:]\d{1,3})?>/g, '')
            .replace(/<-?\d+,<-?\d+(?:,-?\d+)?>/g, '')
            .replace(/<-?\d+,-?\d+(?:,-?\d+)?>/g, '');
        out.push(prefix + body);
    }
    return out.join('\n');
}

function findLyricInJson(data) {
    if (typeof data === 'string') return /\[\d+:\d{2}/.test(data) || /<-?\d+,-?\d+/.test(data) ? data : '';
    if (Array.isArray(data)) {
        for (const it of data) {
            const r = findLyricInJson(it);
            if (r) return r;
        }
        return '';
    }
    if (data && typeof data === 'object') {
        for (const k of ['lyric', 'lrc', 'lrclist', 'content', 'data', 'result']) {
            if (data[k] !== undefined) {
                const r = findLyricInJson(data[k]);
                if (r) return r;
            }
        }
        for (const k in data) {
            const r = findLyricInJson(data[k]);
            if (r) return r;
        }
    }
    return '';
}

function parseLyricResponse(text) {
    if (!text) return '';
    let s = String(text).replace(/^\uFEFF/, '').trim();
    const m = /^data=([\s\S]+)$/.exec(s);
    if (m) s = m[1].trim();
    const j = safeJSONParse(s, null);
    if (j) {
        const lyric = findLyricInJson(j);
        if (lyric) return lyric;
    }
    return s;
}

async function fetchLineLyric(rid) {
    const j = await getJSON('https://kuwo.cn/openapi/v1/www/lyric/getlyric', { musicId: rid }, false, 7000);
    const list = j && j.data && j.data.lrclist;
    if (Array.isArray(list) && list.length) {
        return list.map(function (it) {
            return '[' + formatLrcTime(it.time || 0) + ']' + (it.lineLyric || '');
        }).join('\n');
    }
    return '';
}

function splitRenderUnits(text) {
    const units = [];
    let buf = '';
    for (const ch of String(text)) {
        if (/^[A-Za-z0-9']$/.test(ch)) buf += ch;
        else {
            if (buf) { units.push(buf); buf = ''; }
            units.push(ch);
        }
    }
    if (buf) units.push(buf);
    return units;
}

function unitWeight(u) {
    if (!u) return 0;
    if (u === ' ') return 0.2;
    if (u.length === 1) {
        if ('。！？；：'.indexOf(u) >= 0) return 1.6;
        if ('，、'.indexOf(u) >= 0) return 1.2;
        if (/^[\x00-\x7F]$/.test(u)) return '.!?;:'.indexOf(u) >= 0 ? 0.9 : (u === ',' ? 0.7 : 0.5);
        return 1.0;
    }
    return Math.min(Math.max(0.5, u.length * 0.35), 1.6);
}

function estimateUnitMs(entries) {
    if (entries.length < 2) return 350;
    const span = entries[entries.length - 1][0] - entries[0][0];
    if (span <= 0) return 350;
    let tw = 0;
    for (const e of entries) for (const u of splitRenderUnits(e[1])) tw += unitWeight(u);
    if (tw <= 0) return 350;
    return Math.max(120, Math.min(Math.floor(span / tw), 1200));
}

function deriveWordLyricFromLine(lineLrc) {
    const entries = [];
    let offset = 0;
    for (const line of String(lineLrc || '').replace(/\r/g, '').split('\n')) {
        const om = /^\[offset:\s*([+-]?\d+)\s*\]/i.exec(line);
        if (om) { offset = toInt(om[1], 0); continue; }
        const m = /\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/.exec(line);
        if (!m) continue;
        let text = line.substring(m[0].length)
            .replace(/<\d+:\d{2}(?:[.:]\d{1,3})?>/g, '')
            .replace(/<-?\d+,-?\d+(?:,-?\d+)?>/g, '');
        if (!trim(text)) continue;
        const ms = toInt(m[1]) * 60000 + toInt(m[2]) * 1000 + toInt((m[3] || '').padEnd(3, '0'), 0) + offset;
        entries.push([ms, text]);
    }
    if (!entries.length) return '';
    entries.sort((a, b) => a[0] - b[0]);
    const perUnit = estimateUnitMs(entries);
    const output = [];
    for (let i = 0; i < entries.length; i++) {
        const start = entries[i][0], text = entries[i][1];
        const nextStart = i + 1 < entries.length ? entries[i + 1][0] : null;
        const units = splitRenderUnits(text);
        const weights = units.map(unitWeight);
        let tw = 0;
        for (const w of weights) tw += w;
        if (!units.length || tw <= 0) {
            output.push('[' + lrcStamp(start) + ']' + text);
            continue;
        }
        let est = Math.max(Math.floor(tw * perUnit), 800);
        let dur;
        if (nextStart === null) dur = est + 1500;
        else {
            const gap = Math.max(0, nextStart - start);
            dur = Math.min(gap, est);
            if (dur < gap * 0.9) dur = Math.floor(gap * 0.9);
            if (dur < 400) dur = Math.min(gap, 400);
        }
        if (dur <= 0) dur = 500;
        let cum = 0;
        const parts = [];
        for (let j = 0; j < units.length; j++) {
            const us = Math.round(cum / tw * dur);
            cum += weights[j];
            let ue = Math.round(cum / tw * dur);
            if (ue <= us) ue = us + 30;
            parts.push('<' + us + ',' + Math.max(0, ue - us) + '>' + units[j]);
        }
        output.push('[' + lrcStamp(start) + ']' + parts.join(''));
    }
    return output.join('\n');
}

async function fetchWordLyric(rid, fallbackLine) {
    const candidates = [
        'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.1.0.0_B_jiakong_vh.apk&type=lyric&rid=' + rid + '&lrcx=1&vipver=1',
        'http://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.1.0.0_B_jiakong_vh.apk&type=lyric&rid=' + rid + '&lrcx=1&vipver=1',
        'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_4.4.2.7_B_nuoweida_vh.apk&type=lyric&rid=' + rid + '&lrcx=1&vipver=1',
        'https://nmobi.kuwo.cn/mobi.s?f=web&user=0&source=kwplayer_ar_5.1.0.0_B_jiakong_vh.apk&type=lyric&rid=' + rid + '&lrcx=1&vipver=1'
    ];
    for (const u of candidates) {
        const text = await requestText(u, null, { headers: headers(false), timeout: 7000 });
        if (!text) continue;
        const lyric = parseLyricResponse(text);
        if (lyric && /<-?\d+,-?\d+/.test(lyric)) return lyric;
    }
    if (_settings.fakeWordLyric) {
        const line = fallbackLine || await fetchLineLyric(rid);
        if (line) return deriveWordLyricFromLine(line);
    }
    return '';
}

const B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 1023) << 10) | (str.charCodeAt(++i) & 1023);
            out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

function b64encode(str) {
    const bytes = utf8Bytes(str);
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | ((i + 1 < bytes.length ? bytes[i + 1] : 0) << 8) | (i + 2 < bytes.length ? bytes[i + 2] : 0);
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63];
        out += i + 1 < bytes.length ? B64C[(n >> 6) & 63] : '=';
        out += i + 2 < bytes.length ? B64C[n & 63] : '=';
    }
    return out;
}

function ssaTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor(sec % 3600 / 60);
    const s = Math.floor(sec % 60);
    const cs = Math.floor(sec * 100 % 100);
    return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

function createSsaSubtitle(lrc) {
    const lines = [];
    for (const line of String(lrc || '').split('\n')) {
        const m = /^\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)$/.exec(line);
        if (!m) continue;
        const text = trim(m[4]);
        if (!text) continue;
        const ms = toInt(m[3].length === 2 ? m[3] + '0' : m[3], 0);
        lines.push({ start: toInt(m[1]) * 60 + toInt(m[2]) + ms / 1000, text });
    }
    if (!lines.length) return '';
    const preamble = '[Script Info]\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 720\nWrapStyle: 0\n[V4+ Styles]\n' +
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n' +
        'Style: WAITING_TOP2,Roboto,55,&H0000FFFF,&H00808080,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,1,2,0,0,180,1\n' +
        'Style: WAITING_TOP1,Roboto,55,&H0000FFFF,&H00808080,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,1,2,0,0,260,1\n' +
        'Style: PLAYING_CENTER,Roboto,60,&H0000FF00,&H00808080,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,2,2,2,0,0,340,1\n' +
        'Style: PLAYED_BOTTOM1,Roboto,55,&H0000FFFF,&H00808080,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,1,2,0,0,420,1\n' +
        'Style: PLAYED_BOTTOM2,Roboto,55,&H0000FFFF,&H00808080,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,1,2,0,0,500,1\n' +
        '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
    const events = [];
    for (let i = 0; i < lines.length; i++) {
        const cur = lines[i];
        const end = i + 1 < lines.length ? lines[i + 1].start : cur.start + 5;
        const s = ssaTime(cur.start), e = ssaTime(end);
        const w2 = lines[i + 2], w1 = lines[i + 1], p1 = lines[i - 1], p2 = lines[i - 2];
        if (w2) events.push('Dialogue: 1,' + s + ',' + e + ',WAITING_TOP2,,0,0,0,,' + w2.text);
        if (w1) events.push('Dialogue: 2,' + s + ',' + e + ',WAITING_TOP1,,0,0,0,,' + w1.text);
        events.push('Dialogue: 3,' + s + ',' + e + ',PLAYING_CENTER,,0,0,0,,' + cur.text);
        if (p1) events.push('Dialogue: 4,' + s + ',' + e + ',PLAYED_BOTTOM1,,0,0,0,,' + p1.text);
        if (p2) events.push('Dialogue: 5,' + s + ',' + e + ',PLAYED_BOTTOM2,,0,0,0,,' + p2.text);
    }
    return preamble + events.join('\n');
}

// ==================== MV 播放 ====================
function extractMvUrl(value) {
    if (!value) return '';
    if (Array.isArray(value)) {
        for (const it of value) {
            const u = extractMvUrl(it);
            if (u) return u;
        }
        return '';
    }
    if (typeof value === 'object') {
        for (const k of ['url', 'mvurl', 'playUrl', 'playurl', 'data']) {
            const u = extractMvUrl(value[k]);
            if (u) return u;
        }
        return '';
    }
    let s = String(value).trim();
    if (!s) return '';
    if (s.charAt(0) === '{' || s.charAt(0) === '[') {
        const j = safeJSONParse(s, null);
        if (j) {
            const u = extractMvUrl(j);
            if (u) return u;
        }
    }
    const m = /^url=(https?:\/\/[^\r\n]+)/mi.exec(s);
    if (m) s = m[1].trim();
    s = trim(s);
    if (/^https?:\/\/[^\s<>"']+$/i.test(s) && !/\.(mp3|aac|flac|m4a|mflac|ogg|wma)(\?|$)/i.test(s.split('?')[0])) return s;
    return '';
}

async function resolveMv(rid, quality) {
    rid = normalizeRid(rid);
    if (!/^\d+$/.test(rid)) {
        const m = /(\d+)/.exec(rid);
        if (m) rid = m[1];
    }
    if (!/^\d+$/.test(rid)) return '';
    const info = await mvClientInfo(rid);
    if (!info.vid) return '';
    const params = {
        f: 'web', type: 'get_url_by_vid', vid: info.vid, quality: quality || 'mp4',
        prod: 'kwplayer_ar_' + MV_CLIENT_VERSION, source: MV_CLIENT_SOURCE,
        corp: 'kuwo', newver: '3', vipver: MV_CLIENT_VERSION,
        secureScreen: '1', p2pid: '1', h265: '0', uid: '0', loginUid: '0', loginSid: '0'
    };
    const r = await kwGet('https://anymatch.kuwo.cn/api/mv/play', params, {
        'User-Agent': MV_UA, Referer: REFERER
    }, 9000);
    let url = r.json && r.json.code === 200 ? extractMvUrl(r.json.data) : '';
    if (!url) {
        const old = await kwGet('https://nmobi.kuwo.cn/mobi.s', {
            f: 'web', type: 'get_url_by_vid', vid: info.vid
        }, { 'User-Agent': MV_UA, Referer: REFERER }, 9000);
        url = extractMvUrl(old.text);
    }
    return url;
}

async function playerMv(rid, cover) {
    for (const q of ['1080P', '720P', '480P', 'mp4']) {
        const url = await resolveMv(rid, q);
        if (url) {
            return {
                parse: 0, jx: 0, playUrl: '', url, format: 'mp4',
                header: { 'User-Agent': MV_UA, Referer: REFERER },
                lrc: '', pic: cover || '', cover: cover || '', artwork: cover || ''
            };
        }
    }
    return { parse: 0, playUrl: '', url: '', header: {}, lrc: '', pic: cover || '', cover: cover || '' };
}

// ==================== 播放入口 ====================
async function play(flag, id, vipFlags) {
    const raw = String(id === undefined || id === null ? '' : id);
    if (/^https?:\/\//i.test(raw) && raw.indexOf(PIC_SEP) < 0) {
        return JSON.stringify({
            parse: 0, playUrl: '', url: raw,
            header: { 'User-Agent': UA, Referer: REFERER }, lrc: ''
        });
    }
    const split = splitPlayId(raw);
    const rid = split.rid;
    let cover = split.cover;
    if (!cover) cover = await fetchSongPic(rid);
    const isMv = String(flag || '').trim().toUpperCase() === 'MV' || raw.indexOf('mv_') === 0;
    if (isMv) return JSON.stringify(await playerMv(rid, cover));

    const urls = [], seen = {};
    for (const tier of orderedTiers()) {
        const name = tier[0], brs = tier[1], fmt = tier[2];
        for (const br of brs) {
            const url = await resolveAudio(rid, br, fmt);
            if (!url) continue;
            const key = urlKey(url);
            if (seen[key]) continue;
            seen[key] = 1;
            urls.push(name, url);
            break;
        }
    }
    if (!urls.length) {
        return JSON.stringify({
            parse: 0, playUrl: '', url: '', header: {}, lrc: '',
            pic: cover, cover, artwork: cover
        });
    }

    let lineLrc = await fetchLineLyric(rid);
    let lrc = lineLrc;
    let usedWordLrc = false;
    if (_settings.lyricMode === 'word') {
        const wordLrc = await fetchWordLyric(rid, lineLrc);
        if (wordLrc) {
            if (!lineLrc) lineLrc = lxLineLyric(wordLrc);
            lrc = wordLrc;
            usedWordLrc = true;
        }
    } else if (!lineLrc) {
        const fallback = await fetchWordLyric(rid, '');
        if (fallback) lineLrc = lxLineLyric(fallback);
        lrc = lineLrc;
    }
    const result = {
        parse: 0, playUrl: '', url: urls, lrc,
        pic: cover, cover, artwork: cover,
        header: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Referer: REFERER }
    };
    if (lineLrc && !usedWordLrc) {
        const ssa = createSsaSubtitle(lineLrc);
        if (ssa) result.subs = [{
            name: '5行歌词', url: 'data:text/x-ssa;base64,' + b64encode(ssa),
            format: 'text/x-ssa', selected: true
        }];
    }
    return JSON.stringify(result);
}

// ==================== 搜索 / 动作 ====================
async function search(key, quick, pg) {
    let keyword = String(key || '').trim();
    let singer = false;
    if (keyword.indexOf('歌手:') === 0 || keyword.indexOf('歌手：') === 0) {
        keyword = keyword.substring(3).trim();
        singer = true;
    }
    if (!keyword) return JSON.stringify({ list: [], page: 1, pagecount: 0, limit: 0, total: 0 });
    const result = singer ? await searchArtists(keyword, pg) : await searchSongsResult(keyword, pg);
    return JSON.stringify(result);
}

async function action(actionStr, value) {
    let payload = {}, actionId = '';
    try {
        payload = typeof actionStr === 'object' && actionStr ? actionStr : JSON.parse(String(actionStr || '{}'));
        actionId = payload.action || payload.actionId || '';
    } catch (e) {
        actionId = String(actionStr || '');
    }
    let actionValue = payload && payload.value;
    if (typeof actionValue === 'string') actionValue = parseExtendValue(actionValue);
    let secondValue = value;
    if (typeof secondValue === 'string') secondValue = parseExtendValue(secondValue);
    const val = Object.assign({}, actionValue || {}, secondValue || {});
    if (!val.input && payload && payload.input) val.input = payload.input;
    let toast = '';
    if (actionId === 'kw_toggle_lyric_mode') {
        _settings.lyricMode = _settings.lyricMode === 'word' ? 'line' : 'word';
        toast = '✅ 已切换为：' + (_settings.lyricMode === 'word' ? '逐字歌词' : '逐句歌词');
    } else if (actionId.indexOf('kw_quality_') === 0) {
        const q = actionId.substring('kw_quality_'.length);
        if (['lossless', 'high', 'standard'].indexOf(q) >= 0) {
            _settings.quality = q;
            toast = '✅ 默认音质已切换为：' + (q === 'lossless' ? '无损优先' : q === 'high' ? '高品质 320K' : '标准 128K');
        }
    } else if (actionId === 'kw_input_search') {
        let keyword = '';
        const input = val.input;
        if (Array.isArray(input)) {
            for (const it of input) if (it && it.id === 'keyword') keyword = String(it.value || '').trim();
        }
        if (!keyword) keyword = trim(val.keyword);
        _kwSearchKeyword = keyword;
        toast = keyword ? '🔍 搜索: ' + keyword : '请输入关键词';
    } else if (actionId === '最新评论') {
        return JSON.stringify({
            action: {
                type: 'comment', actionId: '最新评论', title: '最新评论',
                subtitle: '暂不支持评论功能', remarks: '评论功能开发中',
                list: [{ id: '功能提示', title: '暂不支持评论', subtitle: '', logo: '', content: '评论功能正在开发中...', remarks: '', remarks2: '' }]
            }
        });
    }
    return JSON.stringify({ action: { actionId: '__refresh_list__' }, toast });
}

const spider = {
    init, getName, home, homeVod, category, detail, search, play, action,
    homeContent: home, homeVideoContent: homeVod, categoryContent: category,
    detailContent: detail, searchContent: search, searchContentPage: search,
    playerContent: play, isVideoFormat, manualVideoCheck, destroy, localProxy
};

export function __jsEvalReturn() { return spider; }
export default spider;
