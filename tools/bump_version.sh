#!/bin/bash
# 改版後執行：把 index.html 與所有模組 import 的 ?v= 版本號換成新的，讓玩家手機不會用到舊快取
cd "$(dirname "$0")/.." || exit 1
V="${1:-$(date +%Y%m%d%H%M)}"
sed -i '' -E "s#(css/style\.css|js/main\.js)(\?v=[0-9A-Za-z]+)?\"#\1?v=$V\"#g" index.html
for f in js/*.js; do
  sed -i '' -E "s#from '\./(data|engine|net|firebase-config)\.js(\?v=[0-9A-Za-z]+)?'#from './\1.js?v=$V'#g" "$f"
done
echo "版本號：$V"
grep -n "?v=" index.html js/*.js | grep -v gstatic
