#!/usr/bin/env python3
"""用 Supprise0901/TVBox_live 的滚更咪咕链接刷新 live 源里的「📡咪咕頻道」。

该仓库每小时自动更新 live.txt 里的 miguvideo 链接（token 24 小时有效），
本脚本按频道名把同名频道的最新链接搬过来，探活后写回 sources/yyzb.txt，
再重建 live/live.txt 与 live/live.m3u 并提交推送。

注意：miguvideo 校验 Referer，探活必须带 https://www.miguvideo.com/，
否则一律返回 605，会被误判成失效。
"""

import argparse
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:  # 计划任务里 stdout 是 GBK，避免 emoji/中文打印报 UnicodeEncodeError
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
from build import parse_txt, ROOT  # noqa: E402

REF_URLS = [
    "https://raw.githubusercontent.com/Supprise0901/TVBox_live/main/live.txt",
    "https://gh-proxy.com/raw.githubusercontent.com/Supprise0901/TVBox_live/main/live.txt",
]
TXT_SRC = ROOT / "sources" / "yyzb.txt"
GROUP = "📡咪咕頻道"
HOME = "🇨🇳魔盒首页🇨🇳"
HOME_MIGU = "咪咕更新："
HDRS = {"User-Agent": "okhttp/3.12.1", "Referer": "https://www.miguvideo.com/"}


def download(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8-sig", "ignore")


def probe(url, timeout=8.0):
    t = time.time()
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, headers=HDRS), timeout=timeout)
        r.read(120)
        return time.time() - t
    except Exception:
        return None


def fetch_ref():
    last = None
    for u in REF_URLS:
        try:
            text = download(u)
            if "miguvideo.com" in text:
                return text, u
            last = f"{u} 内容不含 miguvideo"
        except Exception as e:
            last = f"{u} {type(e).__name__}: {e}"
    raise RuntimeError(last or "参考源不可用")


def parse_ref(text):
    """返回 {频道名: [url, ...]}，保持文件中的先后顺序。"""
    m = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or "," not in line or "#genre#" in line or "miguvideo.com" not in line:
            continue
        name, url = line.split(",", 1)
        name, url = name.strip(), url.strip()
        if not name or not url.startswith("http"):
            continue
        lst = m.setdefault(name, [])
        if url not in lst:
            lst.append(url)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=32)
    ap.add_argument("--timeout", type=float, default=8.0)
    ap.add_argument("--push", action="store_true", help="重建 live.txt/live.m3u 并提交推送")
    ap.add_argument("--skip-if-recent", type=float, default=0, metavar="HOURS",
                    help="N 小时内跑过就跳过")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-probe", action="store_true",
                    help="跳过探活直接采用参考源最新链接（海外 runner 上避免误杀）")
    args = ap.parse_args()

    stamp = ROOT / ".last_run_migulive"
    if args.skip_if_recent and stamp.exists():
        try:
            last = datetime.fromisoformat(stamp.read_text(encoding="utf-8").strip())
            if datetime.now() - last < timedelta(hours=args.skip_if_recent):
                print(f"{args.skip_if_recent} 小时内已更新过（上次 {last:%Y-%m-%d %H:%M}），跳过")
                return 0
        except ValueError:
            pass

    text, src = fetch_ref()
    ref = parse_ref(text)
    print(f"参考源 {src}：{len(ref)} 个咪咕频道")

    items = parse_txt(TXT_SRC.read_text(encoding="utf-8-sig"))
    if not items:
        print(f"{TXT_SRC.name} 解析失败")
        return 1

    # 按 ZBTV 现有频道顺序取候选：参考源同名链接优先，其次保留原链接
    plan = []  # (名称, 候选url列表)
    for grp, name, url in items:
        if grp != GROUP:
            continue
        cands = list(ref.get(name, []))
        if url not in cands:
            cands.append(url)
        plan.append((name, cands))

    uniq = sorted({u for _, c in plan for u in c})
    if args.no_probe:
        print(f"跳过探活，直接采用参考源最新链接（候选 {len(uniq)} 条）")
        results = {u: 0.0 for u in uniq}
    else:
        with ThreadPoolExecutor(max_workers=args.workers) as ex:
            results = dict(zip(uniq, ex.map(lambda u: probe(u, args.timeout), uniq)))
        alive = sum(1 for v in results.values() if v is not None)
        print(f"探活 {len(uniq)} 条：可用 {alive}，失效 {len(uniq) - alive}")

    chosen = {}
    replaced = kept = rescued = 0
    for name, cands in plan:
        alive = [(results.get(u) or -1, u) for u in cands if results.get(u) is not None]
        pick = max(alive)[1] if alive else None
        if pick is None:
            pick = cands[0]
            rescued += 1
        elif pick in ref.get(name, []):
            replaced += 1
        else:
            kept += 1
        chosen[name] = pick

    if args.dry_run:
        for name, u in list(chosen.items())[:10]:
            print(f"  {name} -> {u[:100]}")
        return 0

    lines, order, groups = [], [], {}
    now = datetime.now(timezone(timedelta(hours=8))).strftime("%Y/%m/%d %H:%M")  # GitHub runner 是 UTC，固定用北京时间
    for grp, name, url in items:
        # 首页的「咪咕更新：时间」行每次刷新时改写成本次时间
        if grp == HOME and name.startswith(HOME_MIGU):
            name = f"{HOME_MIGU}{now}"
        if grp not in groups:
            order.append(grp)
            groups[grp] = []
        groups[grp].append((name, url))
    if GROUP in groups:
        groups[GROUP] = [(n, chosen[n]) for n, _ in groups[GROUP]]

    for grp in order:
        if not groups[grp]:
            continue
        lines.append(f"{grp},#genre#")
        lines.extend(f"{n},{u}" for n, u in groups[grp])
        lines.append("")
    TXT_SRC.write_text("\n".join(lines), encoding="utf-8")
    print(f"已刷新 {TXT_SRC.name} 的 {GROUP}：{len(chosen)} 条（替换 {replaced}，保留 {kept}，保底 {rescued}）")

    stamp.write_text(datetime.now().isoformat(timespec="seconds"), encoding="utf-8")

    if args.push:
        build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")],
                               cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="ignore")
        print(f"$ build.py -> {build.returncode}")
        if build.returncode != 0:
            print((build.stdout + build.stderr)[-500:])
            return 1
        msg = f"自动更新 {GROUP}：{len(chosen)} 条（来源 TVBox_live 滚更源）"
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
