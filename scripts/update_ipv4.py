#!/usr/bin/env python3
"""用 iptvz 的方法整理 kakaxi 源，合并成单一 📡IPV4频道 分类。

流程：下载 kakaxi 源（央视频道/卫视频道/数字频道）
     → 频道名规范化（沿用 iptvz 的映射规则）
     → 下载 m3u8 首个 ts 片段实测速度（非 m3u8 链接退回首包探测）
     → 三组合并去重，频道内按速度排序
     → 替换 sources/yyzb.txt 的 📡IPV4频道，重建 live.txt/live.m3u 并推送
"""

import argparse
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import urljoin

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:  # Actions / 计划任务里 stdout 可能是 GBK
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
from build import parse_txt, ROOT  # noqa: E402

SRC_URLS = [
    "https://kakaxi.indevs.in/iptv.txt",
    "https://gh-proxy.com/https://kakaxi.indevs.in/iptv.txt",
]
TXT_SRC = ROOT / "sources" / "yyzb.txt"
GROUP = "📡IPV4频道"
SKIP_GROUPS = {"更新时间"}
UA = {"User-Agent": "okhttp/3.12.1"}


def unify_name(name):
    """iptvz 的频道名规范化规则。"""
    name = name.replace("cctv", "CCTV")
    name = name.replace("中央", "CCTV")
    for w in ("超清", "超高清", "高清", "HD", "标清", "频道", "PLUS", "(", ")", "K1", "K2", "W", "w"):
        name = name.replace(w, "")
    name = name.replace("＋", "+").replace("记录", "纪录").replace("-", "").replace(" ", "")
    name = re.sub(r"CCTV(\d+)台", r"CCTV\1", name)
    name = name.replace("CCTV4国际", "CCTV-4中文国际").replace("CCTV4广电", "CCTV-4中文国际")
    name = name.replace("CCTV7军事", "CCTV-7国防军事").replace("CCTV7军农", "CCTV-7国防军事")
    name = name.replace("CCTV7农业", "CCTV-7国防军事")
    name = name.replace("CCTV新闻", "CCTV-13新闻").replace("CCTV少儿", "CCTV-14少儿")
    name = name.replace("CCTV17农业农村", "CCTV-17农业农村").replace("CCTV17农业", "CCTV-17农业农村")
    name = name.replace("CCTV17军农", "CCTV-17农业农村").replace("CCTV17军事", "CCTV-17农业农村")
    name = name.replace("CCTV5+体育赛视", "CCTV5+").replace("CCTV5+体育赛事", "CCTV5+")
    name = name.replace("CCTV5+体育", "CCTV5+").replace("CCTV赛事", "CCTV5+")
    name = name.replace("CCTV5卡", "CCTV5").replace("CCTV5赛事", "CCTV5+")
    name = name.replace("CCTV足球", "CCTV风云足球").replace("上海卫视", "东方卫视")
    for w in ("奥运匹克", "军农", "回放", "测试"):
        name = name.replace(w, "")
    name = name.replace("CCTV教育", "CETV1").replace("中国教育1", "CETV1").replace("CETV1中教", "CETV1")
    name = name.replace("中国教育2", "CETV2").replace("中国教育4", "CETV4")
    name = name.replace("CCTVnews", "CGTN").replace("CGTN今日世界", "CGTN").replace("CGTN英语", "CGTN")
    name = name.replace("1资讯", "凤凰资讯台").replace("2中文", "凤凰台").replace("3XG", "香港台")
    name = name.replace("全纪实", "乐游纪实").replace("金鹰动画", "金鹰卡通")
    name = name.replace("河南新农村", "河南乡村").replace("河南法制", "河南法治")
    name = name.replace("文物宝库", "收藏天下").replace("梨园春", "河南戏曲").replace("梨园", "河南戏曲")
    name = name.replace("吉林综艺", "吉视综艺文化")
    name = name.replace("BRTVKAKU", "卡酷少儿").replace("kaku少儿", "卡酷少儿")
    name = name.replace("北京卡通", "卡酷少儿").replace("卡酷卡通", "卡酷少儿").replace("卡酷动画", "卡酷少儿")
    name = name.replace("佳佳动画", "嘉佳卡通").replace("ICS", "上视ICS外语频道")
    name = name.replace("法制天地", "法治天地").replace("都市时尚", "都市剧场")
    name = name.replace("上海炫动卡通", "哈哈炫动").replace("炫动卡通", "哈哈炫动")
    name = name.replace("旅游卫视", "海南卫视")
    name = name.replace("福建东南卫视", "东南卫视").replace("福建东南", "东南卫视")
    name = name.replace("南方卫视粤语节目9", "广东大湾区频道")
    name = name.replace("内蒙古蒙语卫视", "内蒙古蒙语频道").replace("南方卫视", "广东大湾区频道")
    name = name.replace("南方1", "广东经济科教").replace("南方4", "广东影视频道")
    name = name.replace("吉林市1", "吉林新闻综合")
    name = name.replace("CHC家庭影院", "家庭影院").replace("CHC动作电影", "动作电影")
    name = name.replace("CHC影迷电影", "影迷电影")
    for w in ("广播电视台", "编码", "XF"):
        name = name.replace(w, "")
    # 数字统一放在最后，避免 CCTV1 先把 CCTV10 改坏
    name = re.sub(r"^CCTV(\d+)$", r"CCTV-\1", name)
    name = name.replace("CCTV-5+", "CCTV-5+体育赛事")
    return name.strip() or name


def probe(item, timeout=6.0):
    """返回 (name, url, speed)；不可用返回 None。speed 单位 MB/s。"""
    name, url = item
    try:
        t0 = time.time()
        r = requests.get(url, headers=UA, timeout=timeout, stream=True)
        if r.status_code != 200:
            return None
        head = b""
        for chunk in r.iter_content(2048):
            head += chunk
            if len(head) >= 2048:
                break
        r.close()
        if not head:
            return None
        head_speed = len(head) / max(time.time() - t0, 0.001) / 1024 / 1024
        is_m3u8 = b"#EXTM3U" in head or ".m3u8" in url.lower()
        if not is_m3u8:
            return name, url, head_speed
        text = head.decode("utf-8", "ignore")
        segs = [l.strip() for l in text.splitlines() if l.strip() and not l.startswith("#")]
        if not segs:
            return None
        seg = urljoin(url, segs[0])
        t1 = time.time()
        sr = requests.get(seg, headers=UA, timeout=timeout)
        dt = max(time.time() - t1, 0.001)
        if sr.status_code != 200 or not sr.content:
            return None
        return name, url, len(sr.content) / dt / 1024 / 1024
    except Exception:
        return None


def isp_of(name):
    for k in ("联通", "电信", "移动", "广电"):
        if k in name:
            return k
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=24)
    ap.add_argument("--timeout", type=float, default=6.0)
    ap.add_argument("--push", action="store_true")
    ap.add_argument("--offline", action="store_true", help="不下载源站，直接用 live 源现有内容")
    ap.add_argument("--top", type=int, default=4, help="每个频道最多保留几条最快线路")
    ap.add_argument("--min-speed", type=float, default=0.3, help="最低速率 MB/s，低于此值视为被限速")
    ap.add_argument("--isp-mix", action="store_true", help="每频道优先各运营商各留一条，保证换网可用")
    args = ap.parse_args()

    items = parse_txt(TXT_SRC.read_text(encoding="utf-8-sig"))
    if not items:
        print(f"{TXT_SRC.name} 解析失败")
        return 1

    rows = []
    if not args.offline:
        text = None
        for u in SRC_URLS:
            try:
                r = requests.get(u, headers=UA, timeout=30)
                if r.status_code == 200 and "#genre#" in r.text:
                    text, src = r.text, u
                    break
            except Exception:
                pass
        if text is None:
            print("源站不可用，回退本地现有 IPV4 内容")
        else:
            parsed = parse_txt(text)
            rows = [(n, x) for g, n, x in parsed if g not in SKIP_GROUPS]
            print(f"源站 {src}：{len(rows)} 条（已排除更新时间等非频道分类）")
    if not rows:
        rows = [(n, x) for g, n, x in items if g == GROUP]
        print(f"使用本地现有内容：{len(rows)} 条")

    seen, uniq = set(), []
    for n, u in rows:
        if u in seen:
            continue
        seen.add(u)
        uniq.append((unify_name(n), u))
    print(f"名称规范化去重后 {len(uniq)} 条，开始测速")

    alive = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = [ex.submit(probe, it, args.timeout) for it in uniq]
        for i, f in enumerate(as_completed(futs), 1):
            r = f.result()
            if r:
                alive.append(r)
            if i % 500 == 0:
                print(f"  进度 {i}/{len(uniq)}，可用 {len(alive)}")
    print(f"测速完成：可用 {len(alive)}，失效 {len(uniq) - len(alive)}")

    if not alive:
        print("没有可用线路，放弃本次更新")
        return 1

    slow = [r for r in alive if r[2] < args.min_speed]
    alive = [r for r in alive if r[2] >= args.min_speed]
    if slow:
        print(f"剔除限速线路 {len(slow)} 条（低于 {args.min_speed} MB/s）")
    if not alive:
        print("没有达到速率门槛的线路，放弃本次更新")
        return 1

    # 保持源文件里频道的先后顺序（央视 1→17、卫视按原序），同频道内速度快的在前，
    # 每个频道最多保留 args.top 条，避免几百条线路把列表撑爆
    first_seen = {}
    for i, (n, _) in enumerate(uniq):
        first_seen.setdefault(n, i)
    by_name = {}
    for n, u, s in alive:
        by_name.setdefault(n, []).append((s, u, isp_of(n)))
    kept, cut = [], 0
    for n in sorted(by_name, key=lambda x: first_seen.get(x, 10 ** 9)):
        lst = sorted(by_name[n], key=lambda x: -x[0])
        picked = []
        if args.isp_mix:
            used_isp = set()
            for tag in ("联通", "电信", "移动", "广电"):
                for s, u, isp in lst:
                    if isp == tag and tag not in used_isp:
                        picked.append((s, u))
                        used_isp.add(tag)
                        break
                if len(picked) >= args.top:
                    break
        for s, u, _ in lst:
            if len(picked) >= args.top:
                break
            if (s, u) not in picked:
                picked.append((s, u))
        cut += max(len(lst) - len(picked), 0)
        kept.extend((n, u) for _, u in picked)
    print(f"频道 {len(by_name)} 个，每频道最多 {args.top} 条（截断 {cut} 条），最终保留 {len(kept)} 条")
    alive = [(n, u, 0.0) for n, u in kept]
    idx = [i for i, x in enumerate(items) if x[0] == GROUP]
    head = items[:idx[0]] if idx else items
    tail = items[idx[-1] + 1:] if idx else []

    lines, order, groups = [], [], {}
    for g, n, u in head:
        if g not in groups:
            order.append(g)
            groups[g] = []
        groups[g].append((n, u))
    groups[GROUP] = [(n, u) for n, u, _ in alive]
    order.append(GROUP)
    for g, n, u in tail:
        if g not in groups:
            order.append(g)
            groups[g] = []
        groups[g].append((n, u))

    for g in order:
        if not groups.get(g):
            continue
        lines.append(f"{g},#genre#")
        lines.extend(f"{n},{u}" for n, u in groups[g])
        lines.append("")
    TXT_SRC.write_text("\n".join(lines), encoding="utf-8")
    print(f"已写入 {TXT_SRC.name}：{GROUP} {len(alive)} 条")

    if args.push:
        build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")],
                               cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="ignore")
        print(f"$ build.py -> {build.returncode}")
        if build.returncode != 0:
            print((build.stdout + build.stderr)[-500:])
            return 1
        msg = f"自动更新 {GROUP}：{len(alive)} 条（kakaxi 源，iptvz 规范化+测速）"
        for c in (
            ["git", "add", "-A"],
            ["git", "-c", "user.name=LIUJEI", "-c", "user.email=1950641438@qq.com", "commit", "-m", msg],
            ["git", "pull", "--rebase", "origin", "main"],
            ["git", "push", "origin", "main"],
        ):
            r = subprocess.run(c, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="ignore")
            print(f"$ {' '.join(c[:4])} -> {r.returncode}")
            if r.returncode != 0:
                out = r.stdout + r.stderr
                if "nothing to commit" in out:
                    continue
                if c[1] == "pull":
                    subprocess.run(["git", "rebase", "--abort"], cwd=ROOT, capture_output=True)
                print(out[-500:])
                return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
