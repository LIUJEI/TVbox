// 大片 TVBox QuickJS 爬虫（由 gitee lyun_1_0/TS TY/大片.py 转换）
// 站点：https://www.66dpw.vip（苹果CMS mxpro 模板）
// 分类页容器0 为真实分页列表，其余为固定推荐区；播放一律 parse:1 交 TVBox 内置嗅探解析 player_aaaa
// 搜索：XML/JSON API 已关闭(closed) + HTML 搜索有系统安全验证 → 自动优雅降级返回空列表
const HOST = 'https://www.66dpw.vip';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';

function fetchText(url, referer) {
  const headers = { 'User-Agent': UA, 'Referer': referer || HOST + '/' };
  for (let i = 0; i < 3; i++) {
    try {
      const r = req(url, { headers: headers, timeout: 20000 });
      if (r && r.content && r.content.length > 100) return r.content;
    } catch (e) {}
  }
  return '';
}

function abs(u) {
  if (!u) return '';
  if (u.indexOf('http') === 0) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.charAt(0) === '/') return HOST + u;
  return HOST + '/' + u;
}

function pgNum(pg) {
  const v = parseInt(String(pg || '1'), 10);
  return (isNaN(v) || v < 1) ? 1 : v;
}

// 从 HTML 片段提取卡片（voddetail a + title + data-original + note）
function parseCardsFrom(frag) {
  const list = [];
  const seen = {};
  const re = /<a[^>]*href="\/voddetail\/(\d+)\.html"[^>]*title="([^"]*)"[^>]*>[\s\S]*?data-original="([^"]*)"/g;
  let m;
  while ((m = re.exec(frag)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = 1;
    // 备注：就近模块 note
    let remark = '';
    const after = frag.slice(m.index, m.index + 2000);
    const rm = after.match(/<div class="module-item-note">([^<]*)<\/div>/);
    if (rm) remark = rm[1].trim();
    list.push({ vod_id: m[1], vod_name: m[2].trim(), vod_remarks: remark, vod_pic: abs(m[3]) });
  }
  return list;
}

// 分类页只取容器0（第一个 module-items 块），其余为固定推荐区
function firstContainer(html) {
  const m = html.match(/<div class="module-items[^"]*">/);
  if (!m) return html;
  const start = m.index;
  const rest = html.slice(start + m[0].length);
  const n = rest.match(/<div class="module-items[^"]*">/);
  return n ? rest.slice(0, n.index) : rest;
}

const spider = {
  init: function (ext) {},

  home: function (filter) {
    const classes = [
      { type_id: '1', type_name: '电影' },
      { type_id: '2', type_name: '动漫' },
      { type_id: '3', type_name: '剧集' },
      { type_id: '4', type_name: '短剧' },
      { type_id: '5', type_name: '综艺' },
    ];
    return JSON.stringify({ 'class': classes, filters: {} });
  },

  homeVod: function () {
    return this.category('1', 1, false, null);
  },

  category: function (tid, pg, filter, extend) {
    const page = pgNum(pg);
    const url = page === 1 ? HOST + '/vodtype/' + tid + '.html' : HOST + '/vodtype/' + tid + '-' + page + '.html';
    const html = fetchText(url);
    if (!html) return JSON.stringify({ list: [], page: page, pagecount: 1, limit: 24, total: 0 });
    const list = parseCardsFrom(firstContainer(html));
    // 分页：提取显式页码链接；无分页 UI（无限加载型）时按列表非空放行下一页
    let pagecount = 1;
    const pRe = new RegExp('href="/vodtype/' + tid + '-(\\d+)\\.html"', 'g');
    let pm;
    while ((pm = pRe.exec(html)) !== null) {
      const v = parseInt(pm[1], 10);
      if (v > pagecount) pagecount = v;
    }
    if (pagecount === 1 && list.length) pagecount = 9999;
    return JSON.stringify({ list: list, page: page, pagecount: pagecount, limit: 24, total: 0 });
  },

  detail: function (ids) {
    const vid = String(Array.isArray(ids) ? ids[0] : ids).trim();
    if (!vid) return JSON.stringify({ list: [] });
    const html = fetchText(HOST + '/voddetail/' + vid + '.html');
    if (!html) return JSON.stringify({ list: [] });

    let title = '';
    const tm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (tm) title = tm[1].replace(/<[^>]+>/g, '').trim();

    let pic = '';
    const pm = html.match(/class="[^"]*lazyload[^"]*"[^>]*data-original="([^"]*)"/) || html.match(/video-cover[\s\S]*?data-original="([^"]*)"/);
    if (pm) pic = abs(pm[1]);

    let desc = '';
    const dm = html.match(/module-info-introduction-content[^>]*>([\s\S]*?)<\/div>/);
    if (dm) desc = dm[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    desc = PREFIX + desc;

    function infoOf(label) {
      const im = html.match(new RegExp('module-info-item-title">' + label + '：?</span>\\s*<div class="module-info-item-content">([\\s\\S]*?)</div>'));
      if (!im) return '';
      return im[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    }

    // 线路名（dropdown-value 或 tab-name）与 module-play-list 块按 DOM 序配对
    const names = [];
    const nRe = /data-dropdown-value="([^"]*)"/g;
    let nm;
    while ((nm = nRe.exec(html)) !== null) names.push(nm[1].trim());
    if (!names.length) {
      const tRe = /<span[^>]*class="[^"]*module-tab-name[^"]*"[^>]*>([^<]+)<\/span>/g;
      while ((nm = tRe.exec(html)) !== null) names.push(nm[1].trim());
    }

    const playFrom = [];
    const playList = [];
    const blocks = html.match(/<div class="module-play-list">[\s\S]*?<\/div>\s*<\/div>/g) || [];
    if (blocks.length) {
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const eps = [];
        const eRe = new RegExp('href="/vodplay/' + vid + '-(\\d+)-(\\d+)\\.html"[\\s\\S]*?<span>([^<]*)</span>', 'g');
        let em;
        let n = 0;
        while ((em = eRe.exec(b)) !== null) {
          n++;
          const epName = (em[3] || ('第' + n + '集')).trim();
          eps.push(epName + '$' + vid + '-' + em[1] + '-' + em[2]);
        }
        if (eps.length) {
          playFrom.push(names[i] || ('线路' + (i + 1)));
          playList.push(eps.join('#'));
        }
      }
    }
    if (!playFrom.length) {
      // 单块 fallback：全页面扫
      const eps = [];
      const eRe = new RegExp('class="module-play-list-link"[^>]*href="/vodplay/' + vid + '-(\\d+)-(\\d+)\\.html"[\\s\\S]*?<span>([^<]*)</span>', 'g');
      let em;
      let n = 0;
      while ((em = eRe.exec(html)) !== null) {
        n++;
        eps.push(((em[3] || ('第' + n + '集')).trim()) + '$' + vid + '-' + em[1] + '-' + em[2]);
      }
      if (eps.length) {
        playFrom.push(names[0] || '默认');
        playList.push(eps.join('#'));
      } else {
        playFrom.push('默认');
        playList.push('正片$' + vid);
      }
    }

    const vod = {
      vod_id: vid,
      vod_name: title,
      vod_pic: pic,
      vod_year: infoOf('年份'),
      vod_area: infoOf('地区'),
      vod_remarks: infoOf('更新') || infoOf('状态'),
      vod_actor: infoOf('主演'),
      vod_director: infoOf('导演'),
      vod_content: desc,
      vod_play_from: playFrom.join('$$$'),
      vod_play_url: playList.join('$$$'),
    };
    return JSON.stringify({ list: [vod] });
  },

  play: function (flag, id, vipFlags) {
    const pid = String(id || '').trim();
    if (!pid) return JSON.stringify({ parse: 0, url: '' });
    // 媒体直链直接返回
    if (/\.m3u8|\.mp4|\.m4v|\.flv|\.webm|\.ts(\?|$)/i.test(pid)) {
      return JSON.stringify({ parse: 0, url: pid, header: { 'User-Agent': UA, 'Referer': HOST + '/' } });
    }
    // 一律交 TVBox 内置嗅探解析播放页 player_aaaa（encrypt:2 → B站等网页地址）
    return JSON.stringify({ parse: 1, url: HOST + '/vodplay/' + pid + '.html', header: { 'User-Agent': UA, 'Referer': HOST + '/' } });
  },

  search: function (key, quick, pg) {
    const page = pgNum(pg);
    const kw = encodeURIComponent(key);
    const list = [];

    // XML API（当前返回 closed，自动跳过）
    const xml = fetchText(HOST + '/api.php/provide/vod/at/xml/?wd=' + kw);
    if (xml && (xml.indexOf('<?xml') > -1 || xml.indexOf('<list>') > -1)) {
      const re = /<vod[^>]*>[\s\S]*?<id>(\d+)<\/id>[\s\S]*?<name>([^<]+)<\/name>[\s\S]*?<pic>([^<]+)<\/pic>[\s\S]*?<\/vod>/g;
      let m;
      while ((m = re.exec(xml)) !== null) {
        list.push({ vod_id: m[1].trim(), vod_name: m[2].trim(), vod_pic: m[3].trim() });
      }
      if (list.length) return JSON.stringify({ list: list, page: page, pagecount: 1, limit: 24, total: list.length });
    }

    // JSON API（当前返回 closed，自动跳过）
    const apis = [
      HOST + '/api.php/provide/vod/at/json/?wd=' + kw,
      HOST + '/api.php/provide/vod/?wd=' + kw,
    ];
    for (let a = 0; a < apis.length; a++) {
      const js = fetchText(apis[a]);
      if (!js) continue;
      let data = null;
      try { data = JSON.parse(js); } catch (e) { data = null; }
      if (!data) continue;
      const items = Array.isArray(data) ? data : (data.list || []);
      for (let i = 0; i < items.length; i++) {
        const v = items[i];
        const id = v.vod_id || v.id || '';
        const name = v.vod_name || v.name || '';
        if (id && name) list.push({ vod_id: String(id), vod_name: name, vod_pic: v.vod_pic || v.pic || '' });
      }
      if (list.length) return JSON.stringify({ list: list, page: page, pagecount: 1, limit: 24, total: list.length });
    }

    // HTML 搜索：系统安全验证验证码拦截 → 优雅降级返回空列表
    const html = fetchText(HOST + '/vodsearch/-------------.html?wd=' + kw);
    if (!html || html.indexOf('验证码') > -1 || html.indexOf('安全验证') > -1 || /verify/i.test(html)) {
      return JSON.stringify({ list: [], page: page, pagecount: 1, limit: 24, total: 0 });
    }
    const cards = parseCardsFrom(html);
    return JSON.stringify({ list: cards, page: page, pagecount: 1, limit: 24, total: cards.length });
  },
};

export default spider;
