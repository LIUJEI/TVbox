// ================== 影视·小苹果APP · TVBox Quick琉芸JS版 ==================

// 原生App协议: protobuf + AES-128/256 + RSA(BigInt), 纯JS实现
// 二进制POST: body传Latin-1字符串, Content-Type带charset=ISO-8859-1; buffer:2收base64
// 小苹果APP v1.0.0.8 (com.hhkxxl.xcydzkj) 
// 配置可选: {"host":"http://...","page_size":24}，也可直接传 http(s) 地址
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
function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
        else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 0x3FF) << 10) | (str.charCodeAt(++i) & 0x3FF);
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
            const cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            const v = cp - 0x10000;
            out += String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 1023));
        }
    }
    return out;
}
function hexenc(bytes) { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; }

// ==================== AES ====================
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
const RCON = [0,1,2,4,8,16,32,64,128,27,54,108,216,171,77,154];
function xtime(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
function aesKeyExp(key) {
    const Nk = key.length / 4, Nr = Nk + 6, w = [];
    for (let i = 0; i < Nk; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
        let t = w[i - 1].slice();
        if (i % Nk === 0) {
            t = [SBOX[t[1]], SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
            t[0] ^= RCON[i / Nk];
        } else if (Nk > 6 && i % Nk === 4) {
            t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]];
        }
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
function pkcs7pad(bytes) {
    const n = 16 - (bytes.length % 16), out = bytes.slice();
    for (let i = 0; i < n; i++) out.push(n);
    return out;
}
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
function aesEcbEnc(key, bytes) {
    const ek = aesKeyExp(key), data = pkcs7pad(bytes), out = [];
    for (let i = 0; i < data.length; i += 16) { const b = aesEncBlock(ek, data.slice(i, i + 16)); for (const x of b) out.push(x); }
    return out;
}
function aesEcbDec(key, bytes) {
    const ek = aesKeyExp(key), out = [];
    for (let i = 0; i + 16 <= bytes.length; i += 16) { const b = aesDecBlock(ek, bytes.slice(i, i + 16)); for (const x of b) out.push(x); }
    return pkcs7unpad(out);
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

// ==================== RSA SPKI + 16-bit limb modpow (no BigInt) ====================
const PUB1_B64 = "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCr8SzZhjYy+rsya1K09t8d2K50pWFoBkgUqMpKOiW+3IEVKd4eTdvg9RSOjQ82kypL6R9BnsmrS1V8s4PVDwjQbUtYhTPPC9Hz16qY7rpD6m0d2vr09/UpWQ5uOy9PR0QTrsioveZ+DIe9jc3C+zBCu/kZSY/R8stwJoiitki3gwIDAQAB";
const RSA_CACHE = {};
const BN_BASE = 65536;

function derLen(buf, pos) {
    let first = buf[pos++];
    if (first < 0x80) return [first, pos];
    const count = first & 0x7f;
    let value = 0;
    for (let i = 0; i < count; i++) value = value * 256 + buf[pos++];
    return [value, pos];
}

function parseRsaSpki(pubB64) {
    if (RSA_CACHE[pubB64]) return RSA_CACHE[pubB64];
    const der = b64dec(pubB64);
    if (!der.length || der[0] !== 0x30) throw new Error("RSA SPKI sequence");
    let r = derLen(der, 1);
    let p = r[1];
    if (der[p++] !== 0x30) throw new Error("RSA SPKI algorithm");
    r = derLen(der, p);
    p = r[1] + r[0];
    if (der[p++] !== 0x03) throw new Error("RSA bit string");
    r = derLen(der, p);
    p = r[1] + 1; // skip unused-bits byte
    if (der[p++] !== 0x30) throw new Error("RSA public sequence");
    r = derLen(der, p);
    p = r[1];
    if (der[p++] !== 0x02) throw new Error("RSA modulus tag");
    r = derLen(der, p);
    const nStart = r[1], nEnd = nStart + r[0];
    let nBytes = der.slice(nStart, nEnd);
    p = nEnd;
    if (der[p++] !== 0x02) throw new Error("RSA exponent tag");
    r = derLen(der, p);
    const eStart = r[1], eEnd = eStart + r[0];
    let e = 0;
    for (let i = eStart; i < eEnd; i++) e = e * 256 + der[i];
    while (nBytes.length > 1 && nBytes[0] === 0) nBytes = nBytes.slice(1);
    const out = { n: bnFromBytes(nBytes), nBytes: nBytes, e: e, k: nBytes.length };
    RSA_CACHE[pubB64] = out;
    return out;
}

function bnFromBytes(bytes) {
    const r = [];
    for (let i = bytes.length - 1; i >= 0; i -= 2) {
        const lo = bytes[i];
        const hi = i > 0 ? bytes[i - 1] : 0;
        r.push(lo | (hi << 8));
    }
    while (r.length && r[r.length - 1] === 0) r.pop();
    return r;
}

function bnCmp(a, b) {
    if (a.length !== b.length) return a.length > b.length ? 1 : -1;
    for (let i = a.length - 1; i >= 0; i--) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    return 0;
}

function bnTrim(a) {
    while (a.length && a[a.length - 1] === 0) a.pop();
    return a;
}

function bnSub(a, b) {
    const r = new Array(a.length);
    let borrow = 0;
    for (let i = 0; i < a.length; i++) {
        let v = a[i] - (i < b.length ? b[i] : 0) - borrow;
        if (v < 0) { v += BN_BASE; borrow = 1; } else borrow = 0;
        r[i] = v;
    }
    return bnTrim(r);
}

function bnDoubleMod(a, n) {
    const r = [];
    let carry = 0;
    for (let i = 0; i < a.length; i++) {
        const v = a[i] * 2 + carry;
        r.push(v % BN_BASE);
        carry = Math.floor(v / BN_BASE);
    }
    if (carry) r.push(carry);
    bnTrim(r);
    return bnCmp(r, n) >= 0 ? bnSub(r, n) : r;
}

function bnAddMod(a, b, n) {
    const len = Math.max(a.length, b.length), r = [];
    let carry = 0;
    for (let i = 0; i < len; i++) {
        const v = (i < a.length ? a[i] : 0) + (i < b.length ? b[i] : 0) + carry;
        r.push(v % BN_BASE);
        carry = Math.floor(v / BN_BASE);
    }
    if (carry) r.push(carry);
    bnTrim(r);
    return bnCmp(r, n) >= 0 ? bnSub(r, n) : r;
}

function bnModBytes(bytes, n) {
    let r = [];
    for (let i = 0; i < bytes.length; i++) {
        const v = bytes[i];
        let bit = 128;
        // Process the current byte through eight conditional doubles.
        for (let j = 0; j < 8; j++) {
            r = bnDoubleMod(r, n);
            if (v & bit) r = bnAddMod(r, [1], n);
            bit >>= 1;
        }
    }
    return r;
}

function bnMulMod(a, b, n) {
    let r = [];
    let base = bnCmp(a, n) >= 0 ? bnSub(a, n) : a.slice();
    let x = b;
    while (x.length) {
        if (x[0] & 1) r = bnAddMod(r, base, n);
        x = bnShiftRightOne(x);
        if (x.length) base = bnDoubleMod(base, n);
    }
    return r;
}

function bnShiftRightOne(a) {
    const r = new Array(a.length);
    let carry = 0;
    for (let i = a.length - 1; i >= 0; i--) {
        const v = a[i];
        r[i] = (v >> 1) | (carry ? 0x8000 : 0);
        carry = v & 1;
    }
    return bnTrim(r);
}

function bnPowPublic(m, e, n) {
    let r = [1], base = m;
    let x = e;
    while (x > 0) {
        if (x & 1) r = bnMulMod(r, base, n);
        x = Math.floor(x / 2);
        if (x) base = bnMulMod(base, base, n);
    }
    return r;
}

function bnToFixedBytes(r, k) {
    const out = new Array(k);
    for (let i = 0; i < k; i++) {
        const bit = (k - 1 - i) * 8;
        const limb = Math.floor(bit / 16);
        const shift = bit % 16;
        out[i] = ((r[limb] || 0) >> shift) & 255;
    }
    return out;
}

function rsaEncrypt(pubB64, text) {
    const key = parseRsaSpki(pubB64);
    const msg = utf8enc(String(text));
    const psLen = key.k - 3 - msg.length;
    if (psLen < 8) throw new Error("RSA message too long");
    const ps = [];
    for (let i = 0; i < psLen; i++) ps.push(1 + Math.floor(Math.random() * 255));
    const em = [0, 2].concat(ps, [0], msg);
    const m = bnModBytes(em, key.n);
    const r = bnPowPublic(m, key.e, key.n);
    return b64enc(bnToFixedBytes(r, key.k));
}

// ==================== Protobuf ====================
function readVarint(buf, pos) {
    let value = 0, shift = 0;
    while (pos.i < buf.length) {
        const b = buf[pos.i++];
        value += (b & 0x7f) * Math.pow(2, shift);
        if (!(b & 0x80)) return value;
        shift += 7;
        if (shift > 63) throw new Error("varint too long");
    }
    throw new Error("unexpected EOF varint");
}

function pbParse(buf) {
    if (!buf) return {};
    if (typeof buf === "string") buf = utf8enc(buf);
    const fields = {}, pos = { i: 0 };
    while (pos.i < buf.length) {
        const tag = readVarint(buf, pos);
        const fn = Math.floor(tag / 8), wt = tag & 7;
        let value;
        if (wt === 0) value = readVarint(buf, pos);
        else if (wt === 2) {
            const len = readVarint(buf, pos);
            if (pos.i + len > buf.length) throw new Error("unexpected EOF bytes");
            value = buf.slice(pos.i, pos.i + len);
            pos.i += len;
        } else if (wt === 5) {
            if (pos.i + 4 > buf.length) throw new Error("unexpected EOF fixed32");
            value = buf[pos.i] | (buf[pos.i + 1] << 8) | (buf[pos.i + 2] << 16) | (buf[pos.i + 3] << 24);
            pos.i += 4;
        } else if (wt === 1) {
            if (pos.i + 8 > buf.length) throw new Error("unexpected EOF fixed64");
            value = 0;
            for (let i = 7; i >= 0; i--) value = value * 256 + buf[pos.i + i];
            pos.i += 8;
        } else throw new Error("unsupported protobuf wire type " + wt);
        if (!fields[fn]) fields[fn] = [];
        fields[fn].push(value);
    }
    return fields;
}

function varintEnc(n) {
    n = Math.floor(Number(n));
    if (n < 0) throw new Error("negative varint");
    const out = [];
    while (true) {
        const b = n % 128;
        n = Math.floor(n / 128);
        if (n) out.push(b | 0x80);
        else { out.push(b); return out; }
    }
}

function pbStr(field, value) {
    const b = typeof value === "string" ? utf8enc(value) : value;
    return varintEnc(field * 8 + 2).concat(varintEnc(b.length), b);
}

function pbInt(field, value) {
    return varintEnc(field * 8).concat(varintEnc(value));
}

function pbStrVal(pb, field, def) {
    if (def === undefined) def = "";
    const values = pb && pb[field];
    if (!values || !values.length) return def;
    const v = values[0];
    return typeof v === "string" ? v : utf8dec(v);
}

function pbIntVal(pb, field, def) {
    if (def === undefined) def = 0;
    const values = pb && pb[field];
    return values && values.length ? Number(values[0]) : def;
}

function pbFloatVal(pb, field, def) {
    if (def === undefined) def = 0;
    const values = pb && pb[field];
    if (!values || !values.length) return def;
    const buffer = new ArrayBuffer(4), view = new DataView(buffer);
    view.setUint32(0, Number(values[0]) >>> 0, true);
    return view.getFloat32(0, true);
}

// ==================== Constants / state ====================
const PKG_NAME = "com.hhkxxl.xcydzkj";
const APP_NAME_ENC = "%E5%B0%8F%E8%8B%B9%E6%9E%9C%E5%BD%B1%E8%A7%86";
const APP_VER_CODE = "1008";
const APP_VER_NAME = "1.0.0.8";
const TENANT_ID = "xpg";
const UA = "okhttp/4.12.0";
const TIMEOUT = 20000;
const CACHE_TTL = 1800;
const PAGE_SIZE = 24;
const SEP_PLAY_ID = "@@@";
const INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";
const METHOD01_KEY = utf8enc("ed5fdsgucxumegqa");
const SAFE_CODE = utf8enc("TKIWCKTAALPASTQVEDL4VFHOY2Q0PQ==");
const SAFE_SECRET = utf8enc("OC1A06E197EF10CF3F6058CA7A803B5E");
const DEFAULT_HOSTS = ["http://122.228.193.199:30399"];
const COS_URLS = [
    "https://xpgandroid01-1372779881.cos.ap-guangzhou.myqcloud.com/app_xpg_android.txt",
    "https://xpgandroid02-1372779881.cos.ap-hongkong.myqcloud.com/app_xpg_android.txt",
    "https://xpgandroid03-1372779881.cos.ap-beijing.myqcloud.com/app_xpg_android.txt",
    "https://xpgandroid04-1372779881.cos.ap-shanghai.myqcloud.com/app_xpg_android.txt",
    "https://xpgandroid05-1372779881-1372779881.cos.ap-chengdu.myqcloud.com/app_xpg_android.txt"
];
const RAND_ALPHABET = "1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const OFFICIAL_SOURCES = { youku: 1, qq: 1, qiyi: 1, mgtv: 1, bilibili: 1, sohu: 1, pptv: 1, leshi: 1, letv: 1, wasu: 1 };
const FILTER_SPEC = [
    ["showOrder", "extendSort", "vodOrderBy", "排序", false],
    ["showCategory", "movieClass", "vodClass", "类型", true],
    ["showRegion", "area", "vodArea", "地区", true],
    ["showLanguage", "lang", "vodLang", "语言", true],
    ["showYear", "year", "vodYear", "年份", true],
    ["showState", "state", "vodState", "状态", true],
    ["showVersion", "version", "vodVersion", "版本", true],
    ["showStar", "star", "vodActor", "明星", true],
    ["showDirector", "director", "vodDirector", "导演", true]
];

let _udid = "", _uuid = "";
let _forcedHost = "", _pageSize = PAGE_SIZE;
let _hosts = [], _hostsTs = 0, _pub2 = "", _zoneTs = 0;
let _tagsCache = null, _tagsTs = 0;
let _filtersCache = {};

function toInt(v, def) {
    if (def === undefined) def = 0;
    const n = parseInt(String(v === undefined || v === null ? "" : v).trim(), 10);
    return isNaN(n) ? def : n;
}

function nowSec() { return Date.now() / 1000; }

function randStr(length) {
    const chars = RAND_ALPHABET.split("");
    let s = "";
    for (let i = 0; i < length - 1; i++) {
        const j = i + Math.floor(Math.random() * (chars.length - i));
        const t = chars[i]; chars[i] = chars[j]; chars[j] = t;
        s += chars[i];
    }
    return s + "=";
}

function quoteComponent(s) {
    return encodeURIComponent(String(s === undefined || s === null ? "" : s)).replace(/[!'()*]/g, function (c) {
        return "%" + c.charCodeAt(0).toString(16).toUpperCase();
    });
}

function cleanPic(url) {
    let u = String(url || "").trim();
    if (u.indexOf("//") === 0) u = "https:" + u;
    return u;
}

function isOfficialLine(source, pathU) {
    const s = String(source || "").trim().toLowerCase();
    if (OFFICIAL_SOURCES[s]) return true;
    const p = String(pathU || "").split("?")[0].trim().toLowerCase();
    return p.endsWith(".html") || p.endsWith(".shtml");
}

function isVideoFormat(url) {
    const u = String(url || "").split("?")[0].toLowerCase();
    return [".m3u8", ".mp4", ".flv", ".mkv", ".ts"].some(function (ext) {
        return u.indexOf(ext) >= 0;
    });
}

// ==================== HTTP / discovery / signing ====================
function parseExtend(ext) {
    _forcedHost = "";
    _pageSize = PAGE_SIZE;
    let cfg = null;
    if (ext && typeof ext === "object") cfg = ext;
    else if (typeof ext === "string") {
        const s = ext.trim();
        if (s.charAt(0) === "{") {
            try { cfg = JSON.parse(s); } catch (e) { cfg = null; }
        } else if (s.indexOf("http") === 0) _forcedHost = s.replace(/\/+$/, "");
    }
    if (cfg) {
        const h = String(cfg.host || cfg.base || cfg.url || "").trim().replace(/\/+$/, "");
        if (h.indexOf("http") === 0) _forcedHost = h;
        const ps = toInt(cfg.page_size, 0);
        if (ps >= 5 && ps <= 60) _pageSize = ps;
    }
}

function init(ext) {
    const raw = [];
    for (let i = 0; i < 16; i++) raw.push(Math.floor(Math.random() * 256));
    const hex = hexenc(raw);
    _udid = hex.substring(0, 15);
    _uuid = hex.toUpperCase();
    _hosts = []; _hostsTs = 0; _pub2 = ""; _zoneTs = 0;
    _tagsCache = null; _tagsTs = 0; _filtersCache = {};
    parseExtend(ext);
}

function extractHosts(cfg) {
    if (Array.isArray(cfg)) {
        let out = [];
        for (const item of cfg) out = out.concat(extractHosts(item));
        return out;
    }
    if (!cfg || typeof cfg !== "object" || cfg.enabled === false) return [];
    const ordered = [];
    function add(v) {
        const u = String(v || "").trim().replace(/\/+$/, "");
        if (u.indexOf("http") === 0 && ordered.indexOf(u) < 0) ordered.push(u);
    }
    add(cfg.domain); add(cfg.domain2);
    const extra = [];
    for (const k in cfg) {
        if (k.indexOf("domain") === 0 && k.length > 6 && /^\d+$/.test(k.substring(6))) {
            extra.push([toInt(k.substring(6)), cfg[k]]);
        }
    }
    extra.sort(function (a, b) { return a[0] - b[0]; });
    for (const item of extra) add(item[1]);
    return ordered;
}

function httpReq(url, opts) {
    if (typeof req !== "function") throw new Error("req is unavailable");
    return req(url, opts || {});
}

function discoverHosts(force) {
    if (_forcedHost) return [_forcedHost];
    const now = nowSec();
    if (!force && _hosts.length && now - _hostsTs < CACHE_TTL) return _hosts.slice();
    let found = [];
    for (const u of COS_URLS) {
        try {
            const r = httpReq(u, { headers: { "User-Agent": UA }, timeout: 7000 });
            if (!r || r.code !== 200 || !r.content) continue;
            let cfg = r.content;
            if (typeof cfg === "string") cfg = JSON.parse(cfg);
            found = extractHosts(cfg);
            if (found.length) break;
        } catch (e) {}
    }
    for (const h of DEFAULT_HOSTS) if (found.indexOf(h) < 0) found.push(h);
    _hosts = found;
    _hostsTs = now;
    return found.slice();
}

function makePublicParams(pub2) {
    const m = {
        plat: "android", vOs: "15", _vOsCode: "35", vApp: APP_VER_CODE,
        vName: APP_VER_NAME, subPkg: PKG_NAME, pkg: PKG_NAME, appName: APP_NAME_ENC,
        udid: _udid, uuid: _uuid, chid: "10000", tenantId: TENANT_ID,
        v: 1, young: 0
    };
    if (pub2) {
        const ts = Date.now();
        const rstr = randStr(16);
        const aesSig = b64enc(aesEcbEnc(SAFE_SECRET, utf8enc(String(ts) + rstr)));
        m.timestamp = ts;
        m.random_str = rstr;
        m.sig = rsaEncrypt(pub2, String(ts) + rstr + APP_VER_CODE);
        m.sig2 = aesSig.substring(0, 8);
        m.sig3 = aesSig.substring(8);
    }
    const pd = hexenc(aesCbcEnc(METHOD01_KEY, METHOD01_KEY, utf8enc(JSON.stringify(m))));
    return JSON.stringify({ paramsData: pd });
}

function responseBytes(r) {
    const c = r && r.content;
    if (!c) return [];
    if (typeof c !== "string") return c;
    const compact = c.replace(/\s+/g, "");
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length >= 8 && compact.length % 4 === 0) {
        try { return b64dec(compact); } catch (e) {}
    }
    const out = [];
    for (let i = 0; i < c.length; i++) out.push(c.charCodeAt(i) & 255);
    return out;
}

function binaryPost(base, path, body, pub2) {
    let bodyStr = "";
    for (const b of body) bodyStr += String.fromCharCode(b);
    const headers = {
        "User-Agent": UA,
        "Accept": "application/x-protobuf",
        "Content-Type": "application/x-protobuf; charset=ISO-8859-1",
        "publicParams": makePublicParams(pub2)
    };
    return httpReq(base + path, {
        method: "POST", headers: headers, body: bodyStr,
        buffer: 2, timeout: 15000
    });
}

function fetchZone(force) {
    const now = nowSec();
    if (!force && _pub2 && now - _zoneTs < CACHE_TTL) return [_hosts.slice(), _pub2];
    const hosts = discoverHosts(force);
    const ts = Date.now(), rstr = randStr(16);
    const sign = rsaEncrypt(PUB1_B64, String(ts) + rstr);
    const body = pbInt(1, ts)
        .concat(pbStr(2, sign))
        .concat(pbStr(3, randStr(16)))
        .concat(pbStr(4, rstr))
        .concat(pbStr(5, randStr(16)));
    let lastErr = "find/app/zone failed";
    for (let i = 0; i < hosts.length; i++) {
        const base = hosts[i];
        try {
            const r = binaryPost(base, "/api/v5/find/app/zone", body, "");
            if (!r || r.code !== 200 || !r.content) { lastErr = "zone HTTP " + (r ? r.code : "null"); continue; }
            const api = pbParse(responseBytes(r));
            if (pbIntVal(api, 1) !== 200 || !api[3]) {
                lastErr = "zone code=" + pbIntVal(api, 1) + " msg=" + pbStrVal(api, 2);
                continue;
            }
            const rp = pbParse(api[3][0]);
            const parts = [rp[1], rp[3], rp[4], rp[5]];
            if (parts.some(function (x) { return !x || !x.length; })) throw new Error("zone key segments");
            const pub2 = utf8dec(parts[0][0].concat(parts[1][0], parts[2][0], parts[3][0]));
            if (i > 0) {
                _hosts = [base].concat(hosts.filter(function (h) { return h !== base; }));
            }
            _pub2 = pub2;
            _zoneTs = now;
            return [hosts, pub2];
        } catch (e) { lastErr = String(e && e.message || e); }
    }
    throw new Error(lastErr);
}

function encodeSecureQuery(params) {
    const parts = [];
    for (const k in params) {
        const v = params[k];
        if (v === undefined || v === null || v === "") continue;
        parts.push(k + "=" + v);
    }
    const q = parts.join("&");
    const ts = Date.now(), r8 = randStr(8);
    const encrypted = b64enc(aesEcbEnc(SAFE_CODE, utf8enc(q + ts)));
    const s2 = r8 + encrypted;
    return pbStr(1, s2.substring(0, 20))
        .concat(pbStr(2, s2.substring(20)))
        .concat(pbStr(3, randStr(20)))
        .concat(pbInt(4, ts))
        .concat(pbStr(5, r8));
}

function postProto(path, params) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        let hosts, pub2;
        try {
            const z = fetchZone(attempt > 0);
            hosts = z[0]; pub2 = z[1];
        } catch (e) { lastErr = e; continue; }
        const body = encodeSecureQuery(params);
        for (const base of hosts) {
            try {
                const r = binaryPost(base, path, body, pub2);
                if (!r || r.code !== 200 || !r.content) {
                    lastErr = new Error(path + " HTTP " + (r ? r.code : "null"));
                    continue;
                }
                const api = pbParse(responseBytes(r));
                const code = pbIntVal(api, 1);
                if (code === 200) return api;
                lastErr = new Error(path + " code=" + code + " msg=" + pbStrVal(api, 2));
                if ([401, 403, 1001, 1002, 1008].indexOf(code) >= 0) break;
                return api;
            } catch (e) { lastErr = e; }
        }
    }
    if (lastErr) throw lastErr;
    return {};
}

function getJson(path, encrypted) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        let hosts, pub2;
        try {
            const z = fetchZone(attempt > 0);
            hosts = z[0]; pub2 = z[1];
        } catch (e) { lastErr = e; continue; }
        for (const base of hosts) {
            try {
                const r = httpReq(base + path, {
                    headers: {
                        "User-Agent": UA,
                        "Accept": "application/json",
                        "publicParams": makePublicParams(pub2)
                    },
                    timeout: 15000
                });
                if (!r || r.code !== 200 || !r.content) {
                    lastErr = new Error(path + " HTTP " + (r ? r.code : "null"));
                    continue;
                }
                let j = r.content;
                if (typeof j === "string") j = JSON.parse(j);
                if (j.code !== 200) {
                    lastErr = new Error(path + " code=" + j.code + " msg=" + j.msg);
                    if ([401, 403, 1001, 1002, 1008].indexOf(j.code) >= 0) break;
                    return null;
                }
                let data = j.data;
                if (encrypted && typeof data === "string") {
                    const p1 = aesEcbDec(SAFE_CODE, b64dec(data));
                    const p2 = aesEcbDec(SAFE_SECRET, b64dec(utf8dec(p1)));
                    data = JSON.parse(utf8dec(p2));
                }
                return data;
            } catch (e) { lastErr = e; }
        }
    }
    return null;
}

// ==================== Models / filters ====================
function tags(force) {
    const now = nowSec();
    if (!force && _tagsCache !== null && now - _tagsTs < CACHE_TTL) return _tagsCache;
    const data = getJson("/api/ex/v3/security/tag/list", true);
    if (Array.isArray(data) && data.length) {
        _tagsCache = data;
        _tagsTs = now;
        return data;
    }
    return _tagsCache || [];
}

function vodFromJson(item) {
    const vid = item && item.id;
    if (!vid) return null;
    const cov = item.coverImage || {};
    let remark = String(item.remark || "").trim();
    if (!remark && item.stars) remark = item.stars + "分";
    return {
        vod_id: String(vid),
        vod_name: String(item.name || "").trim(),
        vod_pic: cleanPic(cov.path || cov.thumbnailPath),
        vod_remarks: remark
    };
}

function vodFromPb(raw) {
    const d = pbParse(raw);
    const vid = pbIntVal(d, 3);
    if (!vid) return null;
    let pic = "";
    if (d[2]) {
        const cov = pbParse(d[2][0]);
        pic = cleanPic(pbStrVal(cov, 1) || pbStrVal(cov, 2));
    }
    let remark = pbStrVal(d, 13).trim();
    if (!remark) {
        const stars = pbFloatVal(d, 6);
        if (stars > 0) remark = stars.toFixed(1) + "分";
    }
    return {
        vod_id: String(vid),
        vod_name: pbStrVal(d, 5).trim(),
        vod_pic: pic,
        vod_remarks: remark
    };
}

function collectSectionVods(tagObj) {
    const seen = {}, out = [];
    for (const sec of tagObj.sections || []) {
        for (const item of sec.vodList || []) {
            const v = vodFromJson(item);
            if (v && !seen[v.vod_id]) { seen[v.vod_id] = 1; out.push(v); }
        }
    }
    return out;
}

function buildFilterForTag(tg) {
    const tid = toInt(tg.typeId);
    if (tid <= 0) return [tid, []];
    if (_filtersCache[tid]) return [tid, _filtersCache[tid]];
    const raw = getJson("/api/ex/v3/drama/typeExtend?cate=" + tid, false) || {};
    const items = [];
    for (const spec of FILTER_SPEC) {
        const showKey = spec[0], extKey = spec[1], paramKey = spec[2], label = spec[3], addAll = spec[4];
        if (toInt(tg[showKey]) !== 1) continue;
        const values = String(raw[extKey] || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        if (!values.length) continue;
        const opts = addAll ? [{ n: "全部", v: "" }] : [];
        for (const v of values) opts.push({ n: v, v: v });
        items.push({ key: paramKey, name: label, value: opts });
    }
    if (items.length) _filtersCache[tid] = items;
    return [tid, items];
}

// ==================== TVBox methods ====================
function home(filter) {
    let classes = [];
    const filters = {};
    const mode1Tags = [];
    let videos = [], recTag = null;
    try {
        const list = tags(false).filter(function (tg) { return toInt(tg.state, 1) === 1; });
        for (const tg of list) {
            const mode = toInt(tg.mode, 1);
            const name = String(tg.name || "").trim();
            if (mode === 2) {
                if (!recTag && (name === "推荐" || tg.sections)) recTag = tg;
                if (name !== "推荐" && tg.sections) classes.push({ type_id: "tag:" + tg.id, type_name: name });
            } else if (toInt(tg.typeId) > 0) {
                classes.push({ type_id: String(tg.typeId), type_name: name });
                mode1Tags.push(tg);
            }
        }
        if (recTag) videos = collectSectionVods(recTag);
        if (filter && mode1Tags.length) {
            for (const tg of mode1Tags) {
                const tid = toInt(tg.typeId);
                if (!_filtersCache[tid]) buildFilterForTag(tg);
                if (_filtersCache[tid]) filters[String(tid)] = _filtersCache[tid];
            }
        }
    } catch (e) {}
    if (!classes.length) {
        classes = [
            { type_id: "2", type_name: "剧集" }, { type_id: "1", type_name: "电影" },
            { type_id: "4", type_name: "动漫" }, { type_id: "3", type_name: "综艺" },
            { type_id: "5", type_name: "短剧" }, { type_id: "20", type_name: "直播" }
        ];
    }
    return JSON.stringify({ "class": classes, filters: filters, list: videos });
}

function homeVod() {
    try {
        const h = JSON.parse(home(false));
        return JSON.stringify({ list: h.list || [] });
    } catch (e) { return JSON.stringify({ list: [] }); }
}

function queryDramaPage(path, params, pg) {
    const res = postProto(path, params);
    let vods = [], total = 0;
    if (res[3]) {
        const pagePb = pbParse(res[3][0]);
        total = pbIntVal(pagePb, 16);
        for (const raw of pagePb[1] || []) {
            const v = vodFromPb(raw);
            if (v) vods.push(v);
        }
    }
    let pagecount = total ? Math.ceil(total / _pageSize) : (vods.length >= _pageSize ? pg + 1 : pg);
    pagecount = Math.max(1, pagecount, pg);
    return {
        list: vods, page: pg, pagecount: pagecount,
        limit: vods.length, total: total || vods.length
    };
}

function category(tid, pg, filter, extend) {
    pg = Math.max(1, toInt(pg, 1));
    const tidS = String(tid || "2").trim();
    let ex = {};
    try {
        if (extend && typeof extend === "object") ex = extend;
        else if (typeof extend === "string" && extend) ex = JSON.parse(extend);
    } catch (e) { ex = {}; }
    try {
        if (tidS.indexOf("tag:") === 0) {
            const wantId = toInt(tidS.substring(4));
            for (const tg of tags(false)) {
                if (toInt(tg.id) === wantId) {
                    const vods = pg === 1 ? collectSectionVods(tg) : [];
                    return { list: vods, page: pg, pagecount: 1, limit: vods.length, total: vods.length };
                }
            }
            return { list: [], page: pg, pagecount: 1, limit: 0, total: 0 };
        }
        const params = { typeId1: tidS, page: String(pg), pagesize: String(_pageSize) };
        const keys = ["vodOrderBy", "vodClass", "vodArea", "vodLang", "vodYear", "vodState", "vodVersion", "vodActor", "vodDirector"];
        for (const k of keys) {
            const v = String(ex[k] || "").trim();
            if (v) params[k] = v;
        }
        return queryDramaPage("/api/proto/v5/drama/category", params, pg);
    } catch (e) {
        return { list: [], page: pg, pagecount: 0, limit: 0, total: 0 };
    }
}

function categoryJson(tid, pg, filter, extend) {
    return JSON.stringify(category(tid, pg, filter, extend));
}

function detail(ids) {
    try {
        const vid = String(Array.isArray(ids) ? ids[0] : ids).trim();
        const res = postProto("/api/proto/v5/drama/getDetail", { id: vid });
        if (!res[3]) return JSON.stringify({ list: [] });
        const dd = pbParse(res[3][0]);
        let pic = "";
        if (dd[2]) {
            const cov = pbParse(dd[2][0]);
            pic = cleanPic(pbStrVal(cov, 1) || pbStrVal(cov, 2));
        }
        const directGroups = [], officialGroups = [];
        function getGroup(bucket, srcCn, src) {
            for (const g of bucket) if (g.srcCn === srcCn && g.src === src) return g;
            const g = { srcCn: srcCn, src: src, eps: [] };
            bucket.push(g);
            return g;
        }
        for (const vb of dd[29] || []) {
            const v = pbParse(vb);
            const src = pbStrVal(v, 9).trim();
            const srcCn = (pbStrVal(v, 10).trim() || src || "线路").replace(/\$\$\$/g, "");
            const pathU = pbStrVal(v, 4).trim();
            if (!src || !pathU) continue;
            const epNo = pbIntVal(v, 13);
            const tShort = pbStrVal(v, 2).trim();
            const tOld = pbStrVal(v, 3).trim();
            const rawTitle = (!tShort || (/^\d+$/.test(tShort) && tOld)) ? tOld : tShort;
            let title = rawTitle || (epNo ? "第" + epNo + "集" : "正片");
            title = title.replace(/\$/g, "").replace(/#/g, "");
            const bucket = isOfficialLine(src, pathU) ? officialGroups : directGroups;
            getGroup(bucket, srcCn, src).eps.push(title + "$" + src + SEP_PLAY_ID + pathU);
        }
        const froms = [], plays = [], usedNames = {};
        for (const bucket of [directGroups, officialGroups]) {
            for (const g of bucket) {
                let showName = g.srcCn;
                if (usedNames[showName]) showName = g.srcCn + "(" + g.src + ")";
                usedNames[showName] = 1;
                froms.push(showName);
                plays.push(g.eps.join("#"));
            }
        }
        if (!froms.length) return JSON.stringify({ list: [] });
        const year = pbIntVal(dd, 18);
        const stars = pbFloatVal(dd, 10);
        let remark = pbStrVal(dd, 26).trim();
        if (!remark && pbIntVal(dd, 27) === 1) remark = "已完结";
        let content = (pbStrVal(dd, 6) || pbStrVal(dd, 7)).trim();
        if (content.indexOf(INTRO_PREFIX) !== 0) content = INTRO_PREFIX + "\n" + content;
        else if (content.substring(INTRO_PREFIX.length).charAt(0) !== "\n") content = INTRO_PREFIX + "\n" + content.substring(INTRO_PREFIX.length).replace(/^\r?\n?/, "");
        const vod = {
            vod_id: String(pbIntVal(dd, 4) || vid),
            vod_name: pbStrVal(dd, 9).trim(),
            vod_pic: pic,
            vod_year: year ? String(year) : "",
            vod_area: pbStrVal(dd, 1).trim(),
            vod_remarks: remark,
            vod_score: stars > 0 ? stars.toFixed(1) : "",
            vod_actor: pbStrVal(dd, 25).trim().slice(0, 300),
            vod_director: pbStrVal(dd, 12).trim().slice(0, 200),
            vod_tag: pbStrVal(dd, 13).trim().slice(0, 200),
            vod_content: content,
            vod_play_from: froms.join("$$$"),
            vod_play_url: plays.join("$$$")
        };
        return JSON.stringify({ list: [vod] });
    } catch (e) { return JSON.stringify({ list: [] }); }
}

function search(key, quick, pg) {
    const page = Math.max(1, toInt(pg, 1));
    try {
        const kw = String(key || "").replace(/[&=]+/g, " ").trim();
        if (!kw) return JSON.stringify({ list: [], page: page, pagecount: 0, limit: 0, total: 0 });
        return JSON.stringify(queryDramaPage("/api/proto/v5/drama/search", {
            searchKeys: kw, page: String(page), pagesize: String(_pageSize)
        }, page));
    } catch (e) {
        return JSON.stringify({ list: [], page: page, pagecount: 0, limit: 0, total: 0 });
    }
}

function joinUrl(base, loc) {
    if (!loc) return base;
    if (loc.indexOf("http://") === 0 || loc.indexOf("https://") === 0) return loc;
    if (loc.indexOf("//") === 0) return base.substring(0, base.indexOf("://") + 1) + loc;
    const m = String(base).match(/^(https?:\/\/[^/]+)(\/.*)?$/);
    if (!m) return loc;
    const origin = m[1], path = m[2] || "/";
    if (loc.charAt(0) === "/") return origin + loc;
    const dir = path.substring(0, path.lastIndexOf("/") + 1);
    return origin + dir + loc;
}

function resolveRedirect(url, headers) {
    try {
        const r = httpReq(url, { method: "GET", headers: headers, redirect: 0, timeout: 7000 });
        const loc = r && r.headers && (r.headers.Location || r.headers.location);
        if (r && [301, 302, 303, 307, 308].indexOf(r.code) >= 0 && loc) return joinUrl(url, loc);
    } catch (e) {}
    return url;
}

function play(flag, id, vipFlags) {
    const header = { "User-Agent": UA };
    const sid = String(id === undefined || id === null ? "" : id).trim();
    if (!sid) return JSON.stringify({ parse: 0, url: "", header: header });
    let src, pathU;
    const sep = sid.indexOf(SEP_PLAY_ID);
    if (sep >= 0) {
        src = sid.substring(0, sep);
        pathU = sid.substring(sep + SEP_PLAY_ID.length);
    } else if (sid.indexOf("http") === 0) {
        return JSON.stringify({ parse: isOfficialLine(flag, sid) ? 1 : 0, url: sid, header: header });
    } else {
        src = String(flag || "").trim();
        pathU = sid;
    }
    try {
        const res = postProto("/api/proto/v5/videoUsableUrl", {
            vodPlayFrom: src,
            playUrl: quoteComponent(pathU)
        });
        if (!res[3]) return JSON.stringify({ parse: 0, url: "", header: header });
        const pp = pbParse(res[3][0]);
        let url = pbStrVal(pp, 1).trim();
        if (!url && pp[10]) url = pbStrVal(pp, 10).trim();
        for (const rawHeader of pp[6] || []) {
            const hm = pbParse(rawHeader);
            const hk = pbStrVal(hm, 1).trim();
            if (hk) header[hk] = pbStrVal(hm, 2).trim();
        }
        const direct = pbIntVal(pp, 5);
        const pathLower = url.split("?")[0].toLowerCase();
        if (url.indexOf("http") === 0 && (direct === 1 || pathLower.endsWith(".php"))) {
            url = resolveRedirect(url, header);
        }
        if (!url) return JSON.stringify({ parse: 0, url: "", header: header });
        return JSON.stringify({ parse: isOfficialLine(src, url) ? 1 : 0, url: url, header: header });
    } catch (e) {
        return JSON.stringify({ parse: 0, url: "", header: header });
    }
}

function getName() { return "小苹果APP"; }
function manualVideoCheck() { return false; }
function destroy() {}
function localProxy() { return null; }

const homeContent = home;
const homeVideoContent = homeVod;
const categoryContent = categoryJson;
const detailContent = detail;
const searchContent = search;
const playerContent = play;

export default {
    init, home, homeVod, category: categoryJson, detail, search, play,
    getName, isVideoFormat, manualVideoCheck, destroy, localProxy,
    homeContent, homeVideoContent, categoryContent, detailContent, searchContent, playerContent
};
