// 咪咕视频 xyz/php
//作者  琉芸  js版
const appConfig = {
    siteName: "咪咕视频",
    apiUrl: "https://xy.183933.xyz/php/咪咕.php",
    parseUrl: "https://183933.xyz/xiaye.php?url="
};
const UA = "Mozilla/5.0 (Linux; Android 10; M2012K11AC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const DESC_PREFIX = "【琉🔹芸❤广告勿信👉剧情】📢";
function withPrefix(s) {
    s = s || "";
    if (!s || s.startsWith(DESC_PREFIX)) return s;
    return DESC_PREFIX + s;
}

let classCache = null;

async function fetchJson(url) {
    const res = await req(url, {
        method: "GET",
        headers: { "User-Agent": UA },
        timeout: 20000
    });
    return JSON.parse(res.content);
}

async function getClasses() {
    if (classCache) return classCache;
    const data = await fetchJson(appConfig.apiUrl);
    classCache = (data.class || []).map(c => ({
        type_id: String(c.type_id),
        type_name: c.type_name
    }));
    return classCache;
}

async function init(ext) {
    console.log("初始化爬虫:", appConfig.siteName);
}

function mapListItem(item) {
    return {
        vod_id: String(item.vod_id),
        vod_name: item.vod_name || "",
        vod_pic: item.vod_pic || "",
        vod_remarks: item.vod_remarks || ""
    };
}

async function home(filter) {
    let classes = [];
    let list = [];
    try {
        classes = await getClasses();
    } catch (e) {
        console.error("分类获取失败:", e.message);
    }

    // 首页推荐: 前4个分类各取8条
    try {
        const top4 = classes.slice(0, 4);
        const results = await Promise.all(top4.map(c =>
            fetchJson(`${appConfig.apiUrl}?ac=detail&t=${c.type_id}&pg=1`).catch(() => null)
        ));
        let seen = {};
        results.forEach(data => {
            if (!data || !data.list) return;
            data.list.slice(0, 8).forEach(item => {
                const id = String(item.vod_id);
                if (seen[id]) return;
                seen[id] = true;
                list.push(mapListItem(item));
            });
        });
    } catch (e) {
        console.error("首页推荐获取失败:", e.message);
    }

    return JSON.stringify({
        class: classes,
        filters: {},
        list: list
    });
}

async function category(tid, pg, filter, extend) {
    pg = pg || 1;
    try {
        const data = await fetchJson(`${appConfig.apiUrl}?ac=detail&t=${tid}&pg=${pg}`);
        const list = (data.list || []).map(mapListItem);
        return JSON.stringify({
            list: list,
            page: pg,
            pagecount: list.length > 0 ? pg + 1 : pg,
            limit: 20,
            total: 9999
        });
    } catch (e) {
        console.error("分类列表获取失败:", e.message);
        return JSON.stringify({ list: [], pagecount: 0 });
    }
}

async function search(wd, quick, page) {
    page = page || 1;
    try {
        const data = await fetchJson(`${appConfig.apiUrl}?wd=${encodeURIComponent(wd)}&pg=${page}`);
        const list = (data.list || []).map(mapListItem);
        return JSON.stringify({
            list: list,
            page: page,
            pagecount: list.length >= 20 ? page + 1 : page
        });
    } catch (e) {
        console.error("搜索失败:", e.message);
        return JSON.stringify({ list: [], pagecount: 0 });
    }
}

async function detail(id) {
    try {
        const data = await fetchJson(`${appConfig.apiUrl}?ac=detail&ids=${encodeURIComponent(String(id))}`);
        const v = (data.list || [])[0];
        if (!v || !v.vod_name) return JSON.stringify({ list: [] });

        // 双线路: 咪咕视频(内置xiaye解析) + 琉芸(外部全局解析), 共享同一批真实播放页地址
        const episodes = String(v.vod_play_url || "").split("#").filter(s => s.indexOf("$") > 0);
        const vod_play_from = "咪咕视频$$$琉芸";
        const vod_play_url = episodes.join("#") + "$$$" + episodes.join("#");

        return JSON.stringify({
            list: [{
                vod_id: String(v.vod_id),
                vod_name: v.vod_name || "",
                vod_pic: v.vod_pic || "",
                vod_actor: v.vod_actor || "",
                vod_director: v.vod_director || "",
                vod_area: v.vod_area || "",
                vod_year: String(v.vod_year || "").trim(),
                vod_remarks: v.vod_remarks || "",
                vod_content: withPrefix(v.vod_content || ""),
                vod_play_from: vod_play_from,
                vod_play_url: vod_play_url
            }]
        });
    } catch (error) {
        console.error(`解析详情异常 [ID: ${id}]:`, error);
        return JSON.stringify({ list: [] });
    }
}

async function play(flag, id, flags) {
    try {
        const url = String(id || "");
        if (!url.startsWith("http")) return JSON.stringify({ parse: 0, url: "" });

        // 琉芸线路: 直接走外部全局解析
        if (flag === "琉芸") {
            return JSON.stringify({
                parse: 1,
                jx: 1,
                header: { "User-Agent": UA },
                url: url
            });
        }

        // 咪咕视频线路: 内置xiaye解析器出直链
        try {
            const data = await fetchJson(appConfig.parseUrl + encodeURIComponent(url));
            if (data && data.code === 200 && data.url) {
                return JSON.stringify({
                    parse: 0,
                    header: { "User-Agent": UA },
                    url: data.url
                });
            }
        } catch (e) {
            console.error("解析器调用失败:", e.message);
        }

        // 内置解析失败走外部全局解析(jx:1), 可手动切换解析口
        return JSON.stringify({
            parse: 1,
            jx: 1,
            header: { "User-Agent": UA },
            url: url
        });
    } catch (e) {
        console.error("播放失败:", e);
        return JSON.stringify({ parse: 0, url: "" });
    }
}

export default {
    init,
    home,
    category,
    detail,
    search,
    play
};
