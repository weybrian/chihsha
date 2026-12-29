# Chihsha 待辦事項

## CHIHSHA-001：附近餐廳隨機推薦網站

- **優先級：** P2
- **工作量：** M
- **狀態：** 實作中

### Google Places 測試配額

- [ ] 測試階段將 Places Nearby Search 每日配額設為 `32` 次（`floor(1000 / 31)`）；需在開始 API 測試前設定。
- [ ] 測試階段將 Maps JavaScript API 的每日地圖載入配額設為 `322` 次（`floor(10000 / 31)`）；需在開始地圖測試前設定，與 Places Nearby Search 配額分開管理。
- [ ] 驗證 Nearby Search 回傳最多 20 筆候選時，依 `priceLevel` 篩選後是否仍有足夠結果。
- [ ] 設定前確認同一 Google Cloud 帳單帳戶下，沒有其他專案共用並消耗 Nearby Search Enterprise 的免費用量。
- [ ] 設定前確認同一 Google Cloud 帳單帳戶下，沒有其他專案共用並消耗 Dynamic Maps 的免費用量。
- [x] 已取得 PO 同意後續設定 Google Cloud 帳單、API 金鑰及配額；實際啟用前仍須確認可用帳單帳戶和既有用量。
- [x] PO 已在 Google Cloud Console 建立試用帳單帳戶；「Chihsha」專案已連結試用帳單，Maps JavaScript API 與 Places API (New) 已啟用；原「tabot20201126-celc」專案沒有連結帳單。
- [x] 沿用已連結試用帳單的 Cloud 專案並將顯示名稱改為「Chihsha」；不另建專案，同一帳單帳戶的 Maps 月用量仍跨專案合併計算。
- [ ] 用量增加或接近配額時，重新評估每日限制；若建議提高配額，先向 PO 說明預估用量、費用風險及替代方案，再取得同意。
- [ ] 設定配額後確認實際 quota 套用的 API／專案，以及每日重設時間；Google 配額依太平洋時間重設。
- [ ] 實作 API 錯誤辨識；只有確認 Nearby Search 配額耗盡時顯示「今日附近搜尋額度已達上限，配額重設後可再試。」；金鑰、帳單及其他錯誤不得誤報為配額耗盡。

### 產品需求與實作

- [ ] PO 驗收桌機與手機首頁首屏完整露出條件區標題，搜尋位置在下方。
- [x] 建立響應式首頁、條件篩選、位置取得／地圖選點及 Google Places 搜尋與抽選流程的第一版前端。
- [x] 確認繁體中文介面，手機與電腦瀏覽器同等優先。
- [x] 無符合條件的候選店家時，前端顯示「沒有符合查詢條件的結果」，不自動擴大搜尋半徑。
- [x] 確認第一版篩選條件：距離 500 公尺、餐點類型多選，以及 Google Places 價位滑桿。
- [x] 確認餐點類型可多選；預設選台灣、中式、日式、韓式、西式、東南亞、火鍋／燒烤、麵食／小吃、速食／漢堡、素食／蔬食；不選咖啡／飲料與甜點／烘焙／冰品。
- [x] 將第一版預算控制改為 Google Places `priceLevel` 的 `$`／`$$`／`$$$`／`$$$$` 雙端滑桿；預設 `$`–`$$`；與評分、營業時間共用 Nearby Search Enterprise SKU，每日測試配額維持 32 次。
- [x] 設定價位滑桿預設區間為 `$`–`$$`。
- [x] 為 Google Places 未提供 `priceLevel` 的店家加入獨立「包含價位未知」開關。
- [x] 「包含價位未知」開關預設關閉。
- [x] 確認抽選流程：先顯示候選店家清單，再從清單隨機抽出一間。
- [x] 抽選後保留重抽功能，並將抽選按鈕文字從「幫我決定」改為「再抽一次」。
- [x] 加入預設勾選的「營業中」核取方塊；以 Places API 當期營業時段及店家時區計算營業狀態，PO 已確認勾選後能顯示符合條件的結果。
- [x] 候選清單顯示店名、餐點類型、距離、地址、Google 地圖連結、評分、今日營業時段及目前營業狀態；Places 用量仍受待設定的每日配額影響。
- [x] 確認定位失敗或使用者拒絕權限時提供地圖選點作為替代方式。
- [x] 選擇 Google Dynamic Maps 作為定位失敗時的地圖選點服務。
- [x] 設定地圖選點初始畫面為台灣全覽。
- [x] 已取得 PO 同意後續設定 Google Maps Platform；目前使用 Google Cloud 試用帳單，尚未升級為付費帳戶。
- [x] 確認 Google Cloud 專案與 Places API 設定方式；Maps JavaScript API 與 Places API (New) 已在「Chihsha」專案啟用。
- [ ] 設定 32 次／日 Places 與 322 次／日地圖載入硬配額；建立受 API 與網站來源限制的 API 金鑰，僅存於遭 Git 忽略的 `config.js`。
- [x] Google Cloud Console 因專案仍在免費試用期間而不允許調整上述配額；PO 已確認接受正式上線時沒有每日硬配額的用量與費用風險。
- [ ] 部署到正式網域後，到 Google Cloud Console 修改 API 金鑰的網站 HTTP 參照網址限制，將 `https://project-746268cd-a97b-4f9d-a3c.web.app/*` 加入允許清單並確認限制可涵蓋正式網站；本機測試網址可依需要保留。
- [x] 加入 Firebase Hosting 設定與 `build:hosting` 打包流程；只發布網站必要檔案，並從本機 `config.js` 複製瀏覽器端設定至忽略追蹤的輸出資料夾。
- [x] Firebase CLI 已登入並確認可存取 Chihsha 專案；已部署 7 天 Firebase Hosting 預覽版，首頁回應 HTTP 200。
- [x] 預覽網域已加入 Firebase Authentication 授權網域（依 PO 確認）及 Google Cloud API 金鑰網站參照網址限制（依 PO 回報）。
- [x] 預覽網址已通過 Google 登入、Places 搜尋、Firestore 存檔讀取／新增／更新／刪除；測試存檔已清除。預覽網址將於 2026-12-21 22:43（台灣時間）到期。
- [x] PO 已確認更新版預覽的店家卡片會顯示今日營業時段。
- [x] PO 已選擇 Firebase 預設正式網址：`https://project-746268cd-a97b-4f9d-a3c.web.app`。
- [x] PO 已確認 `project-746268cd-a97b-4f9d-a3c.web.app` 已加入 Firebase Authentication 授權網域。
- [x] PO 已確認 Google Cloud API 金鑰網站參照網址限制已加入 `https://project-746268cd-a97b-4f9d-a3c.web.app/*`。
- [x] PO 已同意正式部署 `0.1.0`，並接受 Places／地圖未設每日硬配額的費用風險；正式版於 2026-12-15 部署至 Firebase Hosting `live` 頻道，正式網址回應 HTTP 200。僅部署 Hosting 靜態檔案，未變更 Firestore 資料或安全規則。
- [ ] 完成網站實作、測試、Review 及必要文件。

### CHIHSHA-002：帳戶與搜尋條件存檔（規格確認，實作中）

- [x] 確認帳戶登入方式：Google 帳戶登入。
- [x] 確認搜尋前須先以 Google 帳戶登入；訂閱推出前，登入後可免費搜尋。
- [x] 確認「保持登入」選項預設不勾選。
- [x] 確認登出時清除目前位置和搜尋／抽選結果，篩選條件恢復網站初始值。
- [x] 確認登入介面提供「保持登入」選項，由使用者決定是否保留登入狀態。
- [x] PO 同意以 Firebase Authentication + Cloud Firestore 作為架構方向；Firebase 已加入專案，Google 登入與 Firestore Production mode 已建立。
- [x] 建立 Firebase 資料、安全及費用控制設計草案，供 PO 審閱（`DATABASE.md`）。
- [x] PO 已接受 `DATABASE.md` 提案作為 CHIHSHA-002 實作依據。
- [x] PO 已接受 Firebase 免費額度外依用量計費的風險，授權在既有 Chihsha Google Cloud 專案加入 Firebase。
- [x] 已將 Firebase 加入既有 Chihsha 專案、註冊 Chihsha Web、啟用 Google 登入提供者，並建立台灣 `asia-east1` 的預設 Firestore Production mode 資料庫。
- [x] 加入 Google 登入、搜尋前登入檢查、保持登入選項、最多三組存檔及獨立管理頁面；已連線 Firebase 並通過網站端登入與存檔 CRUD 冒煙測試。
- [x] Firebase Web App 設定已填入本機忽略追蹤的 `config.js`。
- [x] 加入 `firestore.rules` 並以 Firebase Emulator 驗證：本人讀寫成功、未登入及跨帳戶讀寫遭拒、不合法欄位及第四個存檔槽位遭拒；4 項測試全數通過。
- [x] PO 已在 Firebase Console 發布已驗證的 `firestore.rules` 到 Production mode（依 PO 回報）。
- [x] 依 PO 回報確認 Firestore Rules 已發布；網站冒煙測試通過 Google 登入及搜尋條件存檔讀取、新增、更新、刪除，並清除測試存檔。
- [x] 已將本人專屬全域抽選偏好規則發布至 Firebase Production，解決搜尋讀取 `preferences/draw` 時的權限錯誤。
- [ ] 升級 Firebase Emulator 測試工具鏈並處理剩餘開發依賴安全公告；目前 CLI 14.27 可在 Java 17 執行，測試依賴仍有 21 項中／高風險公告（無 critical，`npm audit --omit=dev` 為 0）。升級 CLI 15 需 Java 21，安裝或更新全域 JDK 前須先取得 PO 同意。
- [ ] 費用控制需說明預算警示不會停止 Firestore 用量；若要求硬性費用上限，先提出可行替代方案及剩餘風險，再取得 PO 決策。

### CHIHSHA-003：限時試用與付費訂閱（規格待確認）

- [x] 確認訂閱提供月繳和年繳。
- [ ] 此功能排在 CHIHSHA-002 登入功能之後；訂閱推出前，已登入帳戶可免費使用。
- [x] 確認使用者須先以 Google 帳戶登入才能搜尋，試用按帳戶計算。
- [x] 確認訂閱推出後，試用期滿者須有有效訂閱才能繼續使用。
- [x] 確認試用期限：帳戶首次搜尋起，至首次搜尋日之後的下一個台灣時間（Asia/Taipei）日曆日 23:59:59。
- [x] 確認試用從帳戶第一次搜尋起算；訂閱推出前已到期者，推出後須立即訂閱。
- [ ] 確認訂閱價格、計費週期、付款服務及取消／退款／付款失敗行為。
- [ ] 評估登入後試用期限與訂閱權限的防濫用及安全設計。
- [ ] 評估第三方付款服務費用及持續費用，提出方案並取得 PO 明確同意後才啟用或實作。
- [x] 確認每帳戶最多保存三組；已達上限時提示先刪除一組才能新增。
- [x] 確認搜尋條件存檔由使用者自行輸入名稱，並在獨立的「我的搜尋條件存檔」頁面管理。
- [x] 確認刪除單一搜尋條件存檔前須顯示確認提示。
- [x] 確認刪除帳戶時一併永久刪除該帳戶所有搜尋條件存檔。
- [x] 確認刪除帳戶前須顯示確認提示。
- [x] 確認套用搜尋條件存檔只載入位置與篩選條件，不自動觸發搜尋。
- [x] 確認網站內建初始篩選條件不可由使用者更新；最多三組自訂搜尋條件存檔可以更新。
- [x] 確認更新自訂搜尋條件存檔前須顯示確認提示。
- [ ] 評估認證、雲端資料保存、隱私與安全設計及可能費用；完成方案後先取得 PO 同意，再開始實作。
- [x] 每個帳戶最多可明確保存三組搜尋條件存檔；每組包含篩選條件和位置，臨時變更不自動保存。

> Google Places 價格與免費用量可能變動；調整配額或開始測試前，重新查閱 [官方價格表](https://developers.google.com/maps/billing-and-pricing/pricing) 和 [費用控制說明](https://developers.google.com/maps/billing-and-pricing/manage-costs)。

### CHIHSHA-004：初始值與預設搜尋存檔

- P2，M，依賴 CHIHSHA-002。涉及存檔切換、登入與定位時序，PO 已確認跨裝置同步，正式規則已發布並讀回核對，待真實帳戶跨裝置驗收。
- [x] 首次進入、未設定預設與登出後，使用初始值時標題顯示「搜尋條件」。
- [x] 每張卡片提供可取消的「預設」按鈕，至多一個藍色，新存檔為灰色。
- [x] 登入與重新載入搜尋頁時套用預設，驗證取消、切換與刪除。
- [ ] PO 驗收。

### CHIHSHA-005：搜尋頁操作狀態保留

- P2，M，依賴 CHIHSHA-004。工作涵蓋同頁切換、瀏覽歷史、登入生命週期與搜尋回歸測試。不同瀏覽器的捲動還原行為仍需實機確認。
- [x] 同一分頁返回搜尋畫面時保留暫時調整、清單、抽選與捲動位置，切換或取消預設不覆蓋當前搜尋。
- [x] 手動套用存檔、重新整理、登出後清除舊結果。無需變更 Firestore 或 API。
- [x] 存檔卡片顯示價位範圍、營業狀態及餐點類型名稱。
- [ ] PO 驗收手機及桌機操作。

### CHIHSHA-006：全站排版與字級

- P2，M。涵蓋 CHIHSHA-005 之後的搜尋頁、店家與存檔卡片、對話框、滑桿及不同螢幕寬度。實機字型與文字縮放可能有差異。
- [x] 統一字級、按鈕高度、滑桿樣式及欄位間距，保留首頁首屏條件標題。
- [x] 長存檔名稱換行，餐點類型完整顯示。寬度小於 350px 時品牌僅顯示「食」圖示。
- [ ] PO 驗收手機與桌機。
