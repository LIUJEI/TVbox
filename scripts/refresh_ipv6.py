# -*- coding: utf-8 -*-
"""用 kakaxi 源刷新 lib/yyzb.php 中「📡IPV6频道」分组的线路。

规则：
  1. 分组内已有的频道名和顺序保持不变（相当于你手工挑选的频道清单）；
  2. 每个频道的线路全部替换为源里该频道的最新线路（去重、保持源内顺序）；
  3. 源里没有的频道保留原线路不动；
  4. 源整体异常（拉不到、条数骤降）时放弃写入，避免把分组清空。

用法：
  python3 scripts/refresh_ipv6.py --dry-run      # 只统计不写回
  python3 scripts/refresh_ipv6.py --limit 3      # 只处理前 3 个频道（测试）
"""

import argparse
import os
import re
import sys
import time
import urllib.request

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YYZB_PATH = os.path.join(REPO_ROOT, "lib", "yyzb.php")
if not os.path.exists(YYZB_PATH):
    YYZB_PATH = os.path.join(REPO_ROOT, "lib", "yyzb.txt")

SECTION_HEADER = "📡IPV6频道,#genre#"
SKIP_GROUPS = ("更新时间",)
MIN_KEEP_RATIO = 0.6  # 新条数低于原有条数的 60% 视为源异常，放弃写入

SOURCE_URL = "https://kakaxi.indevs.in/iptv.txt"
MIRRORS = [
    SOURCE_URL,
    "https://g.blfrp.cn/" + SOURCE_URL,
    "https://ghfast.top/" + SOURCE_URL,
    "https://gh-proxy.com/" + SOURCE_URL,
]
UA = {"User-Agent": "Mozilla/5.0 (Linux; Android 12) okhttp/3.15"}


def fetch_text():
    last = None
    for url in MIRRORS:
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=30) as resp:
                    text = resp.read().decode("utf-8-sig", "replace")
                if "#genre#" not in text:
                    raise RuntimeError("返回内容不是 m3u/txt 直播源")
                print("源加载成功 %s（%d 行）" % (url, len(text.splitlines())))
                return text
            except Exception as exc:  # noqa: BLE001
                last = exc
                time.sleep(1 + attempt)
        print("源不可用 %s (%s)" % (url, last))
    raise RuntimeError("所有源地址均不可用: %s" % last)


def parse_source(text):
    """返回 频道名 -> 线路列表（保持源内顺序）。"""
    result = {}
    current = None
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if "#genre#" in line:
            current = line.split(",")[0].strip()
            continue
        if current is None or current in SKIP_GROUPS or "," not in line:
            continue
        name, url = line.split(",", 1)
        name, url = name.strip(), url.strip()
        if not url:
            continue
        lines = result.setdefault(name, [])
        if line not in lines:
            lines.append(line)
    return result


def find_section(lines):
    start = -1
    for i, line in enumerate(lines):
        if line.rstrip("\r").strip() == SECTION_HEADER:
            start = i
            break
    if start < 0:
        raise RuntimeError("未找到分组 %s" % SECTION_HEADER)
    end = len(lines)
    for i in range(start + 1, len(lines)):
        if "#genre#" in lines[i]:
            end = i
            break
    return start, end


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int, default=0, help="仅处理前 N 个频道（测试用）")
    args = parser.parse_args()

    raw = open(YYZB_PATH, "rb").read()
    has_bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8-sig")
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.replace("\r\n", "\n").split("\n")

    start, end = find_section(lines)
    body = [l for l in lines[start + 1:end] if l.strip() and "," in l]
    old_names = list(dict.fromkeys(l.split(",", 1)[0].strip() for l in body))
    old_by_name = {}
    for l in body:
        old_by_name.setdefault(l.split(",", 1)[0].strip(), []).append(l)
    if args.limit:
        old_names = old_names[:args.limit]
    print("分组现有 %d 条线路，%d 个频道，本次处理 %d 个" % (len(body), len(old_by_name), len(old_names)))

    source = parse_source(fetch_text())

    new_body, updated, untouched, missing = [], 0, 0, []
    for name in old_names:
        src_lines = source.get(name)
        if not src_lines:
            new_body.extend(old_by_name.get(name, []))
            missing.append(name)
            continue
        new_body.extend(src_lines)
        if src_lines != old_by_name.get(name):
            updated += 1
        else:
            untouched += 1

    old_total = sum(len(v) for k, v in old_by_name.items() if k in old_names)
    if old_total and len(new_body) < old_total * MIN_KEEP_RATIO:
        print("源数据异常：新线路 %d 条，远少于原有 %d 条，放弃写入" % (len(new_body), old_total), file=sys.stderr)
        return 1

    changed = new_body != body[:len(new_body)] or len(new_body) != len(body)
    print("频道更新 %d 个，无变化 %d 个，源中缺失 %d 个%s"
          % (updated, untouched, len(missing), ("（%s）" % "、".join(missing[:5])) if missing else ""))
    print("线路 %d 条 -> %d 条" % (len(body), len(new_body)))

    if args.dry_run:
        print("dry-run，不写入文件")
        return 0
    if not changed:
        print("没有变化，无需写入")
        return 0

    merged = lines[:start + 1] + new_body + lines[end:]
    data = (b"\xef\xbb\xbf" if has_bom else b"") + newline.join(merged).encode("utf-8")
    tmp = YYZB_PATH + ".tmp"
    with open(tmp, "wb") as fp:
        fp.write(data)
    os.replace(tmp, YYZB_PATH)
    print("已写回 %s" % YYZB_PATH)
    return 0


if __name__ == "__main__":
    sys.exit(main())
