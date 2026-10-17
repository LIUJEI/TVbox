// XinJie TVBox QuickJS 爬虫（由 py/模板/XinJie.py 转换）
// API 型爬虫，需配置 host/key/iv；数据可能 AES-256-CBC 加密
// 播放链：原始地址 → /admin/jiexi.php 解析（可选）→ 直链 parse:0

let host = '', jiexi = '', playua = '', key = '', iv = '';
const headers = { 'User-Agent': 'okhttp/4.12.0', 'Connection': 'Keep-Alive', 'Accept-Encoding': 'gzip' };

function init(ext) {
  try {
    const extObj = typeof ext === 'string' ? JSON.parse(ext) : (ext || {});
    host = extObj.host || '';
    key = extObj.key || '';
    iv = extObj.iv || '';
    if (host && !host.startsWith('http')) {
      // host 本身被加密，需用 hostkey/hostiv 解密
      const hostkey = extObj.hostkey || 'Kkebx6vFqWMCNKwmaaeGOmnZBNzbQ1Bj';
      const hostiv = extObj.hostiv || 'cBqqjFQUqBeAJ61z';
      try {
        host = decrypt(host, hostkey, hostiv);
      } catch (e) { host = ''; return; }
    }
    // 若 host 非标准 URL，可能是 API 网关地址，需请求获取真实 server.url
    if (host && !/^https?:\/\/[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*(:\d+)?\/?$/.test(host)) {
      try {
        const r = req(host, { headers: { 'User-Agent': 'XinJieApp/1.0', 'Accept-Encoding': 'gzip', 'cache-control': 'no-cache' }, timeout: 10000 });
        const j = JSON.parse(r.content);
        host = j.server && j.server.url ? j.server.url : host;
      } catch (e) {}
    }
    if (key.length >= 16 && iv.length >= 16 && host.startsWith('http')) {
      host = host.replace(/\/$/, '');
    } else {
      host = '';
    }
    playua = extObj.playua || 'Dalvik/2.1.0 (Linux; U; Android 15; Xiaomi 15 Pro Build/AP2A.240905.003)';
  } catch (e) { host = ''; }
}

function home(filter) {
  if (!host) return JSON.stringify({ class: [], list: [] });
  const r = req(host + '/admin/duanjuc.php?page=1&limit=30', { headers, timeout: 15000 });
  const resp = JSON.parse(r.content);
  let data = resp.data;
  if (isEncrypted(resp)) {
    data = JSON.parse(decrypt(data)).data;
  }
  const classes = [], videos = [];
  for (const i of data) {
    if (i.type_id !== 0) classes.push({ type_id: String(i.type_id), type_name: i.type_name });
    for (const j of (i.videos || [])) {
      videos.push({ vod_id: String(j.vod_id), vod_name: j.vod_name, vod_pic: j.vod_pic, vod_remarks: j.vod_remarks || '', vod_year: j.vod_year || '' });
    }
  }
  return JSON.stringify({ class: classes, list: videos });
}

function category(tid, pg, filter, extend) {
  if (!host) return JSON.stringify({ list: [], pagecount: 0 });
  pg = parseInt(pg) || 1;
  const r = req(host + '/admin/duanjusy.php?limit=20&page=' + pg + '&type_id=' + tid, { headers, timeout: 15000 });
  const j = JSON.parse(r.content);
  let data = j.data;
  let pagecount = 1;
  if (isEncrypted(j)) {
    const d1 = JSON.parse(decrypt(data));
    data = d1.data;
    pagecount = d1.pagination ? d1.pagination.total_pages : 1;
  }
  const videos = [];
  for (const i of data) {
    videos.push({ vod_id: String(i.vod_id), vod_name: i.vod_name, vod_pic: i.vod_pic, vod_remarks: i.vod_remarks || '', vod_year: i.vod_year || '' });
  }
  return JSON.stringify({ list: videos, page: pg, pagecount, limit: 20, total: pagecount * 20 });
}

function search(wd, quick, pg) {
  if (!host) return JSON.stringify({ list: [], pagecount: 0 });
  pg = parseInt(pg) || 1;
  const r = req(host + '/admin/duanjusy.php?suggest=' + encodeURIComponent(wd) + '&limit=20&page=' + pg, { headers, timeout: 15000 });
  const j = JSON.parse(r.content);
  let data = j.data;
  let pagecount = 1;
  if (isEncrypted(j)) {
    const d1 = JSON.parse(decrypt(data));
    data = d1.data;
    pagecount = d1.pagination ? d1.pagination.total_pages : 1;
  }
  const videos = [];
  for (const i of data) {
    videos.push({ vod_id: String(i.vod_id), vod_name: i.vod_name, vod_pic: i.vod_pic, vod_remarks: i.vod_remarks || '', vod_year: i.vod_year || '', vod_content: i.vod_blurb || '' });
  }
  return JSON.stringify({ list: videos, page: pg, pagecount, limit: 20, total: pagecount * 20 });
}

function detail(tid) {
  if (!host) return JSON.stringify({ list: [] });
  const r = req(host + '/admin/duanju.php?vod_id=' + tid, { headers, timeout: 15000 });
  const j = JSON.parse(r.content);
  let data = j.data;
  if (isEncrypted(j)) {
    data = JSON.parse(decrypt(data)).data;
  }
  const jx = data.jiexi || '';
  jiexi = (typeof jx === 'string' && jx.startsWith('http')) ? jx : '';
  const play_from = [], play_urls = [];
  for (const source of (data.play_sources || [])) {
    play_from.push(source.name + ' (' + source.source_key + ')');
    const urls = (source.url || '').split('#');
    const urls2 = urls.map(u => {
      const parts = u.split('$');
      return parts[0] + '$' + source.source_key + '@' + parts[1];
    });
    play_urls.push(urls2.join('#'));
  }
  return JSON.stringify({ list: [{
    vod_id: String(data.vod_id),
    vod_name: data.vod_name,
    vod_pic: data.vod_pic,
    vod_remarks: data.vod_remarks || '',
    vod_year: data.vod_year || '',
    vod_area: data.vod_area || '',
    vod_actor: data.vod_actor || '',
    vod_director: data.vod_director || '',
    vod_content: '【琉🔹芸❤广告勿信👉剧情】📢' + (data.vod_content || ''),
    vod_play_from: play_from.join('$$$'),
    vod_play_url: play_urls.join('$$$'),
  }] });
}

function play(flag, id, vipFlags) {
  const parts = id.split('@');
  const play_from = parts[0];
  const raw_url = parts.slice(1).join('@');
  if (!host) return JSON.stringify({ parse: isWebPage(raw_url) ? 1 : 0, url: raw_url, header: { 'User-Agent': playua } });
  if (jiexi) {
    try {
      const h2 = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Connection': 'Keep-Alive', 'Accept-Encoding': 'gzip' };
      const r = req(host + '/admin/jiexi.php?url=' + encodeURIComponent(raw_url) + '&source=' + play_from, { headers: h2, timeout: 15000 });
      const j = JSON.parse(r.content);
      let data = j;
      if (isEncrypted(j)) {
        data = JSON.parse(decrypt(j.data));
      }
      const play_url = data.url || raw_url;
      const url = play_url.startsWith('http') ? play_url : raw_url;
      const ua = data.UA || playua;
      return JSON.stringify({ jx: '0', parse: isWebPage(url) ? '1' : '0', url, header: { 'User-Agent': ua } });
    } catch (e) {}
  }
  return JSON.stringify({ jx: '0', parse: isWebPage(raw_url) ? '1' : '0', url: raw_url, header: { 'User-Agent': playua } });
}

// 网页地址（.html）不是直链，需 parse:1 走壳内置嗅探，否则播放器拿到 HTML 空白
function isWebPage(u) {
  return /\.html?([?#]|$)/i.test(u || '');
}

// encrypted 字段兼容数字1/布尔true/字符串"1"（原 Python '== 1' 在 Python 中 True==1 成立）
function isEncrypted(j) {
  return !!j && (j.encrypted === 1 || j.encrypted === true || j.encrypted === '1');
}

// AES-256-CBC 解密（key 不足32位补'0'，iv 16字节）
function decrypt(str, k, v) {
  k = k || key; v = v || iv;
  k = k.padEnd(32, '0');
  return aesCbcDecrypt(str, k, v);
}

// 纯 JS AES-256-CBC 解密（无填充验证，兼容 PKCS7）
function aesCbcDecrypt(b64, keyStr, ivStr) {
  const keyBytes = utf8Encode(keyStr);
  const ivBytes = utf8Encode(ivStr);
  const data = base64Decode(b64);
  // 初始化 AES
  const aes = new Aes(keyBytes);
  const out = [];
  let prev = ivBytes;
  for (let i = 0; i < data.length; i += 16) {
    const block = data.slice(i, i + 16);
    const dec = aes.decryptBlock(block);
    for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
    prev = block;
  }
  // 去 PKCS7 填充
  const pad = out[out.length - 1];
  const bytes = out.slice(0, out.length - pad);
  return utf8Decode(bytes);
}

// --- AES 纯 JS 实现（精简版，仅支持 256 位 CBC 解密）---
function Aes(key) {
  this.Nk = key.length / 4; this.Nr = this.Nk + 6;
  this._key = [];
  for (let i = 0; i < this.Nk; i++) this._key[i] = (key[4*i] << 24) | (key[4*i+1] << 16) | (key[4*i+2] << 8) | key[4*i+3];
  this._expandKey();
}
Aes.prototype._expandKey = function() {
  const Nk = this.Nk, Nr = this.Nr;
  const w = this._key.slice();
  const Rcon = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36];
  const S = Aes._S;
  for (let i = Nk; i < 4*(Nr+1); i++) {
    let t = w[i-1];
    if (i % Nk === 0) {
      t = (S[(t>>>16)&255]<<24) | (S[(t>>>8)&255]<<16) | (S[t&255]<<8) | S[(t>>>24)&255];
      t ^= Rcon[(i/Nk-1)|0] << 24;
    } else if (Nk > 6 && i % Nk === 4) {
      t = (S[(t>>>24)&255]<<24) | (S[(t>>>16)&255]<<16) | (S[(t>>>8)&255]<<8) | S[t&255];
    }
    w[i] = (w[i-Nk] ^ t) >>> 0;
  }
  this._w = w;
};
Aes.prototype.decryptBlock = function(input) {
  const Nr = this.Nr, w = this._w;
  const S = Aes._S, Si = Aes._Si;
  let state = new Array(16);
  for (let i = 0; i < 16; i++) state[i] = input[i];
  // AddRoundKey
  for (let i = 0; i < 4; i++) {
    const k = w[4*Nr + i];
    state[4*i] ^= (k>>>24)&255; state[4*i+1] ^= (k>>>16)&255; state[4*i+2] ^= (k>>>8)&255; state[4*i+3] ^= k&255;
  }
  for (let round = Nr - 1; round >= 1; round--) {
    // InvShiftRows
    const t = state.slice();
    state[0]=t[0]; state[1]=t[13]; state[2]=t[10]; state[3]=t[7];
    state[4]=t[4]; state[5]=t[1]; state[6]=t[14]; state[7]=t[11];
    state[8]=t[8]; state[9]=t[5]; state[10]=t[2]; state[11]=t[15];
    state[12]=t[12]; state[13]=t[9]; state[14]=t[6]; state[15]=t[3];
    // InvSubBytes
    for (let i = 0; i < 16; i++) state[i] = Si[state[i]];
    // AddRoundKey
    for (let i = 0; i < 4; i++) {
      const k = w[4*round + i];
      state[4*i] ^= (k>>>24)&255; state[4*i+1] ^= (k>>>16)&255; state[4*i+2] ^= (k>>>8)&255; state[4*i+3] ^= k&255;
    }
    // InvMixColumns
    for (let c = 0; c < 4; c++) {
      const a = state.slice(4*c, 4*c+4);
      state[4*c]   = Aes._mul(0x0e,a[0]) ^ Aes._mul(0x0b,a[1]) ^ Aes._mul(0x0d,a[2]) ^ Aes._mul(0x09,a[3]);
      state[4*c+1] = Aes._mul(0x09,a[0]) ^ Aes._mul(0x0e,a[1]) ^ Aes._mul(0x0b,a[2]) ^ Aes._mul(0x0d,a[3]);
      state[4*c+2] = Aes._mul(0x0d,a[0]) ^ Aes._mul(0x09,a[1]) ^ Aes._mul(0x0e,a[2]) ^ Aes._mul(0x0b,a[3]);
      state[4*c+3] = Aes._mul(0x0b,a[0]) ^ Aes._mul(0x0d,a[1]) ^ Aes._mul(0x09,a[2]) ^ Aes._mul(0x0e,a[3]);
    }
  }
  // final round
  const t = state.slice();
  state[0]=t[0]; state[1]=t[13]; state[2]=t[10]; state[3]=t[7];
  state[4]=t[4]; state[5]=t[1]; state[6]=t[14]; state[7]=t[11];
  state[8]=t[8]; state[9]=t[5]; state[10]=t[2]; state[11]=t[15];
  state[12]=t[12]; state[13]=t[9]; state[14]=t[6]; state[15]=t[3];
  for (let i = 0; i < 16; i++) state[i] = Si[state[i]];
  for (let i = 0; i < 4; i++) {
    const k = w[i];
    state[4*i] ^= (k>>>24)&255; state[4*i+1] ^= (k>>>16)&255; state[4*i+2] ^= (k>>>8)&255; state[4*i+3] ^= k&255;
  }
  return state;
};
Aes._mul = function(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>>= 1;
  }
  return p;
};
// S-box 和逆 S-box
Aes._S = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
Aes._Si = [
  0x52,0x09,0x6a,0xd5,0x30,0x36,0xa5,0x38,0xbf,0x40,0xa3,0x9e,0x81,0xf3,0xd7,0xfb,
  0x7c,0xe3,0x39,0x82,0x9b,0x2f,0xff,0x87,0x34,0x8e,0x43,0x44,0xc4,0xde,0xe9,0xcb,
  0x54,0x7b,0x94,0x32,0xa6,0xc2,0x23,0x3d,0xee,0x4c,0x95,0x0b,0x42,0xfa,0xc3,0x4e,
  0x08,0x2e,0xa1,0x66,0x28,0xd9,0x24,0xb2,0x76,0x5b,0xa2,0x49,0x6d,0x8b,0xd1,0x25,
  0x72,0xf8,0xf6,0x64,0x86,0x68,0x98,0x16,0xd4,0xa4,0x5c,0xcc,0x5d,0x65,0xb6,0x92,
  0x6c,0x70,0x48,0x50,0xfd,0xed,0xb9,0xda,0x5e,0x15,0x46,0x57,0xa7,0x8d,0x9d,0x84,
  0x90,0xd8,0xab,0x00,0x8c,0xbc,0xd3,0x0a,0xf7,0xe4,0x58,0x05,0xb8,0xb3,0x45,0x06,
  0xd0,0x2c,0x1e,0x8f,0xca,0x3f,0x0f,0x02,0xc1,0xaf,0xbd,0x03,0x01,0x13,0x8a,0x6b,
  0x3a,0x91,0x11,0x41,0x4f,0x67,0xdc,0xea,0x97,0xf2,0xcf,0xce,0xf0,0xb4,0xe6,0x73,
  0x96,0xac,0x74,0x22,0xe7,0xad,0x35,0x85,0xe2,0xf9,0x37,0xe8,0x1c,0x75,0xdf,0x6e,
  0x47,0xf1,0x1a,0x71,0x1d,0x29,0xc5,0x89,0x6f,0xb7,0x62,0x0e,0xaa,0x18,0xbe,0x1b,
  0xfc,0x56,0x3e,0x4b,0xc6,0xd2,0x79,0x20,0x9a,0xdb,0xc0,0xfe,0x78,0xcd,0x5a,0xf4,
  0x1f,0xdd,0xa8,0x33,0x88,0x07,0xc7,0x31,0xb1,0x12,0x10,0x59,0x27,0x80,0xec,0x5f,
  0x60,0x51,0x7f,0xa9,0x19,0xb5,0x4a,0x0d,0x2d,0xe5,0x7a,0x9f,0x93,0xc9,0x9c,0xef,
  0xa0,0xe0,0x3b,0x4d,0xae,0x2a,0xf5,0xb0,0xc8,0xeb,0xbb,0x3c,0x83,0x53,0x99,0x61,
  0x17,0x2b,0x04,0x7e,0xba,0x77,0xd6,0x26,0xe1,0x69,0x14,0x63,0x55,0x21,0x0c,0x7d
];

function utf8Encode(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) { out.push(192|(c>>6), 128|(c&63)); }
    else { out.push(224|(c>>12), 128|((c>>6)&63), 128|(c&63)); }
  }
  return out;
}
function utf8Decode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    let c = bytes[i];
    if (c < 128) s += String.fromCharCode(c);
    else if (c < 224) { s += String.fromCharCode(((c&31)<<6)|(bytes[++i]&63)); }
    else { s += String.fromCharCode(((c&15)<<12)|((bytes[++i]&63)<<6)|(bytes[++i]&63)); }
  }
  return s;
}
function base64Decode(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = [];
  str = str.replace(/=+$/, '');
  for (let i = 0; i < str.length; i += 4) {
    const c1 = chars.indexOf(str[i]), c2 = chars.indexOf(str[i+1]);
    const c3 = i+2 < str.length ? chars.indexOf(str[i+2]) : -1;
    const c4 = i+3 < str.length ? chars.indexOf(str[i+3]) : -1;
    const n = (c1<<18)|(c2<<12)|((c3&63)<<6)|(c4&63);
    out.push((n>>16)&255);
    if (c3 !== -1) out.push((n>>8)&255);
    if (c4 !== -1) out.push(n&255);
  }
  return out;
}

export default { init, home, category, detail, search, play };
