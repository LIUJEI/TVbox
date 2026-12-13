// 看客 (神马壳 com.shenma.tvlauncher 接口转换) - Quick琉芸JS 独立版
// // 数据源：/sk-api/*；响应前缀 FROMSKZZJM，AES-128/256-CBC + PKCS7
// 播放：/sk-api/vod/skjson?url=<剧集地址>&skjsonindex=0
// 兼容 __jsEvalReturn()，无外部模块、无 Node 依赖。
// ext 可直接使用：{"host":"https://kankelm.cn:2024/appdomain.txt","key":"ygcnbcvybqqckwqy","iv":"1583560747143708"}

// ==================== 固化配置 (看客) ====================
const CFG = {
    host: 'https://kankelm.cn:2024/appdomain.txt',
    key: 'ygcnbcvybqqckwqy',
    iv: '1583560747143708',
    ckkey: 'ygcnbcrvaervztmw',
    ckiv: '1212164105143708',
    ua: 'Dart/2.10 (dart:io)',
    mediaUa: 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1',
    pageSize: 18
};

let host = '';
let token = '';
let initPromise = null;
let configData = {};
let classesCache = null;
let filtersCache = {};
let homeCache = { time: 0, list: [] };

// ==================== 基础工具 ====================
function S(v) { return v === undefined || v === null ? '' : String(v); }
function trim(v) { return S(v).replace(/^\s+|\s+$/g, ''); }
function toInt(v, def) {
    const n = parseInt(S(v), 10);
    return isNaN(n) ? (def === undefined ? 0 : def) : n;
}
function safeJSON(text, def) {
    if (text && typeof text === 'object') return text;
    try { return JSON.parse(S(text)); } catch (e) { return def; }
}
function encodeQuery(v) { return encodeURIComponent(S(v)); }
function withQuery(url, params) {
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v === undefined || v === null) continue;
        parts.push(encodeQuery(k) + '=' + encodeQuery(v));
    }
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + parts.join('&');
}
function parseExtend(ext) {
    if (ext && typeof ext === 'object') return ext;
    const text = trim(ext);
    if (!text) return {};
    try {
        const j = JSON.parse(text);
        return j && typeof j === 'object' ? j : {};
    } catch (e) {
        // 也允许直接传域名。
        return /^https?:\/\//i.test(text) ? { host: text } : {};
    }
}
function picture(v) {
    let p = trim(v);
    if (p.indexOf('//') === 0) p = 'https:' + p;
    return p;
}

// ==================== UTF-8 / Base64 / HEX ====================
const B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 0x3FF) << 10) + (str.charCodeAt(++i) & 0x3FF);
            out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}
function utf8dec(bytes) {
    let out = '', i = 0;
    while (i < bytes.length) {
        const c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xE0) out += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
        else if (c < 0xF0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        else {
            const cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            const v = cp - 0x10000;
            out += String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 1023));
        }
    }
    return out;
}
function b64enc(bytes) {
    let out = '', i = 0;
    for (; i + 3 <= bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63] + B64C[(n >> 6) & 63] + B64C[n & 63];
    }
    if (i < bytes.length) {
        const n = (bytes[i] << 16) | (i + 1 < bytes.length ? bytes[i + 1] << 8 : 0);
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63];
        out += i + 1 < bytes.length ? B64C[(n >> 6) & 63] : '=';
        out += '=';
    }
    return out;
}
function b64dec(str) {
    const rev = {};
    for (let i = 0; i < 64; i++) rev[B64C[i]] = i;
    const clean = S(str).replace(/[^A-Za-z0-9+/]/g, '');
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < clean.length; i++) {
        acc = (acc << 6) | rev[clean[i]];
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((acc >> bits) & 255);
        }
    }
    return out;
}
function hexdec(str) {
    const clean = S(str).replace(/[^0-9a-fA-F]/g, '');
    const out = [];
    for (let i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.substring(i, i + 2), 16));
    return out;
}
function hexenc(bytes) {
    let out = '';
    for (const b of bytes) out += (b < 16 ? '0' : '') + b.toString(16);
    return out;
}

// ==================== MD5（用于 /get_config sign，优先使用宿主 md5X） ====================
const MD5K2 = [0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391];
const MD5S2 = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
function md5Text(text) {
    if (typeof md5X === 'function') { try { return S(md5X(text)); } catch (e) {} }
    const msg = utf8enc(text);
    const bitLenLo = (msg.length * 8) >>> 0;
    const bitLenHi = Math.floor(msg.length / 0x20000000) >>> 0;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 0; i < 4; i++) msg.push((bitLenLo >>> (8 * i)) & 255);
    for (let i = 0; i < 4; i++) msg.push((bitLenHi >>> (8 * i)) & 255);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < msg.length; off += 64) {
        const M = [];
        for (let i = 0; i < 16; i++) M.push(msg[off + 4*i] | (msg[off + 4*i+1] << 8) | (msg[off + 4*i+2] << 16) | (msg[off + 4*i+3] << 24));
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5*i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3*i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7*i) % 16; }
            const tmp = D;
            D = C; C = B;
            const sum = (A + F + MD5K2[i] + M[g]) | 0;
            const rot = MD5S2[i];
            B = (B + ((sum << rot) | (sum >>> (32 - rot)))) | 0;
            A = tmp;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    const out = [];
    for (const v of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) out.push((v >>> (8*i)) & 255);
    return hexenc(out);
}

// ==================== AES（纯 JS，CBC） ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
function xtime(x) { x <<= 1; return x & 256 ? (x ^ 0x11B) & 255 : x; }
function aesKeyExp(key) {
    const Nk = key.length / 4, Nr = Nk + 6, w = [];
    for (let i = 0; i < Nk; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
        let t = w[i - 1].slice();
        if (i % Nk === 0) {
            t = [SBOX[t[1]], SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
            t[0] ^= RCON[i / Nk];
        } else if (Nk > 6 && i % Nk === 4) t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]];
        w.push([w[i - Nk][0] ^ t[0], w[i - Nk][1] ^ t[1], w[i - Nk][2] ^ t[2], w[i - Nk][3] ^ t[3]]);
    }
    return { w, Nr };
}
function aesAddRK(s, w, r) { for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) s[i + 4 * c] ^= w[4 * r + c][i]; }
function aesSub(s) { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; }
function aesInvSub(s) { for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]]; }
function aesShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c + r) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesInvShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c - r + 4) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        s[4 * c] = xtime(a[0]) ^ (xtime(a[1]) ^ a[1]) ^ a[2] ^ a[3];
        s[1 + 4 * c] = a[0] ^ xtime(a[1]) ^ (xtime(a[2]) ^ a[2]) ^ a[3];
        s[2 + 4 * c] = a[0] ^ a[1] ^ xtime(a[2]) ^ (xtime(a[3]) ^ a[3]);
        s[3 + 4 * c] = (xtime(a[0]) ^ a[0]) ^ a[1] ^ a[2] ^ xtime(a[3]);
    }
}
function aesInvMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        const m9 = x => xtime(xtime(xtime(x))) ^ x;
        const m11 = x => xtime(xtime(xtime(x))) ^ xtime(x) ^ x;
        const m13 = x => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ x;
        const m14 = x => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ xtime(x);
        s[4 * c] = m14(a[0]) ^ m11(a[1]) ^ m13(a[2]) ^ m9(a[3]);
        s[1 + 4 * c] = m9(a[0]) ^ m14(a[1]) ^ m11(a[2]) ^ m13(a[3]);
        s[2 + 4 * c] = m13(a[0]) ^ m9(a[1]) ^ m14(a[2]) ^ m11(a[3]);
        s[3 + 4 * c] = m11(a[0]) ^ m13(a[1]) ^ m9(a[2]) ^ m14(a[3]);
    }
}
function pkcs7pad(a) { const n = 16 - a.length % 16, out = a.slice(); for (let i = 0; i < n; i++) out.push(n); return out; }
function pkcs7unpad(a) {
    if (!a.length) return a;
    const n = a[a.length - 1];
    if (n < 1 || n > 16 || n > a.length) return a;
    for (let i = a.length - n; i < a.length; i++) if (a[i] !== n) return a;
    return a.slice(0, a.length - n);
}
function aesEncBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, 0);
    for (let r = 1; r < ek.Nr; r++) { aesSub(s); aesShift(s); aesMix(s); aesAddRK(s, ek.w, r); }
    aesSub(s); aesShift(s); aesAddRK(s, ek.w, ek.Nr);
    return s;
}
function aesDecBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, ek.Nr);
    for (let r = ek.Nr - 1; r >= 1; r--) { aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, r); aesInvMix(s); }
    aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, 0);
    return s;
}
function aesCbcEnc(key, iv, bytes) {
    const ek = aesKeyExp(utf8enc(key)), prev0 = utf8enc(iv), data = pkcs7pad(bytes), out = [];
    let prev = prev0;
    for (let i = 0; i < data.length; i += 16) {
        const block = data.slice(i, i + 16);
        for (let j = 0; j < 16; j++) block[j] ^= prev[j];
        prev = aesEncBlock(ek, block);
        for (const b of prev) out.push(b);
    }
    return out;
}
function aesCbcDec(key, iv, bytes) {
    const ek = aesKeyExp(utf8enc(key)), prev0 = utf8enc(iv), out = [];
    let prev = prev0;
    for (let i = 0; i + 16 <= bytes.length; i += 16) {
        const block = bytes.slice(i, i + 16);
        const dec = aesDecBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = block;
    }
    return pkcs7unpad(out);
}

// ==================== HTTP / 初始化 ====================
function requestHeaders(extra) {
    const h = { 'User-Agent': CFG.ua, 'Accept-Encoding': 'identity' };
    if (token) h.authorization = 'Bearer ' + token;
    if (extra) for (const k in extra) h[k] = extra[k];
    return h;
}
async function httpRaw(url, method, body, headers, timeout) {
    const opt = {
        method: method || 'GET',
        headers: headers || requestHeaders(),
        timeout: timeout || 20000,
        verify: false,
        insecure: true,
        buffer: 0
    };
    if (body !== undefined && body !== null) opt.body = body;
    try {
        const r = await req(url, opt);
        let content = r && r.content !== undefined ? r.content : '';
        if (content && typeof content === 'object') {
            if (Array.isArray(content)) content = utf8dec(content);
            else if (r.data) content = S(r.data);
            else content = JSON.stringify(content);
        }
        return { code: r && r.code !== undefined ? r.code : 200, content: S(content), headers: r && r.headers || {} };
    } catch (e) {
        return { code: 0, content: '', error: S(e) };
    }
}
async function discoverHost() {
    let value = trim(CFG.host);
    if (/\/appdomain\.txt(?:\?|$)/i.test(value) || !/^https?:\/\/[^/]+\/?$/i.test(value)) {
        const r = await httpRaw(value, 'GET', null, { 'User-Agent': CFG.ua, 'Accept-Encoding': 'identity' }, 15000);
        if (r.code === 200 && trim(r.content)) value = trim(r.content);
    }
    if (!/^https?:\/\//i.test(value)) value = 'http://' + value;
    host = value.replace(/\/+$/, '');
}
function ckEncrypt(text) {
    // 与 Python 完全一致：原文 -> Base64 -> 再 Base64 -> AES-CBC -> hex 文本 -> Base64。
    const b64Once = b64enc(utf8enc(text));
    const b64Twice = b64enc(utf8enc(b64Once));
    const encrypted = aesCbcEnc(CFG.ckkey, CFG.ckiv, utf8enc(b64Twice));
    return b64enc(utf8enc(hexenc(encrypted)));
}
function skDecrypt(text) {
    let data = trim(text);
    if (data.indexOf('FROMSKZZJM') === 0) {
        try {
            const encrypted = hexdec(data.substring(10));
            const plain = aesCbcDec(CFG.key, CFG.iv, encrypted);
            data = utf8dec(plain);
        } catch (e) {
            return null;
        }
    }
    return data;
}
async function api(path, params, retry) {
    await ensureInit();
    const url = withQuery(host + path, params || {});
    const r = await httpRaw(url, 'GET', null, requestHeaders(), 20000);
    if (r.code !== 200 || !r.content) {
        if (!retry) {
            initPromise = null;
            await ensureInit(true);
            return api(path, params, true);
        }
        return null;
    }
    const plain = skDecrypt(r.content);
    const j = safeJSON(plain, null);
    if (!j) return null;
    if ((j.code === 401 || j.code === 403) && !retry) {
        token = '';
        initPromise = null;
        await ensureInit(true);
        return api(path, params, true);
    }
    return j;
}
async function ensureInit(force) {
    if (initPromise && !force) return initPromise;
    initPromise = (async function () {
        if (!host || force) await discoverHost();
        if (!host) return;
        const payload = {
            sign: md5Text(CFG.key + CFG.iv),
            ck: ckEncrypt(host + '##5483##' + Date.now() + '##ckzmbc')
        };
        const r = await httpRaw(host + '/get_config', 'POST', JSON.stringify(payload), requestHeaders({
            'Content-Type': 'application/json',
            'content-type': 'application/json; charset=utf-8'
        }), 15000);
        if (r.code === 200 && r.content) {
            const plain = skDecrypt(r.content);
            if (plain) {
                const j = safeJSON(plain, null);
                const t = typeof plain === 'string' && plain.charAt(0) !== '{' ? trim(plain, '') : (j && (j.token || j.data && j.data.token));
                if (t) token = S(t).replace(/^"|"$/g, '');
            }
        }
        const cr = await httpRaw(host + '/app/config', 'GET', null, requestHeaders(), 15000);
        if (cr.code === 200 && cr.content) {
            const cfg = safeJSON(skDecrypt(cr.content), null);
            if (cfg && typeof cfg === 'object') configData = cfg;
        }
    })().catch(function () {});
    return initPromise;
}

function init(ext) {
    const opt = parseExtend(ext);
    if (opt.host) CFG.host = trim(opt.host);
    if (opt.key) CFG.key = S(opt.key);
    if (opt.iv) CFG.iv = S(opt.iv);
    if (opt.ckkey) CFG.ckkey = S(opt.ckkey);
    if (opt.ckiv) CFG.ckiv = S(opt.ckiv);
    host = '';
    token = '';
    initPromise = null;
    configData = {};
    classesCache = null;
    filtersCache = {};
    homeCache = { time: 0, list: [] };
}

// ==================== 分类 / 列表 ====================
async function fetchClasses() {
    if (classesCache) return classesCache;
    const j = await api('/sk-api/type/list');
    const rows = j && Array.isArray(j.data) ? j.data : [];
    const list = [];
    for (const it of rows) {
        const tid = S(it.type_id);
        if (!tid) continue;
        list.push({ type_id: tid, type_name: S(it.type_name) || tid });
    }
    classesCache = list;
    return list;
}
async function fetchFilter(tid) {
    if (filtersCache[tid]) return filtersCache[tid];
    const j = await api('/sk-api/type/alltypeextend', { typeId: tid });
    const data = j && j.code === 200 ? j.data : null;
    const groups = [];
    if (data && typeof data === 'object') {
        const maps = [
            ['class', 'extendtype', '类型'],
            ['area', 'area', '地区'],
            ['lang', 'lang', '语言'],
            ['year', 'year', '年份']
        ];
        for (const m of maps) {
            const raw = trim(data[m[0]]);
            if (!raw) continue;
            const opts = [{ n: '全部', v: '' }];
            const seen = {};
            for (let value of raw.split(',')) {
                value = trim(value);
                if (!value || seen[value]) continue;
                seen[value] = 1;
                opts.push({ n: value, v: value });
            }
            if (opts.length > 1) groups.push({ key: m[1], name: m[2], init: '', value: opts });
        }
    }
    groups.push({
        key: 'sort', name: '排序', init: 'updateTime',
        value: [
            { n: '最新', v: 'updateTime' },
            { n: '人气', v: 'hot' },
            { n: '评分', v: 'score' }
        ]
    });
    filtersCache[tid] = groups;
    return groups;
}
function normalizeVod(it) {
    if (!it || typeof it !== 'object') return null;
    const id = S(it.vod_id || it.id);
    const name = S(it.vod_name || it.name);
    if (!id || !name) return null;
    const v = Object.assign({}, it);
    v.vod_id = id;
    v.vod_name = name;
    v.vod_pic = picture(it.vod_pic || it.pic);
    v.vod_remarks = S(it.vod_remarks || it.remarks);
    return v;
}
function listPage(j, page, limit) {
    let rows = [];
    let raw = j && j.data;
    let total = 0, pagecount = 0;
    if (Array.isArray(raw)) rows = raw;
    else if (raw && typeof raw === 'object') {
        rows = raw.list || raw.data || raw.records || [];
        total = toInt(raw.total || raw.count, 0);
        pagecount = toInt(raw.totalpage || raw.pagecount || raw.pages, 0);
    }
    const list = [];
    for (const it of rows) {
        const v = normalizeVod(it);
        if (v) list.push(v);
    }
    if (!pagecount && list.length >= limit) pagecount = page + 1;
    return { list, page: toInt(page, 1), pagecount, limit, total };
}
async function home(filter) {
    const classes = await fetchClasses();
    const result = { class: classes };
    if (filter) {
        const filters = {};
        // 串行获取，避免首次启动同时触发多次鉴权；单个失败不影响其他分类。
        for (const c of classes) {
            try { filters[c.type_id] = await fetchFilter(c.type_id); } catch (e) {}
        }
        result.filters = filters;
    }
    try {
        if (Date.now() - homeCache.time < 1800000 && homeCache.list.length) result.list = homeCache.list;
        else {
            const j = await api('/sk-api/vod/list', {
                page: 1, limit: 18, type: 'randomlikeindex', typeId: '',
                area: '', lang: '', year: '', mtype: ''
            });
            result.list = listPage(j, 1, 18).list;
            homeCache = { time: Date.now(), list: result.list };
        }
    } catch (e) { result.list = []; }
    return JSON.stringify(result);
}
async function homeVod() {
    try {
        const j = await api('/sk-api/vod/list', {
            page: 1, limit: 18, type: 'randomlikeindex',
            area: '', lang: '', year: '', mtype: ''
        });
        return JSON.stringify({ list: listPage(j, 1, 18).list });
    } catch (e) { return JSON.stringify({ list: [] }); }
}
async function category(tid, pg, filter, extend) {
    const page = Math.max(1, toInt(pg, 1));
    const ex = extend && typeof extend === 'object' ? extend : {};
    const j = await api('/sk-api/vod/list', {
        typeId: tid, page, limit: CFG.pageSize,
        type: ex.sort || 'updateTime', area: ex.area || '', lang: ex.lang || '',
        year: ex.year || '', mtype: ex.mtype || '', extendtype: ex.extendtype || ex.class || ''
    });
    return JSON.stringify(listPage(j, page, CFG.pageSize));
}

// ==================== 搜索 / 详情 ====================
async function search(key, quick, pg) {
    const page = Math.max(1, toInt(pg, 1));
    const keyword = trim(key);
    if (!keyword) return JSON.stringify({ list: [], page: 1, pagecount: 0, limit: 10, total: 0 });
    const j = await api('/sk-api/search/pages', {
        keyword, page, limit: 20, typeId: -1
    });
    return JSON.stringify(listPage(j, page, 20));
}
function normalizeDetail(data, vid) {
    const v = normalizeVod(data) || { vod_id: vid, vod_name: '' };
    v.vod_pic = picture(v.vod_pic);
    if (!v.vod_content) v.vod_content = S(v.vod_blurb);
    if (!v.vod_remarks) v.vod_remarks = S(v.vod_state);
    v.vod_play_from = S(v.vod_play_from);
    v.vod_play_url = S(v.vod_play_url);
    return v;
}
async function detail(ids) {
    const vid = S(Array.isArray(ids) ? ids[0] : ids);
    if (!vid) return JSON.stringify({ list: [] });
    const j = await api('/sk-api/vod/one', { vodId: vid });
    if (!j || !j.data) return JSON.stringify({ list: [] });
    return JSON.stringify({ list: [normalizeDetail(j.data, vid)] });
}

// ==================== 播放 ====================
function isOfficialPage(id) {
    return /(?:www\.iqiyi|v\.qq|v\.youku|www\.mgtv|www\.bilibili)\.com/i.test(id);
}
async function play(flag, id, vipFlags) {
    let playId = trim(id);
    if (!playId) return JSON.stringify({ parse: 0, jx: 0, url: '', header: {} });
    let url = '';
    let jx = 0;
    // 严格按 skapp.py：direct_link 中只有以 http 开头的规则才视为免解析直链；
    // .m3u8/.mp4 等后缀规则本身不是 http，因此仍走 skjson。
    const directLinks = Array.isArray(configData.direct_link) ? configData.direct_link : [];
    const directJsonLinks = Array.isArray(configData.direct_json_link) ? configData.direct_json_link : [];
    let directLink = 0, directJson = 0;
    for (const marker of directJsonLinks) if (marker && playId.indexOf(S(marker)) >= 0) directJson = 1;
    for (const marker of directLinks) {
        const value = S(marker);
        if (value.indexOf('http') === 0 && playId.indexOf(value) >= 0) directLink = 1;
    }
    if (directJson || !directLink || !/^https?:\/\//i.test(playId)) {
        try {
            const j = await api('/sk-api/vod/skjson', { url: playId, skjsonindex: 0 });
            const data = j && j.data;
            const candidate = data && (data.url || data.playUrl || data.play_url);
            if (candidate && /^https?:\/\//i.test(trim(candidate))) url = trim(candidate);
        } catch (e) {}
    }
    if (!url) {
        url = playId;
        if (isOfficialPage(url)) jx = 1;
    }
    return JSON.stringify({
        jx, parse: 0, playUrl: '', url,
        header: { 'User-Agent': CFG.mediaUa }
    });
}

const spider = {
    init, home, homeVod, category, detail, search, play
};
export function __jsEvalReturn() { return spider; }
export default spider;
