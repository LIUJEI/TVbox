// 青柠影院 TVBox QuickJS 爬虫（由 jak0099/dr js/影视/青柠影院.js mxpro 规则转换）
// 站点：https://www.hspf520.com（苹果CMS 青柠定制模板，详情 /vod/{id}/，播放 /go/{id}/{sid}-{nid}.html）
// 播放链：播放页 player_aaaa（encrypt 0/1/2）→ 明文直链 parse:0，失败回退 parse:1 内置嗅探
const HOST = 'https://www.hspf520.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36';
const PREFIX = '【琉🔹芸❤广告勿信👉剧情】📢';

function fetchText(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = req(url, { headers: { 'User-Agent': UA, 'Referer': HOST + '/' }, timeout: 30000 });
      if (r && r.content && r.content.length > 200) return r.content;
    } catch (e) {}
  }
  return '';
}

function abs(u) {
  if (!u) return '';
  if (u.indexOf('http') === 0) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return HOST + u;
}

// 首页/分类卡片：module-poster-item（/vod/{id}/ + note + data-original）
function parseCards(html) {
  const list = [];
  const re = /<a\s+href="(\/vod\/\d+\/)"\s+title="([^"]*)"\s+class="module-poster-item[^"]*"[\s\S]*?<div class="module-item-note">([^<]*)<\/div>[\s\S]*?data-original="([^"]*)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    list.push({ vod_id: m[1], vod_name: m[2].trim(), vod_remarks: m[3].trim(), vod_pic: abs(m[4]) });
  }
  return list;
}

// 搜索卡片：module-card-item
function parseSearchCards(html) {
  const list = [];
  const re = /<div class="module-card-item module-item">[\s\S]*?<a href="(\/vod\/\d+\/)" class="module-card-item-poster">[\s\S]*?<div class="module-item-note">([^<]*)<\/div>[\s\S]*?data-original="([^"]*)"[\s\S]*?<a href="\/vod\/\d+\/"><strong>([^<]*)<\/strong><\/a>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    list.push({ vod_id: m[1], vod_remarks: m[2].trim(), vod_pic: abs(m[3]), vod_name: m[4].trim() });
  }
  return list;
}

// 筛选配置（原样移植 mxpro 规则）
const FILTERS = {
  '1': [{ key: '类型', name: '类型', value: [{ n: '全部', v: '1' }, { n: '动作片', v: '6' }, { n: '喜剧片', v: '7' }, { n: '爱情片', v: '8' }, { n: '科幻片', v: '9' }, { n: '恐怖片', v: '10' }, { n: '剧情片', v: '11' }, { n: '战争片', v: '12' }, { n: '动画片', v: '24' }, { n: '纪录片', v: '23' }]}],
  '2': [{ key: '类型', name: '类型', value: [{ n: '全部', v: '2' }, { n: '国产剧', v: '13' }, { n: '香港剧', v: '14' }, { n: '韩国剧', v: '15' }, { n: '欧美剧', v: '16' }, { n: '台湾剧', v: '20' }, { n: '日本剧', v: '21' }, { n: '其它剧', v: '22' }, { n: '短剧', v: '34' }]}],
  '3': [{ key: '类型', name: '类型', value: [{ n: '全部', v: '3' }, { n: '大陆综艺', v: '25' }, { n: '日韩综艺', v: '26' }, { n: '港台综艺', v: '27' }, { n: '欧美综艺', v: '28' }]}],
  '4': [{ key: '类型', name: '类型', value: [{ n: '全部', v: '4' }, { n: '国产动漫', v: '29' }, { n: '日韩动漫', v: '30' }, { n: '欧美动漫', v: '31' }, { n: '其它动漫', v: '32' }]}],
};
const PLOT = { n: '剧情', list: ['喜剧', '爱情', '恐怖', '动作', '科幻', '剧情', '战争', '警匪', '犯罪', '动画', '奇幻', '武侠', '冒险', '枪战', '悬疑', '惊悚', '经典', '青春', '文艺', '微电影', '古装', '历史', '运动', '农村', '儿童', '网络电影'] };
const PLOT2 = { n: '剧情', list: ['古装', '战争', '青春偶像', '喜剧', '家庭', '犯罪', '动作', '奇幻', '剧情', '历史', '经典', '乡村', '情景', '商战', '网剧', '其他'] };
const PLOT3 = { n: '剧情', list: ['选秀', '情感', '访谈', '播报', '旅游', '音乐', '美食', '纪实', '曲艺', '生活', '游戏互动', '财经', '求职'] };
const PLOT4 = { n: '剧情', list: ['情感', '科幻', '热血', '推理', '搞笑', '冒险', '萝莉', '校园', '动作', '机战', '运动', '战争', '少年', '少女', '社会', '原创', '亲子', '益智', '励志', '其他'] };
const AREA = { n: '地区', list: ['大陆', '香港', '台湾', '美国', '法国', '英国', '日本', '韩国', '德国', '泰国', '印度', '意大利', '西班牙', '加拿大', '其他'] };
const AREA2 = { n: '地区', list: ['内地', '韩国', '香港', '台湾', '日本', '美国', '泰国', '英国', '新加坡', '其他'] };
const AREA3 = { n: '地区', list: ['内地', '港台', '日韩', '欧美'] };
const AREA4 = { n: '地区', list: ['国产', '日本', '欧美', '其他'] };
const LANG = { n: '语言', list: ['国语', '英语', '粤语', '闽南语', '韩语', '日语', '法语', '德语', '其它'] };
const LANG2 = { n: '语言', list: ['国语', '英语', '粤语', '闽南语', '韩语', '日语', '其它'] };
const YEARS = { n: '年份', list: ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015', '2014', '2013', '2012', '2011', '2010'] };
const LETTER = { n: '字母', list: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '0-9'] };
const ORDER = { n: '排序', list: ['time', 'hits', 'score'], names: ['时间排序', '人气排序', '评分排序'] };

function fl(key, name, items, useNames) {
  const value = [{ n: '全部', v: '' }];
  for (let i = 0; i < items.length; i++) value.push({ n: useNames ? items[i] : items[i], v: items[i] });
  return { key: key, name: name, value: value };
}
function buildFilter(tid) {
  const plot = tid === '1' ? PLOT : tid === '2' ? PLOT2 : tid === '3' ? PLOT3 : PLOT4;
  const area = tid === '1' ? AREA : tid === '2' ? AREA2 : tid === '3' ? AREA3 : AREA4;
  const lang = tid === '1' ? LANG : LANG2;
  const out = FILTERS[tid].slice();
  const extra = [];
  const pv = [{ n: '全部', v: '' }].concat(plot.list.map(v => ({ n: v, v: v })));
  extra.push({ key: '剧情', name: '剧情', value: pv });
  const av = [{ n: '全部', v: '' }].concat(area.list.map(v => ({ n: v, v: v })));
  extra.push({ key: '地区', name: '地区', value: av });
  const lv = [{ n: '全部', v: '' }].concat(lang.list.map(v => ({ n: v, v: v })));
  extra.push({ key: '语言', name: '语言', value: lv });
  const yv = [{ n: '全部', v: '' }].concat(YEARS.list.map(v => ({ n: v, v: v })));
  extra.push({ key: '年份', name: '年份', value: yv });
  const lt = [{ n: '字母', v: '' }].concat(LETTER.list.map(v => ({ n: v, v: v })));
  extra.push({ key: '字母', name: '字母', value: lt });
  const ov = ORDER.list.map((v, i) => ({ n: ORDER.names[i], v: v }));
  extra.push({ key: '排序', name: '排序', value: [{ n: '默认', v: '' }].concat(ov) });
  return out.concat(extra);
}

const CLASSES = [
  { type_id: '1', type_name: '电影' },
  { type_id: '2', type_name: '剧集' },
  { type_id: '3', type_name: '综艺' },
  { type_id: '4', type_name: '动漫' },
];

function init(ext) {}

function home(filter) {
  const filters = {};
  for (const tid of ['1', '2', '3', '4']) filters[tid] = buildFilter(tid);
  let list = [];
  try {
    const html = fetchText(HOST + '/');
    list = parseCards(html).slice(0, 24);
  } catch (e) {}
  // 首页卡片不足时回退分类页补充
  if (list.length < 12) {
    try {
      const catHtml = fetchText(HOST + '/vodshow/1-----------.html');
      list = list.concat(parseCards(catHtml)).slice(0, 24);
    } catch (e) {}
  }
  return JSON.stringify({ 'class': CLASSES, filters: filters, list: list });
}

// vodshow URL：{类型}-{地区}-{排序}-{剧情}-{语言}-{字母}---{pg}---{年份}.html
function category(tid, pg, filter, extend) {
  pg = parseInt(pg) || 1;
  const ext = extend || {};
  const v1 = ext['类型'] || tid;
  const v2 = ext['地区'] || '';
  const v3 = ext['排序'] || '';
  const v4 = ext['剧情'] || '';
  const v5 = ext['语言'] || '';
  const v6 = ext['字母'] || '';
  const v7 = ext['年份'] || '';
  const segs = [v1, v2, v3, v4, v5, v6].map(x => encodeURIComponent(x));
  const url = HOST + '/vodshow/' + segs.join('-') + '---' + pg + '---' + encodeURIComponent(v7) + '.html';
  const html = fetchText(url);
  const list = parseCards(html);
  let pagecount = pg;
  const pm = html.match(/href="\/vodshow\/[^"]*-(\d+)---\.html"[^>]*title="尾页"/);
  if (pm) pagecount = parseInt(pm[1]) || pg;
  return JSON.stringify({ list: list, page: pg, pagecount: pagecount, limit: 24, total: pagecount * 24 });
}

function detail(tid) {
  const html = fetchText(HOST + tid);
  if (!html) return JSON.stringify({ list: [] });
  // 标题
  const nm = html.match(/<h1>([^<]*)<\/h1>/);
  const vod_name = nm ? nm[1].trim() : '';
  // 海报
  const pi = html.indexOf('module-info-poster');
  let vod_pic = '';
  if (pi > 0) {
    const pm2 = html.slice(pi, pi + 900).match(/data-original="([^"]*)"/);
    if (pm2) vod_pic = abs(pm2[1]);
  }
  // tag 区：年份 / 地区 / 类型
  let vod_year = '', vod_area = '', type_name = '';
  const ti = html.indexOf('module-info-tag');
  if (ti > 0) {
    const tagBlock = html.slice(ti, ti + 3000);
    const tre = /<a title="([^"]*)" href="\/vodshow\/[^"]*"/g;
    let tm, idx = 0;
    while ((tm = tre.exec(tagBlock)) !== null) {
      if (idx === 0) vod_year = /^\d{4}$/.test(tm[1]) ? tm[1] : '';
      else if (idx === 1) vod_area = vod_year ? tm[1] : '';
      else type_name += (type_name ? '/' : '') + tm[1];
      idx++;
    }
    if (idx === 1) { /* 仅年份 */ }
  }
  // 导演 / 主演
  let vod_director = '', vod_actor = '';
  const ire = /<span class="module-info-item-title">(导演|主演|类型)：<\/span>\s*<div class="module-info-item-content">([\s\S]*?)<\/div>/g;
  let im;
  while ((im = ire.exec(html)) !== null) {
    const names = (im[2].match(/target="_blank">([^<]*)<\/a>/g) || [])
      .map(s => s.replace(/target="_blank">/, '').replace(/<\/a>/, '').trim())
      .filter(x => x);
    const val = names.join(',');
    if (im[1] === '导演') vod_director = val;
    else if (im[1] === '主演') vod_actor = val;
    else if (im[1] === '类型' && !type_name) type_name = val;
  }
  // 简介
  let vod_content = '';
  const cm = html.match(/module-info-introduction-content">\s*<p>([\s\S]*?)<\/p>/);
  if (cm) vod_content = cm[1].trim();
  // 年份兜底
  if (!vod_year) {
    const ym = html.match(/vodshow\/\d+[^"]*-(\d{4})\.html"/);
    if (ym) vod_year = ym[1];
  }
  // 线路 tab（data-dropdown-value）与剧集块按 DOM 顺序配对
  const tabs = [];
  const trre = /<div class="module-tab-item tab-item" data-dropdown-value="([^"]*)">/g;
  let tm2;
  while ((tm2 = trre.exec(html)) !== null) tabs.push(tm2[1].trim());
  const blocks = [];
  const bre = /<div class="module-play-list-content[^"]*">([\s\S]*?)<\/div>/g;
  let bm;
  while ((bm = bre.exec(html)) !== null) {
    const eps = [];
    const ere = /<a\s+class="module-play-list-link"\s+href="(\/go\/\d+\/\d+-\d+\.html)"[^>]*title="[^"]*">\s*<span>([^<]*)<\/span>/g;
    let em;
    while ((em = ere.exec(bm[1])) !== null) {
      eps.push(em[2].trim() + '$' + em[1]);
    }
    if (eps.length) blocks.push(eps);
  }
  const play_from = [], play_urls = [];
  for (let i = 0; i < blocks.length; i++) {
    play_from.push(tabs[i] || ('线路' + (i + 1)));
    play_urls.push(blocks[i].join('#'));
  }
  return JSON.stringify({ list: [{
    vod_id: tid,
    vod_name: vod_name,
    vod_pic: vod_pic,
    vod_remarks: '',
    vod_year: vod_year,
    vod_area: vod_area,
    type_name: type_name,
    vod_actor: vod_actor,
    vod_director: vod_director,
    vod_content: PREFIX + vod_content,
    vod_play_from: play_from.join('$$$'),
    vod_play_url: play_urls.join('$$$'),
  }] });
}

function search(wd, quick, pg) {
  pg = parseInt(pg) || 1;
  const url = HOST + '/search/' + encodeURIComponent(wd) + '----------' + pg + '---.html';
  const html = fetchText(url);
  const list = parseSearchCards(html);
  return JSON.stringify({ list: list, page: pg, pagecount: list.length >= 20 ? pg + 1 : pg });
}

// base64 解码（播放 encrypt:2 用）
function b64decodeStr(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = str.replace(/[^A-Za-z0-9+/=]/g, '');
  let out = '';
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = chars.indexOf(clean[i]), c2 = chars.indexOf(clean[i + 1]);
    const c3 = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : -1;
    const n = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    out += String.fromCharCode((n >> 16) & 255);
    if (c3 !== -1) out += String.fromCharCode((n >> 8) & 255);
    if (c4 !== -1) out += String.fromCharCode(n & 255);
  }
  return out;
}

function play(flag, id, vipFlags) {
  try {
    const html = fetchText(HOST + id);
    const m = html.match(/var player_aaaa=\{([\s\S]*?)\}<\/script>/);
    if (m) {
      let j;
      try { j = JSON.parse('{' + m[1] + '}'); } catch (e) { j = null; }
      if (j && j.url) {
        let url = String(j.url);
        const enc = parseInt(j.encrypt || 0);
        if (enc === 1) url = decodeURIComponent(url);
        else if (enc === 2) url = b64decodeStr(url);
        if (url.indexOf('http') === 0) {
          return JSON.stringify({ parse: 0, url: url, header: { 'User-Agent': UA, 'Referer': HOST + '/' } });
        }
      }
    }
  } catch (e) {}
  // 解析失败回退内置嗅探（嗅探 /go/ 播放页）
  return JSON.stringify({ parse: 1, url: HOST + id, header: { 'User-Agent': UA } });
}

export default { init, home, category, detail, search, play };
