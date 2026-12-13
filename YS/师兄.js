// 师兄 APP TVBox Quick琉芸JS版 爬虫
// AES-128-CBC 加密请求 + Base64URL + RSA 播放响应解密

const DEFAULT_CFG = {
    host: 'http://app2.dsx.ac',
    version: '4.1.2',
    version_number: '4012',
    pk_id: 'com.suishenji.cdscc.zaad',
    build_time: '1793979269225',
    sign_md5: '1aeb3180604b9dc9b22ef9f6293f3b28',
    apk_length: '38769877',
    apk_path: '/data/app/com.suishenji.cdscc.zaad/base.apk',
    platform: 'android',
    platform_version: '16',
    user_agent: 'Dart/3.13 (dart:io)',
    token: '',
    timeout: 12,
    private_key: 'MIICdgIBADANBgkqhkiG9w0BAQEFAASCAmAwggJcAgEAAoGBAO9omsi+ys7fmBH3w1d0DfvRAQlj0wLB1BI3Xsb9WSiu4lEc1Me+XubnzTxaQPCBbnuZURerRrO981n9GhsQkDcWmtW+X1mpCllOWt8bbnWwKPsHqemRFxncDWE/d0nA9yrZn6nLVy/J7DJ3cVJlIs9bNLArqEiR8KVrAf1PNSLXAgMBAAECgYBGPn3z2q8s5cP7uaOSHFYiBZ/1PlniXDa6JY7ked9YJX/35qqz9LJps6evRpf5OTDOiRyXAkUbZedqBu5K9KArSGVyxp/Vym4b0siEVeM8qq9Gbf74lHPH+L+X/NmXemydwZHR1lU9PiLJVMsh8o6aAazkB8ijZcsNMyYZUSH36QJBAPvHq511Uz45lx5BtVSZClcUnqPRFSmNnRdjATikDzFTObemnGJU3eL/7VIPWtjEj9LvGP/WyX6gyo1zKc8BRtUCQQDza9oFnSmMHPkvrll/zMxcy3FeOTW0hctBhdIMbBmjJJyhlfTmBOvxwm8I91F05ydkSZ1yLuLhAjLxbjqs2fD7AkB/KOHQvW+UTqu22ULGfiCNyFkyrSc9/EqphBQa0ijmJX1R9nCm7Ou/eLgYKK8eKW/l/WGn3IeZT4XdGJu185QdAkBthqmivQRktuSoP5qlllCdsCxiaPtxLoI2CTBpxnoCngab7g0zMiO3s/Sh5CYSo69lwHnHVrFe7M5fM2nTPHzhAkEAiJETUvYFwCVKNGTYMzUg7v3QblqYXB+IhzcU37sHZOn6a46V5eJDadavIvuEmoxJHWTybi+1ZkN7LeUUg4ylCw=='
};
const CLASSES = [
    { type_id: 'home', type_name: '全部推荐' },
    { type_id: '1', type_name: '电影' },
    { type_id: '2', type_name: '剧集' },
    { type_id: '3', type_name: '综艺' },
    { type_id: '4', type_name: '动漫' }
];
const ROOTS = ['http://app2.dsx.ac', 'http://app.arkplansuk.com', 'http://app.zgwanyuan.com'];
const API_PATH = '/ndsx.php/v7/logs';
const MARKER = 'eGRkYXBwc2VjcmV0a2V5';
const PARSER_RSA_N = 'ef689ac8becacedf9811f7c357740dfbd1010963d302c1d412375ec6fd5928aee2511cd4c7be5ee6e7cd3c5a40f0816e7b995117ab46b3bdf359fd1a1b109037169ad5be5f59a90a594e5adf1b6e75b028fb07a9e9911719dc0d613f7749c0f72ad99fa9cb572fc9ec327771526522cf5b34b02ba84891f0a56b01fd4f3522d7';
const PARSER_RSA_P = 'fbc7ab9d75533e39971e41b554990a57149ea3d115298d9d17630138a40f315339b7a69c6254dde2ffed520f5ad8c48fd2ef18ffd6c97ea0ca8d7329cf0146d5';
const PARSER_RSA_Q = 'f36bda059d298c1cf92fae597fcccc5ccb715e3935b485cb4185d20c6c19a3249ca195f4e604ebf1c26f08f75174e72764499d722ee2e10232f16e3aacd9f0fb';
const PARSER_RSA_DP = '7f28e1d0bd6f944eabb6d942c67e208dc85932ad273dfc4aa984141ad228e6257d51f670a6ecebbf78b81828af1e296fe5fd61a7dc87994f85dd189bb5f3941d';
const PARSER_RSA_DQ = '6d86a9a2bd0464b6e4a83f9aa596509db02c6268fb712e8236093069c67a029e069bee0d333223b7b3f4a1e42612a3af65c079c756b15eecce5f3369d33c7ce1';
const PARSER_RSA_QI = '88911352f605c0254a3464d8333520eefdd06e5a985c1f88873714dfbb0764e9fa6b8e95e5e24369d6af22fb849a8c491d64f26e2fb566437b2de514838ca50b';
const VIDEO_EXT = ['.m3u8', '.mp4', '.mkv', '.mov', '.flv', '.avi', '.ts', '.mpd'];
let CFG = Object.assign({}, DEFAULT_CFG);
let GOOD_ROOT = '';
let NAV_CACHE = null;
let AES_KEY = null;
let RSA_PARAMS = null;
let ROUTES = Object.create(null);
let HOME_CACHE = null;

function text(value) {
    return value === null || value === undefined ? '' : String(value);
}

function utf8enc(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
            c = 0x10000 + ((c & 0x3ff) << 10) + (str.charCodeAt(++i) & 0x3ff);
            out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

function utf8dec(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length;) {
        const c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xe0 && i < bytes.length) out += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
        else if (c < 0xf0 && i + 1 < bytes.length) {
            out += String.fromCharCode(((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        } else if (i + 2 < bytes.length) {
            const cp = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            const n = cp - 0x10000;
            out += String.fromCharCode(0xd800 + (n >> 10), 0xdc00 + (n & 0x3ff));
        }
    }
    return out;
}

const B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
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
    const rev = Object.create(null);
    for (let i = 0; i < 64; i++) rev[B64C[i]] = i;
    str = text(str).replace(/[^A-Za-z0-9+/]/g, '');
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < str.length; i++) {
        acc = (acc << 6) | rev[str[i]];
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((acc >> bits) & 255);
        }
    }
    return out;
}

function hexdec(str) {
    const out = [];
    str = text(str).replace(/[^0-9a-fA-F]/g, '');
    for (let i = 0; i + 1 < str.length; i += 2) out.push(parseInt(str.substr(i, 2), 16));
    return out;
}

function hexenc(bytes) {
    let out = '';
    for (const b of bytes) out += ('0' + b.toString(16)).slice(-2);
    return out;
}

const MD5K = [0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391];
const MD5S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
function md5Bytes(bytes) {
    const msg = bytes.slice();
    const lenLo = (bytes.length * 8) >>> 0;
    const lenHi = Math.floor(bytes.length / 0x20000000) >>> 0;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 0; i < 4; i++) msg.push((lenLo >>> (8 * i)) & 255);
    for (let i = 0; i < 4; i++) msg.push((lenHi >>> (8 * i)) & 255);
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
            const tmp = D;
            D = C; C = B;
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

function md5Raw(str) {
    if (typeof md5X === 'function') {
        try {
            const value = md5X(str);
            if (/^[0-9a-fA-F]{32}$/.test(value)) return hexdec(value);
        } catch (e) {}
    }
    return md5Bytes(utf8enc(str));
}

const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const RCON = [0,1,2,4,8,16,32,64,128,27,54];
function xtime(x) { x <<= 1; return x & 256 ? (x ^ 0x11b) & 255 : x; }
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
function aesMix(s) {
    for (let c = 0; c < 4; c++) {
        const a = [s[4 * c], s[1 + 4 * c], s[2 + 4 * c], s[3 + 4 * c]];
        s[4 * c] = xtime(a[0]) ^ (xtime(a[1]) ^ a[1]) ^ a[2] ^ a[3];
        s[1 + 4 * c] = a[0] ^ xtime(a[1]) ^ (xtime(a[2]) ^ a[2]) ^ a[3];
        s[2 + 4 * c] = a[0] ^ a[1] ^ xtime(a[2]) ^ (xtime(a[3]) ^ a[3]);
        s[3 + 4 * c] = (xtime(a[0]) ^ a[0]) ^ a[1] ^ a[2] ^ xtime(a[3]);
    }
}
function aesEncBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, 0);
    for (let r = 1; r < ek.Nr; r++) { aesSub(s); aesShift(s); aesMix(s); aesAddRK(s, ek.w, r); }
    aesSub(s); aesShift(s); aesAddRK(s, ek.w, ek.Nr);
    return s;
}
function aesCbcEnc(key, iv, bytes) {
    const ek = aesKeyExp(key), out = [];
    const n = 16 - (bytes.length % 16), data = bytes.slice();
    for (let i = 0; i < n; i++) data.push(n);
    let prev = iv.slice();
    for (let off = 0; off < data.length; off += 16) {
        const block = [];
        for (let i = 0; i < 16; i++) block.push(data[off + i] ^ prev[i]);
        prev = aesEncBlock(ek, block);
        for (const b of prev) out.push(b);
    }
    return out;
}

const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];
function aesInvSub(s) { for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]]; }
function aesInvShift(s) {
    for (let r = 1; r < 4; r++) {
        const t = [];
        for (let c = 0; c < 4; c++) t.push(s[r + 4 * ((c - r + 4) % 4)]);
        for (let c = 0; c < 4; c++) s[r + 4 * c] = t[c];
    }
}
function aesInvMix(s) {
    const m9 = x => xtime(xtime(xtime(x))) ^ x;
    const m11 = x => xtime(xtime(xtime(x))) ^ xtime(x) ^ x;
    const m13 = x => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ x;
    const m14 = x => xtime(xtime(xtime(x))) ^ xtime(xtime(x)) ^ xtime(x);
    for (let c = 0; c < 4; c++) {
        const a = [s[4*c], s[1+4*c], s[2+4*c], s[3+4*c]];
        s[4*c] = m14(a[0]) ^ m11(a[1]) ^ m13(a[2]) ^ m9(a[3]);
        s[1+4*c] = m9(a[0]) ^ m14(a[1]) ^ m11(a[2]) ^ m13(a[3]);
        s[2+4*c] = m13(a[0]) ^ m9(a[1]) ^ m14(a[2]) ^ m11(a[3]);
        s[3+4*c] = m11(a[0]) ^ m13(a[1]) ^ m9(a[2]) ^ m14(a[3]);
    }
}
function aesDecBlock(ek, block) {
    const s = block.slice();
    aesAddRK(s, ek.w, ek.Nr);
    for (let r = ek.Nr - 1; r >= 1; r--) { aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, r); aesInvMix(s); }
    aesInvShift(s); aesInvSub(s); aesAddRK(s, ek.w, 0);
    return s;
}
function aesCbcDec(key, iv, bytes) {
    const ek = aesKeyExp(key), out = [];
    let prev = iv.slice();
    for (let off = 0; off + 16 <= bytes.length; off += 16) {
        const block = bytes.slice(off, off + 16), dec = aesDecBlock(ek, block);
        for (let i = 0; i < 16; i++) out.push(dec[i] ^ prev[i]);
        prev = block;
    }
    if (!out.length) return [];
    const pad = out[out.length - 1];
    if (pad >= 1 && pad <= 16 && pad <= out.length) {
        let valid = true;
        for (let i = out.length - pad; i < out.length; i++) if (out[i] !== pad) valid = false;
        if (valid) return out.slice(0, out.length - pad);
    }
    return out;
}

function derReadLen(b, p) {
    let len = b[p.i++];
    if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | b[p.i++]; }
    return len;
}
function derReadTLV(b, p) {
    const tag = b[p.i++], len = derReadLen(b, p), val = b.slice(p.i, p.i + len);
    p.i += len;
    return { tag: tag, val: val };
}
function derIntBytes(v) { let i = 0; while (i + 1 < v.length && v[i] === 0) i++; return v.slice(i); }
function rsaPrivParams(b64der) {
    const der = b64dec(b64der), p = { i: 0 };
    const seq = derReadTLV(der, p).val, q = { i: 0 };
    derReadTLV(seq, q);
    const t2 = derReadTLV(seq, q);
    let inner;
    if (t2.tag === 0x30) {
        const oct = derReadTLV(seq, q).val, p2 = { i: 0 };
        inner = derReadTLV(oct, p2).val;
    } else if (t2.tag === 0x04) {
        const p2 = { i: 0 };
        inner = derReadTLV(t2.val, p2).val;
    } else inner = seq;
    const r = { i: 0 };
    derReadTLV(inner, r);
    const n = derIntBytes(derReadTLV(inner, r).val);
    const ev = derIntBytes(derReadTLV(inner, r).val);
    let e = 0;
    for (const b of ev) e = (e << 8) | b;
    const d = derIntBytes(derReadTLV(inner, r).val);
    return { n: n, d: d, e: e || 65537 };
}
function bnCmp(a, b) {
    let i = Math.max(a.length, b.length);
    while (i-- > 0) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) return x > y ? 1 : -1; }
    return 0;
}
function bnSub(a, b) {
    const out = [];
    let borrow = 0;
    for (let i = 0; i < a.length; i++) {
        let d = (a[i] || 0) - (b[i] || 0) - borrow;
        if (d < 0) { d += 65536; borrow = 1; } else borrow = 0;
        out.push(d);
    }
    while (out.length > 1 && out[out.length - 1] === 0) out.pop();
    return out.length ? out : [0];
}
function bnMul(a, b) {
    const out = new Array(a.length + b.length + 1);
    for (let i = 0; i < out.length; i++) out[i] = 0;
    for (let i = 0; i < a.length; i++) {
        let carry = 0;
        for (let j = 0; j < b.length; j++) {
            const t = a[i] * b[j] + out[i + j] + carry;
            out[i + j] = t & 0xffff;
            carry = Math.floor(t / 65536);
        }
        let k = i + b.length;
        while (carry > 0) {
            const t = out[k] + carry;
            out[k] = t & 0xffff;
            carry = Math.floor(t / 65536);
            k++;
        }
    }
    while (out.length > 1 && out[out.length - 1] === 0) out.pop();
    return out;
}
function bnBitLen(a) {
    let i = a.length - 1;
    while (i > 0 && a[i] === 0) i--;
    let w = a[i], bits = i * 16;
    while (w) { bits++; w >>= 1; }
    return bits;
}
function bnMod(x, m) {
    let rem = [0];
    const bits = bnBitLen(x);
    for (let i = bits - 1; i >= 0; i--) {
        let carry = 0;
        for (let j = 0; j < rem.length; j++) {
            const v = (rem[j] << 1) | carry;
            rem[j] = v & 0xffff;
            carry = v >> 16;
        }
        if (carry) rem.push(carry);
        if (((x[i >> 4] || 0) >> (i & 15)) & 1) rem[0] |= 1;
        if (bnCmp(rem, m) >= 0) rem = bnSub(rem, m);
    }
    return rem;
}
function biFromBytes(be) {
    const a = [];
    let cur = 0, bits = 0;
    for (let i = be.length - 1; i >= 0; i--) {
        cur |= be[i] << bits;
        bits += 8;
        if (bits >= 16) { a.push(cur & 0xffff); cur >>= 16; bits -= 16; }
    }
    if (bits > 0) a.push(cur);
    return a.length ? a : [0];
}
function biToBytes(a, k) {
    const out = [];
    let cur = 0, bits = 0, idx = 0;
    while (out.length < k) {
        while (bits < 8 && idx < a.length) { cur |= a[idx++] << bits; bits += 16; }
        out.unshift(cur & 255);
        cur >>= 8;
        bits -= 8;
    }
    return out;
}
function biModPow(b, e, m) {
    b = bnMod(b, m);
    let r = [1];
    if (typeof e === 'number') {
        while (e > 0) {
            if (e & 1) r = bnMod(bnMul(r, b), m);
            b = bnMod(bnMul(b, b), m);
            e >>= 1;
        }
        return r;
    }
    const bits = bnBitLen(e);
    for (let i = bits - 1; i >= 0; i--) {
        r = bnMod(bnMul(r, r), m);
        if (((e[i >> 4] || 0) >> (i & 15)) & 1) r = bnMod(bnMul(r, b), m);
    }
    return r;
}
function rsaModDecrypt(pp, cipherBytes, usePublic) {
    const n = biFromBytes(pp.n), k = pp.n.length;
    const c = biFromBytes(cipherBytes);
    if (bnCmp(c, n) >= 0) return [];
    const exponent = usePublic ? pp.e : biFromBytes(pp.d);
    const em = biToBytes(biModPow(c, exponent, n), k);
    if (em[0] !== 0 || em[1] !== (usePublic ? 1 : 2)) return [];
    let i = 2;
    while (i < em.length && em[i] !== 0) i++;
    if (i >= em.length) return [];
    return em.slice(i + 1);
}
function usefulPlain(value) {
    const s = text(value).trim();
    return s.indexOf('{') === 0 || s.indexOf('[') === 0 || s.indexOf('http') === 0;
}
function rsaDecrypt(value) {
    try {
        if (!/^[0-9a-fA-F]+$/.test(value) || value.length % 2) return '';
        if (!RSA_PARAMS) RSA_PARAMS = rsaPrivParams(CFG.private_key);
        const cipherBytes = hexdec(value);
        let fallback = '';
        for (let mode = 0; mode < 2; mode++) {
            const bytes = rsaModDecrypt(RSA_PARAMS, cipherBytes, mode === 1);
            if (!bytes.length) continue;
            const plain = utf8dec(bytes).trim();
            if (usefulPlain(plain)) return plain;
            if (!fallback) fallback = plain;
        }
        return fallback;
    } catch (e) {
        return '';
    }
}

function getAesKey() {
    if (!AES_KEY) AES_KEY = md5Raw(CFG.build_time + '^~!@#[-' + CFG.pk_id);
    return AES_KEY;
}
function requestBody(method, data) {
    const bodyData = Object.assign({}, data || {});
    bodyData.token = CFG.token || '';
    const payload = { method: method, data: bodyData, csrf: Date.now() };
    const iv = [];
    for (let i = 0; i < 16; i++) iv.push(Math.floor(Math.random() * 256));
    const encrypted = aesCbcEnc(getAesKey(), iv, utf8enc(JSON.stringify(payload)));
    return b64enc(iv.concat(encrypted)).replace(/=+$/g, '');
}
function appHeaders() {
    return {
        'User-Agent': CFG.user_agent,
        'Content-Type': 'text/plain',
        'version': CFG.version,
        'version-number': CFG.version_number,
        'pk-id': CFG.pk_id,
        'build-time': CFG.build_time,
        'platform': CFG.platform,
        'platform-version': CFG.platform_version
    };
}
function aesPacketFromBase64(s) {
    const raw = b64dec(s);
    if (raw.length < 32 || raw.length % 16) throw new Error('bad aes packet');
    return JSON.parse(utf8dec(aesCbcDec(getAesKey(), raw.slice(0, 16), raw.slice(16))));
}
function unpackResponse(content) {
    let s = text(content).trim();
    if (!s) throw new Error('empty body');
    if (s.charAt(0) === '{' || s.charAt(0) === '[') return JSON.parse(s);
    const pos = s.indexOf(MARKER);
    if (pos >= 0) {
        if (s.indexOf(MARKER, pos + MARKER.length) >= 0) throw new Error('repeated marker');
        const prefix = s.substring(0, pos), tail = s.substring(pos + MARKER.length);
        const count = parseInt(utf8dec(b64dec(tail)), 10);
        const left = utf8dec(b64dec(prefix.substring(0, count)));
        if (!/^(?:0x\d+)+$/.test(left)) throw new Error('bad envelope');
        const values = [];
        const re = /0x(\d+)/g;
        let m;
        while ((m = re.exec(left))) values.push(parseInt(m[1], 10));
        values.reverse();
        const right = b64dec(prefix.substring(count));
        const out = new Array(values.length + right.length);
        for (let i = 0; i < values.length; i++) {
            const delta = i % 2 === 0 ? 11 : (i % 3 === 0 ? 4 : (i % 5 === 0 ? 2 : 3));
            out[i] = (values[i] - delta) & 255;
        }
        for (let i = 0; i < right.length; i++) out[values.length + i] = right[i];
        const raw = out;
        return JSON.parse(utf8dec(aesCbcDec(getAesKey(), raw.slice(0, 16), raw.slice(16))));
    }
    return aesPacketFromBase64(s);
}
function rootPool() {
    const base = text(CFG.host).replace(/\/+$/, '');
    if (ROOTS.indexOf(base) < 0) return [base];
    const pool = [];
    if (GOOD_ROOT && pool.indexOf(GOOD_ROOT) < 0) pool.push(GOOD_ROOT);
    for (const r of [base].concat(ROOTS)) if (pool.indexOf(r) < 0) pool.push(r);
    return pool.slice(0, 2);
}
function api(method, data) {
    // 兼容同步 QuickJS：按顺序尝试，任意一个域名成功即返回其 data。
    const roots = rootPool();
    let lastError = '';
    for (const root of roots) {
        try {
            const res = req(root + API_PATH, {
                method: 'POST', headers: appHeaders(), body: requestBody(method, data),
                timeout: (CFG.timeout || 12) * 1000
            });
            const code = res && res.code !== undefined ? parseInt(res.code, 10) : 200;
            if (code === 401 || code === 403) { lastError = 'HTTP ' + code; continue; }
            if (code !== 200) { lastError = 'HTTP ' + code; continue; }
            const json = unpackResponse(res && res.content);
            if (parseInt(json.code, 10) === 1 && json.data !== undefined) {
                GOOD_ROOT = root;
                return json.data;
            }
            lastError = 'code=' + json.code;
        } catch (e) { lastError = text(e); }
    }
    return null;
}
function searchList(wd, pg, tid) {
    const data = { text: text(wd), pg: parseInt(pg, 10) || 1 };
    if (text(tid).trim()) data.tid = parseInt(tid, 10) || tid;
    return api('search', data);
}
function cardToVod(card) {
    const id = text(card && card.vod_id), name = text(card && card.vod_name);
    if (!id || !name) return null;
    return {
        vod_id: id,
        vod_name: name,
        vod_pic: text(card.vod_pic),
        vod_remarks: text(card.vod_remarks) || text(card.vod_year)
    };
}
function cleanHtml(v) { return text(v).replace(/<[^>]+>/g, '').trim(); }
function responseCards(res) {
    const cards = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
    const list = [], seen = Object.create(null);
    for (const card of cards) {
        const vod = cardToVod(card);
        if (vod && !seen[vod.vod_id]) { seen[vod.vod_id] = 1; list.push(vod); }
    }
    return list;
}
function emptyList() {
    return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 20, total: 0 });
}
function truthy(value) {
    if (typeof value === 'boolean') return value;
    const s = text(value).trim().toLowerCase();
    return s === 'true' || s === '1';
}
function isVideoFormat(url) {
    const lower = text(url).toLowerCase();
    for (const ext of VIDEO_EXT) if (lower.indexOf(ext) >= 0) return true;
    return false;
}
function bnAddRaw(a, b) {
    const out = [], n = Math.max(a.length, b.length);
    let carry = 0;
    for (let i = 0; i < n; i++) {
        const v = (a[i] || 0) + (b[i] || 0) + carry;
        out.push(v & 0xffff); carry = Math.floor(v / 65536);
    }
    if (carry) out.push(carry);
    return out;
}
function bnSubMod(a, b, m) {
    if (bnCmp(a, b) >= 0) return bnSub(a, b);
    return bnSub(bnAddRaw(a, m), b);
}
function parserRsaDecode(content) {
    const s = text(content).trim();
    if (!s) return null;
    if (s.charAt(0) === '{' || s.charAt(0) === '[') return JSON.parse(s);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length > 5500) return null;
    const raw = b64dec(s);
    if (!raw.length || raw.length % 128 || raw.length > 128 * 32) return null;
    const p = biFromBytes(hexdec(PARSER_RSA_P));
    const q = biFromBytes(hexdec(PARSER_RSA_Q));
    const dp = biFromBytes(hexdec(PARSER_RSA_DP));
    const dq = biFromBytes(hexdec(PARSER_RSA_DQ));
    const qi = biFromBytes(hexdec(PARSER_RSA_QI));
    const chunks = [];
    for (let at = 0; at < raw.length; at += 128) {
        const cipher = raw.slice(at, at + 128);
        const c = biFromBytes(cipher);
        const m1 = biModPow(c, dp, p), m2 = biModPow(c, dq, q);
        const h = bnMod(bnMul(qi, bnSubMod(m1, m2, p)), p);
        const em = biToBytes(bnAddRaw(m2, bnMul(q, h)), 128);
        if (em[0] !== 0 || em[1] !== 2) throw new Error('rsa padding');
        let i = 2;
        while (i < em.length && em[i] !== 0) i++;
        if (i >= em.length) throw new Error('rsa separator');
        for (let j = i + 1; j < em.length; j++) chunks.push(em[j]);
    }
    let decoded = utf8dec(chunks);
    try { decoded = decodeURIComponent(decoded); } catch (e) {}
    return JSON.parse(decoded);
}
function pickPlayBody(body) {
    const found = [];
    function walk(v, depth) {
        if (depth > 6 || found.length >= 12 || !v) return;
        if (typeof v === 'string') {
            if (v.indexOf('http') === 0) found.push(v);
            return;
        }
        if (Array.isArray(v)) {
            for (const item of v.slice(0, 12)) walk(item, depth + 1);
            return;
        }
        if (typeof v !== 'object') return;
        if (v.code !== undefined && v.code !== null) {
            const code = parseInt(text(v.code), 10);
            if (!isNaN(code) && code !== 1 && code !== 200) return;
        }
        const keys = ['url', 'play_url', 'playUrl', 'm3u8', 'src', 'data', 'result', 'video', 'play', 'source', 'sources', 'urls'];
        for (const k of keys) if (v[k] !== undefined) walk(v[k], depth + 1);
    }
    walk(body, 0);
    return found.length ? found[0] : '';
}
function parseDecryptedResponse(content) {
    try {
        const body = parserRsaDecode(content);
        return body === null ? '' : pickPlayBody(body);
    } catch (e) {
        // 某些旧线路仍使用旧 RSA 信封，保留回退。
        try {
            const plain = rsaDecrypt(content).trim();
            if (plain) return pickPlayBody(JSON.parse(plain));
        } catch (e2) {}
    }
    return '';
}
function resolveViaParse(route, url) {
    const encoded = encodeURIComponent(url);
    const apis = [], seen = Object.create(null);
    const values = (text(route.parse_api).replace(/\\n/g, '\n') + '\n' + text(route.extra_parse_api).replace(/\\n/g, '\n')).split('\n');
    for (let item of values) {
        item = text(item).trim();
        if (!item || item.indexOf('http') !== 0 || seen[item]) continue;
        seen[item] = true;
        let addr;
        if (/#url|\{\{url\}\}|\{url\}|%s/.test(item)) {
            addr = item.replace(/#url|\{\{url\}\}|\{url\}|%s/g, encoded);
        } else {
            addr = item + (item.indexOf('?') >= 0 ? '&' : '?') + 'url=' + encoded;
        }
        apis.push(addr);
        if (apis.length >= 2) break;
    }
    for (const apiUrl of apis) {
        try {
            const res = req(apiUrl, {
                headers: { 'User-Agent': CFG.user_agent, Accept: 'application/json,text/plain;q=0.9' },
                timeout: (CFG.timeout || 12) * 1000
            });
            const content = res && res.content !== undefined ? text(res.content).trim() : '';
            if (content.indexOf('#EXTM3U') === 0) return (res.url || apiUrl);
            const playUrl = parseDecryptedResponse(content);
            if (playUrl) return playUrl;
        } catch (e) {}
    }
    return '';
}

function init(ext) {
    CFG = Object.assign({}, DEFAULT_CFG);
    if (ext && typeof ext === 'object') CFG = Object.assign(CFG, ext);
    else if (text(ext).trim()) {
        try { CFG = Object.assign(CFG, JSON.parse(text(ext))); } catch (e) {}
    }
    CFG.host = text(CFG.host || CFG.base || DEFAULT_CFG.host).trim().replace(/[`]/g, '').replace(/\/+$/, '');
    CFG.token = text(CFG.token);
    AES_KEY = null;
    RSA_PARAMS = null;
    ROUTES = Object.create(null);
    HOME_CACHE = null;
    GOOD_ROOT = '';
    NAV_CACHE = null;
}
function getHomeList() {
    if (HOME_CACHE && Date.now() - HOME_CACHE.time < 300000) return HOME_CACHE.list;
    const data = api('index_recommend') || {};
    const rows = [];
    const blocks = Array.isArray(data.videos) ? data.videos : [];
    for (const block of blocks) if (block && Array.isArray(block.vlist)) rows.push.apply(rows, block.vlist);
    const list = responseCards(rows);
    HOME_CACHE = { time: Date.now(), list: list };
    return list;
}
function fetchNav() {
    if (NAV_CACHE) return NAV_CACHE;
    const classes = [{ type_id: 'home', type_name: '全部推荐' }];
    const rows = api('nav');
    for (const n of (Array.isArray(rows) ? rows : [])) {
        const tid = text(n.type_id), name = cleanHtml(n.type_name);
        if (/^\d+$/.test(tid) && name && name !== '直播') classes.push({ type_id: tid, type_name: name });
    }
    NAV_CACHE = classes;
    return classes;
}
function home(filter) {
    let classes = CLASSES;
    try { classes = fetchNav(); } catch (e) {}
    const result = { class: classes };
    if (filter) result.filters = {};
    try { result.list = getHomeList(); } catch (e) { result.list = []; }
    return JSON.stringify(result);
}
function homeVod() {
    try { return JSON.stringify({ list: getHomeList() }); } catch (e) { return JSON.stringify({ list: [] }); }
}
function category(tid, pg, filter, extend) {
    const page = parseInt(pg, 10) || 1;
    if (text(tid) === 'home') {
        const list = getHomeList();
        return JSON.stringify({ list, page: 1, pagecount: 1, limit: list.length, total: list.length });
    }
    if (text(tid).indexOf('rec:') === 0) {
        const rows = api('index_recommend_video_list', { recommend_id: parseInt(text(tid).substring(4), 10), pg: page });
        const list = responseCards(rows);
        return JSON.stringify({ list, page, pagecount: list.length >= 21 ? 9999 : page, limit: 21, total: list.length });
    }
    const ex = extend && typeof extend === 'object' ? extend : {};
    let order = text(ex['排序'] || ex.order || '');
    const orderMap = { '最新': 'time', '最热': 'hits', '热度': 'hits', '评分': 'score' };
    if (orderMap[order]) order = orderMap[order];
    if (['time', 'hits', 'score'].indexOf(order) < 0) order = '';
    const rows = api('video_list', {
        tid: parseInt(tid, 10), pg: page,
        'class': text(ex['类型'] || ex['class'] || ''), area: text(ex['地区'] || ex.area || ''),
        lang: text(ex['语言'] || ex.lang || ''), year: text(ex['年份'] || ex.year || ''), order
    });
    const list = responseCards(rows);
    return JSON.stringify({
        list, page, pagecount: list.length >= 21 ? 9999 : page,
        limit: 21, total: list.length >= 21 ? 9999 : list.length
    });
}
function search(wd, quick, pg) {
    const res = searchList(wd, pg || 1, '');
    return JSON.stringify({ list: responseCards(res) });
}
function detail(ids) {
    const id = text(Array.isArray(ids) ? ids[0] : ids).trim();
    if (!id) return emptyList();
    const res = api('video_detail', {
        id: parseInt(id, 10) || id,
        sign_md5: CFG.sign_md5,
        apk_path: CFG.apk_path || '',
        apk_length: CFG.apk_length
    });
    const info = res && res.vod_info;
    if (!info || typeof info !== 'object') return emptyList();

    ROUTES = Object.create(null);
    const groups = [], seenCode = Object.create(null);
    const players = Array.isArray(info.vod_url_with_player) ? info.vod_url_with_player : [];
    for (const player of players) {
        if (!player || typeof player !== 'object') continue;
        const code = text(player.code), name = text(player.name).replace(/[$#]/g, '').trim();
        const raw = text(player.url) || text(player.urls);
        if (!code || !name || !raw || seenCode[code]) continue;
        seenCode[code] = 1;
        const episodes = [], labels = Object.create(null);
        for (const part of raw.split('#')) {
            const pos = part.indexOf('$');
            if (pos < 1) continue;
            const title = part.substring(0, pos).trim(), origin = part.substring(pos + 1).trim();
            if (!title || !origin || labels[title]) continue;
            labels[title] = 1;
            let token = origin;
            if (!(isVideoFormat(origin) && origin.toLowerCase().indexOf('http') === 0)) {
                // 每集独立保存解析上下文，播放时不依赖详情页内存或线路下标。
                token = b64enc(utf8enc(JSON.stringify({
                    c: code, u: origin, p: text(player.parse_api),
                    x: text(player.extra_parse_api), s: truthy(player.parse_secret)
                })));
            }
            episodes.push({ title, origin, token });
        }
        if (episodes.length) groups.push({ name, code, player, episodes });
    }
    groups.sort(function (a, b) {
        const da = isVideoFormat(a.episodes[0].origin) && a.episodes[0].origin.indexOf('http') === 0 ? 0 : 1;
        const db = isVideoFormat(b.episodes[0].origin) && b.episodes[0].origin.indexOf('http') === 0 ? 0 : 1;
        return da - db;
    });
    const from = [], urls = [];
    for (const g of groups) {
        from.push(g.name);
        urls.push(g.episodes.map(ep => ep.title + '$' + ep.token).join('#'));
        ROUTES[g.name] = {
            code: g.code, parse_api: text(g.player.parse_api),
            extra_parse_api: text(g.player.extra_parse_api), parse_secret: truthy(g.player.parse_secret)
        };
    }
    if (!from.length) return emptyList();
    const vod = {
        vod_id: text(info.vod_id) || id,
        vod_name: text(info.vod_name),
        vod_pic: text(info.vod_pic),
        vod_content: '【琉🔹芸❤广告勿信👉剧情】📢\n' + cleanHtml(info.vod_content),
        vod_remarks: cleanHtml(info.vod_remarks) || cleanHtml(info.vod_state),
        vod_year: text(info.vod_year),
        vod_area: cleanHtml(info.vod_area),
        vod_lang: cleanHtml(info.vod_lang),
        vod_class: cleanHtml(info.vod_class),
        vod_actor: cleanHtml(info.vod_actor),
        vod_director: cleanHtml(info.vod_director),
        vod_play_from: from.join('$$$'),
        vod_play_url: urls.join('$$$')
    };
    return JSON.stringify({ list: [vod] });
}
function play(flag, id, vipFlags) {
    const token = text(id).trim();
    const headers = { 'User-Agent': CFG.user_agent };
    if (token.toLowerCase().indexOf('http') === 0 && isVideoFormat(token)) {
        return JSON.stringify({ parse: 0, url: token, header: headers });
    }
    let box = null;
    try {
        const json = utf8dec(b64dec(token));
        if (json.charAt(0) === '{') box = JSON.parse(json);
    } catch (e) {}
    let origin = box ? text(box.u) : token;
    const route = box ? {
        code: text(box.c), parse_api: text(box.p), extra_parse_api: text(box.x), parse_secret: !!box.s
    } : ROUTES[text(flag)];
    if (origin.toLowerCase().indexOf('http') === 0 && isVideoFormat(origin)) {
        return JSON.stringify({ parse: 0, url: origin, header: headers });
    }
    let resolved = '';
    if (route && origin) {
        if (route.parse_secret) {
            const data = api('secret_parse_api_url', { url: origin, player_code: route.code });
            resolved = data ? pickPlayBody(data) : '';
        } else resolved = resolveViaParse(route, origin);
    }
    if (resolved) {
        const result = { parse: 0, url: resolved, header: headers };
        if (resolved.toLowerCase().indexOf('.m3u8') >= 0) result.format = 'application/x-mpegURL';
        return JSON.stringify(result);
    }
    // 与 Python 版一致：失败时保留原始页地址，交给宿主解析，而不是返回空串。
    return JSON.stringify({ parse: 1, url: origin || token, header: headers });
}

const spider = { init, home, homeVod, category, detail, search, play };
export function __jsEvalReturn() { return spider; }
export default spider;
