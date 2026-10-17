// APP99 TVBox QuickJS 爬虫（由 XB/app99.py 转换）
// API 型爬虫，ext 需配置 host/appkey/name/buildSignature/buildNumber/versionName/package 等
// 协议：AES-CBC(uuid 派生 key, iv 前置) + base64 传输，可选 zlib 压缩；SHA-256 签名
// 播放链：源 type!=0 → 站点自带 parser_api 串行解析 → 成功 parse:0；失败 parse:1 内置嗅探；type==0 直链

let host = '', appkey = '', appName = '', buildSignature = '', buildNumber = '', versionName = '', pkg = '';
let ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
let apiVersion = '0b4328287a5d953e', loginPath = '/app/log', uuid = '', token = '';
let playerConfig = {}, parserApis = [], categories = [], playOrder = [];

const DEFAULT_CLASSES = [
  { type_id: '1', type_name: '剧集' },
  { type_id: '2', type_name: '电影' },
  { type_id: '3', type_name: '综艺' },
  { type_id: '4', type_name: '动漫' },
  { type_id: '5', type_name: '短剧' },
];

const GLOBAL_PLAY_ORDER = [
  '蓝光4K', '4K蓝光', '真4K', '超清4K', '4K', 'UHD',
  '臻影4K', '鲸宝4K', '咕噜4K', '菲乐4K', '候补4K', '炫彩4K', 'JD4K',
  '蓝光原盘', '蓝光Remux', '蓝光',
  'NB蓝光', 'YY蓝光', 'YD蓝光', 'JD蓝光', '企鹅蓝光A',
  '蓝光①', '蓝光②', '蓝光③', '蓝光④',
  '蓝光1', '蓝光2', '蓝光3', '蓝光4',
  '超清', '高清', 'HD', 'H265', 'HEVC',
  '鲸宝2K', '精品2K', '2K',
  '专线1', '专线2', '专线3', '专线4',
  '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊',
  '采集', '采集A', '采集B', '采集C',
  '备用1', '备用2', '备用3', '备用4', '海外'
];

const SITE_PLAY_ORDERS = {
  '咕噜咕噜': ['咕噜4K', '菲乐4K', '鲸宝4K', '鲸宝2K', '精品2K', '蚂蚁', '☆讯飞☆', '☆奇趣☆', '☆果汁☆', '☆酷萌☆', '臻影4K', '咖啡', '量子', '非凡', '暴风', '小熊', '海外'],
  '剧圈圈': ['咕噜4K', '菲乐4K', 'JD4K', 'NB蓝光', 'YY蓝光', 'YD蓝光', 'JD蓝光', '4K', '蓝光', '高清', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊'],
  '顾我追剧': ['JD4K', '蓝光④', '蓝光③', '蓝光②', '蓝光①', '蓝光', '高清③', '高清②', '高清①', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊', '采集', '备用1', '备用2', '备用3', '备用4'],
  '追番达人': ['臻彩4K', '候补4K', '企鹅蓝光A', '专线1', '专线2', '专线3', '专线4', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊', '备用1', '备用2', '备用3', '备用4'],
  '听心视频': ['4K', '蓝光', '超清', '高清', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊', '采集', '备用1', '备用2'],
  '双子星动漫': ['4K', '蓝光', '超清', '高清', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊', '采集', '备用1', '备用2'],
  '小橙子': ['JD4K', '4k', '蓝光④', '蓝光③', '蓝光②', '蓝光①', '蓝光', '高清③', '高清②', '高清①', '蚂蚁', '咖啡', '量子', '非凡', '暴风', '小熊', '采集', '备用1', '备用2', '备用3', '备用4']
};

// ================= 基础工具 =================
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2] + B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[b2 & 63] : '=';
  }
  return out;
}
function b64decode(str) {
  const rev = {};
  for (let i = 0; i < 64; i++) rev[B64_CHARS[i]] = i;
  const clean = String(str).replace(/[^A-Za-z0-9+/=]/g, '');
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = rev[clean[i]] || 0, c1 = rev[clean[i + 1]] || 0;
    const c2 = clean[i + 2] === '=' ? 0 : (rev[clean[i + 2]] || 0);
    const c3 = clean[i + 3] === '=' ? 0 : (rev[clean[i + 3]] || 0);
    out.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== '=') out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (clean[i + 3] !== '=') out.push(((c2 & 3) << 6) | c3);
  }
  return out;
}
function utf8Encode(s) {
  const out = [];
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      const c2 = s.charCodeAt(i + 1);
      if (c2 >= 0xDC00 && c2 <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00); i++; }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
    else if (c < 0x10000) { out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    else { out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return out;
}
function utf8Decode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) s += String.fromCharCode(b);
    else if (b < 0xE0) {
      const b2 = bytes[++i] || 0;
      s += String.fromCharCode(((b & 31) << 6) | (b2 & 63));
    } else if (b < 0xF0) {
      const b2 = bytes[++i] || 0, b3 = bytes[++i] || 0;
      s += String.fromCharCode(((b & 15) << 12) | ((b2 & 63) << 6) | (b3 & 63));
    } else {
      const b2 = bytes[++i] || 0, b3 = bytes[++i] || 0, b4 = bytes[++i] || 0;
      let cp = ((b & 7) << 18) | ((b2 & 63) << 12) | ((b3 & 63) << 6) | (b4 & 63);
      cp -= 0x10000;
      s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
    }
  }
  return s;
}
function randomBytes(n) {
  const b = [];
  for (let i = 0; i < n; i++) b.push(Math.floor(Math.random() * 256));
  return b;
}
function genUuid() {
  let h = '';
  for (let i = 0; i < 32; i++) h += '0123456789abcdef'[Math.floor(Math.random() * 16)];
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

// ================= SHA-256 =================
function sha256hex(msg) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bytes = utf8Encode(msg);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
  function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
  for (let off = 0; off < bytes.length; off += 64) {
    const w = new Array(64);
    for (let t = 0; t < 16; t++) w[t] = ((bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3]) >>> 0;
    for (let t = 16; t < 64; t++) {
      const s0 = (rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) >>> 0;
      const s1 = (rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(x => ('00000000' + x.toString(16)).slice(-8)).join('');
}

// ================= AES（CBC，支持 128/192/256 加解密） =================
const AES_SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16
];
const AES_INV_SBOX = new Array(256);
for (let i = 0; i < 256; i++) AES_INV_SBOX[AES_SBOX[i]] = i;
function aesMul(a, b) {
  let r = 0;
  while (b) { if (b & 1) r ^= a; a = ((a << 1) ^ ((a & 0x80) ? 0x11b : 0)) & 0xff; b >>= 1; }
  return r;
}
function aesExpandKey(keyBytes) {
  const Nk = keyBytes.length / 4, Nr = Nk + 6;
  const w = [];
  for (let i = 0; i < Nk; i++) w[i] = ((keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3]) >>> 0;
  const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = w[i - 1];
    if (i % Nk === 0) {
      t = (((AES_SBOX[(t >>> 16) & 255]) << 24) | ((AES_SBOX[(t >>> 8) & 255]) << 16) | ((AES_SBOX[t & 255]) << 8) | AES_SBOX[(t >>> 24) & 255]) >>> 0;
      t = (t ^ (RCON[(i / Nk - 1) | 0] << 24)) >>> 0;
    } else if (Nk > 6 && i % Nk === 4) {
      t = (((AES_SBOX[(t >>> 24) & 255]) << 24) | ((AES_SBOX[(t >>> 16) & 255]) << 16) | ((AES_SBOX[(t >>> 8) & 255]) << 8) | AES_SBOX[t & 255]) >>> 0;
    }
    w[i] = (w[i - Nk] ^ t) >>> 0;
  }
  return { w, Nr };
}
function aesAddRoundKey(s, w, round) {
  for (let i = 0; i < 4; i++) {
    const k = w[4 * round + i];
    s[4 * i] ^= (k >>> 24) & 255; s[4 * i + 1] ^= (k >>> 16) & 255; s[4 * i + 2] ^= (k >>> 8) & 255; s[4 * i + 3] ^= k & 255;
  }
}
function aesShiftRows(s) {
  const t = s.slice();
  s[0] = t[0]; s[1] = t[5]; s[2] = t[10]; s[3] = t[15];
  s[4] = t[4]; s[5] = t[9]; s[6] = t[14]; s[7] = t[3];
  s[8] = t[8]; s[9] = t[13]; s[10] = t[2]; s[11] = t[7];
  s[12] = t[12]; s[13] = t[1]; s[14] = t[6]; s[15] = t[11];
}
function aesInvShiftRows(s) {
  const t = s.slice();
  s[0] = t[0]; s[1] = t[13]; s[2] = t[10]; s[3] = t[7];
  s[4] = t[4]; s[5] = t[1]; s[6] = t[14]; s[7] = t[11];
  s[8] = t[8]; s[9] = t[5]; s[10] = t[2]; s[11] = t[15];
  s[12] = t[12]; s[13] = t[9]; s[14] = t[6]; s[15] = t[3];
}
function aesMixColumns(s) {
  for (let i = 0; i < 4; i++) {
    const a = s[4 * i], b = s[4 * i + 1], c = s[4 * i + 2], d = s[4 * i + 3];
    s[4 * i] = aesMul(a, 2) ^ aesMul(b, 3) ^ c ^ d;
    s[4 * i + 1] = a ^ aesMul(b, 2) ^ aesMul(c, 3) ^ d;
    s[4 * i + 2] = a ^ b ^ aesMul(c, 2) ^ aesMul(d, 3);
    s[4 * i + 3] = aesMul(a, 3) ^ b ^ c ^ aesMul(d, 2);
  }
}
function aesInvMixColumns(s) {
  for (let i = 0; i < 4; i++) {
    const a = s[4 * i], b = s[4 * i + 1], c = s[4 * i + 2], d = s[4 * i + 3];
    s[4 * i] = aesMul(a, 14) ^ aesMul(b, 11) ^ aesMul(c, 13) ^ aesMul(d, 9);
    s[4 * i + 1] = aesMul(a, 9) ^ aesMul(b, 14) ^ aesMul(c, 11) ^ aesMul(d, 13);
    s[4 * i + 2] = aesMul(a, 13) ^ aesMul(b, 9) ^ aesMul(c, 14) ^ aesMul(d, 11);
    s[4 * i + 3] = aesMul(a, 11) ^ aesMul(b, 13) ^ aesMul(c, 9) ^ aesMul(d, 14);
  }
}
function aesEncryptBlock(ctx, input) {
  const w = ctx.w, Nr = ctx.Nr;
  const s = input.slice();
  aesAddRoundKey(s, w, 0);
  for (let r = 1; r < Nr; r++) {
    for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
    aesShiftRows(s);
    aesMixColumns(s);
    aesAddRoundKey(s, w, r);
  }
  for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
  aesShiftRows(s);
  aesAddRoundKey(s, w, Nr);
  return s;
}
function aesDecryptBlock(ctx, input) {
  const w = ctx.w, Nr = ctx.Nr;
  const s = input.slice();
  aesAddRoundKey(s, w, Nr);
  for (let r = Nr - 1; r >= 1; r--) {
    aesInvShiftRows(s);
    for (let i = 0; i < 16; i++) s[i] = AES_INV_SBOX[s[i]];
    aesAddRoundKey(s, w, r);
    aesInvMixColumns(s);
  }
  aesInvShiftRows(s);
  for (let i = 0; i < 16; i++) s[i] = AES_INV_SBOX[s[i]];
  aesAddRoundKey(s, w, 0);
  return s;
}
function aesKeyBytes(keyStr) {
  let kb = utf8Encode(String(keyStr).replace(/-/g, ''));
  if (kb.length !== 16 && kb.length !== 24 && kb.length !== 32) {
    const padded = kb.slice();
    while (padded.length < 32) padded.push(48); // '0'
    kb = padded.slice(0, 32);
  }
  return kb;
}
function aesEncryptB64(data, keyStr) {
  const ctx = aesExpandKey(aesKeyBytes(keyStr));
  const iv = randomBytes(16);
  const plain = utf8Encode(data);
  // PKCS7 填充
  const padLen = 16 - (plain.length % 16);
  for (let i = 0; i < padLen; i++) plain.push(padLen);
  const out = iv.slice();
  let prev = iv;
  for (let i = 0; i < plain.length; i += 16) {
    const block = plain.slice(i, i + 16);
    for (let j = 0; j < 16; j++) block[j] ^= prev[j];
    const enc = aesEncryptBlock(ctx, block);
    for (let j = 0; j < 16; j++) out.push(enc[j]);
    prev = enc;
  }
  return b64encode(out);
}
function aesDecryptB64(b64, keyStr) {
  try {
    const ctx = aesExpandKey(aesKeyBytes(keyStr));
    const data = b64decode(b64);
    if (data.length < 32 || data.length % 16 !== 0) return '';
    const iv = data.slice(0, 16);
    const out = [];
    let prev = iv;
    for (let i = 16; i < data.length; i += 16) {
      const block = data.slice(i, i + 16);
      const dec = aesDecryptBlock(ctx, block);
      for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
      prev = block;
    }
    // 优先尝试 zlib 解压（Python 原版行为，zlib.decompress 忽略尾部填充）
    if (out.length > 2 && out[0] === 0x78) {
      try { return utf8Decode(zlibInflate(out)); } catch (e) {}
    }
    // 去 PKCS7 填充
    const padLen = out[out.length - 1];
    if (padLen >= 1 && padLen <= 16 && out.length >= padLen) {
      let ok = true;
      for (let i = out.length - padLen; i < out.length; i++) if (out[i] !== padLen) { ok = false; break; }
      if (ok) return utf8Decode(out.slice(0, out.length - padLen));
    }
    return utf8Decode(out);
  } catch (e) { return ''; }
}

// ================= zlib inflate（纯 JS，puff 算法） =================
function zlibInflate(src) {
  let pos = 2; // 跳过 zlib 头
  let bitbuf = 0, bitcnt = 0;
  const out = [];
  function bits(n) {
    while (bitcnt < n) {
      if (pos >= src.length) throw 'inflate EOF';
      bitbuf |= src[pos++] << bitcnt;
      bitcnt += 8;
    }
    const v = bitbuf & ((1 << n) - 1);
    bitbuf = Math.floor(bitbuf / Math.pow(2, n));
    bitcnt -= n;
    return v;
  }
  const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LEN_EXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DIST_EXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  function huffBuild(lengths) {
    const count = new Array(16).fill(0);
    for (let i = 0; i < lengths.length; i++) count[lengths[i]]++;
    count[0] = 0;
    const offs = new Array(17).fill(0);
    for (let i = 1; i < 16; i++) offs[i + 1] = offs[i] + count[i];
    const sym = new Array(lengths.length);
    for (let i = 0; i < lengths.length; i++) if (lengths[i]) sym[offs[lengths[i]]++] = i;
    return { count, sym };
  }
  function huffDec(h) {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= bits(1);
      const cnt = h.count[len];
      if (code - first < cnt) return h.sym[index + (code - first)];
      index += cnt;
      first = (first + cnt) << 1;
      code <<= 1;
    }
    throw 'inflate bad code';
  }
  const CLC_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  let fixedLit = null, fixedDist = null;
  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitbuf = 0; bitcnt = 0;
      const len = src[pos] | (src[pos + 1] << 8);
      pos += 4; // len + nlen
      for (let i = 0; i < len; i++) out.push(src[pos++]);
    } else if (type === 1 || type === 2) {
      let litH, distH;
      if (type === 1) {
        if (!fixedLit) {
          const ll = new Array(288);
          for (let i = 0; i < 144; i++) ll[i] = 8;
          for (let i = 144; i < 256; i++) ll[i] = 9;
          for (let i = 256; i < 280; i++) ll[i] = 7;
          for (let i = 280; i < 288; i++) ll[i] = 8;
          fixedLit = huffBuild(ll);
          fixedDist = huffBuild(new Array(32).fill(5));
        }
        litH = fixedLit; distH = fixedDist;
      } else {
        const HLIT = bits(5) + 257, HDIST = bits(5) + 1, HCLEN = bits(4) + 4;
        const clLen = new Array(19).fill(0);
        for (let i = 0; i < HCLEN; i++) clLen[CLC_ORDER[i]] = bits(3);
        const clH = huffBuild(clLen);
        const lens = [];
        while (lens.length < HLIT + HDIST) {
          const s = huffDec(clH);
          if (s < 16) lens.push(s);
          else if (s === 16) { const r = bits(2) + 3, v = lens[lens.length - 1]; for (let i = 0; i < r; i++) lens.push(v); }
          else if (s === 17) { const r = bits(3) + 3; for (let i = 0; i < r; i++) lens.push(0); }
          else { const r = bits(7) + 11; for (let i = 0; i < r; i++) lens.push(0); }
        }
        litH = huffBuild(lens.slice(0, HLIT));
        distH = huffBuild(lens.slice(HLIT, HLIT + HDIST));
      }
      for (;;) {
        const s = huffDec(litH);
        if (s < 256) out.push(s);
        else if (s === 256) break;
        else {
          const li = s - 257;
          const len = LEN_BASE[li] + bits(LEN_EXT[li]);
          const ds = huffDec(distH);
          const dist = DIST_BASE[ds] + bits(DIST_EXT[ds]);
          for (let i = 0; i < len; i++) out.push(out[out.length - dist]);
        }
      }
    } else throw 'inflate bad type';
  }
  return out;
}

// ================= 协议层 =================
function makeSign(nonce, ts, body) {
  return sha256hex(body + ':' + ts + ':' + nonce + ':' + token + ':' + appkey);
}
function makeHeaders(nonce, ts, body) {
  return {
    'User-Agent': ua,
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'client_type': 'android',
    'uuid': uuid,
    'timestamp': ts,
    'sign': makeSign(nonce, ts, body),
    'nonce': nonce,
    'appkey': appkey,
    'version': apiVersion,
    'api_version': 'v1'
  };
}
// 加密 POST 并解密响应，返回明文字符串（失败返回 ''）
function apiRequest(endpoint, data) {
  try {
    const nonce = b64encode(randomBytes(16));
    const ts = String(Date.now());
    const payload = {};
    data = data || {};
    for (const k in data) payload[k] = data[k];
    if (!('token' in payload)) payload.token = token;
    if (!('timestamp' in payload)) payload.timestamp = ts;
    if (!('nonce' in payload)) payload.nonce = nonce;
    const encrypted = aesEncryptB64(JSON.stringify(payload), uuid);
    const r = req(host + endpoint, {
      method: 'POST',
      data: encrypted,
      headers: makeHeaders(nonce, ts, encrypted),
      timeout: 15000
    });
    if (!r || !r.content) return '';
    return aesDecryptB64(r.content, uuid);
  } catch (e) { return ''; }
}
function updateParserApis(data) {
  let arr = null;
  if (Array.isArray(data)) arr = data;
  else if (data && typeof data === 'object') {
    for (const k of ['data', 'list', 'items', 'result']) {
      if (Array.isArray(data[k])) { arr = data[k]; break; }
    }
  }
  if (arr) parserApis = arr;
}
function initApp() {
  try {
    const ts = String(Date.now());
    const nonce = b64encode(randomBytes(16));
    const initData = { v: versionName, n: appName, s: buildSignature, pl: '1', apiVersion: 'v2', token: '', timestamp: ts, nonce: nonce };
    const encrypted = aesEncryptB64(JSON.stringify(initData), uuid);
    const r = req(host + '/app/systemInit', {
      method: 'POST',
      data: encrypted,
      headers: makeHeaders(nonce, ts, encrypted),
      timeout: 15000
    });
    const data = JSON.parse(aesDecryptB64(r.content, uuid) || '{}');
    if (data.player && typeof data.player === 'object') playerConfig = data.player;
    if (Array.isArray(data.parser_api)) updateParserApis(data.parser_api);
    if (Array.isArray(data.parserapi)) updateParserApis(data.parserapi);
    if (Array.isArray(data.parses)) updateParserApis(data.parses);
    if ('categorys' in data) {
      const cd = data.categorys;
      if (cd && typeof cd === 'object' && Array.isArray(cd.data)) categories = cd.data;
      else if (Array.isArray(cd)) categories = cd;
    } else if (Array.isArray(data.categories)) {
      categories = data.categories;
    }
    doLogin();
  } catch (e) {}
}
function doLogin() {
  if (token) return;
  const paths = [];
  if (loginPath) paths.push(loginPath);
  if (paths.indexOf('/app/log') < 0) paths.push('/app/log');
  if (paths.indexOf('/app/userInfo') < 0) paths.push('/app/userInfo');
  for (const path of paths) {
    try {
      const ts = String(Date.now());
      const nonce = b64encode(randomBytes(16));
      const loginData = {
        appName: appName, appkey: appkey, package: pkg, buildNumber: buildNumber,
        buildSignature: buildSignature, uuid: uuid, version: versionName, timestamp: ts, nonce: nonce
      };
      const encrypted = aesEncryptB64(JSON.stringify(loginData), uuid);
      const r = req(host + path, {
        method: 'POST',
        data: encrypted,
        headers: makeHeaders(nonce, ts, encrypted),
        timeout: 15000
      });
      const data = JSON.parse(aesDecryptB64(r.content, uuid) || '{}');
      if (data.data && typeof data.data === 'object') {
        const info = data.data;
        token = String(info.token || info.usertoken || token || '');
        uuid = String(info.uuid || uuid) || uuid;
        if (info.player && typeof info.player === 'object') playerConfig = info.player;
        if (Array.isArray(info.parser_api)) updateParserApis(info.parser_api);
        if (Array.isArray(info.parserapi)) updateParserApis(info.parserapi);
      }
      if (data.userInfo && data.userInfo.user_token) token = data.userInfo.user_token;
      if (token) return;
    } catch (e) { continue; }
  }
}

// ================= 线路排序 =================
function normSourceName(s) {
  s = String(s || '').trim();
  if (!s) return '';
  s = s.replace(/线路/g, '').replace(/频道/g, '').replace(/资源/g, '');
  s = s.replace(/（/g, '(').replace(/）/g, ')');
  s = s.replace(/☆/g, '');
  s = s.replace(/ /g, '').replace(/-/g, '').replace(/_/g, '');
  s = s.replace(/蓝盤/g, '蓝光').replace(/藍光/g, '蓝光');
  return s.toLowerCase();
}
function sourceAliases(srcCode) {
  srcCode = String(srcCode || '').trim();
  const aliases = {};
  if (!srcCode) return aliases;
  function add(v) { if (v) { aliases[v] = 1; aliases[normSourceName(v)] = 1; } }
  add(srcCode);
  const cfg = playerConfig[srcCode];
  if (cfg && typeof cfg === 'object') {
    for (const k of ['code', 'name', 'show', 'title']) add(String(cfg[k] || '').trim());
  }
  const manualMap = {
    'baofeng': ['暴风'], 'liangzi': ['量子'], 'kafei': ['咖啡'], 'xiaoxiong': ['小熊'],
    'mayi': ['蚂蚁'], 'feifan': ['非凡'], 'haiwai': ['海外'],
    'gulu4k': ['咕噜4K', '4K'], 'feile4k': ['菲乐4K', '4K'], 'zhenying4k': ['臻影4K', '4K'],
    'jingbao4k': ['鲸宝4K', '4K'], 'jingbao2k': ['鲸宝2K', '2K'], 'jingpin2k': ['精品2K', '2K'],
    'qihuan4k': ['候补4K', '4K'], 'houbu4k': ['候补4K', '4K'],
    'xuancai4k': ['炫彩4K', '4K'], 'xuancai': ['炫彩4K', '4K'], 'jd4k': ['JD4K', '4K'],
    'jdblue': ['JD蓝光', '蓝光'], 'ydblue': ['YD蓝光', '蓝光'], 'yyblue': ['YY蓝光', '蓝光'],
    'nbblue': ['NB蓝光', '蓝光'], 'penguinblue': ['企鹅蓝光A', '蓝光'], 'qiebluea': ['企鹅蓝光A', '蓝光'],
    'xunfei': ['☆讯飞☆', '讯飞'], 'qiqu': ['☆奇趣☆', '奇趣'], 'guozhi': ['☆果汁☆', '果汁'], 'kumeng': ['☆酷萌☆', '酷萌'],
    'caiji': ['采集'], 'caiji1': ['采集1', '采集'], 'caiji2': ['采集2', '采集'], 'caiji3': ['采集3', '采集'],
    'zx1': ['专线1'], 'zx2': ['专线2'], 'zx3': ['专线3'], 'zx4': ['专线4'],
    'by1': ['备用1'], 'by2': ['备用2'], 'by3': ['备用3'], 'by4': ['备用4']
  };
  const codeKey = normSourceName(srcCode);
  for (const k in manualMap) {
    if (codeKey === normSourceName(k)) {
      for (const v of manualMap[k]) add(v);
    }
  }
  return aliases;
}
function keywordScore(srcCode) {
  const aliases = sourceAliases(srcCode);
  const text = Object.keys(aliases).filter(x => x).join('|');
  const nt = normSourceName(text);
  let score = 0;
  if (nt.indexOf('4k') >= 0 || nt.indexOf('2160') >= 0 || nt.indexOf('uhd') >= 0) score += 1200;
  if (text.indexOf('蓝光') >= 0 || nt.indexOf('bluray') >= 0 || nt.indexOf('blu') >= 0 || nt.indexOf('remux') >= 0 || nt.indexOf('原盘') >= 0) score += 900;
  if (nt.indexOf('2k') >= 0 || nt.indexOf('1440') >= 0) score += 500;
  if (nt.indexOf('1080') >= 0 || nt.indexOf('超清') >= 0 || nt.indexOf('高清') >= 0 || nt.indexOf('h265') >= 0 || nt.indexOf('hevc') >= 0) score += 300;
  if (text.indexOf('专线') >= 0) score += 80;
  if (text.indexOf('采集') >= 0 || nt.indexOf('caiji') >= 0) score -= 180;
  if (text.indexOf('备用') >= 0) score -= 120;
  if (text.indexOf('海外') >= 0) score -= 60;
  return score;
}
function priorityIndex(srcCode) {
  const orderIndex = {};
  for (let i = 0; i < playOrder.length; i++) {
    const n = normSourceName(playOrder[i]);
    if (n && !(n in orderIndex)) orderIndex[n] = i;
  }
  let best = Object.keys(orderIndex).length + 999;
  const aliases = sourceAliases(srcCode);
  for (const alias in aliases) {
    const idx = orderIndex[normSourceName(alias)];
    if (idx !== undefined && idx < best) best = idx;
  }
  return best;
}
function sortPlaySources(playFroms, playUrls) {
  if (!playFroms.length || !playUrls.length) return [playFroms, playUrls];
  const paired = playFroms.map((f, i) => ({ idx: i, from: f, url: playUrls[i] }));
  paired.sort((a, b) => {
    const pa = priorityIndex(a.from), pb = priorityIndex(b.from);
    if (pa !== pb) return pa - pb;
    const sa = keywordScore(a.from), sb = keywordScore(b.from);
    if (sa !== sb) return sb - sa;
    return a.idx - b.idx;
  });
  return [paired.map(p => p.from), paired.map(p => p.url)];
}

// ================= 数据解析 =================
function parseVideos(arr) {
  const result = [];
  if (!Array.isArray(arr)) return result;
  for (const v of arr) {
    if (!v || typeof v !== 'object') continue;
    result.push({
      vod_id: String(v.id || ''),
      vod_name: v.name || '',
      vod_pic: v.pic || '',
      vod_remarks: v.remarks || '',
      vod_year: v.year || '',
      vod_content: '【琉🔹芸❤广告勿信👉剧情】📢' + (v.blurb || ''),
      type_name: v['class'] || '',
      vod_area: v.area || '',
      vod_actor: v.actor || '',
      vod_director: v.director || ''
    });
  }
  return result;
}
function extractPagecount(r) {
  for (const k of ['page_count', 'pagecount', 'pageCount']) {
    if (r && typeof r === 'object' && r[k] !== undefined && r[k] !== null && r[k] !== '') {
      const n = parseInt(r[k]);
      if (!isNaN(n)) return n;
    }
  }
  return 1;
}

// ================= TVBox 接口 =================
function init(ext) {
  try {
    const e = typeof ext === 'string' ? JSON.parse(ext || '{}') : (ext || {});
    host = String(e.host || '').replace(/\/+$/, '');
    appkey = String(e.appkey || '');
    appName = String(e.name || '');
    buildSignature = String(e.buildSignature || '');
    buildNumber = String(e.buildNumber || '');
    versionName = String(e.versionName || '');
    pkg = String(e['package'] || '');
    ua = String(e.ua || ua);
    apiVersion = String(e.version || '0b4328287a5d953e');
    loginPath = String(e.LoginPath || '/app/log');
    uuid = String(e.uuid || '') || genUuid();
    token = String(e.token || '');
    playerConfig = {};
    parserApis = [];
    categories = [];
    const customOrder = e.play_order;
    if (Array.isArray(customOrder) && customOrder.length) {
      playOrder = customOrder;
    } else {
      const siteCustom = e.site_play_order || e.source_priority;
      if (Array.isArray(siteCustom) && siteCustom.length) playOrder = siteCustom;
      else if (appName && SITE_PLAY_ORDERS[appName]) playOrder = SITE_PLAY_ORDERS[appName];
      else playOrder = GLOBAL_PLAY_ORDER;
    }
    if (host) initApp();
  } catch (err) {}
}

function home(filter) {
  const classes = [];
  const filters = {};
  try {
    for (const cat of categories) {
      const cid = String(cat.id || '');
      const cname = cat.name || '';
      if (!cid || !cname) continue;
      classes.push({ type_id: cid, type_name: cname });
      let ext = cat.typeextend || cat.type_extend || {};
      if (typeof ext === 'string' && ext) {
        try { ext = JSON.parse(ext); } catch (e2) { ext = {}; }
      }
      const fl = [];
      if (ext && typeof ext === 'object') {
        let cls = ext['class'] || [];
        let areas = ext.areas || ext.area || [];
        let langs = ext.lang || [];
        let years = ext.years || ext.year || [];
        if (typeof cls === 'string') cls = cls.split(',').filter(x => x);
        if (typeof areas === 'string') areas = areas.split(',').filter(x => x);
        if (typeof langs === 'string') langs = langs.split(',').filter(x => x);
        if (typeof years === 'string') years = years.split(',').filter(x => x);
        fl.push({ key: 'class', name: '类型', value: [{ n: '全部', v: '' }].concat(cls.map(v => ({ n: v, v: v }))) });
        fl.push({ key: 'area', name: '地区', value: [{ n: '全部', v: '' }].concat(areas.map(v => ({ n: v, v: v }))) });
        fl.push({ key: 'lang', name: '语言', value: [{ n: '全部', v: '' }].concat(langs.map(v => ({ n: v, v: v }))) });
        fl.push({ key: 'year', name: '年份', value: [{ n: '全部', v: '' }].concat(years.map(v => ({ n: v, v: v }))) });
      }
      filters[cid] = fl;
    }
  } catch (e) {}
  if (!classes.length) {
    for (const c of DEFAULT_CLASSES) classes.push(c);
  }
  let videos = [];
  try {
    const r = JSON.parse(apiRequest('/vod/search', { kw: '', page: '1', limit: 21, pid: '1', orderBy: 'time', isCategory: 1 }) || '{}');
    if (Array.isArray(r.data)) videos = parseVideos(r.data);
  } catch (e) {}
  return JSON.stringify({ 'class': classes, list: videos.slice(0, 20), filters: filter ? filters : {} });
}

function category(tid, pg, filter, extend) {
  let videos = [];
  let pagecount = 1;
  pg = parseInt(pg) || 1;
  try {
    const data = { kw: '', page: String(pg), limit: 21, pid: String(tid), orderBy: 'time', isCategory: 1 };
    const ext = extend || {};
    if (ext['class']) data['class'] = ext['class'];
    if (ext.area) data.area = ext.area;
    if (ext.lang) data.lang = ext.lang;
    if (ext.year) data.year = ext.year;
    const r = JSON.parse(apiRequest('/vod/search', data) || '{}');
    if (Array.isArray(r.data)) {
      videos = parseVideos(r.data);
      pagecount = extractPagecount(r);
    }
  } catch (e) {}
  return JSON.stringify({ page: pg, pagecount: pagecount, limit: 21, total: pagecount * 21, list: videos });
}

function detail(tid) {
  try {
    const r = JSON.parse(apiRequest('/vod/detail', { id: String(tid), eps: '1', v: '2.0.0', pl: 1 }) || '{}');
    if (!r.data || typeof r.data !== 'object') return JSON.stringify({ list: [] });
    const d = r.data;
    const vod = {
      vod_id: d.id || '',
      vod_name: d.name || '',
      vod_pic: d.pic || '',
      vod_remarks: d.remarks || '',
      vod_year: d.year || '',
      vod_content: '【琉🔹芸❤广告勿信👉剧情】📢' + (d.content || ''),
      type_name: d['class'] || '',
      vod_area: d.area || '',
      vod_actor: d.actor || '',
      vod_director: d.director || '',
      vod_play_from: '',
      vod_play_url: ''
    };
    const playFromRaw = d.play_from || d.playfrom || '';
    const playUrlRaw = d.play_url || d.playurl || '';
    let playFroms = playFromRaw ? playFromRaw.split('$$$') : [];
    let playUrls = playUrlRaw ? playUrlRaw.split('$$$') : [];
    const sorted = sortPlaySources(playFroms, playUrls);
    playFroms = sorted[0]; playUrls = sorted[1];
    const newFroms = playFroms.map(src => {
      src = String(src).trim();
      if (playerConfig[src]) return playerConfig[src].name || src;
      return src;
    });
    const newUrls = [];
    for (let i = 0; i < playUrls.length; i++) {
      const srcName = i < playFroms.length ? String(playFroms[i]).trim() : '';
      const eps = playUrls[i] ? playUrls[i].split('#') : [];
      const epList = [];
      for (const ep of eps) {
        const dollarIdx = ep.indexOf('$');
        if (dollarIdx < 0) continue;
        const epName = ep.slice(0, dollarIdx);
        const epUrl = ep.slice(dollarIdx + 1);
        const epNum = epName.replace(/D+/g, '') || '1';
        epList.push(epName + '$' + epUrl + '@' + srcName + '@' + vod.vod_name + '@' + epNum);
      }
      if (epList.length) newUrls.push(epList.join('#'));
    }
    vod.vod_play_from = newFroms.join('$$$');
    vod.vod_play_url = newUrls.join('$$$');
    return JSON.stringify({ list: [vod] });
  } catch (e) {
    return JSON.stringify({ list: [] });
  }
}

function search(wd, quick, pg) {
  let videos = [];
  const page = parseInt(pg) || 1;
  let pagecount = 1;
  try {
    let r = JSON.parse(apiRequest('/vod/search', { kw: wd, page: page, limit: 21, orderBy: 'vod_hits_month', sort: 'desc' }) || '{}');
    if (Array.isArray(r.data)) {
      videos = parseVideos(r.data);
      pagecount = extractPagecount(r);
    }
    if (!videos.length) {
      r = JSON.parse(apiRequest('/vod/search', { kw: wd, page: page, limit: 21, orderBy: 'vodhitsmonth', sort: 'desc' }) || '{}');
      if (Array.isArray(r.data)) {
        videos = parseVideos(r.data);
        pagecount = extractPagecount(r);
      }
    }
  } catch (e) {}
  return JSON.stringify({ list: videos, page: page, pagecount: pagecount });
}

// ================= 播放解析 =================
function parserApiUrl(parser) {
  if (!parser || typeof parser !== 'object') return '';
  return String(parser.api_url || parser.apiurl || parser.apiUrl || parser.url || '').trim();
}
function parseCandidates(apiUrl, url) {
  const out = [];
  if (!apiUrl || !url) return out;
  if (apiUrl.indexOf('{url}') >= 0) {
    out.push(apiUrl.replace('{url}', encodeURIComponent(url)));
    out.push(apiUrl.replace('{url}', url));
  } else {
    out.push(apiUrl + url);
    out.push(apiUrl + encodeURIComponent(url));
  }
  const uniq = [];
  for (const x of out) if (x && uniq.indexOf(x) < 0) uniq.push(x);
  return uniq;
}
function extractRealUrl(data) {
  if (data && typeof data === 'object') {
    for (const k of ['url', 'playUrl', 'play_url']) {
      if (typeof data[k] === 'string' && data[k].trim()) return data[k].trim();
    }
    for (const k of ['data', 'result']) {
      const v = data[k];
      if (v && typeof v === 'object') {
        for (const kk of ['url', 'playUrl', 'play_url']) {
          if (typeof v[kk] === 'string' && v[kk].trim()) return v[kk].trim();
        }
      }
    }
  }
  return '';
}

function play(flag, id, vipFlags) {
  try {
    const parts = String(id).split('@');
    let url = parts[0] || '';
    const srcCode = parts.length > 1 ? parts[1] : '';
    const vodName = parts.length > 2 ? parts[2] : '';
    const vodIndex = parts.length > 3 ? parts[3] : '1';
    const danmaku = 'http://127.0.0.1:9978/proxy?do=appdanmu&vodName=' + vodName + '&vodIndex=' + vodIndex + '&vodUrl=';
    const pCfg = playerConfig[srcCode];
    if (pCfg && parseInt(pCfg.type || 0) !== 0) {
      if (!parserApis.length) initApp();
      if (parserApis.length) {
        const parseUrls = pCfg.parseUrl || pCfg.parseurl || '';
        const parseIds = String(parseUrls).split(',').map(x => x.trim()).filter(x => x);
        let selected = [];
        for (const parser of parserApis) {
          const pid = String(parser.id || '').trim();
          if (parseIds.length && parseIds.indexOf(pid) < 0) continue;
          selected.push(parser);
        }
        if (!selected.length && parseIds.length) selected = parserApis;
        for (const parser of selected) {
          const apiUrl = parserApiUrl(parser);
          if (!apiUrl) continue;
          for (const target of parseCandidates(apiUrl, url)) {
            try {
              const r = req(target, { headers: { 'User-Agent': ua }, timeout: 10000 });
              const text = r && r.content ? r.content : '';
              const jr = JSON.parse(text);
              const realUrl = extractRealUrl(jr);
              if (realUrl) {
                const extraHeader = (jr.header && typeof jr.header === 'object') ? jr.header : { 'User-Agent': ua };
                return JSON.stringify({ parse: 0, url: realUrl, header: extraHeader, danmaku: danmaku });
              }
            } catch (e) { continue; }
          }
        }
        if (parseIds.length) {
          return JSON.stringify({ parse: 1, url: url, header: { 'User-Agent': ua }, danmaku: danmaku });
        }
      }
    }
    return JSON.stringify({ parse: 0, url: url, header: { 'User-Agent': ua }, danmaku: danmaku });
  } catch (e) {
    return JSON.stringify({ parse: 0, url: '', header: { 'User-Agent': ua }, danmaku: '' });
  }
}

export default { init, home, category, detail, search, play };
