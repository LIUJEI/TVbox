// 懒懒视频 - QuickJS 独立版 (免 ext 配置)
// 协议: 灰度列表获取可用服务器 + RSA/Sign 请求签名(nt-c 梅森混淆) + 明文 JSON POST
// 依赖 TVBox 原生函数: md5X / aesX / rsaX (FongMi 系 JS 环境自带)
// 本资源来源于互联网公开渠道，仅可用于个人学习爬虫技术。
// 严禁将其用于任何商业用途，下载后请于 24 小时内删除，搜索结果均来自源站，本人不承担任何责任。

// ==================== 固化配置 ====================
var CFG = {
  appId: "522",
  verCode: 58,
  verName: "2.4.21",
  pkg: "com.lanlanys.app",
  appKey: "dec99f2e3071ece8c7aa5b2fd5800a6f",
  appSecret: "d686e49b39c996326bfe7b5f28846bb8",
  soMd5: "99b9e59d555d4bdb5c7adf14c7f901e6",
  apkMd5: "78c25ff2caeb04f9199303e01d039eb6",
  pkgMd5: "4f7f5abdc826f5e62164fb0d0af1a9b1",
  signMd5: "9007968b9871d31ce96ed812d1128f0d",
  newHost: "http://118.31.73.148:9981",
  // 内置可用服务器池 (灰度接口异常时的兜底, 按可用性顺序)
  servers: [
    "http://106.52.95.242:8891",
    "http://1.12.62.120:8891",
    "http://llsp2.10000.im",
    "http://llsp3.terribly.cn",
    "http://118.31.73.148:9981"
  ],
  publicKey: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqAp1r0KfdEbfAATZXqWMQdEHCfeMdsI7gegO2CtQgzJ5UcXHtdnRUnWd8uKHd5p1jB8ndpTmZEv6BpODgYVLOqAjpO44Z1j6WJVXZ0h19zdjyzzOqhBkEmmKPcQiF+LYqjE/0t0xdNoxgxDBQXyK1PPfmQzfmhhlacQnStL181oCRimZhwEjjha4sqnjmMJTg6JBf6zj5o2btutVT8NUMMZRSmLXqMoDj6oTJapkStlRynihNKn9AiCyozUa6VOmrlZZEnL4yjIgBqYCIS7UAyWE38HeBj7OAEAn7IBrnn1Qrw9u0J2L3Fd40zdHcmBYZa6OF05GNpR1SVlmQtL/QwIDAQAB",
  ntKey: "ykdecgtfgxttabur",
  ua: "okhttp/4.9.0",
  apiVersion: "w2yj3m9b",
  appName: "lanlan",
  ns: "lanlan",
  ttlToken: 3000000,
  ttlHost: 21600000
};

// 接口路径
var API = {
  home: "api.php/Tcgomtsdwz/gmsugsctlmjfdjeo",
  category: "api.php/Tcgomtsdwz/gbuvymmzcnpozcnj",
  search: "api.php/Tcgomtsdwz/fbyvgecswvxykjzy",
  detail: "api.php/Tcgomtsdwz/yfpnncbqeejpzcbr",
  videoType: "api.php/schghsfdpsjswn/kuroinarflyqrhyf",
  gray: "api.php/settings/grayscale_list"
};

var DESC_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";
var PAGE_SIZE = 12;

var S = {
  host: "",
  servers: [],
  token: "",
  tokenTs: 0,
  deviceId: "",
  classes: [],
  filters: {},
  filtersBuilt: false,
  index: null,
  parses: {},
  pageSize: { nav: PAGE_SIZE, search: PAGE_SIZE }
};

// ==================== 基础工具 ====================

function md5(s) {
  if (typeof md5X !== "function") return "";
  try { return String(md5X(String(s == null ? "" : s))); } catch (e) { return ""; }
}

function randHex(n) {
  var chars = "0123456789abcdef", out = "";
  for (var i = 0; i < n; i++) out += chars.charAt(Math.floor(Math.random() * 16));
  return out;
}

function uuid4() {
  var t = randHex(32);
  return t.slice(0, 8) + "-" + t.slice(8, 12) + "-4" + t.slice(13, 16) + "-a" + t.slice(17, 20) + "-" + t.slice(20, 32);
}

function cleanHost(h) {
  var s = String(h == null ? "" : h).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(s) ? s : "";
}

function uniqueHosts(arr) {
  var seen = {}, out = [];
  for (var i = 0; i < arr.length; i++) {
    var h = cleanHost(arr[i]);
    if (h && !seen[h]) { seen[h] = 1; out.push(h); }
  }
  return out;
}

function stripHtml(s) {
  return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function withPrefix(text) {
  var s = String(text == null ? "" : text).trim();
  if (!s) return DESC_PREFIX;
  return s.indexOf(DESC_PREFIX) === 0 ? s : DESC_PREFIX + s;
}

function escapeName(s) {
  return String(s == null ? "" : s).replace(/[$#]/g, " ").trim();
}

function pickYear(v) {
  var m = String(v == null ? "" : v).match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : 0;
}

function toList(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return data.data || data.list || [];
}

// ==================== 本地缓存 ====================

async function storeGet(key) {
  try {
    if (typeof local === "undefined" || !local) return "";
    var v = await local.get(CFG.ns, key);
    return v == null ? "" : String(v);
  } catch (e) { return ""; }
}

async function storeSet(key, value) {
  try {
    if (typeof local === "undefined" || !local) return;
    await local.set(CFG.ns, key, String(value));
  } catch (e) { }
}

// ==================== AES / RSA ====================

var B64CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function b64Index(ch) {
  return B64CHARS.indexOf(ch);
}

function b64ToHex(b64) {
  var s = String(b64 == null ? "" : b64).replace(/[^A-Za-z0-9+\/=]/g, ""), out = "", i = 0;
  while (i + 3 < s.length) {
    var a = b64Index(s.charAt(i)), b = b64Index(s.charAt(i + 1));
    var c = b64Index(s.charAt(i + 2)), d = b64Index(s.charAt(i + 3));
    i += 4;
    var n = (a << 18) | (b << 12) | ((c & 63) << 6) | (d & 63);
    out += hex2((n >>> 16) & 255) + hex2((n >>> 8) & 255) + hex2(n & 255);
  }
  return out;
}

function hex2(n) {
  var s = n.toString(16);
  return s.length === 1 ? "0" + s : s;
}

function aesEcbB64(text, key) {
  if (typeof aesX !== "function") return "";
  try {
    return String(aesX("AES/ECB/PKCS7", true, String(text), false, String(key), null, true) || "");
  } catch (e) { return ""; }
}

function publicPem() {
  var raw = String(CFG.publicKey || "").replace(/\\n/g, "").replace(/\s+/g, "");
  if (!raw) return "";
  return "-----BEGIN PUBLIC KEY-----\n" + raw + "\n-----END PUBLIC KEY-----";
}

function rsaEncrypt(text) {
  if (typeof rsaX !== "function") return "";
  try {
    return String(rsaX("RSA/PKCS1", true, true, String(text), false, publicPem(), true) || "");
  } catch (e) { return ""; }
}

// ==================== 梅森旋转 (nt-c 签名) ====================

function mtInit(seed) {
  var mt = new Array(624);
  mt[0] = seed >>> 0;
  for (var i = 1; i < 624; i++) {
    var prev = mt[i - 1];
    mt[i] = (Math.imul(1812433253, (prev >>> 30) ^ prev) + i) >>> 0;
  }
  return { mt: mt, p: 0 };
}

function mtNext(st) {
  var mt = st.mt, n = st.p, r = (n + 1) % 624;
  var v = ((((2147483648 & mt[n]) | (2147483647 & mt[r])) >>> 1) ^ mt[(n + 397) % 624]) >>> 0;
  if (1 & mt[r]) v = (2567483615 ^ v) >>> 0;
  mt[n] = v;
  st.p = r;
  var s = v;
  s = (s ^ (s >>> 11)) >>> 0;
  s = (s ^ ((s << 7) & 2636928640)) >>> 0;
  s = (s ^ ((s << 15) & 4022730752)) >>> 0;
  s = (s ^ (s >>> 18)) >>> 0;
  return s;
}

function mtRange(st, min, max) {
  return min + (mtNext(st) % (max - min + 1));
}

// nt-o: 时间戳/随机数/soMd5 交织 + 随机填充
function buildObf(ts, rnd) {
  var st = mtInit(parseInt(ts, 10) >>> 0);
  var len = Math.max(ts.length, rnd.length, CFG.soMd5.length);
  var out = "";
  for (var i = 0; i < len; i++) {
    if (i < ts.length) out += ts.charAt(i);
    if (i < rnd.length) out += rnd.charAt(i);
    if (i < CFG.soMd5.length) out += CFG.soMd5.charAt(i);
    var cnt = 1 + (1 & mtNext(st));
    for (var k = 0; k < cnt; k++) out += String.fromCharCode(127 & mtNext(st));
  }
  return md5(out);
}

// nt-c: AES(ntKey) 密文 hex 做随机插入混淆
function buildNtC(hex, seed) {
  var st = mtInit(seed);
  var chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var r = hex, i = 0, round = 0;
  while (i < r.length && round < 9) {
    i += mtRange(st, 3, 10);
    if (i >= r.length) break;
    var cnt = mtRange(st, 2, 5);
    var pad = "";
    for (var k = 0; k < cnt; k++) pad += chars.charAt(mtNext(st) % 62);
    r = r.slice(0, i) + pad + r.slice(i);
    i += cnt;
    round++;
  }
  return r;
}

function seedFromMd5(str) {
  var p = String(str);
  return ((parseInt(p.slice(0, 2), 16) << 24) |
    (parseInt(p.slice(2, 4), 16) << 16) |
    (parseInt(p.slice(4, 6), 16) << 8) |
    parseInt(p.slice(6, 8), 16)) >>> 0;
}

function signHeaders(extra) {
  var headers = {
    appId: CFG.appId,
    requestId: uuid4(),
    timestamp: String(Date.now()),
    version: CFG.verName,
    package: CFG.pkg,
    deviceId: S.deviceId,
    AppKey: CFG.appKey,
    AppSecret: CFG.appSecret,
    oaid: "",
    imei: "",
    network: "yd",
    appName: CFG.appName,
    apiVersion: CFG.apiVersion,
    Authorization: "Bearer " + (S.token || ""),
    "User-Agent": CFG.ua
  };
  if (extra) for (var k in extra) headers[k] = extra[k];

  var ts = String(Math.floor(Date.now() / 1000));
  var rnd = String(Math.floor(2e9 * Math.random()));
  var obf = buildObf(ts, rnd);
  var payload = JSON.stringify({
    apk_md5: CFG.apkMd5,
    obf: obf,
    package_name: CFG.pkg,
    pkg_md5: CFG.pkgMd5,
    random: rnd,
    sign_md5: CFG.signMd5,
    so_md5: CFG.soMd5,
    timestamp: ts,
    version_code: CFG.verCode,
    version_name: CFG.verName
  });
  var hex = b64ToHex(aesEcbB64(payload, CFG.ntKey));
  headers["nt-c"] = buildNtC(hex, seedFromMd5(md5(obf + rnd)));
  headers["nt-o"] = obf;
  headers["nt-r"] = rnd;
  headers["nt-t"] = ts;
  return headers;
}

// ==================== 网络请求 ====================

function parseJson(res) {
  if (!res) return null;
  var content = res.content;
  if (content && typeof content === "object") return content;
  if (typeof content !== "string") return null;
  var text = content.trim();
  if (!text) return null;
  try { return JSON.parse(text); } catch (e) { }
  return null;
}

async function postTo(host, path, bodyObj, timeout) {
  var h = cleanHost(host);
  if (!h) return null;
  var body = JSON.stringify(bodyObj || {});
  var sign = rsaEncrypt(JSON.stringify({ key: randHex(16), sign: md5(body) }));
  if (!sign) return null;
  var headers = signHeaders({
    "Sign": sign,
    "Content-Type": "application/json; charset=utf-8;"
  });
  var res = null;
  try {
    res = await req(h + "/" + String(path).replace(/^\/+/, ""), {
      method: "post",
      headers: headers,
      data: body,
      timeout: timeout || 12000
    });
  } catch (e) {
    return null;
  }
  if (!res || String(res.code) !== "200") return null;
  return parseJson(res);
}

function api(path, bodyObj, timeout) {
  return postTo(S.host, path, bodyObj, timeout);
}

// ==================== 服务器池 / 令牌 ====================

async function refreshGrayscale() {
  var body = {
    gr_device_imei: S.deviceId,
    gr_system_type: "android",
    gr_app_version: CFG.verName,
    gr_rp_size: "1920x1080",
    gr_device_model: "Android 12",
    gr_app_list: "",
    requestId: uuid4(),
    timeStamp: String(Date.now()),
    version: CFG.verName,
    package: CFG.pkg,
    userLoginToken: "",
    app_id: CFG.appId,
    appName: CFG.appName,
    device_id: S.deviceId,
    "device-id": S.deviceId,
    oaid: "",
    imei: "",
    referer_shop: "",
    access_fine_location: ""
  };
  var json = await postTo(CFG.newHost, API.gray, body, 8000);
  if (!json) return false;
  var g = json.data && json.data.grayscale;
  if (!g) return false;
  if (g.access_token) {
    S.token = String(g.access_token);
    S.tokenTs = Date.now();
  }
  var hosts = uniqueHosts((g.server_url || []).concat(g.cdn_server_url || []));
  if (hosts.length) {
    S.servers = hosts;
    await storeSet("servers", JSON.stringify({ t: Date.now(), h: hosts }));
  }
  return true;
}

async function ensureToken() {
  if (S.token && Date.now() - S.tokenTs < CFG.ttlToken) return S.token;
  var cached = await storeGet("token");
  if (cached) {
    try {
      var c = JSON.parse(cached);
      if (c && c.k && Date.now() - c.t < CFG.ttlToken) {
        S.token = String(c.k);
        S.tokenTs = Number(c.t) || 0;
      }
    } catch (e) { }
  }
  if (!S.servers.length) {
    var cachedServers = await storeGet("servers");
    if (cachedServers) {
      try {
        var cs = JSON.parse(cachedServers);
        if (cs && cs.t && Date.now() - cs.t < CFG.ttlHost && cs.h) S.servers = uniqueHosts(cs.h);
      } catch (e) { }
    }
  }
  var ok = await refreshGrayscale();
  if (ok && S.token) await storeSet("token", JSON.stringify({ t: S.tokenTs, k: S.token }));
  if (!S.servers.length) S.servers = uniqueHosts(CFG.servers);
  return S.token;
}

// 探测服务器: 必须同时通过 video_type 与 home 两个接口
async function probeHost(host) {
  var vt = await postTo(host, API.videoType, {}, 10000);
  if (!vt || Number(vt.code) !== 200) return null;
  var home = await postTo(host, API.home, { tid: 0 }, 10000);
  if (!home || Number(home.code) !== 200) return null;
  return home.data || null;
}

async function ensureHost() {
  var cached = await storeGet("host");
  if (cached) {
    var ch = cleanHost(cached);
    if (ch) {
      var idx = await probeHost(ch);
      if (idx) {
        S.host = ch;
        if (!S.index) S.index = idx;
        return S.host;
      }
    }
  }

  // 1) 内置服务器池
  var builtin = uniqueHosts(CFG.servers);
  for (var i = 0; i < builtin.length; i++) {
    var probe = await probeHost(builtin[i]);
    if (probe) {
      S.host = builtin[i];
      if (!S.index) S.index = probe;
      await storeSet("host", S.host);
      return S.host;
    }
  }

  // 2) 内置全部失效时再尝试灰度接口拉取最新服务器
  await ensureToken();
  var dynamic = uniqueHosts(S.servers || []);
  for (var j = 0; j < dynamic.length; j++) {
    if (builtin.indexOf(dynamic[j]) >= 0) continue;
    var probe2 = await probeHost(dynamic[j]);
    if (probe2) {
      S.host = dynamic[j];
      if (!S.index) S.index = probe2;
      await storeSet("host", S.host);
      return S.host;
    }
  }

  S.host = builtin[0] || S.servers[0] || CFG.newHost;
  return S.host;
}

// ==================== 分类 ====================

function buildFilters(extend) {
  var filters = [], keys = [
    { k: "type", n: "类型" },
    { k: "area", n: "地区" },
    { k: "year", n: "年份" }
  ];
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i].k;
    var raw = extend && extend[key] ? String(extend[key]) : "";
    if (!raw) continue;
    var seen = {}, values = [{ n: "全部", v: "all" }];
    var parts = raw.split(",");
    for (var j = 0; j < parts.length; j++) {
      var v = parts[j].trim();
      if (!v || seen[v]) continue;
      seen[v] = 1;
      values.push({ n: v, v: v });
    }
    if (values.length > 1) filters.push({ key: key, name: keys[i].n, init: "all", value: values });
  }
  return filters;
}

async function loadClasses() {
  var classes = [];
  var sub = [];
  if (S.index && S.index.sub_data) sub = S.index.sub_data;
  if (sub.length) {
    for (var i = 0; i < sub.length; i++) {
      var it = sub[i];
      if (!it || it.type_id === undefined || it.type_id === null) continue;
      classes.push({ type_id: String(it.type_id), type_name: String(it.type_name || "") });
      S.filters[String(it.type_id)] = [];
    }
  }
  if (!classes.length) {
    var vt = await api(API.videoType, {}, 12000);
    var list = (vt && vt.data && vt.data.video_type) || [];
    for (var j = 0; j < list.length; j++) {
      var t = list[j];
      if (!t || t.type_id === undefined) continue;
      classes.push({ type_id: String(t.type_id), type_name: String(t.type_name || "") });
      S.filters[String(t.type_id)] = buildFilters(t.type_extend || {});
    }
  }
  S.classes = classes;
}

async function loadFilters() {
  if (S.filtersBuilt || !S.classes.length) return;
  S.filtersBuilt = true;
  for (var i = 0; i < S.classes.length; i++) {
    var tid = S.classes[i].type_id;
    var json = await api(API.category, { pg: 1, orderBy: "", tid: parseInt(tid, 10) || 0 }, 12000);
    var data = json && json.data;
    if (data && data.type_extend) S.filters[tid] = buildFilters(data.type_extend);
  }
}

// ==================== 首页 ====================

function mapVod(v) {
  return {
    vod_id: v.vod_id,
    vod_name: v.vod_name || "",
    vod_pic: v.vod_pic || "",
    vod_remarks: v.vod_remarks || "",
    vod_year: pickYear(v.vod_year)
  };
}

async function fetchIndex() {
  if (S.index) return S.index;
  var json = await api(API.home, { tid: 0 }, 15000);
  S.index = (json && json.data) || null;
  return S.index;
}

async function homeVod() {
  var index = await fetchIndex();
  var list = [], seen = {};
  function add(v) {
    if (!v || v.vod_id === undefined || v.vod_id === null) return;
    var id = String(v.vod_id);
    if (seen[id]) return;
    seen[id] = 1;
    list.push(mapVod(v));
  }
  if (index) {
    var tj = index.tj || [];
    for (var i = 0; i < tj.length; i++) add(tj[i]);
    var subs = index.sub_data || [];
    for (var j = 0; j < subs.length; j++) {
      var data = (subs[j] && subs[j].data) || [];
      for (var k = 0; k < data.length && k < 6; k++) add(data[k]);
    }
  }
  if (!list.length) {
    list.push({ vod_id: "lanlan_empty", vod_name: "懒懒：接口暂不可用，请稍后重试", vod_pic: "", vod_remarks: "" });
  }
  return JSON.stringify({ list: list });
}

async function home() {
  await loadFilters();
  var out = { class: S.classes.slice(0), filters: {} };
  for (var key in S.filters) out.filters[key] = S.filters[key];
  return JSON.stringify(out);
}

// ==================== 分类 / 搜索 ====================

function calcPageCount(list, kind, pg) {
  var len = list.length;
  if (!len) return pg;
  if (len > (S.pageSize[kind] || 0)) S.pageSize[kind] = len;
  return len >= (S.pageSize[kind] || PAGE_SIZE) ? pg + 1 : pg;
}

async function category(tid, pg, filter, extend) {
  if (String(tid) === "home") {
    var hv = JSON.parse(await homeVod());
    return JSON.stringify({ list: hv.list || [], page: 1, pagecount: 1 });
  }
  var page = parseInt(pg, 10) || 1;
  var body = { pg: page, orderBy: "", tid: parseInt(tid, 10) || 0 };
  if (extend) {
    var keys = ["type", "area", "year"];
    for (var i = 0; i < keys.length; i++) {
      var v = extend[keys[i]];
      if (v && v !== "all") body[keys[i]] = v;
    }
  }
  var json = await api(API.category, body, 15000);
  var arr = toList(json && json.data);
  var list = [];
  for (var j = 0; j < arr.length; j++) list.push(mapVod(arr[j]));
  return JSON.stringify({ list: list, page: page, pagecount: calcPageCount(list, "nav", page) });
}

async function search(wd, quick, pg) {
  if (!wd) return JSON.stringify({ list: [] });
  var page = parseInt(pg, 10) || 1;
  var json = await api(API.search, { wd: String(wd), tid: 0, pg: page }, 15000);
  var arr = toList(json && json.data);
  var list = [];
  for (var i = 0; i < arr.length; i++) list.push(mapVod(arr[i]));
  return JSON.stringify({ list: list, page: page, pagecount: calcPageCount(list, "search", page) });
}

// ==================== 详情 ====================

async function saveParses() {
  try { await storeSet("parses", JSON.stringify(S.parses)); } catch (e) { }
}

async function detail(id) {
  var vid = String(id == null ? "" : id).split(",")[0].trim();
  if (!vid) return JSON.stringify({ list: [] });
  var json = await api(API.detail, { ids: vid, device_id: S.deviceId }, 15000);
  var data = json && json.data;
  if (!data) return JSON.stringify({ list: [] });

  var lines = data.vod_play_url || [], froms = [], urls = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (!line) continue;
    var lineId = String(line.id == null ? "" : line.id) || String(i);
    var lineName = escapeName(line.name) || ("线路" + (i + 1));
    var parses = [];
    var ps = line.parse || [];
    for (var p = 0; p < ps.length; p++) {
      var u = String(ps[p] == null ? "" : ps[p]).trim();
      if (u) parses.push(u);
    }
    if (lineId) S.parses[lineId] = parses;

    var eps = line.data || [], epUrls = [];
    for (var e = 0; e < eps.length; e++) {
      var ep = eps[e];
      if (!ep) continue;
      var epName = escapeName(ep.name) || ("第" + (e + 1) + "集");
      var epUrl = String(ep.url == null ? "" : ep.url);
      if (!epUrl) continue;
      epUrls.push(epName + "$" + lineId + "~" + epUrl);
    }
    if (epUrls.length) {
      froms.push(lineName);
      urls.push(epUrls.join("#"));
    }
  }

  var desc = data.vod_blurb ? String(data.vod_blurb) : stripHtml(data.vod_content || "");
  var vod = {
    vod_id: data.vod_id,
    vod_name: data.vod_name || "",
    vod_pic: data.vod_pic || "",
    vod_remarks: data.vod_remarks || "",
    vod_year: pickYear(data.vod_year),
    vod_area: data.vod_area || "",
    vod_actor: data.vod_actor || "",
    vod_director: data.vod_director || "",
    vod_score: data.vod_score || "",
    vod_content: withPrefix(stripHtml(desc)),
    type_name: data.type_name || "",
    vod_play_from: froms.join("$$$"),
    vod_play_url: urls.join("$$$")
  };
  await saveParses();
  return JSON.stringify({ list: [vod] });
}

// ==================== 播放 ====================

async function loadParses() {
  if (Object.keys(S.parses).length) return S.parses;
  var cached = await storeGet("parses");
  if (cached) {
    try { S.parses = JSON.parse(cached) || {}; } catch (e) { S.parses = {}; }
  }
  return S.parses;
}

function buildParseUrl(parseUrl, videoUrl) {
  var base = String(parseUrl == null ? "" : parseUrl).trim();
  if (!base) return "";
  if (base.indexOf("?") < 0) base += "?url=";
  var userName = "游客_" + md5(S.deviceId).slice(-6);
  return base + encodeURIComponent(videoUrl) +
    "&version=" + encodeURIComponent(CFG.verName) +
    "&user_name=" + encodeURIComponent(userName);
}

function playHeader(extra) {
  var h = { "User-Agent": CFG.ua };
  if (extra && typeof extra === "object") {
    for (var k in extra) {
      if (extra[k] != null) h[k] = String(extra[k]);
    }
  }
  if (!h["User-Agent"] && !h["user-agent"]) h["User-Agent"] = CFG.ua;
  return h;
}

async function play(flag, id, flags) {
  var raw = String(id == null ? "" : id);
  var lineId = "", playUrl = raw;
  var sep = raw.indexOf("~");
  if (sep > 0) {
    lineId = raw.slice(0, sep);
    playUrl = raw.slice(sep + 1);
  }
  playUrl = playUrl.replace(/\\/g, "").trim();

  if (/^https?:\/\//i.test(playUrl) && /\.(m3u8|mp4|flv|mkv|ts)(\?|#|$)/i.test(playUrl)) {
    return JSON.stringify({ parse: 0, url: playUrl, header: { "User-Agent": CFG.ua } });
  }

  await loadParses();
  var parses = (lineId && S.parses[lineId]) || [];
  if (typeof parses === "string") parses = [parses];

  for (var i = 0; i < parses.length; i++) {
    var purl = buildParseUrl(parses[i], playUrl);
    if (!purl) continue;
    var json = null;
    try {
      var res = await req(purl, { method: "get", headers: { "User-Agent": CFG.ua }, timeout: 12000 });
      if (res && String(res.code) === "200") json = parseJson(res);
    } catch (e) { json = null; }
    var d = json && json.data;
    var url = d && d.url ? String(d.url) : "";
    if (url && /^https?:\/\//i.test(url)) {
      return JSON.stringify({ parse: 0, url: url, header: playHeader(d.header) });
    }
  }

  return JSON.stringify({ parse: 1, url: playUrl, header: { "User-Agent": CFG.ua } });
}

// ==================== 初始化 ====================

async function ensureDevice() {
  var cached = await storeGet("deviceId_rand");
  if (cached && /^[0-9a-f]{16}$/i.test(cached)) {
    S.deviceId = String(cached).toLowerCase();
    return;
  }
  S.deviceId = randHex(16);
  await storeSet("deviceId_rand", S.deviceId);
}

async function init(ext) {
  S.classes = [];
  S.filters = {};
  S.filtersBuilt = false;
  S.index = null;
  S.parses = {};
  S.token = "";
  S.tokenTs = 0;
  try {
    await ensureDevice();
    await ensureHost();
    if (!S.index) await fetchIndex();
    await loadClasses();
  } catch (e) {
    S.classes = [];
  }
}

function __jsEvalReturn() {
  return {
    init: init,
    home: home,
    homeVod: homeVod,
    category: category,
    search: search,
    detail: detail,
    play: play
  };
}

var __api = __jsEvalReturn();
export default __api;
