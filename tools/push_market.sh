#!/bin/bash
# Mac mini 排程：抓最新行情與新聞，有變動就推上 GitHub Pages
set -u
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
REPO="/Volumes/4T 備份檔/freedom-road"
echo "=== $(date '+%F %T')"
[ -d "$REPO" ] || { echo "外接硬碟沒有掛載，略過"; exit 0; }
cd "$REPO" || exit 1
git pull --rebase --autostash -q origin main || echo "pull 失敗，照樣更新"
python3 tools/update_market.py || { echo "抓資料失敗，保留舊檔"; exit 0; }
git add market/days.json
if git diff --cached --quiet; then echo "沒有變動"; exit 0; fi
git commit -qm "行情更新 $(date +%F)"
for i in 1 2 3 4; do git push -q origin main && { echo "已推送"; exit 0; }; sleep $((i * 5)); done
echo "推送失敗"
