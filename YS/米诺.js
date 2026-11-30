// MiNO（秒播4K）—— TVBox JavaScript 站源
// 从 Python 版本转换而来，加密/签名/协议逻辑与原版一致
// 逆向来源：demo.json 里 {"api":"csp_MiNO"} 指向的 spider.jar

var _P = "0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff";
var _N = "0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551";
var _GX = "0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296";
var _GY = "0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5";

// ★ 全局简介前缀（所有站源统一）
var INTRO_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";

var UA = "okhttp/4.12.0";
var APP_VERSION = "1.0.13";
var VERSION_CODE = "13";
var DEVICE_RISK = "5";
var APP_VERIFY_SIGN = "9D3F7BAD0E160DD63437A1D3267AE87C426700E376D505809E1055BBA42C15E9";
var DEFAULT_HOST = "http://43.248.128.122:578";

// ==================== Java 类型快捷引用 ====================
var _Base64 = Java.type("java.util.Base64");
var _Mac = Java.type("javax.crypto.Mac");
var _SecretKeySpec = Java.type("javax.crypto.spec.SecretKeySpec");
var _MessageDigest = Java.type("java.security.MessageDigest");
var _KeyPairGenerator = Java.type("java.security.KeyPairGenerator");
var _ECGenParameterSpec = Java.type("java.security.spec.ECGenParameterSpec");
var _KeyAgreement = Java.type("javax.crypto.KeyAgreement");
var _Cipher = Java.type("javax.crypto.Cipher");
var _GCMParameterSpec = Java.type("javax.crypto.spec.GCMParameterSpec");
var _SecureRandom = Java.type("java.security.SecureRandom");
var _String = Java.type("java.lang.String");
var _BigInteger = Java.type("java.math.BigInteger");
var _Arrays = Java.type("java.util.Arrays");

// ==================== 工具函数 ====================

function _hex2bytes(hex) {
    var len = hex.length;
    var data = Java.array('byte', new Array(len / 2));
    for (var i = 0; i < len; i += 2) {
        data[i / 2] = parseInt(hex.substr(i, 2), 16) & 0xFF;
    }
    return data;
}

function _bytes2hex(bytes) {
    var sb = [];
    for (var i = 0; i < bytes.length; i++) {
        var b = bytes[i] & 0xFF;
        sb.push((b < 16 ? "0" : "") + b.toString(16));
    }
    return sb.join("");
}

function _b64encode(bytes) {
    return _Base64.getEncoder().encodeToString(bytes);
}

function _b64decode(str) {
    return _Base64.getDecoder().decode(str);
}

function _b64urlDecode(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/");
    var pad = (4 - str.length % 4) % 4;
    while (pad-- > 0) str += "=";
    return _Base64.getDecoder().decode(str);
}

function _sha256Hex(data) {
    var md = _MessageDigest.getInstance("SHA-256");
    if (typeof data === "string") data = _String(data).getBytes("UTF-8");
    return _bytes2hex(md.digest(data));
}

function _sha256(data) {
    var md = _MessageDigest.getInstance("SHA-256");
    if (typeof data === "string") data = _String(data).getBytes("UTF-8");
    return md.digest(data);
}

function _hmacSha256Hex(key, data) {
    if (typeof key === "string") key = _String(key).getBytes("UTF-8");
    if (typeof data === "string") data = _String(data).getBytes("UTF-8");
    var mac = _Mac.getInstance("HmacSHA256");
    mac.init(new _SecretKeySpec(key, "HmacSHA256"));
    return _bytes2hex(mac.doFinal(data));
}

function _md5Hex(data) {
    var md = _MessageDigest.getInstance("MD5");
    if (typeof data === "string") data = _String(data).getBytes("UTF-8");
    return _bytes2hex(md.digest(data));
}

// ==================== P-256 ECC ====================

var _ecKg = null;

function _ecInit() {
    if (_ecKg == null) {
        _ecKg = _KeyPairGenerator.getInstance("EC");
        _ecKg.initialize(new _ECGenParameterSpec("secp256r1"), new _SecureRandom());
    }
}

function _ecKeypair() {
    _ecInit();
    var kp = _ecKg.generateKeyPair();
    var pubKey = kp.getPublic();
    var privKey = kp.getPrivate();
    // 公钥未压缩点: 0x04 || X(32) || Y(32)
    var pubBytes = pubKey.getEncoded();
    // pubBytes 是 X.509 格式，需要提取未压缩点
    // 找到 0x04 开头的 65 字节序列
    var uncompressed = null;
    for (var i = 0; i < pubBytes.length; i++) {
        if ((pubBytes[i] & 0xFF) === 0x04 && i + 65 <= pubBytes.length) {
            var candidate = Java.array('byte', new Array(65));
            for (var j = 0; j < 65; j++) candidate[j] = pubBytes[i + j];
            uncompressed = candidate;
            break;
        }
    }
    if (uncompressed == null) {
        // 直接从坐标构造
        var ecPub = Java.type("java.security.interfaces.ECPublicKey").cast(pubKey);
        var w = ecPub.getW();
        var x = w.getAffineX().toByteArray();
        var y = w.getAffineY().toByteArray();
        // 去掉前导 0x00（如果有），补到 32 字节
        function pad32(b) {
            while (b.length > 32 && (b[0] & 0xFF) === 0x00) {
                var tmp = Java.array('byte', new Array(b.length - 1));
                for (var i = 0; i < tmp.length; i++) tmp[i] = b[i + 1];
                b = tmp;
            }
            while (b.length < 32) {
                var tmp2 = Java.array('byte', new Array(b.length + 1));
                tmp2[0] = 0;
                for (var i = 0; i < b.length; i++) tmp2[i + 1] = b[i];
                b = tmp2;
            }
            return b;
        }
        x = pad32(x);
        y = pad32(y);
        uncompressed = Java.array('byte', new Array(65));
        uncompressed[0] = 0x04;
        for (var i = 0; i < 32; i++) {
            uncompressed[1 + i] = x[i];
            uncompressed[33 + i] = y[i];
        }
    }
    return { privateKey: privKey, publicUncompressed: uncompressed };
}

function _ecdh(privKey, peerUncompressed) {
    // peerUncompressed: 65 字节未压缩点 (0x04 || X || Y)
    var ecPriv = Java.type("java.security.interfaces.ECPrivateKey").cast(privKey);
    var ecSpec = ecPriv.getParams();

    // 从未压缩点构造 ECPublicKey
    var _ECPoint = Java.type("java.security.spec.ECPoint");
    var _ECPublicKeySpec = Java.type("java.security.spec.ECPublicKeySpec");
    var _KeyFactory = Java.type("java.security.KeyFactory");

    var bx = Java.array('byte', new Array(32));
    var by = Java.array('byte', new Array(32));
    for (var i = 0; i < 32; i++) {
        bx[i] = peerUncompressed[1 + i];
        by[i] = peerUncompressed[33 + i];
    }
    // BigInteger 需要去掉前导零
    var xInt = new _BigInteger(1, bx);
    var yInt = new _BigInteger(1, by);
    var point = new _ECPoint(xInt, yInt);
    var pubSpec = new _ECPublicKeySpec(point, ecSpec);
    var kf = _KeyFactory.getInstance("EC");
    var peerPub = kf.generatePublic(pubSpec);

    var ka = _KeyAgreement.getInstance("ECDH");
    ka.init(privKey);
    ka.doPhase(peerPub, true);
    var secret = ka.generateSecret();
    return secret; // 32 字节共享秘密
}

// ==================== HKDF ====================

function _hkdf(ikm, salt, info, n) {
    if (typeof ikm === "string") ikm = _String(ikm).getBytes("UTF-8");
    if (typeof salt === "string") salt = _String(salt).getBytes("UTF-8");
    if (typeof info === "string") info = _String(info).getBytes("UTF-8");

    var hmac = function (k, d) {
        var m = _Mac.getInstance("HmacSHA256");
        m.init(new _SecretKeySpec(k, "HmacSHA256"));
        return m.doFinal(d);
    };

    var prk = hmac(salt, ikm);
    var out = [];
    var t = Java.array('byte', new Array(0));
    var i = 1;
    while (out.length < n) {
        // t = HMAC(prk, t + info + byte(i))
        var concatLen = t.length + info.length + 1;
        var concat = Java.array('byte', new Array(concatLen));
        var ci = 0;
        for (var k = 0; k < t.length; k++) concat[ci++] = t[k];
        for (var k = 0; k < info.length; k++) concat[ci++] = info[k];
        concat[ci] = (byte) i;
        t = hmac(prk, concat);
        for (var k = 0; k < t.length; k++) out.push(t[k]);
        i++;
    }
    // 转为 Java byte[] 取前 n 字节
    var result = Java.array('byte', new Array(n));
    for (var k = 0; k < n; k++) result[k] = out[k];
    return result;
}

// ==================== AES-256-GCM 解密 ====================

function _aesGcmDecrypt(key, iv, blob) {
    // blob = 密文 || 16 字节 tag
    try {
        var cipherLen = blob.length - 16;
        var ct = Java.array('byte', new Array(cipherLen));
        var tag = Java.array('byte', new Array(16));
        for (var i = 0; i < cipherLen; i++) ct[i] = blob[i];
        for (var i = 0; i < 16; i++) tag[i] = blob[cipherLen + i];

        // 把密文和 tag 拼起来给 Cipher (AES/GCM 模式要求)
        var ctWithTag = Java.array('byte', new Array(blob.length));
        for (var i = 0; i < blob.length; i++) ctWithTag[i] = blob[i];

        var cipher = _Cipher.getInstance("AES/GCM/NoPadding");
        var spec = new _GCMParameterSpec(128, iv);
        var sk = new _SecretKeySpec(key, "AES");
        cipher.init(_Cipher.DECRYPT_MODE, sk, spec);
        var plain = cipher.doFinal(ctWithTag);
        return plain;
    } catch (e) {
        return null;
    }
}

// ==================== Spider 对象 ====================

var Spider = {
    host: DEFAULT_HOST,
    page_size: 20,
    _dev: "",
    _sid: "",
    _sk: null,
    _bk: null,
    _exp: 0,
    _rotate: 1,
    _fallback: 1,
    _last_ok: {},
    _search_cache: {},
    _play_cache: {},

    classes: [
        { type_id: "1", type_name: "电影" },
        { type_id: "2", type_name: "连续剧" },
        { type_id: "3", type_name: "综艺" },
        { type_id: "4", type_name: "动漫" },
        { type_id: "20", type_name: "短剧" },
        { type_id: "21", type_name: "少儿" },
        { type_id: "22", type_name: "漫剧" },
        { type_id: "23", type_name: "纪录片" }
    ],
    sort_list: [["", "默认"], ["hits", "最热"], ["score", "评分"]],
    area_list: [["", "全部"], ["内地", "内地"], ["中国香港", "中国香港"], ["中国台湾", "中国台湾"],
                ["美国", "美国"], ["韩国", "韩国"], ["日本", "日本"], ["英国", "英国"],
                ["法国", "法国"], ["泰国", "泰国"], ["印度", "印度"]],
    lang_list: [["", "全部"], ["国语", "国语"], ["英语", "英语"], ["日语", "日语"],
                ["韩语", "韩语"], ["粤语", "粤语"]],
    year_list: (function () {
        var arr = [["", "全部"]];
        for (var y = 2026; y >= 2009; y--) arr.push([String(y), String(y)]);
        return arr;
    })(),

    // ---------- 基础 ----------
    getName: function () {
        return "MiNO秒播4K";
    },

    getDependence: function () {
        return [];
    },

    setExtendInfo: function (extend) {
    },

    isVideoFormat: function (url) {
        var u = (url || "").toLowerCase();
        return u.indexOf(".m3u8") >= 0 || u.indexOf(".mp4") >= 0 || u.indexOf(".flv") >= 0 || u.indexOf("cmecloud") >= 0;
    },

    manualVideoCheck: function () {
        return false;
    },

    localProxy: function (param) {
        return null;
    },

    _genDev: function () {
        var sr = new _SecureRandom();
        var bytes = Java.array('byte', new Array(16));
        sr.nextBytes(bytes);
        return _bytes2hex(bytes);
    },

    init: function (extend) {
        try {
            var cfg = {};
            if (extend) {
                if (typeof extend === "string") {
                    if (extend.trim().charAt(0) === "{") {
                        cfg = JSON.parse(extend);
                    }
                } else if (typeof extend === "object") {
                    cfg = extend;
                }
            }
            var base = String(cfg.base || "").trim().replace(/\/+$/, "");
            if (base.indexOf("http") === 0) {
                this.host = base;
            }
            var dev = String(cfg.device_id || "").trim();
            if (dev) this._dev = dev;
            if (cfg.rotate_device !== undefined && cfg.rotate_device !== null) {
                this._rotate = parseInt(cfg.rotate_device || "0", 10);
            }
            if (cfg.auto_fallback !== undefined && cfg.auto_fallback !== null) {
                this._fallback = parseInt(cfg.auto_fallback || "0", 10);
            }
            this.page_size = Math.max(5, parseInt(cfg.page_size || "20", 10));
        } catch (e) {}
        if (!this._dev) {
            this._dev = this._genDev();
        }
        // 握手重试一次
        for (var i = 0; i < 2; i++) {
            try {
                if (this._ensure()) break;
            } catch (e) {}
            try { Thread.sleep(500); } catch (e) {}
        }
    },

    // ---------- 会话握手 ----------
    _ensure: function () {
        var now = Math.floor(Date.now() / 1000);
        if (this._sid && now < this._exp) return true;

        if (!this._dev) this._dev = this._genDev();

        var kp = _ecKeypair();
        var pubB64 = _b64encode(kp.publicUncompressed);

        var bodyObj = {
            platform: "android",
            version: APP_VERSION,
            device_id: this._dev,
            client_pub: pubB64,
            device_brand: "Xiaomi",
            device_manufacturer: "Xiaomi",
            device_model: "MI 8",
            sig_src: "java",
            so_version: 13
        };
        var bodyJson = JSON.stringify(bodyObj);

        var headers = {
            "User-Agent": UA,
            "Content-Type": "application/json"
        };
        var raw = http.post(this.host + "/api/v1/security/init", bodyJson, headers);
        if (!raw) return false;

        var j = JSON.parse(raw);
        var data = j.data || {};
        var sid = data.session_id || "";
        var pubS = data.server_pub || "";
        if (!sid || !pubS) return false;

        var peer = _b64decode(pubS);
        if (peer.length !== 65 || (peer[0] & 0xFF) !== 4) return false;

        var secret = _ecdh(kp.privateKey, peer);
        this._sid = sid;
        this._sk = _hkdf(secret, sid, "bwv/apisec/ecdh-signkey/v1", 32);
        this._bk = _hkdf(secret, sid, "bwv/apisec/ecdh-bodykey/v1", 32);
        var ttl = parseInt(data.expires_in || "600", 10);
        this._exp = Math.floor(Date.now() / 1000) + Math.max(60, ttl - 60);
        return true;
    },

    // ---------- URL 编码 ----------
    _encodeURI: function (s) {
        // Java 的 URLEncoder 兼容
        var _URLEncoder = Java.type("java.net.URLEncoder");
        return _URLEncoder.encode(String(s || ""), "UTF-8").replace(/\+/g, "%20");
    },

    // ---------- 签名请求 ----------
    _api: function (path, query, method, body) {
        query = query || "";
        method = (method || "GET").toUpperCase();
        body = body || "";

        var key = method + "|" + path + "|" + query + "|" + body;
        var cached = this._last_ok[key] || {};
        var fb = this._fallback;
        var last = cached;

        for (var attempt = 0; attempt < 2; attempt++) {
            var now = Math.floor(Date.now() / 1000);
            if (!(this._sid && now < this._exp)) {
                try {
                    if (!this._ensure()) {
                        return (fb && cached) ? cached : {};
                    }
                } catch (e) {
                    return (fb && cached) ? cached : {};
                }
            }

            var ts = String(Math.floor(Date.now() / 1000));
            var nonce = this._genDev(); // 16 字节 hex = 32 chars
            var rawBody = body ? _String(body).getBytes("UTF-8") : Java.array('byte', new Array(0));
            var bhash = _sha256Hex(rawBody);

            var q = "";
            if (query) {
                var parts = [];
                var pairs = query.split("&");
                for (var pi = 0; pi < pairs.length; pi++) {
                    var p = pairs[pi];
                    if (p) parts.push(p);
                }
                parts.sort(function (a, b) {
                    var ka = a.split("=")[0];
                    var kb = b.split("=")[0];
                    return ka < kb ? -1 : (ka > kb ? 1 : 0);
                });
                q = parts.join("&");
            }

            var src = method + "\n" + path + "\n" + q + "\n" + bhash + "\n" +
                      ts + "\n" + nonce + "\n" + this._dev + "\n" + this._sid + "\n" + APP_VERSION;

            var sign = _hmacSha256Hex(this._sk, src);

            var headers = {
                "User-Agent": UA,
                "X-Session-Id": this._sid,
                "X-Device-Id": this._dev,
                "X-Version-Code": VERSION_CODE,
                "X-Device-Risk": DEVICE_RISK,
                "app-os": "android",
                "app-api-verify-sign": APP_VERIFY_SIGN,
                "X-App-Version": APP_VERSION,
                "X-Timestamp": ts,
                "X-Nonce": nonce,
                "X-Sign": sign,
                "X-Body-Sha256": bhash
            };
            if (body) {
                headers["Content-Type"] = "application/json; charset=utf-8";
            }

            var url = this.host + path;
            if (q) url += "?" + q;

            var txt = null;
            try {
                if (method === "POST") {
                    txt = http.post(url, body, headers);
                } else {
                    txt = http.get(url, headers);
                }
            } catch (e) {
                txt = null;
            }

            if (!txt) {
                if (attempt === 0) {
                    this._exp = 0;
                    continue;
                }
                return (fb && cached) ? cached : (last || {});
            }

            try {
                last = JSON.parse(txt);
            } catch (e) {
                last = {};
            }

            var code = last.code;
            var msg = String(last.msg || "");
            if (attempt === 0 && (msg.indexOf("频繁") >= 0 || msg.toLowerCase().indexOf("rate") >= 0)) {
                try { Thread.sleep(1500); } catch (e) {}
                continue;
            }
            if ((code === 4600 || code === 4601 || code === 401) && attempt === 0) {
                this._exp = 0;
                continue;
            }
            if (code === 4805 && attempt === 0) {
                if (this._rotate) this._dev = this._genDev();
                this._exp = 0;
                continue;
            }

            var data = last.data;
            if (data && typeof data === "object" && data.enc === 1 && data.payload) {
                try {
                    var blob = _b64decode(data.payload);
                    var iv = Java.array('byte', new Array(12));
                    for (var bi = 0; bi < 12; bi++) iv[bi] = blob[bi];
                    var rest = Java.array('byte', new Array(blob.length - 12));
                    for (var bi = 0; bi < rest.length; bi++) rest[bi] = blob[12 + bi];
                    var plain = _aesGcmDecrypt(this._bk, iv, rest);
                    if (plain) {
                        var plainStr = new _String(plain, "UTF-8");
                        last.data = JSON.parse(String(plainStr));
                    }
                } catch (e) {}
            }

            if ((code === 0 || code === 1) && (typeof last.data === "object")) {
                this._last_ok[key] = {};
                for (var k in last) this._last_ok[key][k] = last[k];
                // 限量 128
                var keys = Object.keys(this._last_ok);
                while (keys.length > 128) {
                    delete this._last_ok[keys.shift()];
                }
            }
            return last;
        }
        return (fb && cached) ? cached : (last || {});
    },

    // ---------- 数据映射 ----------
    _pic: function (u) {
        u = (u || "").trim();
        if (u.indexOf("//") === 0) u = "https:" + u;
        return u;
    },

    _vod: function (v) {
        if (!v || typeof v !== "object") return null;
        var vid = String(v.vod_id || "").trim();
        var name = String(v.vod_name || "").trim();
        if (!vid || !name) return null;
        var remarks = String(v.vod_remarks || "").trim();
        if (!remarks) {
            var bits = [];
            if (v.vod_year) bits.push(String(v.vod_year));
            if (v.vod_area) bits.push(String(v.vod_area));
            remarks = bits.join("·");
        }
        if (!remarks && v.vod_score) remarks = "评分" + v.vod_score;
        return {
            vod_id: vid,
            vod_name: name,
            vod_pic: this._pic(v.vod_pic),
            vod_remarks: remarks
        };
    },

    _list: function (videos) {
        var out = [];
        var arr = videos || [];
        for (var i = 0; i < arr.length; i++) {
            var item = this._vod(arr[i]);
            if (item) out.push(item);
        }
        return out;
    },

    // ---------- 六方法 ----------
    homeContent: function (filter) {
        var filters = {};
        if (filter) {
            var self = this;
            function opts(pairs) {
                var r = [];
                for (var i = 0; i < pairs.length; i++) {
                    r.push({ n: pairs[i][1], v: pairs[i][0] });
                }
                return r;
            }
            for (var ci = 0; ci < this.classes.length; ci++) {
                var c = this.classes[ci];
                filters[c.type_id] = [
                    { key: "sort", name: "排序", value: opts(this.sort_list) },
                    { key: "area", name: "地区", value: opts(this.area_list) },
                    { key: "year", name: "年份", value: opts(this.year_list) },
                    { key: "lang", name: "语言", value: opts(this.lang_list) }
                ];
            }
        }
        return { class: this.classes, filters: filters };
    },

    homeVideoContent: function () {
        try {
            var j = this._api("/api/v1/category/videos", "page=1&page_size=" + this.page_size + "&type_id=2");
            var d = j.data || {};
            return { list: this._list(d.videos || []) };
        } catch (e) {
            return { list: [] };
        }
    },

    categoryContent: function (tid, pg, filter, extend) {
        try {
            pg = Math.max(1, parseInt(pg || "1", 10));
        } catch (e) {
            pg = 1;
        }
        var query = "type_id=" + this._encodeURI(tid) + "&page=" + pg + "&page_size=" + this.page_size;
        if (extend && typeof extend === "object") {
            var keys = ["sort", "area", "year", "lang", "class"];
            for (var ki = 0; ki < keys.length; ki++) {
                var k = keys[ki];
                var v = extend[k];
                if (v && String(v) !== "全部") {
                    query += "&" + k + "=" + this._encodeURI(v);
                }
            }
        }
        try {
            var j = this._api("/api/v1/category/videos", query);
            var data = j.data || {};
            var videos = data.videos || [];
            var pag = data.pagination || {};
            var total = parseInt(pag.total || "0", 10);
            var pages = parseInt(pag.total_pages || "0", 10);
            if (pages <= 0) pages = videos.length > 0 ? pg + 1 : pg;
            return {
                list: this._list(videos),
                page: pg,
                pagecount: pages,
                limit: this.page_size,
                total: total
            };
        } catch (e) {
            return { list: [], page: pg, pagecount: pg, limit: this.page_size, total: 0 };
        }
    },

    detailContent: function (ids) {
        try {
            var vid = (ids && ids.length > 0) ? String(ids[0]).trim() : "";
            if (!vid) return { list: [] };

            var j = this._api("/api/v1/video/detail", "id=" + this._encodeURI(vid));
            var info = ((j.data || {}).vod_info) || {};
            if (!info || typeof info !== "object") return { list: [] };

            var froms = [], urls = [];
            var players = info.vod_url_with_player || [];
            for (var li = 0; li < players.length; li++) {
                var line = players[li];
                var code = String(line.code || "").trim();
                var name = String(line.name || "").trim() || code;
                var raw = String(line.url || "").trim();
                if (!raw) continue;
                var eps = [], seen = {};
                var segs = raw.split("#");
                for (var si = 0; si < segs.length; si++) {
                    var seg = segs[si].trim();
                    if (!seg || seg.indexOf("$") < 0) continue;
                    var idx = seg.indexOf("$");
                    var ep = seg.substring(0, idx).trim();
                    var token = seg.substring(idx + 1).trim();
                    if (!ep || !token || seen[token]) continue;
                    seen[token] = true;
                    eps.push(ep.replace(/\$/g, " ") + "$" + code + "|" + token);
                }
                if (eps.length > 0) {
                    froms.push(name.replace(/\$/g, " ").replace(/#/g, " "));
                    urls.push(eps.join("#"));
                }
            }
            if (froms.length === 0) return { list: [] };

            var year = String(info.vod_year || "").trim().substring(0, 4);
            var remarks = String(info.vod_remarks || "").trim();
            if (!remarks && info.vod_score) remarks = "评分" + info.vod_score;

            // ★ 简介添加全局前缀
            var contentRaw = String(info.vod_content || info.vod_blurb || "").trim();
            var vod_content = contentRaw ? INTRO_PREFIX + "\n" + contentRaw : "";

            var vod = {
                vod_id: String(info.vod_id || vid),
                vod_name: String(info.vod_name || "").trim(),
                vod_pic: this._pic(info.vod_pic),
                type_name: String(info.vod_class || info.type_name || "").trim(),
                vod_year: year,
                vod_area: String(info.vod_area || "").trim(),
                vod_actor: String(info.vod_actor || "").trim(),
                vod_director: String(info.vod_director || "").trim(),
                vod_remarks: remarks,
                vod_content: vod_content,
                vod_play_from: froms.join("$$$"),
                vod_play_url: urls.join("$$$")
            };
            return { list: [vod] };
        } catch (e) {
            return { list: [] };
        }
    },

    searchContent: function (key, quick, pg) {
        try {
            pg = Math.max(1, parseInt(pg || "1", 10));
        } catch (e) {
            pg = 1;
        }
        var kw = String(key || "").trim();
        var size = quick ? 10 : 20;

        try {
            var cacheKey = kw + "|" + (quick ? "1" : "0") + "|" + pg;
            var ent = this._search_cache[cacheKey];
            if (ent && (Date.now() / 1000 - ent[0]) < 120) {
                return JSON.parse(JSON.stringify(ent[1]));
            }

            var j = this._api("/api/v1/search", "page=" + pg + "&page_size=" + size + "&wd=" + this._encodeURI(kw));
            var data = j.data || {};
            if (!data || Object.keys(data).length === 0) {
                throw new Error("empty search response");
            }
            var hits = data.hits || [];
            if (kw) {
                var low = kw.toLowerCase();
                hits.sort(function (h1, h2) {
                    var n1 = (h1 && typeof h1 === "object") ? String(h1.vod_name || "").toLowerCase() : "";
                    var n2 = (h2 && typeof h2 === "object") ? String(h2.vod_name || "").toLowerCase() : "";
                    var c1 = (n1.indexOf(low) >= 0) ? 0 : 1;
                    var c2 = (n2.indexOf(low) >= 0) ? 0 : 1;
                    return c1 - c2;
                });
            }
            if (quick) {
                var matched = [];
                for (var mi = 0; mi < hits.length; mi++) {
                    var h = hits[mi];
                    if (h && typeof h === "object") {
                        var nn = String(h.vod_name || "").toLowerCase();
                        if (nn.indexOf(kw.toLowerCase()) >= 0) matched.push(h);
                    }
                }
                hits = matched.length > 0 ? matched : hits.slice(0, size);
            }
            if (kw && hits.length === 0) {
                throw new Error("empty hits");
            }
            var res = {
                list: this._list(hits),
                page: pg,
                limit: parseInt(data.limit || String(size), 10),
                total: parseInt(data.total || String(hits.length), 10)
            };
            var pages = parseInt(data.total_pages || "0", 10);
            if (pages > 0) res.pagecount = pages;

            this._search_cache[cacheKey] = [Math.floor(Date.now() / 1000), res];
            // 限量 + 清理
            var ckArr = Object.keys(this._search_cache);
            if (ckArr.length > 100) {
                var now = Date.now() / 1000;
                for (var ci = 0; ci < ckArr.length; ci++) {
                    var cv = this._search_cache[ckArr[ci]];
                    if (now - cv[0] > 300) delete this._search_cache[ckArr[ci]];
                }
                ckArr = Object.keys(this._search_cache);
                while (ckArr.length > 100) {
                    delete this._search_cache[ckArr.shift()];
                }
            }
            return res;
        } catch (e) {
            // 回退缓存
            var cache = this._search_cache || {};
            var ckArr2 = Object.keys(cache);
            var same = [];
            for (var ci2 = 0; ci2 < ckArr2.length; ci2++) {
                if (ckArr2[ci2].indexOf(kw + "|") === 0) {
                    same.push([ckArr2[ci2], cache[ckArr2[ci2]]]);
                }
            }
            if (same.length > 0) {
                same.sort(function (a, b) { return b[1][0] - a[1][0]; });
                var ent2 = same[0][1];
                if (Date.now() / 1000 - ent2[0] < 300) {
                    var out = JSON.parse(JSON.stringify(ent2[1]));
                    out.page = pg;
                    return out;
                }
            }
            return { list: [], page: pg, limit: size };
        }
    },

    // ---------- 播放 ----------
    _ticket: function (token) {
        try {
            var body = JSON.stringify({ token: token });
            var j = this._api("/api/v1/vod/ticket", "", "POST", body);
            if (String(j.code) !== "1") return "";
            return ((j.data || {}).ticket) || "";
        } catch (e) {
            return "";
        }
    },

    _b64json: function (s) {
        try {
            var raw = _b64urlDecode(s);
            var str = new _String(raw, "UTF-8");
            return JSON.parse(String(str));
        } catch (e) {
            return {};
        }
    },

    _resolve: function (ticket) {
        var parts = ticket.split(".");
        var obj = this._b64json(parts[0]);
        var data = (obj.data) || {};
        var url = String(data.url || "").trim();
        var api = String(data.parse_api || "").trim();
        api = api.replace(/\\u00026/g, "&").replace(/\u0002/g, "").replace(/\\u0002/g, "");
        if (!url) return { real: "", fallback: "" };

        var cands = [];
        if (api) {
            if (api.charAt(0) === "/") api = this.host + api;
            if (api.indexOf("{md5}") >= 0) {
                cands.push(api.replace(/\{md5\}/g, _md5Hex(url)));
                cands.push(api.replace(/\{md5\}/g, this._encodeURI(url)));
            } else {
                cands.push(api + this._encodeURI(url));
            }
        }

        for (var ci = 0; ci < cands.length; ci++) {
            for (var ri = 0; ri < 2; ri++) {
                try {
                    var txt = http.get(cands[ci], {
                        "User-Agent": UA,
                        "Referer": "https://www.google.com/"
                    });
                    if (!txt) continue;
                    txt = String(txt).trim();
                    if (!txt) continue;
                    if (txt.charAt(0) === "{") {
                        var obj2 = JSON.parse(txt);
                        var real = obj2.url || ((obj2.data || {}).url) || "";
                        if (typeof real === "object" && real !== null) real = real.url || "";
                        real = String(real).trim();
                        if (real.indexOf("http") === 0) return { real: real, fallback: cands[ci] };
                    } else if (txt.indexOf("http") === 0) {
                        var firstLine = txt.split("\n")[0].trim();
                        return { real: firstLine, fallback: cands[ci] };
                    }
                } catch (e) {
                    continue;
                }
            }
        }
        return { real: "", fallback: cands.length > 0 ? cands[0] : "" };
    },

    playerContent: function (flag, id, vipFlags) {
        var pid = String(id || "").trim();
        var token = pid;
        if (pid.indexOf("|") >= 0) {
            token = pid.substring(pid.indexOf("|") + 1).trim();
        }
        if (!token) {
            return { parse: 1, url: "", header: { "User-Agent": UA } };
        }

        var ent = this._play_cache[token];
        if (ent && (Date.now() / 1000 - ent[0]) < 600 && String(ent[1]).indexOf("http") === 0) {
            return { parse: 0, url: ent[1], header: { "User-Agent": UA } };
        }

        var ticket = this._ticket(token);
        if (ticket) {
            var res = this._resolve(ticket);
            if (res.real && res.real.indexOf("http") === 0) {
                this._play_cache[token] = [Math.floor(Date.now() / 1000), res.real, res.fallback];
                var pkeys = Object.keys(this._play_cache);
                while (pkeys.length > 200) {
                    delete this._play_cache[pkeys.shift()];
                }
                return { parse: 0, url: res.real, header: { "User-Agent": UA } };
            }
            if (res.fallback && res.fallback.indexOf("http") === 0) {
                return { parse: 1, url: res.fallback, header: { "User-Agent": UA } };
            }
        }
        return { parse: 0, url: "", header: { "User-Agent": UA } };
    }
};
