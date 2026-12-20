# 自由之路

跳出打卡圈的多人理財桌遊。手機打開網址就能玩，每回合是一個月：領薪水、買房收租、經營副業、投資台積電和比特幣，讓被動收入超過支出，再去實現夢想。

- 台灣在地版、泰瑞健康事業版兩種卡組
- 交易所使用真實收盤價與財經頭條：Mac mini 每天 07:13、14:43 用 launchd 跑 `tools/push_market.sh` 更新 `market/days.json` 並推上 GitHub；比特幣、以太幣在開局時現查 CoinGecko 即時價
- 每回合限時，超時或斷線由 AI 代打
- 多人連線用 Firebase Realtime Database；沒有設定時只能玩單機

## 檔案

| 路徑 | 內容 |
|---|---|
| `js/data.js` | 職業、棋盤、卡片、數值 |
| `js/engine.js` | 規則引擎（純函式） |
| `js/net.js` | 單機與 Firebase 連線 |
| `js/main.js` | 畫面與操作 |
| `tools/update_market.py` | 抓行情與新聞 |
| `test/sim.mjs` | 電腦對打模擬：`node test/sim.mjs 100 4 tw` |

## 設定 Firebase

1. 在 Firebase 主控台建立專案，新增「網頁應用程式」，複製 `firebaseConfig` 貼到 `js/firebase-config.js`。
2. Authentication → 登入方式 → 開啟「匿名」。
3. Realtime Database → 建立資料庫 → 規則貼上 `database.rules.json` 的內容。
4. Authentication → 設定 → 已授權網域，加入 GitHub Pages 的網域。

遊戲中的數字都是虛構的，只用來練習理財觀念，不構成投資建議。

## 改版注意

改完程式後執行 `tools/bump_version.sh`，更新 index.html 與所有模組 import 的版本號，玩家手機才不會用到舊快取。
