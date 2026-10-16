// 小苹果影视 —— 由 苹果.py 移植为 qjs 单文件（与 LiuLi.js 同引擎：export default + 全局 req）
// APP 加密协议：protobuf body + AES-256-ECB 参数加密 + AES-128-CBC 设备头 + RSA PKCS1 签名（全部纯 JS 实现，无外部依赖）
// 域名动态获取：先读 COS 配置 app_xpg_android.txt 的 domain 字段
const CFG = {
    appName: '小苹果',
    publicKey: 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCduNEnfxGaLuQRk5ABzXHhPV43zi00sCHjLo8BYc+Wi6xXm2b4v0i28Sq4WlNCKhseft9fz8kO/qLr6/022o1RcuOU7e4GFL3U9WnNODwRBYSYWd+K8nqpI/tAUDmZEBGRWqjrc7x6aMl3A+xpnWkLbPCLsuhbuuUE3tv09oeOpwIDAQAB',
    dataKey: 'S0VNDTJHOFHHCNMRAW5IV2TOS2PBPQ==',
    dataIv: 'OC1A06E197EF10CF3F6058CA7A803B5E',
    pkg: 'com.juechufsh.android.xpg1',
    host: '',
    site: 'https://xpgandroid03-1372779881.cos.ap-beijing.myqcloud.com/app_xpg_android.txt',
    version: '1.0.0.3',
    decrypt: '1'
};
const DESC_PREFIX = '【琉🔹璃❤广告勿信👉剧情】📢';
const VIDEO_RE = /\.(mp4|m3u8|flv|mkv|avi|ts|mov|mpd|m4a|wmv)(\?.*)?$/i;

let host = CFG.host;
let dynamicKey = '';
let classesCache = null;

// ---------------- base64 / 字节工具 ----------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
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
function utf8ToBytes(s) {
    s = String(s);
    const out = [];
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00);
            out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return new Uint8Array(out);
}
function utf8FromBytes(bytes) {
    let s = '', i = 0;
    while (i < bytes.length) {
        const b = bytes[i];
        if (b < 0x80) { s += String.fromCharCode(b); i++; }
        else if (b < 0xe0) { s += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63)); i += 2; }
        else if (b < 0xf0) { s += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)); i += 3; }
        else {
            let cp = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63);
            cp -= 0x10000;
            s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
            i += 4;
        }
    }
    return s;
}
function bytesToBinStr(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
    return s;
}
function hexFromBytes(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
    return s;
}

// ---------------- AES（128/192/256，ECB/CBC，PKCS7）----------------

const AES = (function () {
    const logT = new Uint8Array(256), expT = new Uint8Array(512);
    (function () {
        let x = 1;
        for (let i = 0; i < 255; i++) {
            expT[i] = x; logT[x] = i;
            let x2 = x << 1;
            if (x2 & 0x100) x2 ^= 0x11b;   // xtime：先模 0x11b
            x = (x2 ^ x) & 0xff;           // 生成元 g=3
        }
        for (let i = 255; i < 512; i++) expT[i] = expT[i - 255];
    })();
    function gmul(a, b) {
        return (a && b) ? expT[logT[a] + logT[b]] : 0;
    }
    const SBOX = new Uint8Array(256), INV_SBOX = new Uint8Array(256);
    (function () {
        for (let i = 0; i < 256; i++) {
            let inv = i === 0 ? 0 : expT[255 - logT[i]];
            let s = inv;
            for (let r = 1; r <= 4; r++) {
                inv = ((inv << 1) | (inv >> 7)) & 0xff;
                s ^= inv;
            }
            s ^= 0x63;
            SBOX[i] = s; INV_SBOX[s] = i;
        }
    })();
    const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36, 0x6c, 0xd8, 0xab, 0x4d];

    function expandKey(keyBytes) {
        const nk = keyBytes.length / 4, nr = nk + 6;
        const w = new Uint8Array(16 * (nr + 1));
        w.set(keyBytes);
        for (let i = nk; i < 4 * (nr + 1); i++) {
            let t0 = w[4 * i - 4], t1 = w[4 * i - 3], t2 = w[4 * i - 2], t3 = w[4 * i - 1];
            if (i % nk === 0) {
                const tt = t0;
                t0 = SBOX[t1] ^ RCON[Math.floor(i / nk) - 1];
                t1 = SBOX[t2]; t2 = SBOX[t3]; t3 = SBOX[tt];
            } else if (nk > 6 && i % nk === 4) {
                t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3];
            }
            w[4 * i] = w[4 * i - 4 * nk] ^ t0;
            w[4 * i + 1] = w[4 * i - 4 * nk + 1] ^ t1;
            w[4 * i + 2] = w[4 * i - 4 * nk + 2] ^ t2;
            w[4 * i + 3] = w[4 * i - 4 * nk + 3] ^ t3;
        }
        return { w: w, nr: nr };
    }
    function addRoundKey(s, w, round) {
        for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i];
    }
    function subBytes(s) { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; }
    function invSubBytes(s) { for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]]; }
    function shiftRows(s) {
        let t;
        t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
        t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
        t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
    }
    function invShiftRows(s) {
        let t;
        t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
        t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
        t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
    }
    function mixColumns(s) {
        for (let c = 0; c < 4; c++) {
            const i = 4 * c, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
            s[i]     = gmul(a0, 2) ^ gmul(a1, 3) ^ a2 ^ a3;
            s[i + 1] = a0 ^ gmul(a1, 2) ^ gmul(a2, 3) ^ a3;
            s[i + 2] = a0 ^ a1 ^ gmul(a2, 2) ^ gmul(a3, 3);
            s[i + 3] = gmul(a0, 3) ^ a1 ^ a2 ^ gmul(a3, 2);
        }
    }
    function invMixColumns(s) {
        for (let c = 0; c < 4; c++) {
            const i = 4 * c, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
            s[i]     = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
            s[i + 1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
            s[i + 2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
            s[i + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
        }
    }
    function encryptBlock(input, ek) {
        const s = new Uint8Array(input);
        addRoundKey(s, ek.w, 0);
        for (let r = 1; r < ek.nr; r++) { subBytes(s); shiftRows(s); mixColumns(s); addRoundKey(s, ek.w, r); }
        subBytes(s); shiftRows(s); addRoundKey(s, ek.w, ek.nr);
        return s;
    }
    function decryptBlock(input, ek) {
        const s = new Uint8Array(input);
        addRoundKey(s, ek.w, ek.nr);
        for (let r = ek.nr - 1; r >= 1; r--) { invShiftRows(s); invSubBytes(s); addRoundKey(s, ek.w, r); invMixColumns(s); }
        invShiftRows(s); invSubBytes(s); addRoundKey(s, ek.w, 0);
        return s;
    }
    function pkcs7pad(data) {
        const padLen = 16 - (data.length % 16);
        const out = new Uint8Array(data.length + padLen);
        out.set(data);
        for (let i = data.length; i < out.length; i++) out[i] = padLen;
        return out;
    }
    function pkcs7unpad(data) {
        if (!data.length) return data;
        const p = data[data.length - 1];
        if (p < 1 || p > 16 || p > data.length) return data;
        for (let i = data.length - p; i < data.length; i++) if (data[i] !== p) return data;
        return data.subarray(0, data.length - p);
    }
    function encryptECB(text, keyStr) {
        const ek = expandKey(utf8ToBytes(keyStr));
        const data = pkcs7pad(utf8ToBytes(text));
        const out = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i += 16) out.set(encryptBlock(data.subarray(i, i + 16), ek), i);
        return out;
    }
    function decryptECB(b64text, keyStr) {
        const ek = expandKey(utf8ToBytes(keyStr));
        const data = b64dec(b64text);
        const out = new Uint8Array(data.length);
        for (let i = 0; i + 16 <= data.length; i += 16) out.set(decryptBlock(data.subarray(i, i + 16), ek), i);
        return pkcs7unpad(out.subarray(0, Math.floor(data.length / 16) * 16));
    }
    function encryptCBCHex(text, keyStr) {
        const ek = expandKey(utf8ToBytes(keyStr));
        const iv = utf8ToBytes(keyStr).subarray(0, 16);
        const data = pkcs7pad(utf8ToBytes(text));
        const out = new Uint8Array(data.length);
        let prev = new Uint8Array(iv);
        for (let i = 0; i < data.length; i += 16) {
            const block = new Uint8Array(16);
            for (let j = 0; j < 16; j++) block[j] = data[i + j] ^ prev[j];
            const enc = encryptBlock(block, ek);
            out.set(enc, i);
            prev = enc;
        }
        return hexFromBytes(out);
    }
    return { encryptECB, decryptECB, encryptCBCHex };
})();

// ---------------- RSA PKCS#1 v1.5 加密（BigInt）----------------

function derReadLen(b, p) {
    let len = b[p.pos++];
    if (len & 0x80) {
        const n = len & 0x7f;
        len = 0;
        for (let i = 0; i < n; i++) len = (len << 8) | b[p.pos++];
    }
    return len;
}
function rsaParsePublicKey(b64) {
    const b = b64dec(b64);
    const p = { pos: 0 };
    p.pos++; derReadLen(b, p);           // 外层 SEQUENCE
    p.pos++; derReadLen(b, p);           // 算法 SEQUENCE
    p.pos++; const oidLen = derReadLen(b, p); p.pos += oidLen; // OID
    p.pos++; derReadLen(b, p);           // NULL
    p.pos++; derReadLen(b, p);           // BIT STRING
    p.pos++;                             // unused-bits 字节
    p.pos++; derReadLen(b, p);           // RSAPublicKey SEQUENCE
    p.pos++; let nLen = derReadLen(b, p); // modulus INTEGER
    let nBytes = b.subarray(p.pos, p.pos + nLen); p.pos += nLen;
    while (nBytes.length > 0 && nBytes[0] === 0) nBytes = nBytes.subarray(1);
    p.pos++; const eLen = derReadLen(b, p); // exponent INTEGER
    let e = 0n;
    for (let i = 0; i < eLen; i++) e = (e << 8n) | BigInt(b[p.pos++]);
    let n = 0n;
    for (let i = 0; i < nBytes.length; i++) n = (n << 8n) | BigInt(nBytes[i]);
    return { n: n, e: e, k: nBytes.length };
}
function rsaEncrypt(text, pubB64) {
    const key = rsaParsePublicKey(pubB64);
    const msg = utf8ToBytes(text);
    const k = key.k;
    const psLen = k - 3 - msg.length;
    const em = new Uint8Array(k);
    em[1] = 2;
    for (let i = 0; i < psLen; i++) {
        let r = 0;
        while (r === 0) r = Math.floor(Math.random() * 256);
        em[2 + i] = r;
    }
    em[2 + psLen] = 0;
    em.set(msg, 3 + psLen);
    let m = 0n;
    for (let i = 0; i < k; i++) m = (m << 8n) | BigInt(em[i]);
    // m^e mod n
    let result = 1n, base = m % key.n, exp = key.e;
    while (exp > 0n) {
        if (exp & 1n) result = (result * base) % key.n;
        base = (base * base) % key.n;
        exp >>= 1n;
    }
    const out = new Uint8Array(k);
    let c = result;
    for (let i = k - 1; i >= 0; i--) { out[i] = Number(c & 0xffn); c >>= 8n; }
    return b64enc(out);
}

// ---------------- protobuf ----------------

function pbVarintArr(arr, n) {
    n = Math.floor(Number(n));
    while (n > 0x7f) { arr.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
    arr.push(n);
}
function pbInt(arr, field, value) {
    pbVarintArr(arr, field << 3);
    pbVarintArr(arr, value);
}
function pbBytes(arr, field, data) {
    if (typeof data === 'string') data = utf8ToBytes(data);
    pbVarintArr(arr, (field << 3) | 2);
    pbVarintArr(arr, data.length);
    for (let i = 0; i < data.length; i++) arr.push(data[i]);
}
function pbReadVarint(d, st) {
    let v = 0, shift = 0;
    while (st.pos < d.length) {
        const b = d[st.pos++];
        v += (b & 0x7f) * Math.pow(2, shift);
        if (!(b & 0x80)) return v;
        shift += 7;
        if (shift > 70) throw new Error('bad varint');
    }
    throw new Error('truncated varint');
}
function pbParse(d) {
    const fields = {};
    const st = { pos: 0 };
    while (st.pos < d.length) {
        const key = pbReadVarint(d, st);
        const field = Math.floor(key / 8), wire = key & 7;
        let val;
        if (wire === 0) val = pbReadVarint(d, st);
        else if (wire === 1) { val = d.subarray(st.pos, st.pos + 8); st.pos += 8; }
        else if (wire === 2) { const sz = pbReadVarint(d, st); val = d.subarray(st.pos, st.pos + sz); st.pos += sz; }
        else if (wire === 5) { val = d.subarray(st.pos, st.pos + 4); st.pos += 4; }
        else throw new Error('bad wire ' + wire);
        (fields[field] = fields[field] || []).push(val);
    }
    return fields;
}
function pbFirst(fields, n, def) {
    const v = fields[n];
    return v && v.length ? v[0] : (def === undefined ? new Uint8Array(0) : def);
}
function pbText(v) {
    if (v instanceof Uint8Array) return utf8FromBytes(v);
    return String(v == null ? '' : v);
}

// ---------------- 加密协议 ----------------

function randomStr(length) {
    const chars = '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    let s = '';
    for (let i = 0; i < Math.max(0, length - 1); i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s + '=';
}
function uuidHex() {
    let s = '';
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s.toUpperCase();
}
function buildDevice() {
    const uid = uuidHex();
    const version = String(CFG.version);
    return {
        country: 'CN', vName: version, cpuId: 'MT6893Z%2FCZA', young: 0,
        facturer: 'Xiaomi', pkg: CFG.pkg, uuid: uid,
        resolution: '1080x2272', mac: '02%3A00%3A00%3A00%3A00%3A00', abid: '397',
        model: 'M2012K11AC', plat: 'android', udid: uid, dpi: '440', net: '1',
        lang: 'zh', brand: 'Xiaomi', density: '2.75', appName: CFG.appName,
        cpu: 'arm64-v8a', chid: '10000', carrier: '%E8%81%94%E9%80%9A',
        _vOsCode: 30, vOs: '11', v: 1, tenantId: '',
        vApp: version.replace(/\./g, ''), device: 0, androidID: uid.toLowerCase().slice(0, 16)
    };
}
function publicHeaders(protobuf) {
    const key = dynamicKey || CFG.publicKey;
    const device = buildDevice();
    const timestamp = Date.now();
    const rnd = randomStr(16);
    const vapp = device.vApp || '3019';
    device.sig = rsaEncrypt(String(timestamp) + rnd + vapp, key);
    device.random_str = rnd;
    device.timestamp = timestamp;
    const sig23 = b64enc(AES.encryptECB(String(timestamp) + rnd, CFG.dataIv));
    device.sig2 = sig23.slice(0, 8);
    device.sig3 = sig23.slice(8);
    const params = AES.encryptCBCHex(JSON.stringify(device), 'ed5fdsgucxumegqa');
    return {
        'User-Agent': 'okhttp/3.12.1',
        'Accept': protobuf ? 'application/x-protobuf' : 'application/json',
        'Content-Type': protobuf ? 'application/x-protobuf; charset=ISO-8859-1' : 'application/json; charset=utf-8',
        'publicParams': JSON.stringify({ paramsData: params })
    };
}
function secureBody(params) {
    const timestamp = Date.now();
    const random8 = randomStr(8);
    const fake20 = randomStr(20);
    const parts = [];
    for (const k of Object.keys(params)) {
        const v = params[k];
        if (v !== null && v !== undefined && String(v) !== '') parts.push(k + '=' + v);
    }
    const encrypted = random8 + b64enc(AES.encryptECB(parts.join('&') + String(timestamp), CFG.dataKey));
    const body = [];
    pbBytes(body, 1, encrypted.slice(0, 20));
    pbBytes(body, 2, encrypted.slice(20));
    pbBytes(body, 3, fake20);
    pbInt(body, 4, timestamp);
    pbBytes(body, 5, random8);
    return new Uint8Array(body);
}

// ---------------- HTTP ----------------

async function ensureHost() {
    if (host) return;
    try {
        const r = await req(CFG.site, { headers: { 'User-Agent': 'okhttp/3.12.1' }, timeout: 12000 });
        const obj = JSON.parse(String(r.content || '{}'));
        const domain = String(obj.domain || '').trim().replace(/\/+$/, '');
        if (domain) host = domain;
    } catch (e) {}
    if (!host) throw new Error(CFG.appName + '接口域名获取失败');
}
async function loadDynamicKey() {
    try {
        const timestamp = Date.now();
        const rnd = randomStr(16);
        const sign = rsaEncrypt(String(timestamp) + rnd, CFG.publicKey);
        const body = [];
        pbInt(body, 1, timestamp);
        pbBytes(body, 2, sign);
        pbBytes(body, 3, randomStr(16));
        pbBytes(body, 4, rnd);
        pbBytes(body, 5, randomStr(16));
        const raw = await postPbRaw('/api/v5/find/app/zone', new Uint8Array(body));
        const f = pbParse(pbFirst(pbParse(raw), 3));
        dynamicKey = [2, 3, 4, 5].map(n => pbText(pbFirst(f, n))).join('');
    } catch (e) {
        dynamicKey = '';
    }
}
function responseToBytes(content) {
    const s = String(content == null ? '' : content).trim();
    if (s.length > 16 && s.length % 4 === 0 && /^[A-Za-z0-9+/=\r\n]+$/.test(s)) return b64dec(s);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
    return out;
}
async function postPbRaw(path, bodyBytes) {
    await ensureHost();
    const r = await req(host + path, {
        method: 'POST',
        headers: publicHeaders(true),
        body: bytesToBinStr(bodyBytes),
        buffer: 2,
        timeout: 18000
    });
    return responseToBytes(r && r.content);
}
async function postPb(path, params) {
    return postPbRaw(path, secureBody(params));
}
async function getJson(path) {
    await ensureHost();
    const r = await req(host + path, { headers: publicHeaders(false), timeout: 18000 });
    const text = String((r && r.content) || '');
    return text ? JSON.parse(text) : {};
}
function apiData(raw) {
    return pbFirst(pbParse(raw), 3);
}

// ---------------- 数据解析 ----------------

function parseCover(raw) {
    const f = pbParse(raw);
    return { path: pbText(pbFirst(f, 1)), thumb: pbText(pbFirst(f, 2)) };
}
function parseDrama(raw) {
    const f = pbParse(raw);
    const coverRaw = pbFirst(f, 2);
    const cover = coverRaw.length ? parseCover(coverRaw) : {};
    return {
        vod_id: String(pbFirst(f, 3, 0)),
        vod_name: pbText(pbFirst(f, 5)),
        vod_pic: cover.thumb || cover.path || '',
        vod_remarks: pbText(pbFirst(f, 13)),
        vod_year: String(pbFirst(f, 14, '')),
        vod_area: pbText(pbFirst(f, 1))
    };
}
function parseDramaPage(raw) {
    const page = pbParse(apiData(raw));
    return (page[1] || []).map(parseDrama);
}
function parseVideo(raw) {
    const f = pbParse(raw);
    return {
        title: pbText(pbFirst(f, 2)),
        path: pbText(pbFirst(f, 4)),
        source: pbText(pbFirst(f, 9)),
        source_cn: pbText(pbFirst(f, 10))
    };
}
function appendVod(videos, vod) {
    if (!vod || typeof vod !== 'object') return;
    let pic = '';
    const cover = vod.coverImage || vod.cover || {};
    if (typeof cover === 'object') pic = cover.path || cover.thumb || cover.url || '';
    videos.push({
        vod_id: String(vod.id || vod.vod_id || ''),
        vod_name: String(vod.name || vod.vod_name || ''),
        vod_pic: pic,
        vod_remarks: String(vod.remark || vod.vod_remarks || '')
    });
}

// ---------------- qjs 接口 ----------------

async function init(cfg) {
    try {
        let ext = cfg && cfg.extend;
        if (typeof ext === 'string' && ext.trim()) {
            try { ext = JSON.parse(ext); } catch (e) { ext = null; }
        }
        if (ext && typeof ext === 'object') {
            if (ext.host) host = String(ext.host).replace(/\/+$/, '');
            if (ext.publicKey) CFG.publicKey = String(ext.publicKey);
            if (ext.dataKey) CFG.dataKey = String(ext.dataKey);
            if (ext.dataIv) CFG.dataIv = String(ext.dataIv);
        }
    } catch (e) {}
    await ensureHost();
    await loadDynamicKey();
}

async function home(filter) {
    const result = { class: [], filters: {} };
    try {
        const obj = await getJson('/api/v3/drama/getCategory?orderBy=type_id');
        const arr = obj.data || [];
        for (const item of arr) {
            if (String(item.name || '') === '公告') continue;
            const tid = String(item.id || ''), name = String(item.name || '');
            if (!tid) continue;
            result.class.push({ type_id: tid, type_name: name });

            let fl = [];
            try {
                const extObj = await getJson('/api/ex/v3/drama/typeExtend?cate=' + tid);
                const extData = extObj.data || {};
                if (typeof extData === 'object') {
                    const mapping = [['movieClass', 'class', '类型'], ['area', 'area', '地区'], ['lang', 'lang', '语言'], ['year', 'year', '年份'], ['extendSort', 'extend_sort', '排序']];
                    for (const m of mapping) {
                        const value = extData[m[0]] || '';
                        if (value) {
                            const vals = String(value).split(',').filter(Boolean);
                            fl.push({ key: m[1], name: m[2], value: vals.map(x => ({ n: x, v: x })) });
                        }
                    }
                }
            } catch (e) {}
            if (!fl.length) {
                let ext = {};
                const rawFilter = item.converUrl || '';
                try { ext = typeof rawFilter === 'string' ? JSON.parse(rawFilter) : rawFilter; } catch (e) { ext = {}; }
                if (ext && typeof ext === 'object') {
                    for (const key of ['class', 'lang', 'area', 'year', 'extend_sort']) {
                        const value = ext[key] || '';
                        if (value) {
                            const vals = String(value).split('|').filter(Boolean);
                            fl.push({ key: key, name: key, value: vals.map(x => ({ n: x, v: x })) });
                        }
                    }
                }
            }
            if (fl.length) result.filters[tid] = fl;
        }
        classesCache = result.class;
    } catch (e) {}
    return JSON.stringify(result);
}

async function homeVod() {
    const videos = [];
    try {
        const obj = await getJson('/api/ex/v3/security/tag/list');
        const rawData = obj.data || '';
        let arr = null;
        if (Array.isArray(rawData)) arr = rawData;
        else if (rawData && typeof rawData === 'object') arr = [rawData];
        else {
            const dataStr = String(rawData || '');
            if (dataStr) {
                try { arr = JSON.parse(dataStr); } catch (e) {}
                if (arr === null && CFG.decrypt !== '0') {
                    try { arr = JSON.parse(utf8FromBytes(AES.decryptECB(dataStr, CFG.dataKey))); } catch (e) {}
                }
                if (arr === null && CFG.decrypt !== '0') {
                    try {
                        const d1 = utf8FromBytes(AES.decryptECB(dataStr, CFG.dataKey));
                        arr = JSON.parse(utf8FromBytes(AES.decryptECB(d1, CFG.dataIv)));
                    } catch (e) {}
                }
            }
        }
        for (const block of (arr || [])) {
            if (!block || typeof block !== 'object') continue;
            if (block.vodList) {
                for (const vod of (block.vodList || [])) appendVod(videos, vod);
                continue;
            }
            for (const section of (block.sections || [])) {
                if (!section || typeof section !== 'object') continue;
                for (const vod of (section.vodList || [])) appendVod(videos, vod);
            }
        }
        if (videos.length) return JSON.stringify({ list: videos });
    } catch (e) {}
    // 降级：取第一个分类
    try {
        if (!classesCache) await home(false);
        if (classesCache && classesCache.length) {
            const cat = JSON.parse(await category(classesCache[0].type_id, '1', false, {}));
            if (cat.list && cat.list.length) return JSON.stringify({ list: cat.list });
        }
    } catch (e) {}
    return JSON.stringify({ list: videos });
}

async function category(tid, pg, filter, extend) {
    const page = parseInt(pg || 1) || 1;
    const result = { list: [], page: page, pagecount: 1, limit: 21, total: 0 };
    extend = extend || {};
    try {
        const raw = await postPb('/api/proto/v5/drama/list', {
            pagesize: '21', typeId1: String(tid), page: String(page),
            vodOrderBy: extend.extend_sort || '最新',
            vodArea: extend.area || '', vodLang: extend.lang || '',
            vodClass: extend['class'] || '', vodYear: extend.year || ''
        });
        const videos = parseDramaPage(raw);
        result.list = videos;
        result.pagecount = page + (videos.length >= 21 ? 1 : 0);
        result.total = 999999;
    } catch (e) {}
    return JSON.stringify(result);
}

async function detail(id) {
    const result = { list: [] };
    try {
        const raw = await postPb('/api/proto/v5/drama/getDetail', { id: String(id) });
        const f = pbParse(apiData(raw));
        const coverRaw = pbFirst(f, 2);
        const cover = coverRaw.length ? parseCover(coverRaw) : {};
        const sources = new Map();
        for (const item of (f[29] || [])) {
            const video = parseVideo(item);
            const source = video.source_cn || CFG.appName;
            const path = video.path;
            let token;
            if (!VIDEO_RE.test(path)) {
                token = b64enc(utf8ToBytes(JSON.stringify({ vodPlayFrom: video.source, playUrl: path })));
            } else {
                token = path;
            }
            if (!sources.has(source)) sources.set(source, []);
            sources.get(source).push((video.title || '播放') + '$' + token);
        }
        let content = pbText(pbFirst(f, 6)).replace(/<[^>]+>/g, '').trim();
        if (content && content.indexOf(DESC_PREFIX) !== 0) content = DESC_PREFIX + content;
        result.list.push({
            vod_id: String(id),
            vod_name: pbText(pbFirst(f, 9)),
            vod_pic: cover.path || cover.thumb || '',
            vod_actor: pbText(pbFirst(f, 25)),
            vod_director: pbText(pbFirst(f, 12)),
            vod_area: pbText(pbFirst(f, 1)),
            vod_year: String(pbFirst(f, 18, '')),
            vod_remarks: pbText(pbFirst(f, 26)),
            vod_content: content,
            vod_play_from: Array.from(sources.keys()).join('$$$'),
            vod_play_url: Array.from(sources.values()).map(v => v.join('#')).join('$$$')
        });
    } catch (e) {}
    return JSON.stringify(result);
}

async function search(wd, quick, pg) {
    const result = { list: [] };
    try {
        const raw = await postPb('/api/proto/v5/drama/search', { searchKeys: String(wd || ''), page: String(pg || 1), pagesize: '21' });
        result.list = parseDramaPage(raw);
    } catch (e) {}
    return JSON.stringify(result);
}

async function play(flag, id, vipFlags) {
    try {
        id = String(id || '');
        if (VIDEO_RE.test(id)) return JSON.stringify({ parse: 0, url: id, header: {} });
        const params = JSON.parse(utf8FromBytes(b64dec(id)));
        const raw = await postPb('/api/proto/v5/videoUsableUrl', params);
        const f = pbParse(apiData(raw));
        const headers = {};
        for (const entry of (f[6] || [])) {
            const ef = pbParse(entry);
            const k = pbText(pbFirst(ef, 1)), v = pbText(pbFirst(ef, 2));
            if (k) headers[k] = v;
        }
        return JSON.stringify({ parse: 0, url: pbText(pbFirst(f, 1)), header: headers });
    } catch (e) {
        return JSON.stringify({ parse: 1, url: String(id || ''), header: {} });
    }
}

export default { init, home, homeVod, category, detail, search, play };
