# 吃啥 Chihsha

依照位置、餐點類型、距離和價位，尋找附近店家並隨機抽選。第一版使用原生 HTML、CSS、JavaScript，無需安裝前端套件。

## 本機預覽

1. 複製 `config.example.js` 為 `config.js`，填入 Google Maps Platform API 金鑰。
2. 在專案目錄執行 `python3 -m http.server 8000`。
3. 開啟 `http://localhost:8000`。

API 金鑰會由瀏覽器載入 Maps JavaScript API，因此必須在 Google Cloud Console 限制允許的網站來源，並只允許 Maps JavaScript API 與 Places API (New)。不要將未受限制的金鑰部署至公開網站。`config.js` 已加入 `.gitignore`。

## 搜尋頁狀態與測試

在同一分頁查看存檔後，按「回到搜尋頁」或瀏覽器上一頁可接續搜尋。修改預設將在下次登入或重新載入搜尋頁生效。手動選取存檔會直接載入該組條件並清除舊結果。搜尋清單只留在頁面記憶體，重新整理、關閉或登出後清除。

使用 Node.js 22 與已安裝的 Google Chrome，執行 `npm ci` 後執行 `npm run test:search-state`。Playwright Core 攔截測試頁面請求並模擬 Firebase、定位及 Google Places，無需正式金鑰或啟動網站。

## Google 登入與搜尋條件存檔

CHIHSHA-002 前端與 Firestore Rules 已加入。依 PO 回報，Firebase Authentication／Cloud Firestore 已啟用，Firebase Web App 設定已填入本機 `config.js`，Google 登入已啟用，Firestore 使用 Production mode。這些 Web App 設定會送至瀏覽器，不能取代 Firestore Security Rules。

`firestore.rules` 已用 Firebase Emulator 驗證 4 項存取規則測試；PO 回報已在 Firebase Console 發布至 Production，網站冒煙測試亦已通過 Google 登入及存檔讀取、新增、更新、刪除。可用 `npm ci` 安裝本機測試依賴，再執行 `npm run test:firestore-rules` 重跑；測試採用 `demo-chihsha-rules`，不會連線真實專案。Firebase 的預算警示不會自動停止 Firestore 用量。資料模型、費用和刪除流程見 [DATABASE.md](DATABASE.md)；待辦項目見 [TODO.md](TODO.md)。

Google Cloud 專案需啟用 Maps JavaScript API 與 Places API (New)。使用標準金鑰需要帳單帳戶；建立或啟用帳單、調整雲端配額前，依專案待辦事項先取得 PO 同意。每日 32 次 Nearby Search 與 322 次地圖載入是 Google Cloud 專案端的硬配額設定，不由瀏覽器程式保證；請在 Cloud Console 分別設定並確認同一帳單帳戶下其他專案的用量。

## 使用方式

- 按「使用目前位置」授予瀏覽器定位權限，或在定位無法使用時按地圖選點。
- 設定距離、餐點類型和價位，再按「搜尋附近店家」。
- 從候選清單按「幫我決定」隨機抽出一家。

若尚未設定 API 金鑰，頁面會提示設定方式；目前不會使用假資料模擬 Google Places 結果。

## Firebase Hosting 準備

`npm run build:hosting` 會驗證本機忽略追蹤的 `config.js`，並只將網站 HTML、CSS、JavaScript 與必要設定複製到 `hosting-dist/`。該資料夾已加入 `.gitignore`；部署網站時仍會公開傳送 `config.js` 給瀏覽器，因此必須先在 Google Cloud Console 限制 API 金鑰可用的網站來源與 API。Hosting 的正式發布需另行取得 PO 同意。
