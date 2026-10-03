// 华数 wasu.cn —— 由 华数.py 移植为 qjs 单文件
// 签名流程：首页HTML抓index JS → 提取secret_b64 → HMAC-SHA256(data, key=b64decode(secret)) → base64 → x-sign 头
const XURL = 'https://www.wasu.cn';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
const HEADER_Z = {
    'accept': '*/*', 'accept-language': 'zh-CN,zh;q=0.9', 'cache-control': 'no-cache',
    'origin': XURL, 'referer': XURL, 'user-agent': UA
};
const DESC_PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';

let _secretB64 = '';   // 缓存 secret key
let _secretTtl = 0;    // 缓存过期时间戳

// ---------------- base64 ----------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64dec(str) {
    str = String(str || '').replace(/[^A-Za-z0-9+/=]/g, '');
    const out = [];
    for (let i = 0; i < str.length; i += 4) {
        const c0 = B64.indexOf(str[i]), c1 = B64.indexOf(str[i + 1]);
        const c2 = B64.indexOf(str[i + 2]), c3 = B64.indexOf(str[i + 3]);
        if (c0 < 0 || c1 < 0) break;
        out.push((c0 << 2) | (c1 >> 4));
        if (c2 >= 0 && str[i + 2] !== '=') out.push(((c1 & 15) << 4) | (c2 >> 2));
        if (c3 >= 0 && str[i + 3] !== '=') out.push(((c2 & 3) << 6) | c3);
    }
    return new Uint8Array(out);
}
function b64enc(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        s += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
        s += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
        s += i + 2 < bytes.length ? B64[c & 63] : '=';
    }
    return s;
}
function utf8ToBytes(s) {
    s = String(s);
    const out = [];
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
        else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
}

// ---------------- SHA-256 / HMAC-SHA256 ----------------
const SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];
function rotr32(n, x) { return (x >>> n) | (x << (32 - n)); }
function sha256Bytes(msgBytes) {
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const bytes = Array.from(msgBytes);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    bytes.push(0, 0, 0, 0);
    for (let i = 3; i >= 0; i--) bytes.push((bitLen >>> (i * 8)) & 0xff);
    const w = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) |
                    (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr32(7, w[i - 15]) ^ rotr32(18, w[i - 15]) ^ (w[i - 15] >>> 3);
            const s1 = rotr32(17, w[i - 2]) ^ rotr32(19, w[i - 2]) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (let i = 0; i < 64; i++) {
            const S1 = rotr32(6, e) ^ rotr32(11, e) ^ rotr32(25, e);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + SHA_K[i] + w[i]) >>> 0;
            const S0 = rotr32(2, a) ^ rotr32(13, a) ^ rotr32(22, a);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
        H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        out[i * 4] = (H[i] >>> 24) & 0xff; out[i * 4 + 1] = (H[i] >>> 16) & 0xff;
        out[i * 4 + 2] = (H[i] >>> 8) & 0xff; out[i * 4 + 3] = H[i] & 0xff;
    }
    return out;
}
function hmacSha256(keyBytes, msgBytes) {
    let k = keyBytes;
    if (k.length > 64) k = sha256Bytes(k);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
        const b = i < k.length ? k[i] : 0;
        ipad[i] = b ^ 0x36;
        opad[i] = b ^ 0x5c;
    }
    // opad || sha256(ipad || msg)
    const inner = new Uint8Array(64 + msgBytes.length);
    inner.set(ipad, 0); inner.set(msgBytes, 64);
    const innerHash = sha256Bytes(inner);
    const outer = new Uint8Array(64 + 32);
    outer.set(opad, 0); outer.set(innerHash, 64);
    return sha256Bytes(outer);
}

// ---------------- helper ----------------

function withPrefix(s) {
    s = String(s == null ? '' : s).trim();
    if (!s || s.indexOf(DESC_PREFIX) === 0) return s;
    return DESC_PREFIX + s;
}

function buildQuery(params) {
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v != null && v !== '') parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    }
    return parts.join('&');
}

async function get(url, headers) {
    try {
        const r = await req(url, { headers: headers || {}, timeout: 15000 });
        return (r && r.content != null) ? String(r.content) : '';
    } catch (e) { return ''; }
}

async function postJson(url, headers, bodyObj) {
    try {
        const r = await req(url, {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json;charset=UTF-8' }, headers || {}),
            body: JSON.stringify(bodyObj || {}),
            timeout: 15000
        });
        const text = (r && r.content != null) ? String(r.content) : '';
        return text ? JSON.parse(text) : {};
    } catch (e) { return {}; }
}

// ---------------- secret key 提取 ----------------

async function fetchSecretB64(force) {
    const now = Date.now();
    if (_secretB64 && !force && now < _secretTtl) return _secretB64;

    // 1. 抓首页
    const headerX = { 'User-Agent': UA };
    const html = await get(XURL, headerX);
    if (!html) return _secretB64 || '';

    // 2. 正则抓 index JS 路径：src="(/143.209.xxx/assets/js/index-xxx.js)"
    const jsPathM = html.match(/src\s*=\s*["'](\/[\d\.]+\/assets\/js\/index-[\w\.-]+\.js)["']/i);
    if (!jsPathM) return _secretB64 || '';
    const jsUrl = XURL + jsPathM[1];

    // 3. 下载 JS
    const jsContent = await get(jsUrl, headerX);
    if (!jsContent) return _secretB64 || '';

    // 4. 正则抓 const xxx="aaa",yyy="bbb",zzz="ccc"; 取第 2 组
    const keyM = jsContent.match(/const\s+\w+\s*=\s*"([^"]+)"\s*,\s*\w+\s*=\s*"([^"]+)"\s*,\s*\w+\s*=\s*"([^"]+)"/);
    if (!keyM || !keyM[2]) return _secretB64 || '';

    _secretB64 = keyM[2];
    _secretTtl = now + 3600000; // 缓存 1 小时
    return _secretB64;
}

function computeSign(secretB64, dataString) {
    const keyBytes = b64dec(secretB64);
    const sig = hmacSha256(keyBytes, utf8ToBytes(dataString));
    return b64enc(sig);
}

async function getApiHeaders(secretB64, dataString) {
    const sign = computeSign(secretB64, dataString);
    return {
        'accept': 'application/json, text/plain, */*',
        'launchchannel': 'web_channel',
        'origin': XURL,
        'referer': XURL,
        'siteid': '1000101',
        'user-agent': UA,
        'x-sign': sign
    };
}

// ---------------- homeContent 硬编码分类+筛选器 ----------------

const HOME_CLASSES = [
    { type_id: '961', type_name: '电影' },
    { type_id: '962', type_name: '剧集' },
    { type_id: '963', type_name: '少儿' },
    { type_id: '965', type_name: '栏目' },
    { type_id: '966', type_name: '新闻' }
];

const FILTERS = {
    '961': [
        { key: '地区', name: '地区', value: [
            { n: '全部', v: '' }, { n: '内地', v: '内地' }, { n: '港台', v: '港台' },
            { n: '欧美', v: '欧美' }, { n: '日韩', v: '日韩' }, { n: '泰国', v: '泰国' }, { n: '其他', v: '其他' }
        ]},
        { key: '类型', name: '类型', value: [
            { n: '全部', v: '' }, { n: '动作', v: '动作' }, { n: '科幻', v: '科幻' },
            { n: '惊悚', v: '惊悚' }, { n: '冒险', v: '冒险' }, { n: '剧情', v: '剧情' },
            { n: '励志', v: '励志' }, { n: '爱情', v: '爱情' }, { n: '喜剧', v: '喜剧' },
            { n: '家庭', v: '家庭' }, { n: '历史', v: '历史' }, { n: '魔幻', v: '魔幻' },
            { n: '恐怖', v: '恐怖' }, { n: '战争', v: '战争' }, { n: '武侠', v: '武侠' }
        ]},
        { key: '年代', name: '年代', value: buildYearArr() }
    ],
    '962': [
        { key: '地区', name: '地区', value: [
            { n: '全部', v: '' }, { n: '内地', v: '内地' }, { n: '港台', v: '港台' },
            { n: '日韩', v: '日韩' }, { n: '欧美', v: '欧美' }, { n: '泰国', v: '泰国' }
        ]},
        { key: '类型', name: '类型', value: [
            { n: '全部', v: '' }, { n: '剧情', v: '剧情' }, { n: '喜剧', v: '喜剧' },
            { n: '爱情', v: '爱情' }, { n: '悬疑', v: '悬疑' }, { n: '古装', v: '古装' },
            { n: '玄幻', v: '玄幻' }, { n: '武侠', v: '武侠' }, { n: '动作', v: '动作' }
        ]},
        { key: '年代', name: '年代', value: buildYearArr() }
    ],
    '963': [
        { key: '类型', name: '类型', value: [
            { n: '全部', v: '' }, { n: '益智', v: '益智' }, { n: '动画', v: '动画' },
            { n: '亲子', v: '亲子' }, { n: '冒险', v: '冒险' }
        ]},
        { key: '年代', name: '年代', value: buildYearArr() }
    ],
    '965': [
        { key: '类型', name: '类型', value: [
            { n: '全部', v: '' }, { n: '综艺', v: '综艺' }, { n: '访谈', v: '访谈' },
            { n: '晚会', v: '晚会' }, { n: '真人秀', v: '真人秀' }
        ]}
    ],
    '966': [
        { key: '类型', name: '类型', value: [
            { n: '全部', v: '' }, { n: '国内视野', v: '国内视野' }, { n: '国际纵览', v: '国际纵览' },
            { n: '军事话题', v: '军事话题' }, { n: '社会百态', v: '社会百态' }, { n: '央视频', v: '央视频' }
        ]}
    ]
};
function buildYearArr() {
    const out = [{ n: '全部', v: '' }];
    for (let y = 2026; y >= 2010; y--) out.push({ n: String(y), v: String(y) });
    return out;
}

// ---------------- 接口 ----------------

async function init(cfg) {}

async function home(filter) {
    return JSON.stringify({ class: HOME_CLASSES, list: [], filters: FILTERS });
}

async function homeVod() {
    // 原华数.py homeVideoContent 是 pass（空实现），降级取第一个分类第一页
    try {
        const sec = await fetchSecretB64();
        if (!sec) return JSON.stringify({ list: [] });
        const params = {
            functionName: 'getNewsSearchedByCondition',
            nodeId: '961', nodeTag: '', yearTag: '', countryTag: '',
            orderType: '0', pageSize: '40', page: '1', keyword: '', siteId: '1000101'
        };
        const headers = await getApiHeaders(sec, '{}');
        const url = 'https://ups.5g.wasu.tv/rmp-user-suggest/1000101/hzhs/searchServlet?' + buildQuery(params);
        const text = await get(url, headers);
        const obj = text ? JSON.parse(text) : {};
        const data = (obj && obj.data) || [];
        const list = data.map(parseCatVideo).filter(Boolean);
        return JSON.stringify({ list: list });
    } catch (e) { return JSON.stringify({ list: [] }); }
}

function parseCatVideo(vod) {
    if (!vod || typeof vod !== 'object') return null;
    const pic = String(vod.hPic || vod.vPic || vod.poster || '');
    const title = String(vod.title || '');
    if (!title) return null;
    return {
        vod_id: String(vod.nodeId || '') + '@' + String(vod.newsId || ''),
        vod_name: title,
        vod_pic: pic,
        vod_year: String(vod.pubTime || ''),
        vod_remarks: String(vod.episodeDesc || '')
    };
}

async function category(tid, pg, filter, extend) {
    let ext = extend || {};
    if (typeof ext === 'string' && ext) { try { ext = JSON.parse(ext); } catch (e) { ext = {}; } }
    const page = parseInt(pg || 1, 10) || 1;
    const NdType = ext['年代'] || '全部';
    const DqType = ext['地区'] || '全部';
    const LxType = ext['类型'] || '全部';
    const sec = await fetchSecretB64();
    if (!sec) return JSON.stringify({ list: [], page: page, pagecount: 1, limit: 0, total: 0 });

    const params = {
        functionName: 'getNewsSearchedByCondition',
        nodeId: String(tid),
        nodeTag: LxType === '全部' ? '' : LxType,
        yearTag: NdType === '全部' ? '' : NdType,
        countryTag: DqType === '全部' ? '' : DqType,
        orderType: '0', pageSize: '40', page: String(page), keyword: '', siteId: '1000101'
    };
    const headers = await getApiHeaders(sec, '{}');
    const url = 'https://ups.5g.wasu.tv/rmp-user-suggest/1000101/hzhs/searchServlet?' + buildQuery(params);
    const text = await get(url, headers);
    const obj = text ? JSON.parse(text) : {};
    const data = (obj && obj.data) || [];
    const list = data.map(parseCatVideo).filter(Boolean);
    return JSON.stringify({ list: list, page: page, pagecount: 9999, limit: 40, total: 999999 });
}

async function detail(id) {
    const did = String(id || '').trim();
    const parts = did.split('@');
    if (parts.length < 2) return JSON.stringify({ list: [] });

    const sec = await fetchSecretB64();
    if (!sec) return JSON.stringify({ list: [] });

    const params = { siteId: '1000101', functionName: 'getCurrentNews', nodeId: parts[0], newsId: parts[1], platform: 'web' };
    const headers = await getApiHeaders(sec, '{}');
    const url = 'https://mcspapp.5g.wasu.tv/bvradio_app/hzhs/newsServlet?' + buildQuery(params);
    const text = await get(url, headers);
    const obj = text ? JSON.parse(text) : {};
    const d = (obj && obj.data) || {};
    if (!d) return JSON.stringify({ list: [] });

    // 播放列表
    let bofang = '';
    const vodList = d.vodList || [];
    for (const vod of vodList) {
        const title = String(vod.title || '');
        const fileList = vod.fileList || [];
        let playUrl = '';
        if (fileList.length > 1) playUrl = String(fileList[1].playUrl || '');
        else if (fileList.length > 0) playUrl = String(fileList[0].playUrl || '');
        if (title && playUrl) bofang += title + '$' + playUrl + '#';
    }
    bofang = bofang.replace(/#$/, '');

    const vod = {
        vod_id: did,
        vod_name: String(d.title || ''),
        vod_director: String(d.director || ''),
        vod_actor: String(d.actor || ''),
        vod_remarks: String(d.episodeDesc || ''),
        vod_year: String(d.pubTime || ''),
        vod_area: String(d.countryTag || ''),
        vod_content: withPrefix(String(d.newsAbstract || '')),
        vod_pic: String(d.hPic || d.vPic || d.poster || d.coverImg || ''),
        vod_play_from: '华数',
        vod_play_url: bofang
    };
    return JSON.stringify({ list: [vod] });
}

async function search(wd, quick, pg) {
    const key = String(wd || '').trim();
    if (!key) return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 0, total: 0 });
    const page = parseInt(pg || 1, 10) || 1;

    const sec = await fetchSecretB64();
    if (!sec) return JSON.stringify({ list: [], page: page, pagecount: 1, limit: 0, total: 0 });

    const params = {
        functionName: 'getNewsSearched',
        searchNewsType: '3,4,5',
        keyword: key,
        pageSize: '20', page: String(page), siteId: '1000101'
    };
    const headers = await getApiHeaders(sec, '{}');
    const url = 'https://ups.5g.wasu.tv/rmp-user-suggest/1000101/hzhs/searchServlet?' + buildQuery(params);
    const text = await get(url, headers);
    const obj = text ? JSON.parse(text) : {};
    const data = (obj && obj.data) || [];
    const list = data.map(parseCatVideo).filter(Boolean);
    return JSON.stringify({ list: list, page: page, pagecount: 9999, limit: 20, total: 999999 });
}

async function play(flag, id, vipFlags) {
    const raw = String(id || '').trim();
    if (!raw) return JSON.stringify({ parse: 0, url: '', header: HEADER_Z });

    // normalize: .mp4 → /playlist.m3u8
    const normalized = raw.replace(/\.mp4$/i, '/playlist.m3u8');
    const sec = await fetchSecretB64();
    if (!sec) return JSON.stringify({ parse: 0, url: normalized, header: HEADER_Z });

    const bodyObj = { playUrl: normalized, platform: 'web' };
    const dataString = JSON.stringify(bodyObj);
    const headers = await getApiHeaders(sec, dataString);
    const body = JSON.stringify(bodyObj);

    try {
        const r = await req('https://mcspapp.5g.wasu.tv/thirdApiFile/file/getPlayUrl', {
            method: 'POST', headers: headers, body: body, timeout: 15000
        });
        const text = (r && r.content != null) ? String(r.content) : '';
        const obj = text ? JSON.parse(text) : {};
        const playUrl = String((obj && obj.data && obj.data.playUrl) || '').trim();
        if (playUrl) {
            return JSON.stringify({ parse: 0, playUrl: '', url: playUrl, header: HEADER_Z });
        }
    } catch (e) {}
    return JSON.stringify({ parse: 0, playUrl: '', url: normalized, header: HEADER_Z });
}

export default { init, home, homeVod, category, detail, search, play };
