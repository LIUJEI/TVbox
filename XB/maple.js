// === maple.js 极简 CommonJS 版 ===
// 用 module.exports 代替 export default，避免 ESM import 问题
async function init(cfg){return}
async function home(filter){
    const r = {
        class:[{type_id:"2",type_name:"电视剧OK"},{type_id:"1",type_name:"电影OK"}],
        list:[{vod_id:"P1",vod_name:"探针成功-如果看到这个",vod_pic:"",vod_remarks:"OK",vod_year:"2026"}],
        filters:{}
    };
    return JSON.stringify(r);
}
async function homeVod(){return JSON.stringify({list:[]})}
async function category(tid,pg,f,e){return JSON.stringify({list:[],page:1,pagecount:1})}
async function detail(id){return JSON.stringify({list:[]})}
async function search(w,q,pg){return JSON.stringify({list:[],page:1,pagecount:1})}
async function play(f,i,v){return JSON.stringify({parse:0,url:""})}

// === 同时支持 ESM 和 CommonJS ===
if (typeof module !== "undefined" && module.exports) {
    module.exports = {init:init,home:home,homeVod:homeVod,category:category,detail:detail,search:search,play:play};
}
export default {init,home,homeVod,category,detail,search,play};
