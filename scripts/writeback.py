#!/usr/bin/env python3
"""把 sources/yyzb.txt 里某个分类整段回写到订阅产物 lib/yyzb.php。

用法: python scripts/writeback.py migu|shenma|ipv4

失败时返回非 0，流水线据此中断提交：此前回写异常被 `set +e` 静默吞掉，
只提交了 sources/yyzb.txt，订阅文件一直停在旧版本。
"""

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources" / "yyzb.txt"
DST = ROOT / "lib" / "yyzb.php"

HDR = {"migu": "📡咪咕頻道", "shenma": "📡神马頻道", "ipv4": "📡IPV4频道"}
LABEL = {"migu": "咪咕更新时间", "shenma": "神马更新时间", "ipv4": "IPV4更新时间"}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in HDR:
        print("用法: writeback.py migu|shenma|ipv4")
        return 2
    run = sys.argv[1]
    hdr, label = HDR[run], LABEL[run]

    if not SRC.is_file():
        print(f"❌ 找不到 {SRC.relative_to(ROOT)}")
        return 1

    cur, entries = None, []
    for ln in SRC.read_text(encoding="utf-8-sig").splitlines():
        s = ln.strip()
        if s.endswith(",#genre#"):
            cur = s.split(",")[0]
            continue
        if cur == hdr and "," in s:
            entries.append(s)
    if not entries:
        print(f"❌ {SRC.name} 里 {hdr} 没有条目，回写中止")
        return 1

    old = DST.read_text(encoding="utf-8")
    lines = old.splitlines()
    stamp = datetime.now(timezone(timedelta(hours=8))).strftime("%Y/%m/%d %H:%M")

    # 1) 更新时间行：`咪咕更新时间 2026/12/22 05:34,http://…`——时间必须放进名称里，
    #    否则这一行变成三段（名称,时间,地址），TVBox 内置直播解析不到地址会整行丢弃，
    #    公告分组空了就整个不显示。
    for i, l in enumerate(lines):
        if l.startswith(label + " "):
            rest = l.split(",", 1)[1] if "," in l else ""
            lines[i] = f"{label} {stamp},{rest}"
            break
    else:
        pos = 0
        for i, l in enumerate(lines[:15]):
            if "更新时间" in l:
                pos = i + 1
        lines.insert(pos, f"{label} {stamp},")

    # 2) 分类段：存在则整段替换，不存在则追加到末尾
    idx = next((i for i, l in enumerate(lines) if l.strip().startswith(hdr)), None)
    if idx is None:
        if lines and lines[-1].strip():
            lines.append("")
        lines += [hdr + ",#genre#"] + entries
        action = "新增"
    else:
        end = len(lines)
        for j in range(idx + 1, len(lines)):
            if lines[j].strip().endswith("#genre#"):
                end = j
                break
        lines = lines[: idx + 1] + entries + [""] + lines[end:]
        action = "替换"

    DST.write_text("\n".join(lines) + "\n", encoding="utf-8")

    # 3) 校验：新条目确实落盘，避免“看起来跑成功、其实没写进去”
    back = DST.read_text(encoding="utf-8")
    if entries[0] not in back:
        print(f"❌ {hdr} 回写校验失败：新条目未写入 {DST.name}")
        return 1

    print(f"✅ {hdr} {action} {len(entries)} 条，更新时间 {stamp}"
          f"（{len(old.splitlines())} -> {len(back.splitlines())} 行）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
