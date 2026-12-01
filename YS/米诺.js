// 米诺 (MiNO 秒播4K) - Quick琉芸JS 独立版
// 协议: P-256 ECDH 握手 -> HKDF-SHA256 派生签名/响应体密钥 -> HMAC-SHA256 签名 -> AES-256-GCM 解密
//
// 字段与算法全部来自 dex 逆向 (com.github.catvod.spider.MiNO), 与 PY 版保持一致:
//   1. POST /api/v1/security/init  拿 session_id / server_pub / expires_in
//   2. ECDH(secp256r1) -> HKDF(salt=session_id)  signkey / bodykey
//   3. 业务接口签名: METHOD\nPATH\nquery(排序)\nsha256(body)\nts\nnonce\ndevice_id\nsession_id\n1.0.13
//   4. 响应 data.enc==1 时 data.payload = base64(iv[12] | AES-256-GCM 密文+tag)
//   5. 播放: 详情 vod_url_with_player[].url -> /api/v1/vod/ticket 取票 -> parse_api 解析出 m3u8

// ==================== 固化配置 (米诺) ====================
const CFG = {
    host: "http://43.248.128.122:578",
    ua: "okhttp/4.12.0",
    appVersion: "1.0.13",
    versionCode: "13",
    deviceRisk: "5",
    appVerifySign: "9D3F7BAD0E160DD63437A1D3267AE87C426700E376D505809E1055BBA42C15E9",
    pageSize: 20,
    rotateDevice: 1,
    autoFallback: 1
};

const CLASSES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "连续剧" },
    { type_id: "3", type_name: "综艺" },
    { type_id: "4", type_name: "动漫" },
    { type_id: "20", type_name: "短剧" },
    { type_id: "21", type_name: "少儿" },
    { type_id: "22", type_name: "漫剧" },
    { type_id: "23", type_name: "纪录片" }
];
const SORT_LIST = [["", "默认"], ["hits", "最热"], ["score", "评分"]];
const AREA_LIST = [["", "全部"], ["内地", "内地"], ["中国香港", "中国香港"], ["中国台湾", "中国台湾"],
    ["美国", "美国"], ["韩国", "韩国"], ["日本", "日本"], ["英国", "英国"],
    ["法国", "法国"], ["泰国", "泰国"], ["印度", "印度"]];
const LANG_LIST = [["", "全部"], ["国语", "国语"], ["英语", "英语"], ["日语", "日语"],
    ["韩语", "韩语"], ["粤语", "粤语"]];
function buildYearList() {
    const out = [["", "全部"]];
    for (let y = 2026; y > 2009; y--) out.push([String(y), String(y)]);
    return out;
}
const YEAR_LIST = buildYearList();

// ==================== 基础编码 ====================
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64enc(bytes) {
    let out = "", i = 0;
    for (; i + 3 <= bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63] + B64C[(n >> 6) & 63] + B64C[n & 63];
    }
    if (i < bytes.length) {
        const n = (bytes[i] << 16) | (i + 1 < bytes.length ? bytes[i + 1] << 8 : 0);
        out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63];
        out += i + 1 < bytes.length ? B64C[(n >> 6) & 63] : "=";
        out += "=";
    }
    return out;
}
function b64dec(s) {
    const rev = {};
    for (let i = 0; i < 64; i++) rev[B64C[i]] = i;
    s = String(s).replace(/[^A-Za-z0-9+/]/g, "");
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < s.length; i++) {
        acc = (acc << 6) | rev[s[i]];
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
    }
    return out;
}
function b64urlDec(s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return b64dec(s);
}
function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
        else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 0x3FF) << 10) + (str.charCodeAt(++i) & 0x3FF);
            out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}
function utf8dec(bytes) {
    let out = "", i = 0;
    while (i < bytes.length) {
        const c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xE0) out += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
        else if (c < 0xF0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        else { i += 3; out += " "; }
    }
    return out;
}
function hexenc(bytes) { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; }
function randBytes(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return a; }
function randHex(n) { return hexenc(randBytes(n)); }
function sleep(ms) { return new Promise((resolve) => { try { setTimeout(resolve, ms); } catch (e) { resolve(); } }); }

// ==================== BigInt 字节转换 ====================
function bytesToBigInt(bytes) {
    let x = 0n;
    for (let i = 0; i < bytes.length; i++) x = (x << 8n) | BigInt(bytes[i]);
    return x;
}
function bigIntToBytes(x, len) {
    const out = new Array(len);
    for (let i = 0; i < len; i++) out[i] = 0;
    let v = x;
    for (let i = len - 1; i >= 0; i--) { out[i] = Number(v & 0xFFn); v >>= 8n; }
    return out;
}

// ==================== AES (纯JS, 仅用单块加密供 GCM 调用, 支持128/192/256) ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
function aesKeyExp(key) {
    const Nk = key.length / 4, Nr = Nk + 6, w = [];
    for (let i = 0; i < Nk; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
        let t = w[i - 1].slice();
        if (i % Nk === 0) { t = [SBOX[t[1]], SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; t[0] ^= RCON[i / Nk]; }
        else if (Nk > 6 && i % Nk === 4) { t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]]; }
        w.push([w[i - Nk][0] ^ t[0], w[i - Nk][1] ^ t[1], w[i - Nk][2] ^ t[2], w[i - Nk][3] ^ t[3]]);
    }
    return { w: w, Nr: Nr };
}
function aesAddRK(s, w, r) { for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) s[i + 4 * c] ^= w[4 * r + c][i]; }
function aesSub(s) { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; }
function aesShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c + r) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
const M2 = [], M3 = [];
(function precomputeAesMul() {
    function xt(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
    function gmul(a, b) { let r = 0; for (let i = 0; i < 8; i++) { if (b & 1) r ^= a; b >>= 1; a = xt(a); } return r; }
    for (let i = 0; i < 256; i++) { M2.push(gmul(i, 2)); M3.push(gmul(i, 3)); }
})();
function aesMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        s[4 * c] = M2[a[0]] ^ M3[a[1]] ^ a[2] ^ a[3];
        s[1 + 4 * c] = a[0] ^ M2[a[1]] ^ M3[a[2]] ^ a[3];
        s[2 + 4 * c] = a[0] ^ a[1] ^ M2[a[2]] ^ M3[a[3]];
        s[3 + 4 * c] = M3[a[0]] ^ a[1] ^ a[2] ^ M2[a[3]];
    }
}
function aesEncBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, 0);
    for (let r = 1; r < ek.Nr; r++) { aesSub(s); aesShift(s); aesMix(s); aesAddRK(s, ek.w, r); }
    aesSub(s); aesShift(s); aesAddRK(s, ek.w, ek.Nr);
    return s;
}

// ==================== SHA-256 (纯JS, 大端长度编码) ====================
const SHA256K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
function rotr32(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256Bytes(bytes) {
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a,
        h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const lenLo = (bytes.length * 8) >>> 0;
    const lenHi = Math.floor(bytes.length / 0x20000000) >>> 0;
    const msg = bytes.slice();
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 3; i >= 0; i--) msg.push((lenHi >>> (8 * i)) & 255);
    for (let i = 3; i >= 0; i--) msg.push((lenLo >>> (8 * i)) & 255);
    const w = new Array(64);
    for (let off = 0; off < msg.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = ((msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3]) | 0;
        for (let i = 16; i < 64; i++) {
            const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + SHA256K[i] + w[i]) | 0;
            const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
        h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const out = [];
    const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (const x of hs) { const u = x >>> 0; out.push((u >>> 24) & 255, (u >>> 16) & 255, (u >>> 8) & 255, u & 255); }
    return out;
}
function sha256Hex(str) { return hexenc(sha256Bytes(utf8enc(str))); }

// ==================== HMAC-SHA256 ====================
function hmacSha256Bytes(key, msg) {
    const blockSize = 64;
    let k = key.slice();
    if (k.length > blockSize) k = sha256Bytes(k);
    while (k.length < blockSize) k.push(0);
    const ipad = [], opad = [];
    for (let i = 0; i < blockSize; i++) { ipad.push(k[i] ^ 0x36); opad.push(k[i] ^ 0x5c); }
    const inner = sha256Bytes(ipad.concat(msg));
    return sha256Bytes(opad.concat(inner));
}
function hmacSha256Hex(keyBytes, msg) { return hexenc(hmacSha256Bytes(keyBytes, utf8enc(msg))); }

// ==================== HKDF-SHA256 ====================
function hkdf(ikm, salt, info, n) {
    n = n || 32;
    const prk = hmacSha256Bytes(salt, ikm);
    let out = [], t = [], i = 1;
    while (out.length < n) {
        const data = t.concat(info).concat([i]);
        t = hmacSha256Bytes(prk, data);
        out = out.concat(t);
        i++;
    }
    return out.slice(0, n);
}

// ==================== MD5 (用于 {md5} 占位解析) ====================
const MD5K = [0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391];
const MD5S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
function md5Bytes(bytes) {
    const msg = bytes.slice();
    const bitLenLo = (bytes.length * 8) >>> 0;
    const bitLenHi = Math.floor(bytes.length / 0x20000000) >>> 0;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 0; i < 4; i++) msg.push((bitLenLo >>> (8 * i)) & 255);
    for (let i = 0; i < 4; i++) msg.push((bitLenHi >>> (8 * i)) & 255);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < msg.length; off += 64) {
        const M = [];
        for (let i = 0; i < 16; i++) M.push(msg[off + 4 * i] | (msg[off + 4 * i + 1] << 8) | (msg[off + 4 * i + 2] << 16) | (msg[off + 4 * i + 3] << 24));
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            const tmp = D; D = C; C = B;
            const sum = (A + F + MD5K[i] + M[g]) | 0;
            const rot = MD5S[i];
            B = (B + ((sum << rot) | (sum >>> (32 - rot)))) | 0;
            A = tmp;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    const out = [];
    for (const v of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) out.push((v >>> (8 * i)) & 255);
    return out;
}
function md5Hex(s) {
    if (typeof md5X === "function") { try { return md5X(String(s)); } catch (e) {} }
    return hexenc(md5Bytes(utf8enc(String(s))));
}

// ==================== P-256 ECDH (BigInt) ====================
const P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const P256_A = P256_P - 3n;
const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const P256_GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;
function modN(x, mod) { let r = x % mod; return r < 0n ? r + mod : r; }
function modPow(base, exp, mod) {
    let result = 1n;
    base = modN(base, mod);
    while (exp > 0n) {
        if (exp & 1n) result = (result * base) % mod;
        exp >>= 1n;
        base = (base * base) % mod;
    }
    return result;
}
function modInv(x, mod) { return modPow(x, mod - 2n, mod); }
function ecAdd(p1, p2) {
    if (!p1) return p2;
    if (!p2) return p1;
    const x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1];
    if (x1 === x2 && modN(y1 + y2, P256_P) === 0n) return null;
    let lam;
    if (x1 === x2 && y1 === y2) {
        lam = modN((3n * x1 * x1 + P256_A) * modInv(2n * y1, P256_P), P256_P);
    } else {
        lam = modN((y2 - y1) * modInv(x2 - x1, P256_P), P256_P);
    }
    const x3 = modN(lam * lam - x1 - x2, P256_P);
    return [x3, modN(lam * (x1 - x3) - y1, P256_P)];
}
function ecMul(k, pt) {
    let r = null, p = pt;
    while (k > 0n) {
        if (k & 1n) r = ecAdd(r, p);
        p = ecAdd(p, p);
        k >>= 1n;
    }
    return r;
}
function randBigBelow(n) {
    let x = 0n;
    for (let i = 0; i < 32; i++) x = (x << 8n) | BigInt(Math.floor(Math.random() * 256));
    return modN(x, n);
}
function ecKeypair() {
    const d = randBigBelow(P256_N - 1n) + 1n;
    const pt = ecMul(d, [P256_GX, P256_GY]);
    return { d: d, pub: [0x04].concat(bigIntToBytes(pt[0], 32)).concat(bigIntToBytes(pt[1], 32)) };
}
function ecDh(d, peer) {
    const x = bytesToBigInt(peer.slice(1, 33));
    const y = bytesToBigInt(peer.slice(33, 65));
    const r = ecMul(d, [x, y]);
    return bigIntToBytes(r[0], 32);
}

// ==================== AES-256-GCM 解密 (纯JS) ====================
const GCM_R128 = 0xE1000000000000000000000000000000n;
function gcmReduce(v, n) {
    for (let i = 0; i < n; i++) v = (v & 1n) ? ((v >> 1n) ^ GCM_R128) : (v >> 1n);
    return v;
}
function ghash(h, data) {
    const m = new Array(16).fill(0n);
    for (let j = 1; j < 16; j++) {
        let v = 0n;
        for (let k = 0; k < 4; k++) {
            if ((BigInt(j) >> BigInt(k)) & 1n) v ^= gcmReduce(h, 3 - k);
        }
        m[j] = v;
    }
    const f = [];
    for (let j = 0; j < 16; j++) f.push(gcmReduce(BigInt(j), 4));
    let y = 0n;
    for (let i = 0; i < data.length; i += 16) {
        let x = 0n;
        for (let b = 0; b < 16; b++) x = (x << 8n) | BigInt(data[i + b] || 0);
        y ^= x;
        let acc = 0n;
        for (let n = 31; n >= 0; n--) {
            const nib = Number((y >> BigInt(124 - 4 * n)) & 0xFn);
            acc = m[nib] ^ (acc >> 4n) ^ f[Number(acc & 0xFn)];
        }
        y = acc;
    }
    return y;
}
function aesGcmDecrypt(sched, iv, blob) {
    const zeroBlock = new Array(16).fill(0);
    const h = bytesToBigInt(aesEncBlock(sched, zeroBlock));
    const c = blob.slice(0, blob.length - 16);
    const tag = blob.slice(blob.length - 16);
    const j0 = iv.concat([0, 0, 0, 1]);
    let ctr = bytesToBigInt(j0);
    const mask32 = 0xFFFFFFFFn;
    const out = [];
    for (let i = 0; i < c.length; i += 16) {
        ctr = (ctr & ~mask32) | ((ctr + 1n) & mask32);
        const ks = aesEncBlock(sched, bigIntToBytes(ctr, 16));
        for (let j = 0; j < 16 && i + j < c.length; j++) out.push(c[i + j] ^ ks[j]);
    }
    const pad = c.slice();
    const padLen = (16 - (c.length % 16)) % 16;
    for (let i = 0; i < padLen; i++) pad.push(0);
    let bitLen = BigInt(c.length) * 8n;
    const lenBytes = [];
    for (let i = 0; i < 8; i++) lenBytes.unshift(Number(bitLen & 0xFFn)), bitLen >>= 8n;
    const ghashData = pad.concat(new Array(8).fill(0)).concat(lenBytes);
    const s = ghash(h, ghashData);
    const calc = bytesToBigInt(aesEncBlock(sched, j0)) ^ s;
    if (calc !== bytesToBigInt(tag)) return null;
    return out;
}

// ==================== 全局状态 ====================
let DEV_ID = "";
let SID = "";
let SIGN_KEY = [];
let BODY_KEY = [];
let AES_SCHED = null;
let SESSION_EXP = 0;
let HANDSHAKE_PROMISE = null;
const LAST_OK = {};
const SEARCH_CACHE = {};
const PLAY_CACHE = {};

// ==================== 公共工具 ====================
function S(x) { return x === null || x === undefined ? "" : String(x); }
function pic(u) {
    u = S(u).trim();
    if (u.indexOf("//") === 0) u = "https:" + u;
    return u;
}
function pyQuote(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
function sortQuery(query) {
    if (!query) return "";
    const parts = query.split("&").filter((p) => p);
    parts.sort((a, b) => {
        const ka = a.split("=")[0], kb = b.split("=")[0];
        return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    return parts.join("&");
}

// ==================== 网络层 ====================
async function http(url, method, data, headers, timeout) {
    const opt = { method: method || "GET", headers: headers || {}, timeout: timeout || 20000 };
    if (data) opt.body = data;
    try {
        const r = await req(url, opt);
        return (r && r.content) || "";
    } catch (e) { return ""; }
}

// ==================== 握手 / 会话 ====================
async function doHandshake() {
    if (SID && Date.now() < SESSION_EXP) return true;
    if (!DEV_ID) DEV_ID = randHex(16);
    const kp = ecKeypair();
    const body = JSON.stringify({
        platform: "android",
        version: CFG.appVersion,
        device_id: DEV_ID,
        client_pub: b64enc(kp.pub),
        device_brand: "Xiaomi",
        device_manufacturer: "Xiaomi",
        device_model: "MI 8",
        sig_src: "java",
        so_version: 13
    });
    const raw = await http(CFG.host + "/api/v1/security/init", "POST", body,
        { "User-Agent": CFG.ua, "Content-Type": "application/json" }, 20000);
    let j;
    try { j = JSON.parse(raw || "{}"); } catch (e) { return false; }
    const data = (j && j.data) || {};
    const sid = S(data.session_id).trim();
    const pubS = S(data.server_pub).trim();
    if (!sid || !pubS) return false;
    const peer = b64dec(pubS);
    if (peer.length !== 65 || peer[0] !== 4) return false;
    const secret = ecDh(kp.d, peer);
    const sidBytes = utf8enc(sid);
    SID = sid;
    SIGN_KEY = hkdf(secret, sidBytes, utf8enc("bwv/apisec/ecdh-signkey/v1"), 32);
    BODY_KEY = hkdf(secret, sidBytes, utf8enc("bwv/apisec/ecdh-bodykey/v1"), 32);
    AES_SCHED = aesKeyExp(BODY_KEY);
    const ttl = parseInt(data.expires_in || "600", 10) || 600;
    SESSION_EXP = Date.now() + Math.max(60, ttl - 60) * 1000;
    return true;
}
async function ensureSession() {
    if (SID && Date.now() < SESSION_EXP) return true;
    if (HANDSHAKE_PROMISE) return HANDSHAKE_PROMISE;
    HANDSHAKE_PROMISE = (async () => {
        try {
            let ok = false;
            for (let attempt = 0; attempt < 2 && !ok; attempt++) {
                ok = await doHandshake();
                if (!ok) await sleep(500);
            }
            return ok;
        } finally { HANDSHAKE_PROMISE = null; }
    })();
    return HANDSHAKE_PROMISE;
}

// ==================== 签名请求 ====================
function makeSign(method, path, q, bhash, ts, nonce) {
    const src = [method, path, q, bhash, ts, nonce, DEV_ID, SID, CFG.appVersion].join("\n");
    return hmacSha256Hex(SIGN_KEY, src);
}
async function apiReq(path, query, method, body) {
    method = (method || "GET").toUpperCase();
    query = query || "";
    body = body || "";
    const key = method + "|" + path + "|" + query + "|" + body;
    const cached = LAST_OK[key];
    let last = cached || {};
    for (let attempt = 0; attempt < 2; attempt++) {
        if (!(SID && Date.now() < SESSION_EXP)) {
            let ok = false;
            try { ok = await ensureSession(); } catch (e) { ok = false; }
            if (!ok) return CFG.autoFallback && cached ? JSON.parse(JSON.stringify(cached)) : {};
        }
        const ts = String(Math.floor(Date.now() / 1000));
        const nonce = randHex(16);
        const raw = utf8enc(body);
        const bhash = hexenc(sha256Bytes(raw));
        const q = sortQuery(query);
        const sign = makeSign(method, path, q, bhash, ts, nonce);
        const headers = {
            "User-Agent": CFG.ua,
            "X-Session-Id": SID,
            "X-Device-Id": DEV_ID,
            "X-Version-Code": CFG.versionCode,
            "X-Device-Risk": CFG.deviceRisk,
            "app-os": "android",
            "app-api-verify-sign": CFG.appVerifySign,
            "X-App-Version": CFG.appVersion,
            "X-Timestamp": ts,
            "X-Nonce": nonce,
            "X-Sign": sign,
            "X-Body-Sha256": bhash
        };
        if (body) headers["Content-Type"] = "application/json; charset=utf-8";
        const url = CFG.host + path + (q ? "?" + q : "");
        const txt = await http(url, method, body || null, headers, 20000);
        try {
            last = JSON.parse(txt || "{}");
            if (!last || typeof last !== "object" || Array.isArray(last)) last = {};
        } catch (e) {
            if (attempt === 0) { SESSION_EXP = 0; continue; }
            return CFG.autoFallback && cached ? JSON.parse(JSON.stringify(cached)) : (last || {});
        }
        const code = last.code;
        const msg = S(last.msg);
        if (attempt === 0 && (msg.indexOf("频繁") >= 0 || msg.toLowerCase().indexOf("rate") >= 0)) {
            await sleep(1500);
            continue;
        }
        if ((code === 4600 || code === 4601 || code === 401) && attempt === 0) {
            SESSION_EXP = 0;
            continue;
        }
        if (code === 4805 && attempt === 0) {
            if (CFG.rotateDevice) DEV_ID = randHex(16);
            SESSION_EXP = 0;
            continue;
        }
        const data = last.data;
        if (data && typeof data === "object" && data.enc === 1 && data.payload) {
            try {
                const blob = b64dec(data.payload);
                const plain = aesGcmDecrypt(AES_SCHED, blob.slice(0, 12), blob.slice(12));
                if (plain) last.data = JSON.parse(utf8dec(plain) || "{}");
            } catch (e) {}
        }
        if ((code === 0 || code === 1) && last.data && typeof last.data === "object") {
            try {
                LAST_OK[key] = JSON.parse(JSON.stringify(last));
                const keys = Object.keys(LAST_OK);
                if (keys.length > 128) delete LAST_OK[keys[0]];
            } catch (e) {}
        }
        return last;
    }
    return CFG.autoFallback && cached ? JSON.parse(JSON.stringify(cached)) : (last || {});
}

// ==================== 数据映射 ====================
function mapVod(v) {
    if (!v || typeof v !== "object") return null;
    const vid = S(v.vod_id).trim();
    const name = S(v.vod_name).trim();
    if (!vid || !name) return null;
    let remarks = S(v.vod_remarks).trim();
    if (!remarks) {
        const bits = [];
        if (v.vod_year) bits.push(S(v.vod_year));
        if (v.vod_area) bits.push(S(v.vod_area));
        remarks = bits.join("\u00b7");
    }
    if (!remarks && v.vod_score) remarks = "评分" + S(v.vod_score);
    return {
        vod_id: vid,
        vod_name: name,
        vod_pic: pic(v.vod_pic),
        vod_remarks: remarks
    };
}
function mapList(videos) {
    const out = [];
    if (!Array.isArray(videos)) return out;
    for (const v of videos) {
        const item = mapVod(v);
        if (item) out.push(item);
    }
    return out;
}
function opts(pairs) {
    const out = [];
    for (const p of pairs) out.push({ n: p[1], v: p[0] });
    return out;
}
function buildFilters() {
    const filters = {};
    for (const c of CLASSES) {
        filters[c.type_id] = [
            { key: "sort", name: "排序", value: opts(SORT_LIST) },
            { key: "area", name: "地区", value: opts(AREA_LIST) },
            { key: "year", name: "年份", value: opts(YEAR_LIST) },
            { key: "lang", name: "语言", value: opts(LANG_LIST) }
        ];
    }
    return filters;
}

// ==================== TVBox 接口 ====================
function init(ext) {
    try {
        let cfg = {};
        if (ext && typeof ext === "object") cfg = ext;
        else if (typeof ext === "string" && ext.trim().indexOf("{") === 0) { try { cfg = JSON.parse(ext); } catch (e) { cfg = {}; } }
        const base = S(cfg.base).trim().replace(/\/+$/, "");
        if (base.indexOf("http") === 0) CFG.host = base;
        const dev = S(cfg.device_id).trim();
        if (dev) DEV_ID = dev;
        if (cfg.rotate_device !== undefined && cfg.rotate_device !== null) CFG.rotateDevice = parseInt(cfg.rotate_device, 10) || 0;
        if (cfg.auto_fallback !== undefined && cfg.auto_fallback !== null) CFG.autoFallback = parseInt(cfg.auto_fallback, 10) || 0;
        CFG.pageSize = Math.max(5, parseInt(cfg.page_size, 10) || 20);
    } catch (e) {}
    // 网络握手在首次请求时惰性执行
}

async function home(filter) {
    await ensureSession();
    const classes = CLASSES.slice();
    const filters = filter ? buildFilters() : {};
    let videos = [];
    try {
        const r = await apiReq("/api/v1/category/videos", "page=1&page_size=" + CFG.pageSize + "&type_id=2");
        const data = (r && r.data) || {};
        videos = mapList(data.videos);
    } catch (e) {}
    return JSON.stringify({ class: classes, list: videos.slice(0, 20), filters: filters });
}

async function homeVod() {
    await ensureSession();
    let videos = [];
    try {
        const r = await apiReq("/api/v1/category/videos", "page=1&page_size=" + CFG.pageSize + "&type_id=2");
        const data = (r && r.data) || {};
        videos = mapList(data.videos);
    } catch (e) {}
    return JSON.stringify({ list: videos });
}

async function category(tid, pg, filter, extend) {
    await ensureSession();
    let page = parseInt(pg, 10);
    if (isNaN(page) || page < 1) page = 1;
    let query = "type_id=" + pyQuote(S(tid)) + "&page=" + page + "&page_size=" + CFG.pageSize;
    extend = extend || {};
    for (const k of ["sort", "area", "year", "lang", "class"]) {
        const v = extend[k];
        if (v && S(v) !== "全部") query += "&" + k + "=" + pyQuote(S(v));
    }
    try {
        const j = await apiReq("/api/v1/category/videos", query);
        const data = (j && j.data) || {};
        const videos = data.videos || [];
        const pag = data.pagination || {};
        const total = parseInt(pag.total, 10) || 0;
        let pages = parseInt(pag.total_pages, 10) || 0;
        if (pages <= 0) pages = videos.length ? page + 1 : page;
        return JSON.stringify({ list: mapList(videos), page: page, pagecount: pages, limit: CFG.pageSize, total: total });
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: page, limit: CFG.pageSize, total: 0 });
    }
}

async function detail(ids) {
    await ensureSession();
    const vid = S(Array.isArray(ids) ? ids[0] : ids).trim();
    if (!vid) return JSON.stringify({ list: [] });
    try {
        const j = await apiReq("/api/v1/video/detail", "id=" + pyQuote(vid));
        const info = ((j && j.data) || {}).vod_info || {};
        if (!info || typeof info !== "object") return JSON.stringify({ list: [] });
        const froms = [], urls = [];
        const lines = info.vod_url_with_player || [];
        for (const line of lines) {
            const code = S(line.code).trim();
            const name = S(line.name).trim() || code;
            const raw = S(line.url).trim();
            if (!raw) continue;
            const eps = [];
            const seen = {};
            for (const seg of raw.split("#")) {
                const seg2 = seg.trim();
                if (!seg2 || seg2.indexOf("$") < 0) continue;
                const di = seg2.indexOf("$");
                let ep = seg2.substring(0, di).trim();
                const token = seg2.substring(di + 1).trim();
                ep = ep.split("$").join(" ");
                if (!ep || !token || seen[token]) continue;
                seen[token] = 1;
                eps.push(ep + "$" + code + "|" + token);
            }
            if (eps.length) {
                froms.push(name.split("$").join(" ").split("#").join(" "));
                urls.push(eps.join("#"));
            }
        }
        if (!froms.length) return JSON.stringify({ list: [] });
        let year = S(info.vod_year).trim().substring(0, 4);
        let remarks = S(info.vod_remarks).trim();
        if (!remarks && info.vod_score) remarks = "评分" + S(info.vod_score);
        const vod = {
            vod_id: S(info.vod_id) || vid,
            vod_name: S(info.vod_name).trim(),
            vod_pic: pic(info.vod_pic),
            type_name: S(info.vod_class || info.type_name).trim(),
            vod_year: year,
            vod_area: S(info.vod_area).trim(),
            vod_actor: S(info.vod_actor).trim(),
            vod_director: S(info.vod_director).trim(),
            vod_remarks: remarks,
            vod_content:'【琉🔹芸❤广告勿信👉剧情】📢'+ S(info.vod_content || info.vod_blurb).trim(),
            vod_play_from: froms.join("$$$"),
            vod_play_url: urls.join("$$$")
        };
        return JSON.stringify({ list: [vod] });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

async function search(key, quick, pg) {
    await ensureSession();
    let page = parseInt(pg, 10);
    if (isNaN(page) || page < 1) page = 1;
    const kw = S(key).trim();
    const isQuick = !!quick;
    const size = isQuick ? 10 : 20;
    const cacheKey = kw + "|" + (isQuick ? "1" : "0") + "|" + page;
    const now = Date.now();
    const ent = SEARCH_CACHE[cacheKey];
    if (ent && now - ent[0] < 120000) return JSON.parse(JSON.stringify(ent[1]));
    try {
        const j = await apiReq("/api/v1/search", "page=" + page + "&page_size=" + size + "&wd=" + pyQuote(kw));
        const data = (j && j.data) || {};
        if (!data) throw new Error("empty search response");
        let hits = Array.isArray(data.hits) ? data.hits.slice() : [];
        if (kw) {
            const low = kw.toLowerCase();
            hits.sort((a, b) => {
                const ha = (a && typeof a === "object" && S(a.vod_name).toLowerCase().indexOf(low) >= 0) ? 0 : 1;
                const hb = (b && typeof b === "object" && S(b.vod_name).toLowerCase().indexOf(low) >= 0) ? 0 : 1;
                return ha - hb;
            });
        }
        if (isQuick) {
            const matched = hits.filter((h) => h && typeof h === "object" && kw.toLowerCase() && S(h.vod_name).toLowerCase().indexOf(kw.toLowerCase()) >= 0);
            if (matched.length) hits = matched; else hits = hits.slice(0, size);
        }
        if (kw && !hits.length) throw new Error("empty hits");
        const res = {
            list: mapList(hits),
            page: page,
            limit: parseInt(data.limit, 10) || size,
            total: parseInt(data.total, 10) || hits.length
        };
        const pages = parseInt(data.total_pages, 10) || 0;
        if (pages) res.pagecount = pages;
        try {
            SEARCH_CACHE[cacheKey] = [now, res];
            if (Object.keys(SEARCH_CACHE).length > 100) {
                for (const ck of Object.keys(SEARCH_CACHE)) {
                    if (now - SEARCH_CACHE[ck][0] > 300000) delete SEARCH_CACHE[ck];
                }
                const ks = Object.keys(SEARCH_CACHE);
                if (ks.length > 100) delete SEARCH_CACHE[ks[0]];
            }
        } catch (e) {}
        return res;
    } catch (e) {
        // 失败回退缓存
        let ent2 = SEARCH_CACHE[cacheKey];
        if (!ent2) {
            let best = null;
            for (const ck of Object.keys(SEARCH_CACHE)) {
                if (ck.indexOf(kw + "|") === 0) {
                    const v = SEARCH_CACHE[ck];
                    if (!best || v[0] > best[0]) best = [v[0], v[1]];
                }
            }
            ent2 = best;
        }
        if (ent2 && now - ent2[0] < 300000) {
            const out = JSON.parse(JSON.stringify(ent2[1]));
            out.page = page;
            return out;
        }
        return { list: [], page: page, limit: size };
    }
}

// ==================== 播放 ====================
async function getTicket(token) {
    try {
        const body = JSON.stringify({ token: token });
        const j = await apiReq("/api/v1/vod/ticket", "", "POST", body);
        if (S(j.code) !== "1") return "";
        return S((j.data || {}).ticket);
    } catch (e) { return ""; }
}
function b64Json(s) {
    try { return JSON.parse(utf8dec(b64urlDec(s)) || "{}"); } catch (e) { return {}; }
}
async function resolve(ticket) {
    const data = (b64Json(ticket.split(".")[0]).data) || {};
    let url = S(data.url).trim();
    let api = S(data.parse_api).trim();
    api = api.split("\\u00026").join("&").split("\u0002").join("").split("\\u0002").join("");
    if (!url) return ["", ""];
    const cands = [];
    if (api) {
        if (api.indexOf("/") === 0) api = CFG.host + api;
        if (api.indexOf("{md5}") >= 0) {
            cands.push(api.split("{md5}").join(md5Hex(url)));
            cands.push(api.split("{md5}").join(pyQuote(url)));
        } else {
            cands.push(api + pyQuote(url));
        }
    }
    for (const target of cands) {
        for (let attempt = 0; attempt < 2; attempt++) {
            let txt = "";
            try {
                txt = S(await http(target, "GET", null,
                    { "User-Agent": CFG.ua, "Referer": "https://www.google.com/" }, 10000)).trim();
            } catch (e) { continue; }
            if (!txt) continue;
            if (txt.indexOf("{") === 0) {
                try {
                    const obj = JSON.parse(txt);
                    let real = S(obj.url || ((obj.data || {}).url) || "");
                    if (real && typeof real === "object") real = S(real.url);
                    real = real.trim();
                    if (real.indexOf("http") === 0) return [real, target];
                } catch (e) {}
            } else if (txt.indexOf("http") === 0) {
                return [txt.split("\n")[0].trim(), target];
            }
        }
    }
    return ["", cands.length ? cands[0] : ""];
}
async function play(flag, id, vipFlags) {
    const pid = S(id).trim();
    let token = pid;
    if (pid.indexOf("|") >= 0) token = pid.substring(pid.indexOf("|") + 1).trim();
    const uaHdr = { "User-Agent": CFG.ua };
    if (!token) return JSON.stringify({ parse: 1, url: "", header: uaHdr });
    const ent = PLAY_CACHE[token];
    if (ent && Date.now() - ent[0] < 600000 && S(ent[1]).indexOf("http") === 0) {
        return JSON.stringify({ parse: 0, url: ent[1], header: uaHdr });
    }
    const ticket = await getTicket(token);
    if (ticket) {
        const resolved = await resolve(ticket);
        const real = resolved[0], fallback = resolved[1];
        if (real.indexOf("http") === 0) {
            try {
                PLAY_CACHE[token] = [Date.now(), real, fallback];
                const ks = Object.keys(PLAY_CACHE);
                if (ks.length > 200) delete PLAY_CACHE[ks[0]];
            } catch (e) {}
            return JSON.stringify({ parse: 0, url: real, header: uaHdr });
        }
        if (fallback.indexOf("http") === 0) {
            return JSON.stringify({ parse: 1, url: fallback, header: uaHdr });
        }
    }
    return JSON.stringify({ parse: 0, url: "", header: uaHdr });
}

const __api = { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
export function __jsEvalReturn() { return __api; }
export default __api;
