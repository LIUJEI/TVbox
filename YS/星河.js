//   · 幕启星河 (zyapp) - 琉芸 QuickJS 独立版
//   · 引导: mqxh.txt 两镜像取 api_base
//   · 设备会话: 本地 P-256 密钥对 (BigInt 纯JS), device_id 由公钥指纹派生
//     GET /api/v1/security/attest -> POST /api/v1/security/device 注册/续期
//     响应 ZDV1 信封经 ECDH + HKDF 开箱得 32B 会话根密钥 (约5分钟轮换)
//   · 业务: 全部走 POST /api/v1/zy 加密隧道
//     请求体 ZK1 帧 (HMAC 键流掩码 + 块置换 + AES-128-CBC + HMAC 标签)
//     响应 ZYB1 二进制帧或 ZK1 帧, 请求头带 v3 ECDSA 签名与 X-Zy-App 摘要
//   · 接口: types / home / vod/filters / vod/list / vod/detail/<id> / search /
//     vod/play/<vid>/<组>/<集> (播放为 CDN 直链) + live/channels
//   · 线路排序: 详情页对每条线路实测首集的解析耗时, 快的排前面;
//     测速结果按线路名缓存 6h, 解析失败(含超时)的线路缓存 30min 且排最后
//   · extend 可传 {"token": "<用户登录 token>"}, 为空即游客模式

// ==================== 固化配置 (幕启星河) ====================
const CFG = {
    name: "幕启星河",
    appKey: "zy-e75233724e35",
    appSignature: "B07F1F20BE536E3E2B80311F6D18FDB15E03E980F9A6EB455831F871C60CD65A",
    appVersion: "0.0.6",
    appBuild: 6,
    runtimeProof: "55de6f6d9adf19b28265a6f8f290b4a822c9711342f6d315b9dc54c5486a7b1cfb7963784b4c2b9dc6a2f7b3a4ba994131a2487e0f89c9",
    deviceModel: "Xiaomi 24122RKC7C",
    deviceEnv: "n",
    platform: "android",
    ua: "Dart/3.13 (dart:io)",
    bootstrap: ["http://43.226.59.92:1257/mqxh.txt", "http://110.42.67.130:7410/mqxh.txt"],
    defaultBase: "http://43.226.59.92:1999",
    timeout: 20000,
    timeoutFast: 8000,
    ttlTypes: 21600,
    ttlHome: 60,
    speedTtl: 21600,
    failTtl: 1800,
    probeTimeout: 1800,
    pageSize: 20
};
const DESC_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";
const NS = "muqixinghe";
const CIRCLED = { "①": "1", "②": "2", "③": "3", "④": "4", "⑤": "5", "⑥": "6", "⑦": "7", "⑧": "8", "⑨": "9", "⑩": "10" };
const LINE_CN = { "1": "一", "2": "二", "3": "三", "4": "四", "5": "五", "6": "六", "7": "七", "8": "八", "9": "九" };
const LIVE_TAG = "live";
const LIVE_BUCKETS = [["__lv_cctv__", "央视", "cctv"], ["__lv_sat__", "卫视", "sat"], ["__lv_local__", "地方台", "local"]];

// ==================== 基础编码 ====================
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const ZY64C = "ZYXWVUTSRQPONMLKJIHGFEDCBAzyxwvutsrqponmlkjihgfedcba9876543210-_";
const B64_REV = {}, ZY64_REV = {};
(function buildRev() {
    for (let i = 0; i < 64; i++) { B64_REV[B64C[i]] = i; ZY64_REV[ZY64C[i]] = i; }
})();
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
    s = String(s == null ? "" : s).replace(/[^A-Za-z0-9+/]/g, "");
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < s.length; i++) {
        acc = (acc << 6) | B64_REV[s[i]];
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
    }
    return out;
}
function b64urlEnc(bytes) {
    return b64enc(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDec(s) {
    s = String(s == null ? "" : s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return b64dec(s);
}
function zy64Enc(bytes) { return b64enc(bytes).replace(/=+$/, "").split("").map((c) => ZY64C[B64_REV[c]]).join(""); }
function zy64Dec(text) {
    const t = String(text || "");
    for (let i = 0; i < t.length; i++) if (ZY64_REV[t[i]] === undefined) throw new ProtoError("非法 zy64 字符");
    let plain = "";
    for (let i = 0; i < t.length; i++) plain += B64C[ZY64_REV[t[i]]];
    while (plain.length % 4) plain += "=";
    return b64dec(plain);
}
function utf8enc(str) {
    str = String(str == null ? "" : str);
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
        else {
            let cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            cp -= 0x10000;
            out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
        }
    }
    return out;
}
function hexenc(bytes) { let s = ""; for (let i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16); return s; }
function hexToBytes(hex) {
    const t = String(hex || "").replace(/[^0-9a-fA-F]/g, "");
    const out = [];
    for (let i = 0; i + 1 < t.length; i += 2) out.push(parseInt(t.slice(i, i + 2), 16));
    return out;
}
function randBytes(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return a; }
function randHex(n) { return hexenc(randBytes(n)); }
function bytesEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}
function S(v) { return v === null || v === undefined ? "" : String(v); }
function num(v, d) { const n = parseInt(v, 10); return isNaN(n) ? (d === undefined ? 0 : d) : n; }
function nowSec() { return Math.floor(Date.now() / 1000); }

class ProtoError extends Error {
    constructor(message, code) {
        super(String(message));
        this.code = typeof code === "number" ? code : 0;
    }
}

// ==================== SHA-256 / HMAC ====================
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
    for (let i = 0; i < hs.length; i++) {
        const u = hs[i] >>> 0;
        out.push((u >>> 24) & 255, (u >>> 16) & 255, (u >>> 8) & 255, u & 255);
    }
    return out;
}
function sha256HexB(bytes) { return hexenc(sha256Bytes(bytes)); }
function hmacSha256Bytes(key, msg) {
    let k = key.slice();
    if (k.length > 64) k = sha256Bytes(k);
    while (k.length < 64) k.push(0);
    const ipad = [], opad = [];
    for (let i = 0; i < 64; i++) { ipad.push(k[i] ^ 0x36); opad.push(k[i] ^ 0x5c); }
    return sha256Bytes(opad.concat(sha256Bytes(ipad.concat(msg))));
}

// ==================== AES (纯JS, 128/256, CBC/CTR) ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
const M2 = [], M3 = [], M9 = [], M11 = [], M13 = [], M14 = [];
(function precomputeAesMul() {
    function xt(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
    function gmul(a, b) { let r = 0; for (let i = 0; i < 8; i++) { if (b & 1) r ^= a; b >>= 1; a = xt(a); } return r; }
    for (let i = 0; i < 256; i++) {
        M2.push(gmul(i, 2)); M3.push(gmul(i, 3));
        M9.push(gmul(i, 9)); M11.push(gmul(i, 11)); M13.push(gmul(i, 13)); M14.push(gmul(i, 14));
    }
})();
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
        const a0 = s[4 * c], a1 = s[1 + 4 * c], a2 = s[2 + 4 * c], a3 = s[3 + 4 * c];
        s[4 * c] = M2[a0] ^ M3[a1] ^ a2 ^ a3;
        s[1 + 4 * c] = a0 ^ M2[a1] ^ M3[a2] ^ a3;
        s[2 + 4 * c] = a0 ^ a1 ^ M2[a2] ^ M3[a3];
        s[3 + 4 * c] = M3[a0] ^ a1 ^ a2 ^ M2[a3];
    }
}
function aesInvMix(s) {
    for (let c = 0; c < 4; c++) {
        const a0 = s[4 * c], a1 = s[1 + 4 * c], a2 = s[2 + 4 * c], a3 = s[3 + 4 * c];
        s[4 * c] = M14[a0] ^ M11[a1] ^ M13[a2] ^ M9[a3];
        s[1 + 4 * c] = M9[a0] ^ M14[a1] ^ M11[a2] ^ M13[a3];
        s[2 + 4 * c] = M13[a0] ^ M9[a1] ^ M14[a2] ^ M11[a3];
        s[3 + 4 * c] = M11[a0] ^ M13[a1] ^ M9[a2] ^ M14[a3];
    }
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
function pkcs7pad(bytes) { const n = 16 - (bytes.length % 16), out = bytes.slice(); for (let i = 0; i < n; i++) out.push(n); return out; }
function pkcs7Unpad(bytes) {
    if (!bytes || !bytes.length || bytes.length % 16) return bytes || [];
    const n = bytes[bytes.length - 1];
    if (n < 1 || n > 16 || n > bytes.length) return bytes;
    return bytes.slice(0, bytes.length - n);
}
function aesCbcEncRaw(key, iv, data) {
    const ek = aesKeyExp(key), out = [];
    let prev = iv.slice();
    for (let i = 0; i < data.length; i += 16) {
        const blk = data.slice(i, i + 16);
        for (let j = 0; j < 16; j++) blk[j] ^= prev[j];
        prev = aesEncBlock(ek, blk);
        for (let j = 0; j < 16; j++) out.push(prev[j]);
    }
    return out;
}
function aesCbcDecRaw(key, iv, data) {
    const ek = aesKeyExp(key), out = [];
    let prev = iv.slice();
    for (let i = 0; i + 16 <= data.length; i += 16) {
        const blk = data.slice(i, i + 16);
        const dec = aesDecBlock(ek, blk);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = blk;
    }
    return out;
}
function aesCtr(key, iv, data) {
    const ek = aesKeyExp(key);
    let counter = 0n;
    for (let i = 0; i < iv.length; i++) counter = (counter << 8n) | BigInt(iv[i]);
    const modulus = 1n << 128n, out = [];
    for (let off = 0; off < data.length; off += 16) {
        const ks = aesEncBlock(ek, bigIntToBytes(counter, 16));
        for (let i = 0; i < 16 && off + i < data.length; i++) out.push(data[off + i] ^ ks[i]);
        counter = (counter + 1n) % modulus;
    }
    return out;
}

// ==================== BigInt 工具 ====================
function bytesToBigInt(bytes) { let x = 0n; for (let i = 0; i < bytes.length; i++) x = (x << 8n) | BigInt(bytes[i]); return x; }
function bigIntToBytes(x, len) {
    const out = new Array(len);
    let v = x;
    for (let i = len - 1; i >= 0; i--) { out[i] = Number(v & 0xFFn); v >>= 8n; }
    return out;
}

// ==================== zy_digest (自研 VM 哈希) ====================
const ZY_SEED = [1779022910, 3144152284, 1013885227, 2773462883, 1359874086, 2600809173, 528712690, 1541445440];
function rol32(v, c) { return ((v << c) | (v >>> (32 - c))) >>> 0; }
function zyDigest(data) {
    const state = ZY_SEED.slice();
    const padded = data.slice();
    padded.push(0x80);
    let pad = (24 - padded.length) % 32;
    if (pad < 0) pad += 32;
    for (let i = 0; i < pad; i++) padded.push(0);
    const bits = data.length * 8;
    const hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
    for (let i = 0; i < 4; i++) padded.push((lo >>> (8 * i)) & 255);
    for (let i = 0; i < 4; i++) padded.push((hi >>> (8 * i)) & 255);
    for (let off = 0; off < padded.length; off += 32) {
        const words = [];
        for (let i = 0; i < 8; i++) {
            words.push((padded[off + 4 * i] | (padded[off + 4 * i + 1] << 8) | (padded[off + 4 * i + 2] << 16) | (padded[off + 4 * i + 3] << 24)) >>> 0);
        }
        for (let r = 0; r < 10; r++) {
            for (let i = 0; i < 8; i++) {
                let mixed = (state[i] + state[(i + 1) & 7]) >>> 0;
                mixed = (rol32(mixed, 5) ^ words[i]) >>> 0;
                mixed = Math.imul(mixed, 2246822507) >>> 0;
                state[i] = (mixed ^ rol32(state[(i + 3) & 7], 13)) >>> 0;
            }
        }
    }
    const out = [];
    for (let i = 0; i < 8; i++) { const v = state[i]; for (let b = 0; b < 4; b++) out.push((v >>> (8 * b)) & 255); }
    return out;
}
function zyDigestHex(data) { return hexenc(zyDigest(data)); }

// ==================== ZK1 / ZYB1 帧 ====================
function layerKey(key, label) { return hmacSha256Bytes(key, utf8enc("zy-mx1|" + label)); }
function hmacStream(key, seed, size) {
    const out = [];
    let counter = 0;
    while (out.length < size) {
        const ctr = [], cv = counter;
        for (let i = 0; i < 8; i++) ctr.push(Math.floor(cv / Math.pow(2, 8 * i)) & 255);
        const block = hmacSha256Bytes(key, seed.concat(ctr));
        for (let i = 0; i < block.length; i++) out.push(block[i]);
        counter++;
    }
    return out.slice(0, size);
}
function blockPermutation(key) {
    const stream = hmacStream(key, utf8enc("pm"), 64);
    const perm = [];
    for (let i = 0; i < 16; i++) perm.push(i);
    let cursor = 0;
    for (let i = 15; i > 0; i--) {
        const j = (stream[cursor] | (stream[cursor + 1] << 8)) % (i + 1);
        const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
        cursor += 2;
    }
    return perm;
}
function permuteBlocks(data, perm) {
    const out = [];
    for (let i = 0; i < data.length; i++) out.push(data[i]);
    for (let off = 0; off + 16 <= data.length; off += 16) {
        for (let k = 0; k < 16; k++) out[off + k] = data[off + perm[k]];
    }
    return out;
}
function frameEncrypt(plain, key, alias) {
    const iv = randBytes(16);
    const mask = hmacStream(layerKey(key, "L1"), iv.slice(0, 8), plain.length);
    let stage = [];
    for (let i = 0; i < plain.length; i++) stage.push(plain[i] ^ mask[i]);
    stage = permuteBlocks(stage, blockPermutation(layerKey(key, "L2")));
    const cipher = aesCbcEncRaw(layerKey(key, "L3").slice(0, 16), iv, pkcs7pad(stage));
    const tag = hmacSha256Bytes(layerKey(key, "L4"), utf8enc("zy-a").concat(iv, cipher, utf8enc(alias))).slice(0, 16);
    return "ZK1." + zy64Enc(iv) + "." + zy64Enc(cipher) + "." + zy64Enc(tag) + "." + alias;
}
function frameDecrypt(frame, key, expectedAlias) {
    const parts = S(frame).trim().split(".");
    if (parts.length !== 5 || parts[0] !== "ZK1") throw new ProtoError("ZK1 帧无效");
    const iv = zy64Dec(parts[1]), cipher = zy64Dec(parts[2]), tag = zy64Dec(parts[3]), alias = parts[4];
    if (iv.length !== 16 || tag.length !== 16 || !cipher.length || cipher.length % 16) throw new ProtoError("ZK1 字段无效");
    if (expectedAlias != null && expectedAlias !== "" && alias !== expectedAlias) throw new ProtoError("ZK1 别名不符");
    const expected = hmacSha256Bytes(layerKey(key, "L4"), utf8enc("zy-a").concat(iv, cipher, utf8enc(alias))).slice(0, 16);
    if (!bytesEqual(tag, expected)) throw new ProtoError("ZK1 校验失败");
    let stage = pkcs7Unpad(aesCbcDecRaw(layerKey(key, "L3").slice(0, 16), iv, cipher));
    const perm = blockPermutation(layerKey(key, "L2"));
    const inverse = new Array(16);
    for (let i = 0; i < 16; i++) inverse[perm[i]] = i;
    stage = permuteBlocks(stage, inverse);
    const mask = hmacStream(layerKey(key, "L1"), iv.slice(0, 8), stage.length);
    const out = [];
    for (let i = 0; i < stage.length; i++) out.push(stage[i] ^ mask[i]);
    return out;
}
function binDecrypt(frame, key, expectedAlias) {
    const f = frame;
    if (f.length < 34 || f[0] !== 0x5A || f[1] !== 0x59 || f[2] !== 0x42 || f[3] !== 0x31 || f[4] !== 1) {
        throw new ProtoError("ZYB1 帧无效");
    }
    const aliasLen = f[5];
    const nonceAt = 6 + aliasLen;
    const cipherAt = nonceAt + 12;
    if (f.length < cipherAt + 16) throw new ProtoError("ZYB1 帧截断");
    const alias = utf8dec(f.slice(6, nonceAt));
    const nonce = f.slice(nonceAt, nonceAt + 8);
    const declared = ((f[nonceAt + 8] << 24) | (f[nonceAt + 9] << 16) | (f[nonceAt + 10] << 8) | f[nonceAt + 11]) >>> 0;
    const cipher = f.slice(cipherAt, f.length - 16);
    const tag = f.slice(f.length - 16);
    if (cipher.length !== declared) throw new ProtoError("ZYB1 长度不符");
    if (expectedAlias != null && expectedAlias !== "" && alias !== expectedAlias) throw new ProtoError("ZYB1 别名不符");
    const expected = hmacSha256Bytes(layerKey(key, "B3"), utf8enc("zy-b").concat(f.slice(0, f.length - 16))).slice(0, 16);
    if (!bytesEqual(tag, expected)) throw new ProtoError("ZYB1 校验失败");
    let stage = aesCtr(layerKey(key, "B2").slice(0, 16), nonce.concat([0, 0, 0, 0, 0, 0, 0, 0]), cipher);
    for (let i = 0; i < stage.length; i++) stage[i] = (stage[i] - ((131 * i + nonce[1]) & 255)) & 255;
    const mask = hmacStream(layerKey(key, "B1"), nonce, stage.length);
    const out = [];
    for (let i = 0; i < stage.length; i++) out.push(stage[i] ^ mask[i]);
    return out;
}

// ==================== P-256 (BigInt, Jacobian) + ECDH / ECDSA ====================
const P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const P256_GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;
const SPKI_PREFIX = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00];
function modP(x) { const r = x % P256_P; return r < 0n ? r + P256_P : r; }
function modPow(base, exp, mod) {
    let result = 1n, b = ((base % mod) + mod) % mod, e = exp;
    while (e > 0n) {
        if (e & 1n) result = (result * b) % mod;
        e >>= 1n;
        b = (b * b) % mod;
    }
    return result;
}
function modInv(x, mod) { return modPow(x, mod - 2n, mod); }
function jDouble(P) {
    if (P[2] === 0n) return P;
    const X = P[0], Y = P[1], Z = P[2];
    const A = modP(X * X), B = modP(Y * Y), C = modP(B * B);
    const ZZ = modP(Z * Z);
    const D = modP(2n * (modP((X + B) * (X + B)) - A - C));
    // a = -3: M = 3A - 3*Z^4
    const E = modP(3n * A - 3n * modP(ZZ * ZZ)), F = modP(E * E);
    const X3 = modP(F - 2n * D);
    const Y3 = modP(E * (D - X3) - 8n * C);
    const Z3 = modP(2n * Y * Z);
    return [X3, Y3, Z3];
}
function jAdd(P, Q) {
    if (P[2] === 0n) return Q;
    if (Q[2] === 0n) return P;
    const X1 = P[0], Y1 = P[1], Z1 = P[2], X2 = Q[0], Y2 = Q[1], Z2 = Q[2];
    const Z1Z1 = modP(Z1 * Z1), Z2Z2 = modP(Z2 * Z2);
    const U1 = modP(X1 * Z2Z2), U2 = modP(X2 * Z1Z1);
    const S1 = modP(Y1 * Z2 * Z2Z2), S2 = modP(Y2 * Z1 * Z1Z1);
    const H = modP(U2 - U1), R = modP(S2 - S1);
    if (H === 0n) return R === 0n ? jDouble(P) : [0n, 1n, 0n];
    const HH = modP(H * H), HHH = modP(H * HH), V = modP(U1 * HH);
    const X3 = modP(R * R - HHH - 2n * V);
    const Y3 = modP(R * (V - X3) - S1 * HHH);
    const Z3 = modP(Z1 * Z2 * H);
    return [X3, Y3, Z3];
}
function ecMulAffine(k, px, py) {
    let r = [0n, 1n, 0n], p = [px, py, 1n], e = k;
    while (e > 0n) {
        if (e & 1n) r = jAdd(r, p);
        p = jDouble(p);
        e >>= 1n;
    }
    if (r[2] === 0n) throw new ProtoError("椭圆曲线运算失败");
    const zi = modInv(r[2], P256_P);
    const zi2 = modP(zi * zi), zi3 = modP(zi2 * zi);
    return [modP(r[0] * zi2), modP(r[1] * zi3)];
}
function randomScalar() {
    let x = 0n;
    const raw = randBytes(32);
    for (let i = 0; i < 32; i++) x = (x << 8n) | BigInt(raw[i]);
    return (x % (P256_N - 1n)) + 1n;
}
function peerPoint(bytes) {
    if (!bytes || !bytes.length) return null;
    if (bytes.length === 65 && bytes[0] === 4) return bytes;
    if (bytes.length === 64) return [4].concat(bytes);
    // DER (SubjectPublicKeyInfo): 末尾 65 字节即未压缩点
    const tail = bytes.slice(bytes.length - 65);
    return tail[0] === 4 ? tail : null;
}
function ecdhShared(d, peerRaw) {
    const peer = peerPoint(peerRaw);
    if (!peer) throw new ProtoError("服务器公钥无效");
    const pt = ecMulAffine(d, bytesToBigInt(peer.slice(1, 33)), bytesToBigInt(peer.slice(33, 65)));
    return bigIntToBytes(pt[0], 32);
}
function derInt(bytes) {
    let i = 0;
    while (i < bytes.length - 1 && bytes[i] === 0) i++;
    const v = bytes.slice(i);
    if (v[0] & 0x80) v.unshift(0);
    return [0x02, v.length].concat(v);
}
function derSignature(rBytes, sBytes) {
    const body = derInt(rBytes).concat(derInt(sBytes));
    return [0x30, body.length].concat(body);
}
function ecdsaSign(message) {
    const e = bytesToBigInt(sha256Bytes(utf8enc(message))) % P256_N;
    for (let attempt = 0; attempt < 8; attempt++) {
        const k = randomScalar();
        const pt = ecMulAffine(k, P256_GX, P256_GY);
        const r = pt[0] % P256_N;
        if (r === 0n) continue;
        const s = (modInv(k, P256_N) * (e + r * STATE.d)) % P256_N;
        if (s === 0n) continue;
        return b64enc(derSignature(bigIntToBytes(r, 32), bigIntToBytes(s, 32)));
    }
    throw new ProtoError("设备签名失败");
}

// ==================== 本地状态 / 缓存 ====================
const STATE = { data: null, d: null, pub: null, pubB64: "", fp: "", deviceId: "", base: "" };
const CACHE = { data: null };
let OPTIONS = {};
function localGet(k) {
    try { if (typeof local !== "undefined" && local.get) { const v = local.get(NS, k); return v == null ? null : String(v); } } catch (e) {}
    return null;
}
function localSet(k, v) {
    try { if (typeof local !== "undefined" && local.set) local.set(NS, k, v); } catch (e) {}
}
function loadState() {
    if (STATE.data) return STATE.data;
    let value = null;
    try { const raw = localGet("state-v1"); if (raw) value = JSON.parse(raw); } catch (e) { value = null; }
    if (!value || typeof value !== "object") value = {};
    STATE.data = value;
    return value;
}
function saveState() {
    try { localSet("state-v1", JSON.stringify(STATE.data || {})); } catch (e) {}
}
function loadCache() {
    if (CACHE.data) return CACHE.data;
    let value = null;
    try { const raw = localGet("home-v1"); if (raw) value = JSON.parse(raw); } catch (e) { value = null; }
    if (!value || typeof value !== "object") value = {};
    CACHE.data = value;
    return value;
}
function saveCache() {
    try { localSet("home-v1", JSON.stringify(CACHE.data || {})); } catch (e) {}
}
function loadSpeeds() {
    let value = null;
    try { const raw = localGet("line-speed-v1"); if (raw) value = JSON.parse(raw); } catch (e) { value = null; }
    return value && typeof value === "object" ? value : {};
}
function saveSpeeds(map) {
    try { localSet("line-speed-v1", JSON.stringify(map)); } catch (e) {}
}

// 设备身份: 私钥持久化, device_id 由公钥指纹派生 (zy-and-<fp前16位>)
function ensureDevice() {
    if (STATE.d && STATE.deviceId) return STATE;
    const st = loadState();
    let d = null;
    const rawHex = S(st.d);
    if (/^[0-9a-fA-F]{64}$/.test(rawHex)) {
        const cand = bytesToBigInt(hexToBytes(rawHex));
        if (cand > 0n && cand < P256_N) d = cand;
    }
    if (d === null) {
        d = randomScalar();
        st.d = hexenc(bigIntToBytes(d, 32));
        saveState();
    }
    STATE.d = d;
    const pt = ecMulAffine(d, P256_GX, P256_GY);
    STATE.pub = SPKI_PREFIX.concat([4], bigIntToBytes(pt[0], 32), bigIntToBytes(pt[1], 32));
    STATE.pubB64 = b64enc(STATE.pub);
    STATE.fp = sha256HexB(STATE.pub);
    STATE.deviceId = "zy-and-" + STATE.fp.slice(0, 16);
    st.device_id = STATE.deviceId;
    STATE.base = S(st.base);
    return STATE;
}

// ==================== HTTP ====================
function baseHeaders() {
    return {
        "User-Agent": CFG.ua,
        "Accept": "application/json",
        "X-App-Key": CFG.appKey,
        "X-App-Version": CFG.appVersion,
        "X-App-Sign": CFG.appSignature,
        "X-Platform": CFG.platform,
        "X-Device-Id": STATE.deviceId,
        "X-Device-Fp": STATE.fp,
        "X-Device-Fp-Ver": "3",
        "X-Device-Env": CFG.deviceEnv,
        "X-Device-Model": CFG.deviceModel,
        "X-Zy-Guard-V": "1",
        "X-Zy-Runtime-Sig": CFG.appSignature,
        "X-Zy-Runtime-Proof": CFG.runtimeProof
    };
}
async function rawRequest(method, path, body, headers, fast, binary, timeout) {
    const url = STATE.base + path;
    const opt = {
        method: method,
        headers: Object.assign(baseHeaders(), headers || {}),
        timeout: timeout || (fast ? CFG.timeoutFast : CFG.timeout)
    };
    if (body !== null && body !== undefined) opt.body = body;
    if (binary) opt.buffer = 2;
    let res = null;
    try { res = await req(url, opt); }
    catch (e) { throw new Error("网络请求失败: " + (e && e.message ? e.message : e)); }
    return res && res.content != null ? String(res.content) : "";
}
function toResponseBytes(text) {
    const t = S(text);
    if (!t) return [];
    if (t.charAt(0) === "{" || t.charAt(0) === "[" || t.indexOf("ZYB1") === 0 || t.indexOf("ZK1.") === 0) return utf8enc(t);
    return b64dec(t);
}

// ==================== 引导 ====================
function validBase(value) {
    const t = S(value).trim();
    if (!t || t.length > 2048) return "";
    if (!/^https?:\/\/[^\s?#]+$/i.test(t)) return "";
    if (t.indexOf("@") >= 0) return "";
    return t.replace(/\/+$/, "");
}
async function discover(fast, force) {
    const st = loadState();
    const checkedAt = num(st.base_at);
    if (!force && STATE.base && nowSec() - checkedAt < CFG.ttlTypes) return;
    const previous = STATE.base;
    const timeout = fast ? CFG.timeoutFast : 15000;
    for (let i = 0; i < CFG.bootstrap.length; i++) {
        try {
            const r = await req(CFG.bootstrap[i], { method: "GET", timeout: timeout });
            const text = S(r && r.content).trim();
            let value = text;
            if (text.charAt(0) === "{") {
                value = "";
                try {
                    const conf = JSON.parse(text);
                    if (conf && typeof conf === "object") {
                        const keys = ["api_base", "apiBase", "base"];
                        for (let k = 0; k < keys.length; k++) {
                            if (S(conf[keys[k]]).trim()) { value = S(conf[keys[k]]).trim(); break; }
                        }
                    }
                } catch (e) { value = ""; }
            }
            const base = validBase(value);
            if (!base) continue;
            STATE.base = base;
            st.base = base; st.base_at = nowSec();
            saveState();
            return;
        } catch (e) { continue; }
    }
    if (!previous) {
        const base = validBase(CFG.defaultBase);
        if (base) {
            STATE.base = base;
            st.base = base; st.base_at = nowSec();
            saveState();
            return;
        }
    }
    if (previous) return;
    throw new ProtoError("引导服务器暂时不可达");
}

// ==================== 会话注册 / 续期 ====================
function purposeKey(root, purpose, version, kid) {
    if (!root || root.length !== 32) throw new ProtoError("会话根密钥异常");
    if (!version) return root;
    if (version === 1) return hmacSha256Bytes(root, utf8enc("zy-kdf-v1|" + purpose));
    if (!kid) throw new ProtoError("会话 kid 缺失");
    return hmacSha256Bytes(root, utf8enc("zy-kdf-v2|" + kid + "|" + purpose));
}
function negotiatedKdf(session) {
    if (num(session.kdf) !== 1) return 0;
    return num(session.krot) >= 2 && S(session.kid) ? 2 : 1;
}
function hkdf48(shared, deviceId, fp) {
    const prk = hmacSha256Bytes(utf8enc("zy-device-v3"), shared);
    const info = utf8enc(deviceId + "|" + fp);
    const first = hmacSha256Bytes(prk, info.concat([1]));
    const second = hmacSha256Bytes(prk, first.concat(info, [2]));
    return first.concat(second.slice(0, 16));
}
function openEnvelope(envelope, material, deviceId, fp) {
    const text = S(envelope);
    if (text.indexOf("ZDV1.") !== 0) throw new ProtoError("设备信封格式错误");
    const raw = b64dec(text.slice(5).replace(/-/g, "+").replace(/_/g, "/"));
    if (raw.length < 48 || (raw.length - 32) % 16 !== 0) throw new ProtoError("设备信封长度错误");
    const iv = raw.slice(0, 16), cipher = raw.slice(16, raw.length - 16), tag = raw.slice(raw.length - 16);
    const associated = utf8enc("zy-device-key-wrap-v1|" + deviceId + "|" + fp);
    const expected = hmacSha256Bytes(material.slice(16), associated.concat(iv, cipher)).slice(0, 16);
    if (!bytesEqual(tag, expected)) throw new ProtoError("设备信封校验失败");
    return { key: material.slice(0, 16), iv: iv, cipher: cipher };
}
function finishEnrollment(resp) {
    if (!resp || typeof resp !== "object" || resp.code !== 0) {
        throw new ProtoError((resp && resp.msg) || "设备注册被拒绝", resp && resp.code);
    }
    const data = resp.data || {};
    if (!data.token || !data.server_pub || !data.env) throw new ProtoError("设备注册响应不完整");
    const shared = ecdhShared(STATE.d, b64dec(data.server_pub));
    const material = hkdf48(shared, STATE.deviceId, STATE.fp);
    const opened = openEnvelope(data.env, material, STATE.deviceId, STATE.fp);
    let meta = null;
    try { meta = JSON.parse(utf8dec(pkcs7Unpad(aesCbcDecRaw(opened.key, opened.iv, opened.cipher)))); }
    catch (e) { throw new ProtoError("会话信封解析失败"); }
    const rootHex = S(meta && meta.key).trim();
    if (!/^[0-9a-fA-F]{64}$/.test(rootHex)) throw new ProtoError("会话根密钥无效");
    const krot = meta.krot !== undefined && meta.krot !== null ? meta.krot : data.key_rot;
    const kid = meta.kid !== undefined && meta.kid !== null ? meta.kid : meta.alias;
    const kexp = meta.kexp !== undefined && meta.kexp !== null ? meta.kexp : data.key_exp;
    return {
        root: rootHex.toLowerCase(),
        token: S(data.token),
        exp: num(data.exp),
        alias: S(meta.alias),
        mode: S(meta.mode) || "aes",
        req: meta.req === true,
        crypto_on: data.crypto_on === true,
        kdf: data.kdf,
        krot: num(krot),
        kid: S(kid),
        kexp: num(kexp)
    };
}
function isSessionExpired(e) {
    const text = S(e && e.message);
    return text.indexOf("会话密钥已过期") >= 0 || text.indexOf("会话已过期") >= 0;
}
function resetSession() {
    const st = loadState();
    st.session = null;
    st.binding = null;
    saveState();
}
async function ensureSession(fast) {
    ensureDevice();
    await discover(fast, false);
    const st = loadState();
    const binding = {
        app_key: CFG.appKey,
        app_version: CFG.appVersion,
        app_signature: CFG.appSignature,
        base: STATE.base
    };
    if (st.binding && st.binding.app_key !== CFG.appKey) {
        st.session = null; st.binding = null; saveState();
    }
    const saved = st.session;
    if (saved && st.binding && JSON.stringify(st.binding) === JSON.stringify(binding) && saved.token
        && Math.min(num(saved.kexp), num(saved.exp)) > nowSec() + 30) {
        return saved;
    }
    const attText = await rawRequest("GET", "/api/v1/security/attest", null, null, fast);
    let att = null;
    try { att = JSON.parse(attText || "{}"); } catch (e) { throw new ProtoError("设备挑战响应异常"); }
    if (!att || att.code !== 0) throw new ProtoError((att && att.msg) || "设备挑战失败", att && att.code);
    const challenge = att.data || {};
    if (challenge.required && challenge.mode !== "soft") throw new ProtoError("服务器要求原 APP 的设备证明");
    const ts = nowSec(), nonce = randHex(8);
    const message = ["zy-device-reg-v1", STATE.deviceId, CFG.platform, CFG.appVersion, STATE.pubB64, String(ts), nonce].join("\n");
    const payload = {
        device_id: STATE.deviceId,
        platform: CFG.platform,
        app_version: CFG.appVersion,
        public_key: STATE.pubB64,
        proof: ecdsaSign(message),
        ts: ts,
        nonce: nonce,
        krot: 2
    };
    if (saved && saved.token) {
        payload.renew_token = saved.token;
        if (saved.root) payload.rot_proof = hexenc(hmacSha256Bytes(hexToBytes(saved.root), utf8enc("zy-rot-v1")));
    }
    const text = await rawRequest("POST", "/api/v1/security/device", JSON.stringify(payload),
        { "Content-Type": "application/json" }, fast);
    let resp = null;
    try { resp = JSON.parse(text || "{}"); } catch (e) { throw new ProtoError("设备注册响应异常"); }
    const session = finishEnrollment(resp);
    st.session = session;
    st.binding = binding;
    saveState();
    return session;
}

// ==================== 加密隧道 ====================
function queryText(query) {
    if (!query) return "";
    const parts = [];
    for (const key in query) {
        if (!Object.prototype.hasOwnProperty.call(query, key)) continue;
        const value = query[key];
        if (value === "" || value === null || value === undefined) continue;
        parts.push(key + "=" + encodeURIComponent(S(value)));
    }
    return parts.join("&");
}
function zyAppHeader(sessionKey, alias, deviceId, method, path, ts, nonce, bodyBytes) {
    const mixed = zyDigest(sessionKey.concat(zyDigest(utf8enc("zy-mx2|" + deviceId))));
    const message = [method, path, String(ts), nonce, sha256HexB(bodyBytes)].join("\n");
    const tail = zyDigestHex(mixed.concat(utf8enc(message)));
    return "v1." + alias + "." + String(ts) + "." + nonce + "." + tail;
}
function signedHeaders(session, version, bodyBytes) {
    const headers = baseHeaders();
    const ts = nowSec(), deviceNonce = randHex(8), appNonce = randHex(8);
    const canonical = ["v3", "POST", "/api/v1/zy", String(ts), deviceNonce, sha256HexB(bodyBytes),
        CFG.appKey, STATE.deviceId, CFG.platform, CFG.appVersion, CFG.deviceEnv, STATE.fp, "",
        sha256HexB(utf8enc(session.token))].join("\n");
    headers["X-Sign-V"] = "3";
    headers["X-Device-Token"] = session.token;
    headers["X-Device-Ts"] = String(ts);
    headers["X-Device-Nonce"] = deviceNonce;
    headers["X-Device-Sig"] = ecdsaSign(canonical);
    if (version) headers["X-Zy-Kdf"] = String(version);
    if (session.crypto_on) {
        const hdrKey = purposeKey(hexToBytes(session.root), "hdr", version, session.kid);
        headers["X-Zy-App"] = zyAppHeader(hdrKey, session.alias, STATE.deviceId, "POST", "/api/v1/zy", ts, appNonce, bodyBytes);
    }
    if (session.crypto_on && session.req) {
        headers["Content-Type"] = "application/octet-stream";
        headers["X-Zy-Enc"] = session.mode;
    }
    return headers;
}
function decryptResponse(session, root, version, text) {
    const key = purposeKey(root, "resp", version, session.kid);
    const bytes = toResponseBytes(text);
    if (bytes.length >= 4 && bytes[0] === 0x5A && bytes[1] === 0x59 && bytes[2] === 0x42 && bytes[3] === 0x31) {
        return binDecrypt(bytes, key, session.alias);
    }
    if (utf8dec(bytes.slice(0, 4)) === "ZK1.") return frameDecrypt(utf8dec(bytes), key, session.alias);
    return bytes;
}
function checkCode(result) {
    if (!result || typeof result !== "object" || result.code !== 0) {
        throw new ProtoError((result && result.msg) || "服务器返回错误", result && result.code);
    }
}
function unwrap(bytes) {
    let result = null;
    try { result = JSON.parse(utf8dec(bytes)); } catch (e) { throw new ProtoError("响应解析失败"); }
    checkCode(result);
    const envelope = result.data;
    if (!envelope || typeof envelope !== "object" || envelope.s === undefined || envelope.b === undefined) {
        throw new ProtoError("接口信封格式错误");
    }
    if (num(envelope.s) !== 200) throw new ProtoError("接口 HTTP " + envelope.s, num(envelope.s));
    let inner = null;
    try { inner = JSON.parse(utf8dec(b64dec(envelope.b))); } catch (e) { throw new ProtoError("接口数据解析失败"); }
    checkCode(inner);
    return inner.data;
}
async function tunnel(path, query, fast, timeout) {
    const session = await ensureSession(fast);
    const root = hexToBytes(session.root);
    const version = negotiatedKdf(session);
    if (session.mode !== "aes" || !session.crypto_on || !session.req) throw new ProtoError("服务器加密模式不受支持");
    const payload = { m: "GET", p: path, q: queryText(query) };
    if (S(OPTIONS.token)) payload.h = { Authorization: "Bearer " + S(OPTIONS.token) };
    const reqKey = purposeKey(root, "req", version, session.kid);
    const body = frameEncrypt(utf8enc(JSON.stringify(payload)), reqKey, session.alias);
    const bodyBytes = utf8enc(body);
    const headers = signedHeaders(session, version, bodyBytes);
    const text = await rawRequest("POST", "/api/v1/zy", body, headers, fast, true, timeout);
    return unwrap(decryptResponse(session, root, version, text));
}
async function apiGet(path, query, fast, timeout) {
    try {
        return await tunnel(path, query, fast, timeout);
    } catch (e) {
        if (e instanceof ProtoError) {
            if (!isSessionExpired(e)) throw e;
            resetSession();
            return await tunnel(path, query, fast, timeout);
        }
        STATE.base = "";
        try { await discover(false, true); } catch (x) {}
        return await tunnel(path, query, fast, timeout);
    }
}

// ==================== 数据整形 ====================
const ERR_MSGS = {
    1003: "当前账号无播放权限",
    2002: "当前线路解析失败，请切换其他线路",
    401: "登录状态已失效",
    403: "服务器拒绝请求",
    429: "请求过于频繁，请稍后重试"
};
function errMsg(e) {
    if (e instanceof ProtoError) {
        const code = typeof e.code === "number" && e.code > 0 && e.code < 1000000 ? e.code : 0;
        let message = ERR_MSGS[code] || S(e.message) || "服务器请求失败";
        if (code) message += "（" + code + "）";
        return message;
    }
    console.error("幕启星河请求失败:", e && e.message ? e.message : e);
    return "请求失败，请稍后重试";
}
function addPrefix(text) {
    const t = S(text);
    if (!t) return t;
    if (t.indexOf(DESC_PREFIX) === 0) return t;
    return DESC_PREFIX + t;
}
function htmlUnescape(text) {
    return S(text)
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}
function absUrl(url, base) {
    let u = S(url).trim();
    if (!u) return "";
    if (u.indexOf("//") === 0) return "https:" + u;
    if (/^https?:\/\//i.test(u)) return u;
    if (!base) return u;
    if (u.charAt(0) === "/") return base.replace(/\/+$/, "") + u;
    return base.replace(/\/+$/, "") + "/" + u;
}
function label(v) { return S(v).replace(/\$/g, "＄").replace(/#/g, "＃"); }
function vodItem(v, base) {
    if (!v || typeof v !== "object" || !v.id) return null;
    let remarks = S(v.remarks);
    const badge = S(v.badge).trim();
    if (badge && remarks.indexOf(badge) < 0) remarks = remarks ? badge + "·" + remarks : badge;
    return {
        vod_id: S(v.id),
        vod_name: S(v.name),
        vod_pic: absUrl(v.pic, base || STATE.base),
        vod_remarks: remarks,
        vod_year: S(v.year),
        vod_area: S(v.area),
        vod_score: S(v.score || v.douban_score),
        type_name: S(v["class"])
    };
}
function vodItems(rows, base) {
    const out = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
        const item = vodItem(rows[i], base);
        if (item) out.push(item);
    }
    return out;
}
function flattenCategories(values) {
    const result = [], seen = {};
    function visit(rows) {
        if (!Array.isArray(rows)) return;
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (!row || typeof row !== "object") continue;
            const key = S(row.id);
            if (key && !seen[key]) {
                seen[key] = 1;
                result.push({ type_id: key, type_name: S(row.name) });
            }
            visit(row.children);
        }
    }
    visit(values);
    return result;
}
function numericClasses(classes) {
    const out = [];
    for (let i = 0; i < (classes || []).length; i++) {
        if (/^\d+$/.test(S(classes[i].type_id))) out.push(classes[i]);
    }
    return out;
}
function withLive(classes) {
    const rows = (classes || []).slice();
    const have = {};
    for (let i = 0; i < rows.length; i++) have[S(rows[i].type_id)] = 1;
    for (let i = 0; i < LIVE_BUCKETS.length; i++) {
        const b = LIVE_BUCKETS[i];
        if (!have[b[0]]) rows.push({ type_id: b[0], type_name: b[1] });
    }
    return rows;
}
function homeList(data) {
    const out = [], seen = {};
    const sections = data && Array.isArray(data.sections) ? data.sections : [];
    for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        if (!sec || typeof sec !== "object") continue;
        const items = vodItems(sec.items);
        for (let k = 0; k < items.length; k++) {
            if (seen[items[k].vod_id]) continue;
            seen[items[k].vod_id] = 1;
            out.push(items[k]);
        }
    }
    return out;
}
function fullYears(values) {
    const years = [];
    for (let i = 0; i < (values || []).length; i++) {
        const t = S(values[i]);
        if (/^\d{4}$/.test(t)) years.push(parseInt(t, 10));
    }
    let top = years.length ? Math.max.apply(null, years) : new Date().getFullYear();
    const out = [];
    for (let y = top; y >= 2000; y--) out.push(String(y));
    return out;
}
function shapeFilters(data, typeName) {
    const result = [];
    const src = data && typeof data === "object" ? data : {};
    if (S(typeName).indexOf("短剧") >= 0) {
        const years = fullYears(src.year);
        const options = [{ n: "全部", v: "" }];
        for (let i = 0; i < years.length; i++) options.push({ n: years[i], v: years[i] });
        result.push({ key: "year", name: "年份", value: options });
    } else {
        const spec = [["class", "类型"], ["area", "地区"], ["year", "年份"], ["lang", "语言"]];
        for (let i = 0; i < spec.length; i++) {
            const key = spec[i][0], title = spec[i][1];
            const values = src[key];
            if (!Array.isArray(values) || !values.length) continue;
            if (key !== "year" && values.length < 2) continue;
            const options = [{ n: "全部", v: "" }];
            for (let k = 0; k < values.length; k++) {
                const item = values[k];
                if ((typeof item === "string" || typeof item === "number") && S(item)) options.push({ n: S(item), v: S(item) });
            }
            result.push({ key: key, name: title, value: options });
        }
    }
    result.push({
        key: "order", name: "排序", value: [
            { n: "最新", v: "" },
            { n: "最热", v: "hits" },
            { n: "评分", v: "score" }]
    });
    return result;
}
function pageResult(data, page) {
    const rows = data && Array.isArray(data.list) ? vodItems(data.list) : [];
    const total = data && typeof data === "object" ? Math.max(0, num(data.total)) : 0;
    const size = data && typeof data === "object" ? Math.max(1, num(data.size, CFG.pageSize)) : CFG.pageSize;
    return {
        list: rows,
        page: page,
        pagecount: Math.max(1, Math.ceil(total / size)),
        limit: size,
        total: total
    };
}
function packEpisode(vid, group, episode) {
    const raw = utf8enc(JSON.stringify([num(vid), num(group), num(episode)]));
    return "mqxh:" + b64urlEnc(raw);
}
function unpackEpisode(value) {
    const text = S(value);
    if (text.indexOf("mqxh:") !== 0 || text.length > 256) throw new ProtoError("选集引用无效");
    let decoded = null;
    try { decoded = JSON.parse(utf8dec(b64urlDec(text.slice(5)))); } catch (e) { decoded = null; }
    if (!Array.isArray(decoded) || decoded.length !== 3) throw new ProtoError("选集引用无效");
    for (let i = 0; i < 3; i++) if (typeof decoded[i] !== "number" || !isFinite(decoded[i])) throw new ProtoError("选集引用无效");
    if (decoded[0] <= 0 || decoded[1] < 0 || decoded[2] < 0) throw new ProtoError("选集序号无效");
    return decoded;
}
function lineStyle(raw) {
    const text = S(raw);
    if (!text) return text;
    let base = text, numText = "";
    const last = text.charAt(text.length - 1);
    if (CIRCLED[last]) { base = text.slice(0, text.length - 1); numText = CIRCLED[last]; }
    if (!numText) return "🔥" + text + "🔥";
    if (numText === "1") return "🔥" + base + "🔥";
    return "🔥" + base + (LINE_CN[numText] || numText) + "🔥";
}
function mediaHeaders(value) {
    let source = value;
    if (typeof value === "string") {
        source = {};
        const lines = value.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const idx = lines[i].indexOf(":");
            if (idx > 0) source[lines[i].slice(0, idx).trim()] = lines[i].slice(idx + 1).trim();
        }
    }
    const result = {};
    if (!source || typeof source !== "object") return result;
    for (const key in source) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        const name = String(key), item = source[key];
        if (typeof item !== "string" && typeof item !== "number") continue;
        if (/[\r\n]/.test(name + item) || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) continue;
        for (const old in result) {
            if (old.toLowerCase() === name.toLowerCase()) delete result[old];
        }
        result[name] = String(item);
    }
    return result;
}

// ==================== 首页缓存 / 筛选 ====================
let REFRESHING = false;
function kickRefresh() {
    if (REFRESHING) return;
    REFRESHING = true;
    (async () => {
        try {
            const cache = loadCache();
            const types = await apiGet("/api/v1/types", null, false);
            cache.classes = flattenCategories(types);
            cache.t_at = nowSec();
            const home = await apiGet("/api/v1/home", null, false);
            cache.list = homeList(home);
            cache.h_at = nowSec();
            saveCache();
            await ensureFilters(cache.classes, {});
        } catch (e) {
            console.error("幕启星河后台刷新失败:", e && e.message ? e.message : e);
        } finally {
            REFRESHING = false;
        }
    })();
}
async function mapLimit(items, limit, worker) {
    const out = new Array(items.length);
    let cursor = 0;
    const runners = [];
    for (let i = 0; i < Math.min(limit, items.length); i++) {
        runners.push((async () => {
            while (cursor < items.length) {
                const idx = cursor++;
                try { out[idx] = await worker(items[idx], idx); }
                catch (e) { out[idx] = null; }
            }
        })());
    }
    for (let i = 0; i < runners.length; i++) await runners[i];
    return out;
}
async function ensureFilters(classes, existing) {
    const cache = loadCache();
    const stored = cache.filters && typeof cache.filters === "object" ? cache.filters : {};
    const out = existing || {};
    const need = [], rows = numericClasses(classes);
    for (let i = 0; i < rows.length; i++) {
        const entry = stored[rows[i].type_id];
        if (!entry || nowSec() - num(entry.at) > CFG.ttlTypes) need.push(rows[i]);
        else out[rows[i].type_id] = entry.data;
    }
    if (!need.length) return out;
    const results = await mapLimit(need.slice(0, 30), 4, async (row) => {
        const data = await apiGet("/api/v1/vod/filters", { type_id: row.type_id }, true);
        return { tid: row.type_id, data: shapeFilters(data, row.type_name) };
    });
    let got = false;
    for (let i = 0; i < results.length; i++) {
        const r = results[i];
        if (!r) continue;
        stored[r.tid] = { at: nowSec(), data: r.data };
        out[r.tid] = r.data;
        got = true;
    }
    if (got) { cache.filters = stored; saveCache(); }
    return out;
}

// ==================== 线路测速排序 ====================
async function orderGroups(vid, groups) {
    if (groups.length < 2) return groups;
    const speeds = loadSpeeds();
    let dirty = false;
    const probeOne = async (g) => {
        const known = speeds[g.rawName];
        if (known && nowSec() - num(known.at) < (num(known.failed) ? CFG.failTtl : CFG.speedTtl)) {
            if (num(known.failed)) return { g: g, ms: 1e9, ok: false };
            if (num(known.ms) > 0) return { g: g, ms: num(known.ms), ok: true };
        }
        const t0 = Date.now();
        let ok = false;
        try {
            // 测速不复用 apiGet 的重试逻辑: 超时就算慢线, 不重复等
            const data = await tunnel("/api/v1/vod/play/" + vid + "/" + (g.idx + 1) + "/1", null, true, CFG.probeTimeout);
            const ep = data && data.episode;
            ok = !!(ep && typeof ep === "object" && !ep.encrypted && !ep.drm && /^https?:\/\//i.test(S(ep.url).trim()));
        } catch (e) { ok = false; }
        const ms = Date.now() - t0;
        // 解析不出来的线路也记一笔(短TTL), 免得每次进详情都等它超时
        speeds[g.rawName] = ok ? { ms: ms, at: nowSec() } : { failed: 1, at: nowSec() };
        dirty = true;
        return { g: g, ms: ok ? ms : 1e9, ok: ok };
    };
    // 并发 6: 并行过多服务端会排队, 反而更慢
    const probed = (await mapLimit(groups, 6, probeOne)).filter((x) => x);
    if (dirty) saveSpeeds(speeds);
    probed.sort((a, b) => {
        if (a.ok !== b.ok) return a.ok ? -1 : 1;
        if (a.ms !== b.ms) return a.ms - b.ms;
        return a.g.idx - b.g.idx;
    });
    return probed.map((x) => x.g);
}

// ==================== 直播 ====================
const LIVE_CACHE = { at: 0, rows: null };
function liveBucket(name) {
    const text = S(name), upper = text.toUpperCase();
    if (upper.indexOf("CCTV") === 0 || upper.indexOf("CGTN") === 0 || text.indexOf("央视") >= 0) return "cctv";
    if (text.indexOf("卫视") >= 0) return "sat";
    return "local";
}
async function liveChannels() {
    if (LIVE_CACHE.rows && nowSec() < LIVE_CACHE.at) return LIVE_CACHE.rows;
    const data = await apiGet("/api/v1/live/channels", null, false);
    const rows = [];
    const groups = Array.isArray(data) ? data : [];
    for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        if (!group || typeof group !== "object") continue;
        const gname = S(group.name);
        const chans = Array.isArray(group.channels) ? group.channels : [];
        for (let k = 0; k < chans.length; k++) {
            const chan = chans[k];
            if (!chan || typeof chan !== "object" || !S(chan.id)) continue;
            rows.push({ group: gname, id: S(chan.id), name: S(chan.name), url: S(chan.url), logo: S(chan.logo) });
        }
    }
    LIVE_CACHE.rows = rows;
    LIVE_CACHE.at = nowSec() + 300;
    return rows;
}
function liveBucketOfTid(tid) {
    for (let i = 0; i < LIVE_BUCKETS.length; i++) if (LIVE_BUCKETS[i][0] === tid) return LIVE_BUCKETS[i][2];
    return "";
}
function isLiveId(value) {
    const text = S(value);
    return text.indexOf(LIVE_TAG) === 0 && /^\d+$/.test(text.slice(LIVE_TAG.length));
}
function liveCid(value) { return S(value).slice(LIVE_TAG.length); }

// ==================== 首页 ====================
async function home(filter) {
    const result = { class: [], filters: {}, list: [] };
    try {
        const cache = loadCache();
        if (Array.isArray(cache.classes) && cache.classes.length) {
            result.class = withLive(cache.classes);
            result.list = Array.isArray(cache.list) ? cache.list : [];
            result.filters = await ensureFilters(cache.classes, {});
            if (nowSec() - num(cache.t_at) > CFG.ttlTypes || nowSec() - num(cache.h_at) > CFG.ttlHome) kickRefresh();
            return JSON.stringify(result);
        }
        const types = await apiGet("/api/v1/types", null, true);
        cache.classes = flattenCategories(types);
        cache.t_at = nowSec();
        const homeData = await apiGet("/api/v1/home", null, true);
        cache.list = homeList(homeData);
        cache.h_at = nowSec();
        saveCache();
        result.class = withLive(cache.classes);
        result.list = cache.list;
        result.filters = await ensureFilters(cache.classes, {});
    } catch (e) {
        result.msg = errMsg(e);
    }
    return JSON.stringify(result);
}
async function homeVod() {
    try {
        const cache = loadCache();
        if (Array.isArray(cache.list) && cache.list.length) {
            if (nowSec() - num(cache.h_at) > CFG.ttlHome) kickRefresh();
            return JSON.stringify({ list: cache.list });
        }
        const homeData = await apiGet("/api/v1/home", null, true);
        cache.list = homeList(homeData);
        cache.h_at = nowSec();
        saveCache();
        return JSON.stringify({ list: cache.list });
    } catch (e) {
        return JSON.stringify({ list: [], msg: errMsg(e) });
    }
}

// ==================== 分类 ====================
function normExtend(extend) {
    if (extend && typeof extend === "object") return extend;
    if (typeof extend === "string" && extend.trim()) {
        try { const v = JSON.parse(extend); return v && typeof v === "object" ? v : {}; }
        catch (e) { return {}; }
    }
    return {};
}
async function category(tid, pg, filter, extend) {
    const page = Math.max(1, num(pg, 1));
    const tidText = S(tid);
    if (!tidText) {
        const cache = loadCache();
        const rows = Array.isArray(cache.list) ? cache.list : [];
        return JSON.stringify({ list: rows, page: page, pagecount: 1, limit: rows.length || CFG.pageSize, total: rows.length });
    }
    const bucket = liveBucketOfTid(tidText);
    if (bucket) return liveCategory(bucket, page);
    const query = { type_id: tidText, page: String(page), size: String(CFG.pageSize) };
    const ext = normExtend(extend);
    const keys = ["class", "area", "year", "lang", "order"];
    for (let i = 0; i < keys.length; i++) {
        const value = ext[keys[i]];
        if ((typeof value === "string" || typeof value === "number") && S(value)) query[keys[i]] = S(value);
    }
    try {
        const data = await apiGet("/api/v1/vod/list", query);
        return JSON.stringify(pageResult(data, page));
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: page, limit: CFG.pageSize, total: 0, msg: errMsg(e) });
    }
}
async function liveCategory(bucket, page) {
    const size = CFG.pageSize;
    let rows = [];
    try {
        const all = await liveChannels();
        rows = all.filter((chan) => liveBucket(chan.name) === bucket);
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: 1, limit: size, total: 0, msg: errMsg(e) });
    }
    const start = (page - 1) * size;
    const items = [];
    for (let i = start; i < Math.min(rows.length, start + size); i++) {
        const chan = rows[i];
        items.push({
            vod_id: LIVE_TAG + chan.id,
            vod_name: chan.name || chan.id,
            vod_pic: chan.logo,
            vod_remarks: chan.group
        });
    }
    return JSON.stringify({
        list: items, page: page,
        pagecount: Math.max(1, Math.ceil(rows.length / size)),
        limit: size, total: rows.length
    });
}

// ==================== 搜索 ====================
async function search(key, quick, pg) {
    const page = Math.max(1, num(pg, 1));
    try {
        const data = await apiGet("/api/v1/search", { kw: S(key), page: String(page) });
        return JSON.stringify(pageResult(data, page));
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: page, limit: CFG.pageSize, total: 0, msg: errMsg(e) });
    }
}

// ==================== 详情 ====================
function detailVod(data) {
    if (!data || typeof data !== "object") return null;
    const raw = data.item;
    const vod = vodItem(raw);
    if (!vod) return null;
    const content = S(raw.content_html || raw.blurb);
    vod.vod_actor = S(raw.actor);
    vod.vod_director = S(raw.director);
    vod.vod_content = addPrefix(htmlUnescape(content.replace(/<[^>]*>/g, "")));
    return vod;
}
function liveDetail(liveId) {
    const cid = liveCid(liveId);
    let name = cid, logo = "", group = "";
    const rows = LIVE_CACHE.rows || [];
    for (let i = 0; i < rows.length; i++) {
        if (rows[i].id === cid) { name = rows[i].name || cid; logo = rows[i].logo; group = rows[i].group; break; }
    }
    return {
        vod_id: LIVE_TAG + cid,
        vod_name: name,
        vod_pic: logo,
        vod_remarks: group || "直播",
        type_name: "直播",
        vod_play_from: "直播",
        vod_play_url: "直播$" + LIVE_TAG + cid,
        vod_content: addPrefix("实时直播频道")
    };
}
function normIds(ids) {
    if (ids === null || ids === undefined) return [];
    if (Array.isArray(ids)) return ids.slice();
    if (typeof ids === "string") {
        const text = ids.trim();
        if (text.charAt(0) === "[") {
            try { const v = JSON.parse(text); if (Array.isArray(v)) return v; } catch (e) {}
        }
        return text ? [text] : [];
    }
    return [ids];
}
async function detail(ids) {
    const result = [];
    let message = "";
    const list = normIds(ids).slice(0, 5);
    for (let i = 0; i < list.length; i++) {
        const value = S(list[i]);
        if (isLiveId(value)) {
            try { await liveChannels(); } catch (e) {}
            const row = liveDetail(value);
            if (row) result.push(row);
            continue;
        }
        const vid = num(value);
        if (vid <= 0) continue;
        try {
            const data = await apiGet("/api/v1/vod/detail/" + vid, null, false);
            const vod = detailVod(data);
            if (!vod) continue;
            const groups = [];
            const playGroups = data && Array.isArray(data.play_groups) ? data.play_groups : [];
            for (let g = 0; g < playGroups.length; g++) {
                const group = playGroups[g];
                if (!group || typeof group !== "object") continue;
                const eps = Array.isArray(group.episodes) ? group.episodes.slice() : [];
                if (!eps.length) continue;
                groups.push({ idx: g, rawName: S(group.name || group.from || ("线路" + (g + 1))), eps: eps });
            }
            const ordered = await orderGroups(vid, groups);
            const lines = [], playlists = [], seen = {};
            for (let g = 0; g < ordered.length; g++) {
                const group = ordered[g];
                let title = label(lineStyle(group.rawName));
                seen[title] = (seen[title] || 0) + 1;
                if (seen[title] > 1) title += " (" + seen[title] + ")";
                const items = [];
                for (let e = 0; e < group.eps.length; e++) {
                    const ep = group.eps[e];
                    const name = ep && typeof ep === "object" ? S(ep.name || String(e + 1)) : String(e + 1);
                    items.push(label(name) + "$" + packEpisode(vid, group.idx, e));
                }
                if (items.length) { lines.push(title); playlists.push(items.join("#")); }
            }
            vod.vod_play_from = lines.join("$$$");
            vod.vod_play_url = playlists.join("$$$");
            result.push(vod);
        } catch (e) {
            message = errMsg(e);
        }
    }
    const out = { list: result };
    if (!result.length && message) out.msg = message;
    return JSON.stringify(out);
}

// ==================== 播放 ====================
async function livePlay(liveId) {
    try {
        const cid = liveCid(liveId);
        const rows = await liveChannels();
        let chan = null;
        for (let i = 0; i < rows.length; i++) if (rows[i].id === cid) { chan = rows[i]; break; }
        if (!chan) throw new ProtoError("直播频道不存在");
        let url = S(chan.url);
        if (!/^https?:\/\//i.test(url)) {
            const data = await apiGet("/api/v1/live/resolve", { id: cid, url: S(chan.url) });
            url = data && typeof data === "object" ? S(data.url) : "";
        }
        url = url.trim();
        if (!/^https?:\/\//i.test(url)) throw new ProtoError("直播地址解析失败");
        return { parse: 0, playUrl: "", url: url, header: { "User-Agent": "okhttp/3.12" } };
    } catch (e) {
        return { parse: 0, playUrl: "", url: "", header: {}, msg: errMsg(e) };
    }
}
async function play(flag, id, vipFlags) {
    const text = S(id);
    if (isLiveId(text)) return JSON.stringify(await livePlay(text));
    try {
        const ref = unpackEpisode(text);
        const data = await apiGet("/api/v1/vod/play/" + ref[0] + "/" + (ref[1] + 1) + "/" + (ref[2] + 1), null, false);
        const value = data && typeof data === "object" ? data.episode : null;
        if (!value || typeof value !== "object") throw new ProtoError("服务器未返回播放信息");
        if (value.encrypted || value.drm) throw new ProtoError("此线路需要原 APP 的专用解码器");
        const url = S(value.url).trim();
        if (!/^https?:\/\//i.test(url)) throw new ProtoError("播放地址为空或无效");
        const headers = mediaHeaders(data.headers);
        const extra = mediaHeaders(value.headers);
        for (const key in extra) {
            for (const old in headers) if (old.toLowerCase() === key.toLowerCase()) delete headers[old];
            headers[key] = extra[key];
        }
        return JSON.stringify({ parse: 0, playUrl: "", url: url, header: headers });
    } catch (e) {
        return JSON.stringify({ parse: 0, playUrl: "", url: "", header: {}, msg: errMsg(e) });
    }
}

// ==================== 入口 ====================
async function init(ext) {
    OPTIONS = normExtend(ext);
    try { ensureDevice(); } catch (e) {}
    console.log("幕启星河: 初始化完成 (v" + CFG.appVersion + ")");
}
async function destroy() {
    LIVE_CACHE.rows = null;
    LIVE_CACHE.at = 0;
}
const __api = {
    init: init,
    home: home,
    homeVod: homeVod,
    category: category,
    detail: detail,
    search: search,
    play: play,
    destroy: destroy
};
export function __jsEvalReturn() { return __api; }
export default __api;
