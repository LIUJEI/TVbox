// 开端 (api.kaiduan.fun) - TVBox QuickJS, 琉芸js版
const DEFAULT_EXT = {
    host: 'https://api.kaiduan.fun',
    path: {
        search: '/user/movie/cms/v1/search?name={key}&page=1&count=10',
        detail: '/user/movie/cms/v1/play?id='
    }
};
let HOST = DEFAULT_EXT.host;
let SITE = '';
let PATHS = DEFAULT_EXT.path;
let TIMEOUT = 10000;
const TARGETS = ['情色', '伦理', '福利', '同性'];
const PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_13_2; rv:107) Gecko/20100101 Firefox/98';

function headers() {
    return { 'User-Agent': UA, 'referer': HOST + '/', 'Cookie': HOST + '/' };
}

// ================= base64 / utf8 =================
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64ToBytes(s) {
    s = (s || '').replace(/[^A-Za-z0-9+\/=]/g, '');
    let out = [];
    let i = 0;
    while (i < s.length) {
        let e1 = B64.indexOf(s.charAt(i++));
        let e2 = B64.indexOf(s.charAt(i++));
        let c3 = i < s.length ? s.charAt(i++) : '=';
        let c4 = i < s.length ? s.charAt(i++) : '=';
        let e3 = c3 === '=' ? 64 : B64.indexOf(c3);
        let e4 = c4 === '=' ? 64 : B64.indexOf(c4);
        if (e1 < 0 || e2 < 0) break;
        let n = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
        out.push((n >> 16) & 255);
        if (e3 !== 64) out.push((n >> 8) & 255);
        if (e4 !== 64) out.push(n & 255);
    }
    return out;
}

function utf8Decode(bytes) {
    let out = '', k = 0;
    while (k < bytes.length) {
        let b = bytes[k++];
        if (b < 128) { out += String.fromCharCode(b); }
        else if (b < 224) { out += String.fromCharCode(((b & 31) << 6) | (bytes[k++] & 63)); }
        else if (b < 240) { out += String.fromCharCode(((b & 15) << 12) | ((bytes[k++] & 63) << 6) | (bytes[k++] & 63)); }
        else {
            let cp = ((b & 7) << 18) | ((bytes[k++] & 63) << 12) | ((bytes[k++] & 63) << 6) | (bytes[k++] & 63);
            cp -= 0x10000;
            out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
        }
    }
    return out;
}

// ================= AES-128-CBC 纯JS解密 =================
const SBOX = [0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16];
const INV_SBOX = [0x52,0x09,0x6a,0xd5,0x30,0x36,0xa5,0x38,0xbf,0x40,0xa3,0x9e,0x81,0xf3,0xd7,0xfb,0x7c,0xe3,0x39,0x82,0x9b,0x2f,0xff,0x87,0x34,0x8e,0x43,0x44,0xc4,0xde,0xe9,0xcb,0x54,0x7b,0x94,0x32,0xa6,0xc2,0x23,0x3d,0xee,0x4c,0x95,0x0b,0x42,0xfa,0xc3,0x4e,0x08,0x2e,0xa1,0x66,0x28,0xd9,0x24,0xb2,0x76,0x5b,0xa2,0x49,0x6d,0x8b,0xd1,0x25,0x72,0xf8,0xf6,0x64,0x86,0x68,0x98,0x16,0xd4,0xa4,0x5c,0xcc,0x5d,0x65,0xb6,0x92,0x6c,0x70,0x48,0x50,0xfd,0xed,0xb9,0xda,0x5e,0x15,0x46,0x57,0xa7,0x8d,0x9d,0x84,0x90,0xd8,0xab,0x00,0x8c,0xbc,0xd3,0x0a,0xf7,0xe4,0x58,0x05,0xb8,0xb3,0x45,0x06,0xd0,0x2c,0x1e,0x8f,0xca,0x3f,0x0f,0x02,0xc1,0xaf,0xbd,0x03,0x01,0x13,0x8a,0x6b,0x3a,0x91,0x11,0x41,0x4f,0x67,0xdc,0xea,0x97,0xf2,0xcf,0xce,0xf0,0xb4,0xe6,0x73,0x96,0xac,0x74,0x22,0xe7,0xad,0x35,0x85,0xe2,0xf9,0x37,0xe8,0x1c,0x75,0xdf,0x6e,0x47,0xf1,0x1a,0x71,0x1d,0x29,0xc5,0x89,0x6f,0xb7,0x62,0x0e,0xaa,0x18,0xbe,0x1b,0xfc,0x56,0x3e,0x4b,0xc6,0xd2,0x79,0x20,0x9a,0xdb,0xc0,0xfe,0x78,0xcd,0x5a,0xf4,0x1f,0xdd,0xa8,0x33,0x88,0x07,0xc7,0x31,0xb1,0x12,0x10,0x59,0x27,0x80,0xec,0x5f,0x60,0x51,0x7f,0xa9,0x19,0xb5,0x4a,0x0d,0x2d,0xe5,0x7a,0x9f,0x93,0xc9,0x9c,0xef,0xa0,0xe0,0x3b,0x4d,0xae,0x2a,0xf5,0xb0,0xc8,0xeb,0xbb,0x3c,0x83,0x53,0x99,0x61,0x17,0x2b,0x04,0x7e,0xba,0x77,0xd6,0x26,0xe1,0x69,0x14,0x63,0x55,0x21,0x0c,0x7d];
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function gmul(a, b) {
    let p = 0;
    for (let i = 0; i < 8; i++) {
        if (b & 1) p ^= a;
        a = (a & 0x80) ? ((a << 1) ^ 0x11b) & 255 : (a << 1) & 255;
        b >>= 1;
    }
    return p;
}

function keyExpand(key) {
    let w = key.slice();
    let r = 0;
    while (w.length < 176) {
        let t = w.slice(w.length - 4);
        if (w.length % 16 === 0) {
            t = [SBOX[t[1]], SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
            t[0] ^= RCON[r++];
        }
        for (let j = 0; j < 4; j++) w.push(w[w.length - 16] ^ t[j]);
    }
    return w;
}

function aesDecryptBlock(w, block) {
    let s = block.slice();
    for (let i = 0; i < 16; i++) s[i] ^= w[160 + i];
    for (let round = 9; round >= 1; round--) {
        let t = s.slice();
        for (let r = 1; r < 4; r++)
            for (let c = 0; c < 4; c++)
                s[c * 4 + r] = t[((c - r + 4) % 4) * 4 + r];
        for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]] ^ w[round * 16 + i];
        for (let c = 0; c < 4; c++) {
            let a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
            s[c * 4]     = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
            s[c * 4 + 1] = gmul(a0, 9)  ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
            s[c * 4 + 2] = gmul(a0, 13) ^ gmul(a1, 9)  ^ gmul(a2, 14) ^ gmul(a3, 11);
            s[c * 4 + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9)  ^ gmul(a3, 14);
        }
    }
    let t = s.slice();
    for (let r = 1; r < 4; r++)
        for (let c = 0; c < 4; c++)
            s[c * 4 + r] = t[((c - r + 4) % 4) * 4 + r];
    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]] ^ w[i];
    return s;
}

function aesCbcDecrypt(key, iv, data) {
    let w = keyExpand(key);
    let prev = iv.slice();
    let out = [];
    for (let off = 0; off + 16 <= data.length; off += 16) {
        let block = data.slice(off, off + 16);
        let dec = aesDecryptBlock(w, block);
        for (let i = 0; i < 16; i++) out.push(dec[i] ^ prev[i]);
        prev = block;
    }
    // PKCS7 unpad
    if (out.length) {
        let n = out[out.length - 1];
        if (n > 0 && n <= 16 && n <= out.length) out.length = out.length - n;
    }
    return out;
}

// AkEdSJx + base64(key16|iv16|AES-CBC密文)
function decrypt(data) {
    const prefix = 'AkEdSJx';
    if (!data || typeof data !== 'string' || !data.startsWith(prefix)) return data;
    let bytes = b64ToBytes(data.slice(prefix.length));
    if (bytes.length < 32) return '';
    try {
        return utf8Decode(aesCbcDecrypt(bytes.slice(0, 16), bytes.slice(16, 32), bytes.slice(32)));
    } catch (e) {
        return '';
    }
}

// ================= 数据组装 =================
function arr2vods(arr) {
    let videos = [];
    if (!Array.isArray(arr)) return videos;
    for (const i of arr) {
        let classify = i.classify !== undefined ? i.classify : (i.category !== undefined ? i.category : i.vodClass);
        if (typeof classify === 'string' && TARGETS.some(t => classify.indexOf(t) !== -1)) continue;
        videos.push({
            vod_id: String(i.url !== undefined ? i.url : (i.vodId !== undefined ? i.vodId : i.id)),
            vod_name: i.name !== undefined ? i.name : i.vodName,
            vod_pic: i.pic !== undefined ? i.pic : i.vodPic,
            vod_remarks: i.remarks !== undefined ? i.remarks : i.vodRemarks,
            vod_year: i.year !== undefined ? i.year : i.vodYear,
            type_name: classify
        });
    }
    return videos;
}

async function fetchDecrypted(url) {
    const r = await req(url, { headers: headers(), timeout: TIMEOUT });
    return decrypt(r && r.content ? r.content : '');
}

// ================= 接口 =================
async function init(extend) {
    try {
        let ext = extend ? (typeof extend === 'string' ? JSON.parse(extend) : extend) : DEFAULT_EXT;
        HOST = (ext.host || DEFAULT_EXT.host).replace(/\/+$/, '');
        SITE = ext.site || '';
        PATHS = ext.path || DEFAULT_EXT.path;
        if (ext.timeout) TIMEOUT = ext.timeout < 1000 ? ext.timeout * 1000 : ext.timeout;
    } catch (e) { }
}

async function home(filter) {
    return JSON.stringify({
        class: [
            { type_id: '电影', type_name: '电影' },
            { type_id: '连续剧', type_name: '连续剧' },
            { type_id: '动漫', type_name: '动漫' },
            { type_id: '短剧', type_name: '短剧' },
            { type_id: '综艺', type_name: '综艺' },
            { type_id: '纪录片', type_name: '纪录片' }
        ]
    });
}

async function homeVod() {
    return category('电影,连续剧,动漫,短剧,综艺,纪录片', 1, false, {});
}

async function category(tid, pg, filter, extend) {
    try {
        let names = String(tid).split(',').map(encodeURIComponent).join(',');
        let url = HOST + '/user/movie/cms/v1/category?count=20&names=' + names + '&page=' + (pg || 1);
        let text = await fetchDecrypted(url);
        let data = JSON.parse(text).datas;
        return JSON.stringify({ list: arr2vods(data) });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

async function detail(id) {
    try {
        id = String(id);
        let path;
        if (id.indexOf('http') === 0) {
            path = id;
        } else {
            path = PATHS.detail.indexOf('{key}') !== -1 ? PATHS.detail.replace('{key}', id) : PATHS.detail + id;
            if (path.indexOf('http') !== 0) path = HOST + path;
        }
        let raw = JSON.parse(await fetchDecrypted(path));
        let data = raw.data !== undefined ? raw.data : raw;
        let classify = data.classify !== undefined ? data.classify : (data.category !== undefined ? data.category : data.vodClass);
        if (typeof classify === 'string' && TARGETS.some(t => classify.indexOf(t) !== -1)) {
            return JSON.stringify({ list: [] });
        }
        let show = [], playUrls = [], urls2 = [];
        let eps = data.episodes || data.episodeList || [];
        for (const i of eps) {
            if (i && typeof i === 'object' && Array.isArray(i.episode)) {
                let urls = [];
                for (const j of i.episode) urls.push(j.name + '$' + j.url);
                show.push(i.title !== undefined ? i.title : i.name);
                playUrls.push(urls.join('#'));
            } else if (i && i.name !== undefined) {
                urls2.push(i.name + '$' + i.url);
            }
        }
        if (urls2.length) {
            show.push('1线');
            playUrls = [urls2.join('#')];
        }
        if (!(show.length && playUrls.length) && Array.isArray(raw.datas)) {
            for (const i of raw.datas) {
                show.push(i.name);
                playUrls.push(i.urls);
            }
        }
        let content = String(data.details !== undefined ? data.details : (data.vodContent !== undefined ? data.vodContent : (data.content || '')));
        if (content.indexOf(PREFIX) !== 0) content = PREFIX + content;
        return JSON.stringify({
            list: [{
                vod_id: id,
                vod_name: data.name !== undefined ? data.name : data.vodName,
                vod_pic: data.pic !== undefined ? data.pic : data.vodPic,
                vod_remarks: data.remarks !== undefined ? data.remarks : data.vodRemarks,
                vod_year: data.year !== undefined ? data.year : data.vodYear,
                vod_area: data.area !== undefined ? data.area : data.vodArea,
                vod_actor: data.actor !== undefined ? data.actor : data.vodActor,
                vod_director: data.director !== undefined ? data.director : data.vodDirector,
                vod_content: content,
                vod_play_from: show.join('$$$'),
                vod_play_url: playUrls.join('$$$'),
                type_name: classify
            }]
        });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

async function search(wd, quick, pg) {
    if (String(pg || '1') !== '1') return JSON.stringify({ list: [] });
    try {
        let path;
        if (SITE) {
            path = '/other/module?name=' + SITE + '&params=search|' + encodeURIComponent(wd);
        } else if (PATHS.search.indexOf('{key}') !== -1) {
            path = PATHS.search.replace('{key}', encodeURIComponent(wd));
        } else {
            path = PATHS.search + encodeURIComponent(wd);
        }
        if (path.indexOf('http') !== 0) path = HOST + path;
        let resp = JSON.parse(await fetchDecrypted(path));
        let data;
        if (resp.datas !== undefined || resp.data !== undefined) {
            data = resp.datas !== undefined ? resp.datas : resp.data;
        } else {
            data = resp;
        }
        return JSON.stringify({ list: arr2vods(data), page: 1 });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

function urlJoin(base, loc) {
    if (loc.indexOf('http') === 0) return loc;
    if (loc.indexOf('//') === 0) return base.split('://')[0] + ':' + loc;
    let m = base.match(/^(https?:\/\/[^\/]+)/);
    if (loc.charAt(0) === '/') return (m ? m[1] : '') + loc;
    return base.substring(0, base.lastIndexOf('/') + 1) + loc;
}

async function rawUrl(original) {
    try {
        const r = await req(original, { timeout: 20000, redirect: false });
        let h = (r && r.headers) || {};
        let loc = h.location || h.Location;
        if (loc) return urlJoin(original, loc);
    } catch (e) { }
    return original;
}

async function play(flag, id, flags) {
    let url = String(id);
    try {
        if (url.indexOf('|') !== -1) url = await rawUrl(url);
    } catch (e) { }
    return JSON.stringify({
        jx: 0,
        parse: 0,
        url: url,
        header: { 'User-Agent': 'ijkplayer/1.0.0 (Linux;Android 11) ExoPlayerLib/2.14.1', 'Accept-Encoding': 'gzip' }
    });
}

export default { init, home, homeVod, category, detail, search, play };
