#!/usr/bin/env python3
"""用「神马99直播」源自带的 token 列表刷新 📡神马頻道 分类。

流程：下载源站 txt（GBK/UTF-8 自动识别，取 央视频道 + 卫视频道 两组）
     → 按 url 去重
     → 探活：跟随 302 到真实 CDN，取 m3u8 首个分片实测速度（非 m3u8 退回首包探测）
     → 整组替换 sources/yyzb.txt 的 📡神马頻道，重建 live.txt/live.m3u 并推送

源站 token 会轮换（旧 token 返回 403），所以靠定时任务持续拉最新列表。
海外 runner 探活可能大面积误判，可用 --no-probe 直接采用源站链接。
"""

import argparse
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:  # Actions / 计划任务里 stdout 可能是 GBK
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
from build import parse_txt, ROOT  # noqa: E402

SRC_URLS = [
    "http://smzb.bypbwxx.top/zhibo/shengma/%E7%A5%9E%E9%A9%AC99%E7%9B%B4%E6%92%AD.txt",
    "http://smzb.bypbwxx.top/zhibo/shengma/神马99直播.txt",
]
TXT_SRC = ROOT / "sources" / "yyzb.txt"
GROUP = "📡神马頻道"
HOME = "🇨🇳魔盒首页🇨🇳"
HOME_SHENMA = "神马时间："
TAKE_GROUPS = {"央视频道", "卫视频道"}
UA = {"User-Agent": "okhttp/3.12.1"}
# 探活可用率低于该值时视为探测环境异常（如海外 runner 被墙），回退成直接采用源站链接
MIN_ALIVE_RATE = 0.5


def download(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    raw = urllib.request.urlopen(req, timeout=timeout).read()
    for enc in ("utf-8-sig", "gb18030"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "ignore")


def probe(item, timeout=8.0):
    """返回 (name, url, MB/s)；不可用返回 None。"""
    name, url = item
    try:
        t0 = time.time()
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
            real = r.geturl()  # 302 之后的真实地址，分片要基于它拼接
            buf = b""
            while time.time() - t0 < 2.0 and len(buf) < 131072:
                chunk = r.read(8192)
                if not chunk:
                    break
                buf += chunk
        if not buf:
            return None
        if buf[:7] != b"#EXTM3U":
            dt = max(time.time() - t0, 0.001)
            if len(buf) < 8192:
                return None
            return name, url, len(buf) / dt / 1024 / 1024
        segs = [l.strip() for l in buf.decode("utf-8", "ignore").splitlines()
                if l.strip() and not l.startswith("#")]
        if not segs:
            return None
        seg = urllib.parse.urljoin(real, segs[0])
        t1 = time.time()
        with urllib.request.urlopen(urllib.request.Request(seg, headers=UA), timeout=timeout) as sr:
            data = sr.read()
        dt = max(time.time() - t1, 0.001)
        if len(data) < 1024:
            return None
        return name, url, len(data) / dt / 1024 / 1024
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--timeout", type=float, default=8.0)
    ap.add_argument("--push", action="store_true")
    ap.add_argument("--no-probe", action="store_true", help="跳过探活，直接采用源站链接")
    ap.add_argument("--offline", action="store_true", help="不下载源站，用本地现有内容")
    ap.add_argument("--top", type=int, default=3, help="每个频道最多保留几条最快线路")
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
                text = download(u)
                if ",#genre#" in text:
                    print(f"源站 {urllib.parse.unquote(u)}")
                    break
                text = None
            except Exception as e:
                print(f"源站不可用（{type(e).__name__}: {e}）：{urllib.parse.unquote(u)}")
        if text is None:
            print("源站均不可用，回退本地现有内容")
        else:
            parsed = parse_txt(text)
            rows = [(n, x) for g, n, x in parsed if g in TAKE_GROUPS]
            print(f"取 央视频道+卫视频道：{len(rows)} 条")
    if not rows:
        rows = [(n, x) for g, n, x in items if g == GROUP]
        print(f"使用本地现有内容：{len(rows)} 条")

    seen, uniq = set(), []
    for n, u in rows:
        if u in seen:
            continue
        seen.add(u)
        uniq.append((n, u))
    print(f"按 url 去重后 {len(uniq)} 条")

    alive = []
    if args.no_probe:
        print("跳过探活，直接采用源站链接")
        alive = [(n, u, 0.0) for n, u in uniq]
    else:
        with ThreadPoolExecutor(max_workers=args.workers) as ex:
            futs = [ex.submit(probe, it, args.timeout) for it in uniq]
            for i, f in enumerate(as_completed(futs), 1):
                r = f.result()
                if r:
                    alive.append(r)
                if i % 50 == 0:
                    print(f"  进度 {i}/{len(uniq)}，可用 {len(alive)}")
        print(f"测速完成：可用 {len(alive)}，失效 {len(uniq) - len(alive)}")
        if not alive:
            print("全部线路都探测失败，疑似探测环境异常，放弃本次更新")
            return 1
        # 源站按 IP 限速，并发探测会误杀可用线路，失败的整体再串行复核一轮
        got = {r[1] for r in alive}
        retry = [it for it in uniq if it[1] not in got]
        if retry:
            print(f"复核 {len(retry)} 条首次失败的线路（低并发重试）")
            recovered = 0
            with ThreadPoolExecutor(max_workers=2) as ex:
                for r in ex.map(lambda it: probe(it, args.timeout + 2), retry):
                    if r:
                        alive.append(r)
                        recovered += 1
            print(f"复核找回 {recovered} 条，最终可用 {len(alive)}")
        if len(alive) / len(uniq) < MIN_ALIVE_RATE:
            print(f"可用率 {len(alive) / len(uniq):.0%} 低于 {MIN_ALIVE_RATE:.0%}，"
                  f"疑似探测环境异常，回退为直接采用源站全部链接")
            alive = [(n, u, 0.0) for n, u in uniq]

    # 频道顺序按源站首次出现，同一频道内速度快的排前面，最多留 TOP 条；
    # 整个频道一条都探不通时保底保留源码 2 条，避免卫视整台消失
    order_names = list(dict.fromkeys(n for n, _ in uniq))
    by_name = {}
    for n, u, s in alive:
        by_name.setdefault(n, []).append((s, u))
    final, rescued, cut = [], 0, 0
    for n in order_names:
        lst = sorted(by_name.get(n, []), key=lambda x: -x[0])
        if lst:
            if len(lst) > args.top:
                cut += len(lst) - args.top
            final.extend((n, u) for _, u in lst[:args.top])
        else:
            for u in [u for nn, u in uniq if nn == n][:2]:
                final.append((n, u))
                rescued += 1
    print(f"频道 {len(order_names)} 个，每频道最多 {args.top} 条（速度慢被截断 {cut} 条），保底保留 {rescued} 条")

    lines, order, groups = [], [], {}
    now = datetime.now(timezone(timedelta(hours=8))).strftime("%Y/%m/%d %H:%M")  # GitHub runner 是 UTC，固定用北京时间
    for g, n, u in items:
        # 首页的「神马时间：」行每次刷新时改写成本次时间
        if g == HOME and n.startswith(HOME_SHENMA):
            n = f"{HOME_SHENMA}{now}"
        if g not in groups:
            order.append(g)
            groups[g] = []
        groups[g].append((n, u))
    if GROUP in groups:
        groups[GROUP] = final
        print(f"原地替换 {GROUP}")
    else:
        groups[GROUP] = final
        order.insert(1 if order else 0, GROUP)
        print(f"新增 {GROUP}（排在首位之后）")

    for g in order:
        if not groups.get(g):
            continue
        lines.append(f"{g},#genre#")
        lines.extend(f"{n},{u}" for n, u in groups[g])
        lines.append("")
    TXT_SRC.write_text("\n".join(lines), encoding="utf-8")
    print(f"已写入 {TXT_SRC.name}：{GROUP} {len(final)} 条")

    if args.push:
        build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")],
                               cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="ignore")
        print(f"$ build.py -> {build.returncode}")
        if build.returncode != 0:
            print((build.stdout + build.stderr)[-500:])
            return 1
        msg = f"自动更新 {GROUP}：{len(final)} 条（神马99直播源，token 轮换）"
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
