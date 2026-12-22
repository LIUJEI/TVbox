#!/usr/bin/env python3
"""按北京时间判断本轮该刷新哪一类源。

用法: python scripts/dispatch.py hourly|ipv4
命中则打印分组名（migu / shenma / ipv4），未命中则什么都不打印。

时区判断放在容器里做：.cnb.yml 的 crontab 只负责每小时 :00 和 :30 各敲一次，
不关心 cnb 的 cron 用 UTC 还是 UTC+8，两种解释下结果都一致。
"""

import sys
from datetime import datetime, timedelta, timezone

MIGU = {(h, 0) for h in (5, 8, 11, 14, 17, 20, 23)}
SHENMA = {(h, 30) for h in (5, 10, 15, 20)}
IPV4 = (10, 10)


def plan(trigger, now):
    """now 为北京时间。返回要跑的任务名，空串表示本轮跳过。"""
    if trigger == "hourly":
        if (now.hour, now.minute) in MIGU:
            return "migu"
        if (now.hour, now.minute) in SHENMA:
            return "shenma"
        return ""
    if trigger == "ipv4":
        return "ipv4" if (now.hour, now.minute) == IPV4 else ""
    return ""


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("hourly", "ipv4"):
        print("用法: dispatch.py hourly|ipv4", file=sys.stderr)
        return 2
    now = datetime.now(timezone(timedelta(hours=8)))
    runs = plan(sys.argv[1], now)
    if runs:
        print(runs)
    return 0


if __name__ == "__main__":
    sys.exit(main())
