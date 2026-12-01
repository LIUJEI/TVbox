// 苹果影视 (aptv.tv) - Quick琉芸JS 独立版
// 协议: POST /web/v1/tv/call, 请求/响应均为 AES-256-CBC + PKCS7 + base64 文本
// 签名: X-Post-Signature = base64(HMAC-SHA256(密文, HMAC_KEY))
// 游客: 播放前 POST /web/user/register/temp 注册临时账号, 换取 JWT accessToken
// 图片: 封面为 TVIMAGE1 v3 信封(AES-256-GCM + wrapped-key XOR 派生命钥), 经 proxy 解密后返回给壳
// 播放: playback.session 换取带签名的 m3u8 manifest_url
//
//   1. body = JSON(compact) -> utf8 -> pkcs7 -> AES-256-CBC(AES_KEY, AES_IV) -> base64
//   2. X-Post-Signature = base64(HMAC-SHA256(HMAC_KEY, body))
//   3. 响应体为 base64 密文 -> AES-CBC 解密 -> pkcs7 去填 -> JSON
//   4. 图片: TVIMAGE1 + meta(JSON) + ciphertext||tag, key = wrapped_key XOR sha256(INFO||nonce||digest||..), AES-256-GCM 解密

// ==================== 固化配置 (苹果AI) ====================
const CFG = {
    apiBase: "https://api-preview.toulaopao.cc/api",
    aesKeyHex: "11059a4c989dd9d4837778b013d164baa0ad4d7b0076e722369f6f085814293f",
    aesIvHex: "dd3ea319024c649d2ebcd1bda551a307",
    hmacKeyHex: "51c5b55800a7efd1",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    referer: "https://aptv.tv/",
    proxyPrefix: "http://127.0.0.1:9978/proxy?url=",
    tabTtl: 300
};
const API_CALL = CFG.apiBase + "/web/v1/tv/call";
const API_REGISTER = CFG.apiBase + "/web/user/register/temp";
const TVIMAGE_MAGIC = [0x54, 0x56, 0x49, 0x4d, 0x41, 0x47, 0x45, 0x31]; // "TVIMAGE1"
const TVIMAGE_INFO = "tv.image-envelope/v3/wrapped-key\0";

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
    s = String(s).split("-").join("+").split("_").join("/");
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
function hexdec(s) {
    s = String(s).replace(/[^0-9a-fA-F]/g, "");
    const out = [];
    for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substring(i, i + 2), 16));
    return out;
}
function randBytes(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); return a; }
function genUuid() {
    const h = "0123456789abcdef";
    let s = "";
    for (let i = 0; i < 36; i++) {
        if (i === 8 || i === 13 || i === 18 || i === 23) s += "-";
        else if (i === 14) s += "4";
        else if (i === 19) s += h[8 + Math.floor(Math.random() * 4)];
        else s += h[Math.floor(Math.random() * 16)];
    }
    return s;
}
function pyQuote(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

// ==================== BigInt 字节转换 (供 GCM 使用) ====================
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

// ==================== AES (纯JS, CBC + 单块加密, 支持256) ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
function xtime(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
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
        const m9 = (x) => xtime(xtime(xtime(x))) ^ x;
        const m11 = (x) => xtime(xtime(xtime(x))) ^ xtime(x) ^ x;
        const m13 = (x) => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ x;
        const m14 = (x) => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ xtime(x);
        s[4 * c] = m14(a[0]) ^ m11(a[1]) ^ m13(a[2]) ^ m9(a[3]);
        s[1 + 4 * c] = m9(a[0]) ^ m14(a[1]) ^ m11(a[2]) ^ m13(a[3]);
        s[2 + 4 * c] = m13(a[0]) ^ m9(a[1]) ^ m14(a[2]) ^ m11(a[3]);
        s[3 + 4 * c] = m11(a[0]) ^ m13(a[1]) ^ m9(a[2]) ^ m14(a[3]);
    }
}
function pkcs7pad(bytes) { const n = 16 - (bytes.length % 16), out = bytes.slice(); for (let i = 0; i < n; i++) out.push(n); return out; }
function pkcs7unpad(bytes) {
    if (!bytes.length) return bytes;
    const n = bytes[bytes.length - 1];
    if (n < 1 || n > 16 || n > bytes.length) return bytes;
    return bytes.slice(0, bytes.length - n);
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
    const ek = aesKeyExp(key), data = pkcs7pad(bytes), out = [];
    let prev = iv.slice();
    for (let i = 0; i < data.length; i += 16) {
        const block = data.slice(i, i + 16);
        for (let j = 0; j < 16; j++) block[j] ^= prev[j];
        prev = aesEncBlock(ek, block);
        for (const x of prev) out.push(x);
    }
    return out;
}
function aesCbcDec(key, iv, bytes) {
    const ek = aesKeyExp(key), out = [];
    let prev = iv.slice();
    for (let i = 0; i + 16 <= bytes.length; i += 16) {
        const block = bytes.slice(i, i + 16);
        const dec = aesDecBlock(ek, block);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = block;
    }
    return pkcs7unpad(out);
}

// ==================== SHA-256 ====================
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

// ==================== HMAC-SHA256 -> base64 ====================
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
function hmacB64(key, msg) { return b64enc(hmacSha256Bytes(key, msg)); }

// ==================== AES-256-GCM 解密 (支持任意长度 nonce / AAD, BigInt GHASH) ====================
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
function pad16(b) {
    const r = b.length % 16;
    if (!r) return b.slice();
    const out = b.slice();
    for (let i = 0; i < 16 - r; i++) out.push(0);
    return out;
}
function gcmJ0(h, nonce) {
    if (nonce.length === 12) return nonce.concat([0, 0, 0, 1]);
    const block = pad16(nonce).concat(new Array(8).fill(0)).concat(bigIntToBytes(BigInt(nonce.length) * 8n, 8));
    return bigIntToBytes(ghash(h, block), 16);
}
function inc32(block) {
    const out = block.slice();
    let carry = 1;
    for (let i = 15; i >= 12 && carry; i--) {
        const v = out[i] + carry;
        out[i] = v & 0xFF;
        carry = v >> 8;
    }
    return out;
}
function aesGcmDecrypt(sched, nonce, aad, blob) {
    // blob = ciphertext || tag(16)
    if (blob.length < 16) return null;
    const zeroBlock = new Array(16).fill(0);
    const h = bytesToBigInt(aesEncBlock(sched, zeroBlock));
    const c = blob.slice(0, blob.length - 16);
    const tag = blob.slice(blob.length - 16);
    const j0 = gcmJ0(h, nonce);
    const data = pad16(aad)
        .concat(pad16(c))
        .concat(bigIntToBytes(BigInt(aad.length) * 8n, 8))
        .concat(bigIntToBytes(BigInt(c.length) * 8n, 8));
    const s = ghash(h, data);
    const calc = bytesToBigInt(aesEncBlock(sched, j0)) ^ s;
    if (calc !== bytesToBigInt(tag)) return null;
    let ctr = j0;
    const out = [];
    for (let i = 0; i < c.length; i += 16) {
        ctr = inc32(ctr);
        const ks = aesEncBlock(sched, ctr);
        for (let j = 0; j < 16 && i + j < c.length; j++) out.push(c[i + j] ^ ks[j]);
    }
    return out;
}

// ==================== 全局状态 ====================
let API_BASE = CFG.apiBase;
let API_CALL_URL = API_CALL;
let API_REGISTER_URL = API_REGISTER;
let GUEST_TOKEN = "";
let TOKEN_EXPIRE = 0;
const AES_KEY = hexdec(CFG.aesKeyHex);
const AES_IV = hexdec(CFG.aesIvHex);
const HMAC_KEY = hexdec(CFG.hmacKeyHex);
const CAT_CURSORS = {};   // tid -> [null, cursor1, ...]
const MAIN_COLL = {};     // tid -> collection_id
const TAB_CACHE = {};     // tid -> [ts, modules]

// ==================== 加解密与签名 ====================
function encryptObj(obj) {
    const text = utf8enc(JSON.stringify(obj));
    const ct = aesCbcEnc(AES_KEY, AES_IV, text);
    return b64enc(ct);
}
function decryptB64(b64text) {
    try {
        const ct = b64dec(b64text);
        const pt = aesCbcDec(AES_KEY, AES_IV, ct);
        return JSON.parse(utf8dec(pt) || "{}");
    } catch (e) { return null; }
}
function signB64(b64text) {
    return hmacB64(HMAC_KEY, utf8enc(b64text));
}
function jwtExp(token) {
    try {
        const part = String(token).split(".")[1] || "";
        const obj = JSON.parse(utf8dec(b64urlDec(part)) || "{}");
        const exp = parseInt(obj.exp, 10) || 0;
        return exp;
    } catch (e) { return 0; }
}
function tokenExpired() {
    const now = Math.floor(Date.now() / 1000);
    return !GUEST_TOKEN || TOKEN_EXPIRE - now < 300;
}

// ==================== HTTP ====================
async function httpPost(url, body, headers, timeout) {
    try {
        const r = await req(url, { method: "POST", headers: headers, body: body, timeout: timeout || 20000 });
        return { code: (r && r.code) || 200, content: (r && r.content) || "" };
    } catch (e) { return { code: 0, content: "" }; }
}
async function httpGetBytes(url, timeout) {
    try {
        const r = await req(url, { headers: { "User-Agent": CFG.ua, "Referer": CFG.referer }, buffer: 2, timeout: timeout || 15000 });
        if (!r || (r.code && r.code !== 200)) return null;
        return b64dec((r && r.content) || "");
    } catch (e) { return null; }
}

// ==================== 协议请求 ====================
async function apiPost(operation, params, query, payload, token, path, idempotencyKey) {
    const body = {
        device_id: genUuid(),
        brand: "BROWSER",
        model: "UNKNOWN",
        appVer: "-1",
        osVer: "1",
        timestamp: Math.floor(Date.now() / 1000),
        operation: operation || "",
        params: params || {},
        query: query || {}
    };
    if (payload !== undefined && payload !== null) body.payload = payload;
    if (idempotencyKey) body.idempotency_key = idempotencyKey;
    const b64 = encryptObj(body);
    const headers = {
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Post-Signature": signB64(b64),
        "X-Device-Id": body.device_id,
        "User-Agent": CFG.ua
    };
    if (token) headers["Authorization"] = "Bearer " + token;
    const url = path || API_CALL_URL;
    const r = await httpPost(url, b64, headers, 20000);
    if (r.code !== 200 || !r.content) return null;
    const obj = decryptB64(r.content);
    return obj && typeof obj === "object" ? obj : null;
}

// ==================== 游客登录 ====================
let REGISTER_INFLIGHT = null;
async function registerGuest() {
    if (REGISTER_INFLIGHT) return REGISTER_INFLIGHT;
    REGISTER_INFLIGHT = (async () => {
        try {
            const rsp = await apiPost("", null, null, null, null, API_REGISTER_URL);
            const tokens = (((rsp || {}).data || {}).tokens) || {};
            const token = tokens.accessToken || "";
            if (!token) { GUEST_TOKEN = ""; TOKEN_EXPIRE = 0; return; }
            GUEST_TOKEN = token;
            const exp = jwtExp(token);
            TOKEN_EXPIRE = exp || (Math.floor(Date.now() / 1000) + 12 * 3600);
        } finally { REGISTER_INFLIGHT = null; }
    })();
    return REGISTER_INFLIGHT;
}
async function ensureToken() {
    if (tokenExpired()) await registerGuest();
    return GUEST_TOKEN;
}

// ==================== 业务接口 ====================
async function pagesList() {
    const rsp = await apiPost("pages.list");
    return (((rsp || {}).data) || {}).pages || [];
}
async function pagesTab(tid) {
    const now = Date.now();
    const cached = TAB_CACHE[tid];
    if (cached && now - cached[0] < CFG.tabTtl * 1000) return cached[1];
    const rsp = await apiPost("pages.tab", { id: tid }, { platform: "web", app_version: "1.0.0" });
    let modules = (((rsp || {}).data) || {}).modules || [];
    try {
        modules = modules.slice().sort((a, b) => (parseInt(a.sort_order, 10) || 0) - (parseInt(b.sort_order, 10) || 0));
    } catch (e) {}
    TAB_CACHE[tid] = [now, modules];
    for (const m of modules) {
        if (m && m.kind === "content_grid" && m.collection_id) { MAIN_COLL[tid] = m.collection_id; break; }
    }
    return modules;
}
async function collectionItems(collId, limit, cursor) {
    const query = { limit: String(parseInt(limit, 10) || 50) };
    if (cursor) query.cursor = cursor;
    const rsp = await apiPost("catalog.collection_items", { id: collId }, query);
    if (!rsp || rsp.code !== 200) return {};
    return (rsp.data) || {};
}
async function workDetail(workId) {
    const rsp = await apiPost("catalog.work", { id: workId });
    if (!rsp || rsp.code !== 200) return {};
    return (rsp.data) || {};
}
async function episodes(workId) {
    const eps = [];
    let cursor = null;
    for (let round = 0; round < 100; round++) {
        const query = { limit: "100" };
        if (cursor) query.cursor = cursor;
        const rsp = await apiPost("catalog.episodes", { id: workId }, query);
        const data = rsp && typeof rsp === "object" ? rsp.data : null;
        if (!data) break;
        const items = data.items || [];
        for (const it of items) eps.push(it);
        if (!data.has_more) break;
        const nc = data.next_cursor || "";
        if (!nc || nc === cursor) break;
        cursor = nc;
    }
    return eps;
}
async function searchWorks(key, limit) {
    let n = parseInt(limit, 10);
    if (isNaN(n) || n < 1) n = 50;
    if (n > 50) n = 50;
    const rsp = await apiPost("search.works", null, { q: String(key).trim(), limit: String(n) });
    if (!rsp || rsp.code !== 200) return [];
    return (((rsp || {}).data) || {}).items || [];
}
async function playback(episodeId) {
    const token = await ensureToken();
    const payload = { episode_id: episodeId, platform: "web", app_version: "1.0.0" };
    const rsp = await apiPost("playback.session", {}, {}, payload, token, null, genUuid());
    if (!rsp || rsp.code !== 200) return {};
    return (rsp.data) || {};
}

// ==================== 图片 TVIMAGE1 ====================
function arrayEq(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}
function sniffImageMime(b) {
    if (!b || b.length < 2) return null;
    if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
    const h6 = String.fromCharCode.apply(null, b.slice(0, 6));
    if (h6 === "GIF87a" || h6 === "GIF89a") return "image/gif";
    if (b.length >= 12 && String.fromCharCode.apply(null, b.slice(0, 4)) === "RIFF" && String.fromCharCode.apply(null, b.slice(8, 12)) === "WEBP") return "image/webp";
    return null;
}
function decryptTvi(data) {
    if (!data || !arrayEq(data.slice(0, 8), TVIMAGE_MAGIC)) return null;
    try {
        const metaLen = ((data[8] << 24) | (data[9] << 16) | (data[10] << 8) | data[11]) >>> 0;
        const metaBytes = data.slice(12, 12 + metaLen);
        const meta = JSON.parse(utf8dec(metaBytes) || "{}");
        if (meta.schema !== "tv.image-envelope") return null;
        if (parseInt(meta.version || "0", 10) !== 3) return null;
        if (meta.algorithm !== "AES-256-GCM") return null;
        const aad = metaBytes;
        const cipher = data.slice(12 + metaLen);
        const nonce = b64urlDec(meta.nonce || "");
        const wk = b64urlDec(meta.wrapped_key || "");
        const digest = hexdec(meta.plaintext_sha256 || "");
        if (!nonce.length || !wk.length || !digest.length) return null;
        const info = utf8enc(TVIMAGE_INFO)
            .concat(nonce)
            .concat(digest)
            .concat([0])
            .concat(utf8enc(String(meta.asset_id || "")))
            .concat([0])
            .concat(utf8enc(String(meta.role || "")));
        const d = sha256Bytes(info);
        const key = [];
        for (let i = 0; i < wk.length; i++) key.push(wk[i] ^ (d[i] || 0));
        const sched = aesKeyExp(key);
        const plaintext = aesGcmDecrypt(sched, nonce, aad, cipher);
        if (!plaintext) return null;
        return [plaintext, meta.mime_type || "image/jpeg"];
    } catch (e) { return null; }
}
async function fetchImage(url) {
    const raw = await httpGetBytes(url);
    if (!raw || !raw.length) return [null, null];
    if (arrayEq(raw.slice(0, 8), TVIMAGE_MAGIC)) {
        const got = decryptTvi(raw);
        if (got && got[0] && got[0].length) return got;
        return [null, null];
    }
    const mime = sniffImageMime(raw);
    if (mime) return [raw, mime];
    return [null, null];
}
function picUrl(cover) {
    let url = "";
    if (cover && typeof cover === "object") url = String(cover.ciphertext_url || "");
    else url = String(cover || "");
    if (!url) return "";
    return CFG.proxyPrefix + pyQuote(url);
}

// ==================== 数据组装 ====================
function S(x) { return x === null || x === undefined ? "" : String(x); }
function toInt(x, def) { const n = parseInt(x, 10); return isNaN(n) ? (def === undefined ? 0 : def) : n; }
function remarks(w) {
    const epc = w.available_episode_count;
    if (epc) { const n = toInt(epc, 0); if (n > 0) return "全" + n + "集"; }
    const score = w.score;
    if (score) { const s = parseFloat(score); if (s > 0) return "评分" + String(score); }
    return "";
}
function workToVod(w) {
    if (!w || typeof w !== "object") return null;
    const vid = S(w.id);
    if (!vid) return null;
    const vod = {
        vod_id: vid,
        vod_name: S(w.title),
        vod_pic: picUrl(w.cover),
        vod_remarks: remarks(w),
        vod_year: S(w.release_year),
        vod_area: S(w.area),
        vod_score: S(w.score),
        vod_actor: "",
        vod_director: "",
        vod_content:'【琉🔹芸❤广告勿信👉剧情】📢'+ S(w.description)
    };
    const people = w.people || [];
    const actors = [], directors = [];
    for (const p of people) {
        if (!p || !p.name) continue;
        if (p.credit_type === "actor") actors.push(p.name);
        else if (p.credit_type === "director") directors.push(p.name);
    }
    if (actors.length) vod.vod_actor = actors.join(" / ");
    if (directors.length) vod.vod_director = directors.join(" / ");
    if (w.tags && w.tags.length) {
        const tags = [];
        for (const t of w.tags) if (t) tags.push(S(t));
        if (tags.length) vod.vod_type = tags.join(" / ");
    }
    return vod;
}
function itemsFromModules(modules) {
    const seen = {}, out = [];
    if (!Array.isArray(modules)) return out;
    for (const m of modules) {
        if (!m || m.kind !== "content_grid") continue;
        for (const it of (m.items || [])) {
            const w = (it && typeof it === "object") ? it.work : null;
            if (!w || typeof w !== "object") continue;
            const vid = S(w.id);
            if (!vid || seen[vid]) continue;
            seen[vid] = 1;
            out.push(workToVod(w));
        }
    }
    return out;
}

// ==================== TVBox 接口 ====================
function init(ext) {
    try {
        let options = {};
        if (ext && typeof ext === "object" && !Array.isArray(ext)) options = ext;
        else if (typeof ext === "string" && ext.trim().indexOf("{") === 0) { try { options = JSON.parse(ext); } catch (e) { options = {}; } }
        const override = S(options.api_base).trim();
        if (override) {
            API_BASE = override.replace(/\/+$/, "");
            API_CALL_URL = API_BASE + "/web/v1/tv/call";
            API_REGISTER_URL = API_BASE + "/web/user/register/temp";
        }
    } catch (e) {}
    GUEST_TOKEN = ""; TOKEN_EXPIRE = 0;
}

async function home(filter) {
    const result = { class: [], filters: {} };
    try {
        const pages = await pagesList();
        for (const page of pages) {
            for (const tab of (page.tabs || [])) {
                if (tab.content_type !== "category") continue;
                const tid = S(tab.id), title = S(tab.title);
                if (tid && title) result.class.push({ type_id: tid, type_name: title });
            }
        }
    } catch (e) {}
    return JSON.stringify(result);
}

async function homeVod() {
    const result = { list: [] };
    try {
        const pages = await pagesList();
        let hotTid = null;
        for (const page of pages) {
            if (page.key === "home") {
                hotTid = page.default_tab_id || null;
                if (!hotTid) {
                    for (const t of (page.tabs || [])) if (t.content_type === "category") { hotTid = t.id; break; }
                }
                break;
            }
        }
        if (!hotTid) {
            outer:
            for (const page of pages) {
                for (const t of (page.tabs || [])) {
                    if (t.content_type === "category") { hotTid = t.id; break outer; }
                }
            }
        }
        if (hotTid) {
            const modules = await pagesTab(hotTid);
            result.list = itemsFromModules(modules).slice(0, 80);
        }
    } catch (e) {}
    return JSON.stringify(result);
}

async function category(tid, pg, filter, extend) {
    let page = toInt(pg, 1);
    if (page < 1) page = 1;
    const result = { list: [], page: page, pagecount: 9999, limit: 50, total: 999999 };
    try {
        const modules = await pagesTab(S(tid));
        const mainColl = MAIN_COLL[S(tid)];
        if (page === 1) {
            let videos = itemsFromModules(modules);
            if (!videos.length && mainColl) {
                const data = await collectionItems(mainColl, 50);
                videos = [];
                for (const it of (data.items || [])) {
                    const w = (it && typeof it === "object") ? it.work : null;
                    const v = workToVod(w);
                    if (v) videos.push(v);
                }
            }
            CAT_CURSORS[S(tid)] = [null];
            result.list = videos;
            result.limit = Math.max(1, videos.length);
            return JSON.stringify(result);
        }
        if (!mainColl) return JSON.stringify(result);
        let cursors = CAT_CURSORS[S(tid)];
        if (!cursors) { cursors = [null]; CAT_CURSORS[S(tid)] = cursors; }
        while (cursors.length < page) {
            const prev = cursors[cursors.length - 1];
            const data = await collectionItems(mainColl, 50, prev);
            cursors.push((data && data.next_cursor) ? data.next_cursor : null);
        }
        const cursorIn = cursors[page - 1];
        const data = await collectionItems(mainColl, 50, cursorIn);
        const videos = [];
        for (const it of (data.items || [])) {
            const w = (it && typeof it === "object") ? it.work : null;
            const v = workToVod(w);
            if (v) videos.push(v);
        }
        result.list = videos;
    } catch (e) {}
    return JSON.stringify(result);
}

async function detail(ids) {
    const vid = S(Array.isArray(ids) ? ids[0] : ids);
    if (!vid) return JSON.stringify({ list: [] });
    try {
        const work = await workDetail(vid);
        if (!work || typeof work !== "object") return JSON.stringify({ list: [] });
        const vod = workToVod(work) || {};
        const eps = await episodes(vid);
        const seasonMap = {};
        for (const s of (work.seasons || [])) {
            const sid = S(s.id);
            if (!sid) continue;
            const num = s.number;
            let title = S(s.title) || (num === undefined || num === 1 || num === null ? "" : "第" + num + "季");
            if (!title) title = "正片";
            seasonMap[sid] = title;
        }
        const groups = {};
        for (const ep of eps) {
            const sid = S(ep.season_id);
            if (!groups[sid]) groups[sid] = [];
            groups[sid].push(ep);
        }
        const playFrom = [], playUrl = [];
        const usedSids = {};
        for (const s of (work.seasons || [])) {
            const sid = S(s.id);
            if (!groups[sid] || usedSids[sid]) continue;
            usedSids[sid] = 1;
            let eps2 = (groups[sid] || []).slice().sort((a, b) => (toInt(a.episode_number, 0)) - (toInt(b.episode_number, 0)));
            const title = seasonMap[sid] || "正片";
            const parts = [];
            for (const ep of eps2) {
                const eid = S(ep.id);
                if (!eid) continue;
                const num = ep.episode_number;
                const ename = S(ep.title) || (num ? "第" + num + "集" : eid);
                parts.push(ename + "$m3u8:" + eid);
            }
            if (parts.length) { playFrom.push(title); playUrl.push(parts.join("#")); }
        }
        for (const sid in groups) {
            if (usedSids[sid] || !sid) continue;
            usedSids[sid] = 1;
            let eps2 = (groups[sid] || []).slice().sort((a, b) => (toInt(a.episode_number, 0)) - (toInt(b.episode_number, 0)));
            const parts = [];
            for (const ep of eps2) {
                const eid = S(ep.id);
                if (!eid) continue;
                const num = ep.episode_number;
                const ename = S(ep.title) || (num ? "第" + num + "集" : eid);
                parts.push(ename + "$m3u8:" + eid);
            }
            if (parts.length) { playFrom.push("默认线路"); playUrl.push(parts.join("#")); }
        }
        if (!playFrom.length) { playFrom.push("正片"); playUrl.push(""); }
        vod.vod_play_from = playFrom.join("$$$");
        vod.vod_play_url = playUrl.join("$$$");
        return JSON.stringify({ list: [vod] });
    } catch (e) {
        return JSON.stringify({ list: [] });
    }
}

async function search(key, quick, pg) {
    let page = toInt(pg, 1);
    if (page < 1) page = 1;
    const result = { list: [], page: page, pagecount: 1, limit: 50, total: 0 };
    if (!key) return JSON.stringify(result);
    try {
        const items = await searchWorks(key, 50);
        const videos = [];
        for (const w of items) { const v = workToVod(w); if (v) videos.push(v); }
        result.list = videos;
        result.total = videos.length;
    } catch (e) {}
    return JSON.stringify(result);
}

async function play(flag, id, vipFlags) {
    let epId = S(id);
    if (epId.indexOf("m3u8:") === 0) epId = epId.substring(5);
    else if (epId.indexOf("play:") === 0) epId = epId.substring(5);
    const empty = { parse: 0, jx: 0, playUrl: "", url: "", header: {} };
    if (!epId) return JSON.stringify(empty);
    try {
        const data = await playback(epId);
        const murl = S((data || {}).manifest_url);
        if (!murl) return JSON.stringify(empty);
        return JSON.stringify({
            parse: 0, jx: 0, playUrl: "", url: murl,
            header: { "User-Agent": CFG.ua, "Referer": CFG.referer },
            format: "application/x-mpegURL"
        });
    } catch (e) {
        return JSON.stringify(empty);
    }
}

// ==================== 图片代理 (TVIMAGE1 解密) ====================
function parseQuery(qs) {
    const out = {};
    for (const pair of String(qs).split("&")) {
        if (!pair) continue;
        const idx = pair.indexOf("=");
        const k = idx < 0 ? pair : pair.substring(0, idx);
        const v = idx < 0 ? "" : pair.substring(idx + 1);
        if (!(k in out)) out[k] = [];
        out[k].push(decodeURIComponent(v.replace(/\+/g, " ")));
    }
    return out;
}
function extractProxyUrl(param) {
    let s = "";
    if (param && typeof param === "object") s = S(param.url || param.URL || param.u);
    else s = S(param);
    s = s.trim();
    if (!s) return "";
    if (s.charAt(0) === "{") {
        try {
            const j = JSON.parse(s);
            if (j && typeof j === "object") s = S(j.url || j.URL || j.u).trim();
        } catch (e) { return ""; }
    }
    if (!s) return "";
    if (s.indexOf("http") === 0) {
        const pfx = [CFG.proxyPrefix, "http://127.0.0.1:9978/proxy?url="];
        for (const p of pfx) if (s.indexOf(p) === 0) return decodeURIComponent(s.substring(p.length));
        if (s.indexOf("/proxy?") >= 0) {
            const vals = parseQuery(s.split("/proxy?", 2)[1]).url;
            if (vals) return vals[0];
        }
        return s;
    }
    if (s.indexOf("/proxy?") === 0) {
        const vals = parseQuery(s.substring("/proxy?".length)).url;
        return vals ? vals[0] : "";
    }
    if (s.charAt(0) === "?" || s.indexOf("url=") === 0 || s.indexOf("do=") === 0) {
        const qs = s.charAt(0) === "?" ? s.substring(1) : s;
        const vals = parseQuery(qs).url;
        return vals ? vals[0] : "";
    }
    return s;
}
async function localProxy(param) {
    const url = extractProxyUrl(param);
    if (!url) return [404, "text/plain", "Not Found", {}];
    const got = await fetchImage(url);
    const body = got[0], mime = got[1];
    if (!body) return [502, "text/plain", "Image Decrypt Failed", {}];
    return [200, mime, b64enc(body), { "_base64": "1", "Cache-Control": "max-age=86400", "Access-Control-Allow-Origin": "*" }];
}

const __api = {
    init: init, home: home, homeVod: homeVod, category: category,
    detail: detail, play: play, search: search,
    proxy: localProxy, localProxy: localProxy
};
export function __jsEvalReturn() { return __api; }
export default __api;
