#!/usr/bin/env python3
"""用 kakaxi 源直接替换 yyzb.txt 的 📡IPV4频道 分类。

流程：下载 https://kakaxi.indevs.in/iptv.txt
     → 取所有频道（排除"更新时间"等非频道分类）
     → 整段替换 sources/yyzb.txt 的 📡IPV4频道
     → 回写订阅产物并推送
"""
import argparse
import subprocess
import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--push", action="store_true")
    ap.add_argument("--offline", action="store_true", help="不下载源站，直接用本地现有内容")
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

    # 按 url 去重
    seen, uniq = set(), []
    for n, u in rows:
        if u in seen:
            continue
        seen.add(u)
        uniq.append((n, u))
    print(f"按 url 去重后 {len(uniq)} 条")

    # 替换 IPV4 分类
    lines, order, groups = [], [], {}
    for g, n, u in items:
        if g not in groups:
            order.append(g)
            groups[g] = []
        if g == GROUP:
            continue
        groups[g].append((n, u))
    groups[GROUP] = uniq
    order = [g for g in order if g != GROUP]
    order.append(GROUP)

    for g in order:
        if not groups.get(g):
            continue
        lines.append(f"{g},#genre#")
        lines.extend(f"{n},{u}" for n, u in groups[g])
        lines.append("")

    TXT_SRC.write_text("\n".join(lines), encoding="utf-8")
    print(f"已写入 {TXT_SRC.name}：{GROUP} {len(uniq)} 条")

    if args.push:
        build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")],
                               cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="ignore")
        print(f"$ build.py -> {build.returncode}")
        if build.returncode != 0:
            print((build.stdout + build.stderr)[-500:])
            return 1

        msg = f"自动更新 {GROUP}：{len(uniq)} 条（kakaxi 源直接替换）"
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
