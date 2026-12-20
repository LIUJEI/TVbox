# -*- coding: utf-8 -*-
"""刷新 lib/yyzb.txt 中「📡咪咕頻道」的咪咕播放地址。

咪咕播放地址中的 msisdn/timestamp/SecurityKey/encrypt 是时效 token，
过期后播放会失败（HTTP 605）。本脚本调用咪咕 playurl 接口，按每条频道
地址里的 ProgramID 重新获取当日可用地址，并保留频道名称、顺序和文件格式。
"""

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YYZB_PATH = os.path.join(REPO_ROOT, "lib", "yyzb.php")
if not os.path.exists(YYZB_PATH):
    YYZB_PATH = os.path.join(REPO_ROOT, "lib", "yyzb.txt")
SECTION_HEADER = "📡咪咕頻道,#genre#"

API_URL = "https://play.miguvideo.com/playurl/v1/play/playurl"
APP_VERSION = "26000370"
SIGN_SUFFIX = "3ce941cc3cbc40528bfd1c64f9fdf6c0migu0123"
API_HEADERS = {
    "AppVersion": "2600037000",
    "TerminalId": "android",
    "X-UP-CLIENT-CHANNEL-ID": "2600037000-99000-200300220100002",
    "User-Agent": "okhttp/3.15",
}
UA = {"User-Agent": "okhttp/3.15"}

# ddCalcu 加密表（android 客户端）
DD_KEYS = "cdabyzwxkl"
DD_WORDS = ["v", "a", "0", "a"]
DD_THIRD_INDEX = 6

# 咪咕接口临时返回“节目播出调整”时，用对方每小时更新的 live.txt 兜底（按 ProgramID 匹配）
FALLBACK_URLS = [
    "https://raw.githubusercontent.com/Supprise0901/TVBox_live/refs/heads/main/live.txt",
    "https://g.blfrp.cn/https://raw.githubusercontent.com/Supprise0901/TVBox_live/refs/heads/main/live.txt",
    "https://ghfast.top/https://raw.githubusercontent.com/Supprise0901/TVBox_live/refs/heads/main/live.txt",
    "https://gh-proxy.com/https://raw.githubusercontent.com/Supprise0901/TVBox_live/refs/heads/main/live.txt",
]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def md5_hex(text):
    return hashlib.md5(text.encode("utf-8")).hexdigest()


def dd_calcu(pu_data, program_id):
    """按咪咕客户端算法拼出 ddCalcu 参数。"""
    out = []
    n = len(pu_data)
    for i in range(n // 2):
        out.append(pu_data[n - 1 - i])
        out.append(pu_data[i])
        if i == 1:
            out.append(DD_WORDS[0])
        elif i == 2:
            # 日期字符串首位（年份首位，固定为 2）
            out.append(DD_KEYS[2])
        elif i == 3:
            out.append(DD_KEYS[int(program_id[DD_THIRD_INDEX])])
        elif i == 4:
            out.append(DD_WORDS[1])
    return "".join(out)


def open_url(url, headers, timeout=15, follow=True):
    req = urllib.request.Request(url, headers=headers)
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    return opener.open(req, timeout=timeout)


def load_json(url, headers, timeout=15, retries=3):
    last = None
    for attempt in range(retries):
        try:
            with open_url(url, headers, timeout) as resp:
                return json.loads(resp.read().decode("utf-8", "replace"))
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1 + attempt)
    raise last


def fetch_fresh_url(cont_id):
    """调用咪咕接口，返回最终可播放的 hls 地址。"""
    ts = str(int(time.time() * 1000))
    sign = md5_hex(md5_hex(ts + cont_id + APP_VERSION) + SIGN_SUFFIX)
    query = urllib.parse.urlencode(
        {
            "sign": sign,
            "rateType": 3,
            "contId": cont_id,
            "timestamp": ts,
            "salt": 1230024,
            "flvEnable": "true",
            "super4k": "true",
        }
    )
    data = load_json(API_URL + "?" + query, API_HEADERS)
    if data.get("rid") != "SUCCESS":
        raise RuntimeError("接口返回 rid=%s" % data.get("rid"))
    raw_url = ((data.get("body") or {}).get("urlInfo") or {}).get("url") or ""
    if "puData=" not in raw_url:
        raise RuntimeError("接口未返回 puData 地址")
    pu_data = raw_url.split("puData=", 1)[1]
    play_url = "%s&ddCalcu=%s&sv=10004&ct=android" % (raw_url, dd_calcu(pu_data, cont_id))

    # 请求播放地址拿到 302 Location（最终 hls 地址）
    try:
        with open_url(play_url, UA, follow=False) as resp:
            return resp.geturl() or play_url
    except urllib.error.HTTPError as err:
        location = err.headers.get("Location") if err.headers else None
        if err.code in (301, 302, 303, 307, 308) and location:
            return location
        raise RuntimeError("解析跳转失败: HTTP %s" % err.code)


def verify_playable(url, timeout=15):
    with open_url(url, UA, timeout=timeout) as resp:
        head = resp.read(64)
        if getattr(resp, "status", 200) != 200 or b"#EXTM3U" not in head:
            raise RuntimeError("返回内容不是 m3u8")


def get_valid_url(cont_id, retries=3):
    last = None
    for attempt in range(retries):
        try:
            url = fetch_fresh_url(cont_id)
            verify_playable(url)
            return url
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(0.5 + attempt)
    raise last


def load_fallback_map():
    """从对方每小时更新的 live.txt 中提取 ProgramID -> 播放地址。"""
    for url in FALLBACK_URLS:
        try:
            with open_url(url, UA, timeout=20) as resp:
                text = resp.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            print("兜底源不可用 %s (%s)" % (url, exc))
            continue
        result = {}
        for line in text.splitlines():
            if "miguvideo" not in line or "," not in line:
                continue
            match = re.search(r"[?&]ProgramID=(\d+)", line)
            if match:
                result[match.group(1)] = line.split(",", 1)[1].strip()
        print("兜底源加载成功 %s，共 %d 条" % (url, len(result)))
        return result
    print("所有兜底源均不可用")
    return {}


def strip_cr(line):
    return line[:-1] if line.endswith("\r") else line


def parse_targets(lines, limit=None):
    start = -1
    for i, line in enumerate(lines):
        if strip_cr(line).strip() == SECTION_HEADER:
            start = i
            break
    if start < 0:
        raise RuntimeError("未找到 %s 分组" % SECTION_HEADER)

    end = len(lines)
    for i in range(start + 1, len(lines)):
        if "#genre#" in strip_cr(lines[i]):
            end = i
            break

    targets = []
    bad = []
    for i in range(start + 1, end):
        content = strip_cr(lines[i])
        if not content.strip() or "," not in content:
            continue
        name, url = content.split(",", 1)
        match = re.search(r"[?&]ProgramID=(\d+)", url)
        if not match:
            bad.append((name.strip(), "缺少 ProgramID"))
            continue
        targets.append((i, name, match.group(1), url, lines[i].endswith("\r")))
    if limit:
        targets = targets[:limit]
    return targets, bad


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="只检查不写回文件")
    parser.add_argument("--limit", type=int, default=0, help="仅处理前 N 个频道（测试用）")
    parser.add_argument("--workers", type=int, default=6, help="并发数")
    args = parser.parse_args()

    raw = open(YYZB_PATH, "rb").read()
    has_bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8-sig")
    lines = text.split("\n")

    targets, bad = parse_targets(lines, args.limit or None)
    if not targets:
        print("未找到可刷新的咪咕频道", file=sys.stderr)
        return 1

    unique_ids = list(dict.fromkeys(t[2] for t in targets))
    print("共 %d 个频道，待请求 %d 个 ProgramID" % (len(targets), len(unique_ids)))

    results = {}
    failures = dict(bad)
    done = 0
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futures = {pool.submit(get_valid_url, pid): pid for pid in unique_ids}
        for fut in futures:
            pid = futures[fut]
            try:
                results[pid] = fut.result()
            except Exception as exc:  # noqa: BLE001
                failures[pid] = str(exc)
            done += 1
            if done % 20 == 0 or done == len(unique_ids):
                print("进度 %d/%d" % (done, len(unique_ids)))

    if failures:
        fallback = load_fallback_map()
        for pid in list(failures.keys()):
            fb_url = fallback.get(pid)
            if not fb_url:
                continue
            try:
                verify_playable(fb_url)
            except Exception as exc:  # noqa: BLE001
                print("兜底地址不可用 %s: %s" % (pid, exc))
                continue
            results[pid] = fb_url
            failures.pop(pid)
            print("兜底成功 %s" % pid)

    changed = 0
    for idx, name, pid, old_url, had_cr in targets:
        new_url = results.get(pid)
        if not new_url or new_url == old_url:
            continue
        lines[idx] = "%s,%s%s" % (name, new_url, "\r" if had_cr else "")
        changed += 1

    for pid, err in failures.items():
        print("失败 %s: %s" % (pid, err))

    print("刷新成功 %d/%d，更新 %d 行，失败 %d 个" % (len(results), len(unique_ids), changed, len(failures)))

    if failures and len(failures) > max(5, len(unique_ids) // 10):
        print("失败过多，放弃写入", file=sys.stderr)
        return 1
    if args.dry_run:
        print("dry-run，不写入文件")
        return 0
    if changed == 0:
        print("没有需要更新的行")
        return 0

    new_text = "\n".join(lines)
    data = (b"\xef\xbb\xbf" if has_bom else b"") + new_text.encode("utf-8")
    tmp = YYZB_PATH + ".tmp"
    with open(tmp, "wb") as fp:
        fp.write(data)
    os.replace(tmp, YYZB_PATH)
    print("已写回 %s" % YYZB_PATH)
    return 0


if __name__ == "__main__":
    sys.exit(main())
