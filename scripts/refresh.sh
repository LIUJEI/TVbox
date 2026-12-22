#!/bin/sh
# 刷新直播源并回写订阅产物。
# 用法: sh scripts/refresh.sh "migu shenma"
# 由 .cnb.yml 的定时任务和 [refresh:...] 手动触发的提交共同调用。
set +e

RUNS="$1"
WS=$(pwd)
echo "本轮刷新：[$RUNS]"

python -m pip install -q --disable-pip-version-check requests >/tmp/pip.log 2>&1

FAILED=""
for RUN in $RUNS; do
  case "$RUN" in
    migu)   python scripts/update_migu_live.py >/tmp/run_$RUN.log 2>&1 ;;
    shenma) python scripts/update_shenma.py >/tmp/run_$RUN.log 2>&1 ;;
    ipv4)   python scripts/update_ipv4.py --isp-mix --top 4 >/tmp/run_$RUN.log 2>&1 ;;
    *)      echo "未知任务：$RUN"; FAILED="$FAILED $RUN(未知)"; continue ;;
  esac
  RC=$?
  echo "=== $RUN 抓取退出码：$RC ==="
  tail -n 20 /tmp/run_$RUN.log
  [ "$RC" = "0" ] || FAILED="$FAILED $RUN(抓取)"
  cd "$WS" || exit 1
done

# 回写订阅产物（此前这段是内联 python 读 live/live.txt，文件不存在时崩掉，
# 异常被 set +e 吞掉，结果只提交了 sources/yyzb.txt）
for RUN in $RUNS; do
  python scripts/writeback.py "$RUN"
  RC=$?
  [ "$RC" = "0" ] || FAILED="$FAILED $RUN(回写)"
done

cd "$WS" || exit 1
git add -A
if git diff --cached --quiet; then
  echo "无变更"
else
  git -c user.name=cnb-auto -c user.email=cnb-auto@local commit -q -m "自动更新直播源（$RUNS）：$(date -u '+%H:%M') UTC"
  for i in 1 2 3; do
    if git push origin HEAD:main -o ci.skip; then
      echo "✅ 已推送到 cnb（第 $i 次成功）"; break
    fi
    # 推送失败通常是另一轮任务先推了：rebase 到最新再重试，别把本轮改动丢掉
    echo "⚠️ 第 $i 次推送失败，先 rebase 再重试"
    git pull --rebase origin main >/tmp/rebase.log 2>&1 || { git rebase --abort 2>/dev/null; tail -n 20 /tmp/rebase.log; }
    [ "$i" != "3" ] && sleep 10
  done
fi

if [ -n "$FAILED" ]; then
  echo "❌ 本轮失败环节：$FAILED"
  exit 1
fi
exit 0
