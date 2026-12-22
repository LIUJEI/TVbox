#!/usr/bin/env python3
"""按北京时间判断本轮该刷新哪一类源。

用法: python scripts/dispatch.py
命中则打印任务名（migu / shenma / ipv4），未命中则什么都不打印。

时区判断放在容器里做：.cnb.yml 的 crontab 只负责每小时 :00 和 :30 各敲一次，
不关心 cnb 的 cron 用 UTC 还是 UTC+8，两种解释下结果都一致。
"""

import sys
from datetime import datetime, timedelta, timezone

MIGU = {(h, 0) for h in (5, 8, 11, 14, 17, 20, 23)}
SHENMA = {(h, 30) for h in (5, 15, 20)}
IPV4 = (10, 30)  # 与 10:30 的神马合并成同一轮，串行执行，避免两个构建并行写同一文件


def plan(now):
    """now 为北京时间。返回要跑的任务名（可多个，空格分隔），空串表示本轮跳过。"""
    key = (now.hour, now.minute)
    if key == IPV4:
        return "shenma ipv4"
    if key in MIGU:
        return "migu"
    if key in SHENMA:
        return "shenma"
    return ""


def main():
    now = datetime.now(timezone(timedelta(hours=8)))
    runs = plan(now)
    if runs:
        print(runs)
    return 0


if __name__ == "__main__":
    sys.exit(main())
