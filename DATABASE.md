# Chihsha 資料與 Firebase 安全設計草案

**狀態：** PO 已接受作為 CHIHSHA-002 實作依據；不代表 Firebase 已啟用或核准啟用。

## 範圍

此草案涵蓋 CHIHSHA-002 的 Google 登入與每帳戶最多三組搜尋條件存檔。付費訂閱、付款資料及試用資格的可信任驗證不在本設計範圍內；未來不得只靠瀏覽器端欄位控制訂閱權限。

## 建議資料結構

以 Firebase Authentication 的 `uid` 作為資料隔離邊界：

```text
users/{uid}/savedSearches/{slot}
users/{uid}/preferences/draw
```

`slot` 僅允許 `slot1`、`slot2`、`slot3`。用固定三個位置表示三個存檔槽位，避免以可任意新增的文件數量來實作上限。

每份存檔建議欄位：

| 欄位 | 型別 | 用途 |
|---|---|---|
| `name` | string | 使用者輸入的存檔名稱；去除前後空白，長度上限 40 字元 |
| `location.latitude` | number | 存檔位置緯度，範圍 -90 至 90 |
| `location.longitude` | number | 存檔位置經度，範圍 -180 至 180 |
| `filters.radiusMeters` | integer | 250 至 3000，且為 250 的倍數 |
| `filters.mealTypes` | array of string | 已選餐點類型代碼；僅允許產品定義的代碼 |
| `filters.minPriceLevel` | integer | Places 價位列舉範圍 |
| `filters.maxPriceLevel` | integer | Places 價位列舉範圍，且不小於最低價位 |
| `filters.includeUnknownPrice` | boolean | 是否納入未知價位 |
| `filters.openNowOnly` | boolean | 是否只抽選目前營業中的店家 |
| `createdAt` | timestamp | 建立時間；建立後不可由一般更新修改 |
| `updatedAt` | timestamp | 最近更新時間 |

位置只在使用者明確建立或更新存檔時保存；不保存定位歷史、搜尋歷史、抽選結果、店家候選清單或 Google 個人資料副本。刪除存檔或帳戶時一併刪除上述位置。位置用於恢復該組搜尋起點，並非背景追蹤用途。

`users/{uid}/preferences/draw` 保存 `excludedPlaceIds`（Place ID 字串陣列）及 `updatedAt`，不保存店家名稱、地址或其他 Places 內容。每次搜尋讀取這份文件並套用未加入狀態；重新加入時從陣列移除 ID，清單歸零時刪除文件。這樣每次搜尋讀取一份文件，但會受 Firestore 單文件 1 MiB 上限限制。

Google 登入憑證由 Firebase Authentication 管理，不把密碼或 OAuth access token 寫入 Firestore。除非後續功能確實需要，不另存姓名、頭像或電子郵件。

## CHIHSHA-004 預設搜尋條件

每個帳戶使用一份可選的 `users/{uid}/preferences/defaultSearch`。僅保存 `slot` 和該存檔原始的 `createdAt` 時間戳，不複製位置或篩選資料。規則核對目標文件，讀取時再次比對建立時間，避免重用空位時誤套舊偏好。切換時覆寫同一份偏好，取消時刪除。刪除存檔時用交易一併清除對應偏好，刪除帳戶時也須清除偏好。

一般登入首頁和存檔頁各增加一次偏好讀取，有預設時首頁再讀該存檔。設定時寫入一份偏好，規則驗證也可能增加讀取。無須遷移既有資料。正式環境須先發布新規則再更新前端，回退時先還原前端。

## Firestore Security Rules 原則

- 未登入一律拒絕存取。
- 使用者只能讀寫路徑中 `uid` 等於 `request.auth.uid` 的資料。
- `savedSearches` 的文件 ID 僅允許 `slot1`、`slot2`、`slot3`，由路徑結構限制最多三份。
- `preferences` 只允許本人按文件讀寫 `draw` 與 `defaultSearch`，禁止列舉。
- 驗證欄位白名單、資料型別、名稱長度、座標範圍、半徑與價位範圍；拒絕多餘欄位及不合法條件。
- 建立時要求 `createdAt`、`updatedAt` 為伺服器時間；更新時禁止改動 `createdAt`。
- 不設定任何公開讀寫規則。客戶端 Firebase SDK 的規則不會取代伺服器管理員 SDK 的 IAM 權限；未來若加入伺服器端程式，需另外審查 IAM。
- 上線前以 Firebase Emulator Suite 撰寫規則測試，涵蓋未登入、跨帳戶讀寫、非法欄位、無效座標、無效價位及三個槽位限制。

`firestore.rules` 與 Emulator 規則測試已建立，6 項本機存取控制測試通過，CHIHSHA-004 新規則已於 2026-12-29 發布並讀回核對，與 `a2fa6ac` 一致。新版規則集為 `c9f76353-bc22-4774-9b3f-4e05531feb16`，回復可使用前版 `b5906b5c-3d83-4080-a054-c9230ce4a248`（對應 `00662a4`）。先前 PO 回報已在 Firebase Console 發布規則至 Production；網站冒煙測試已通過 Google 登入及存檔讀取、新增、更新、刪除，並清除測試存檔。

全域抽選偏好規則已發布至 Firebase Production；目前只允許帳戶讀寫自己的 `preferences/draw` 文件。

## 登入及帳戶刪除流程

- 登入使用 Google Provider；已確認「保持登入」預設不勾選，實作時以 Firebase Auth 的 session persistence 對應核取方塊，並驗證重新載入、關閉瀏覽器及登出行為。
- 刪除帳戶需再次確認，並要求近期重新驗證 Google 身分；Firebase Auth 對敏感操作可能要求近期登入。
- 先列出並刪除該 UID 下最多三份搜尋條件存檔，再刪除 Firebase Authentication 帳戶。每一步回報成功／失敗；若 Auth 刪除失敗，保留登入帳戶並提示重試，避免誤稱帳戶已刪除。
- 刪除流程明確刪除三個搜尋條件槽位與 `preferences/draw` 文件，不依賴刪除父文件會自動遞迴清除的假設，也不需要為此加入 Cloud Functions 或第三方刪除擴充套件。
- 帳戶刪除 UI、近期重新驗證錯誤處理及部分刪除復原需納入實作驗收。

## 費用與控制提案（啟用前重新核對）

Firebase 官方目前列出的 Firestore 免費額度為每專案一個免費資料庫、儲存 1 GiB、每日讀取 50,000 次、每日寫入 20,000 次、每日刪除 20,000 次及每月外傳 10 GiB；超出免費額度需依所在區域計價。備份、時間點復原、TTL 刪除等功能不含免費額度。額度可能變動，啟用前須重新核對官方費用頁。

Firebase 定價頁目前將非電話驗證的 Authentication 服務列為免額外費用；電話簡訊驗證按簡訊計費。本案只採 Google 登入，不採電話驗證或 Identity Platform 額外功能；仍須在啟用前重新核對方案和服務設定。

建議第一版只使用 Authentication Google Provider 與 Firestore 基本文件讀寫，不加入 Cloud Functions、備份、TTL、PITR 或其他需額外計費的服務；地圖與 Places API 用量仍由其各自配額管理。

若專案使用 Blaze，Cloud Billing 預算警示只會通知，不會自動停止 Firebase／Firestore 用量；Firebase 可用的 spend cap 目前只適用於指定服務（如 Cloud Functions），不能當作 Firestore 硬上限。故費用控制方案需包含：

1. 先核對 Google Cloud 帳單帳戶及 Chihsha 專案共用用量。
2. 設定低門檻預算警示並確認收件者；警示不是費用上限。
3. 啟用前記錄 Firestore 用量儀表板基線，啟用後定期檢查讀寫、儲存及帳單。
4. 保持資料量及讀寫操作最小化；搜尋本身不寫入 Firestore，只在明確儲存／更新／刪除時讀寫存檔。
5. 若需保證不產生超額費用，不能只依賴預算警示；應先維持未啟用，或由 PO 接受 Blaze 超額風險並核准可接受的月費上限與應變方式。

PO 已接受超出免費額度後依用量計費的風險；Firebase 已加入 Chihsha 專案，尚未設定預算警示（PO 曾指示暫不設定）。PO 回報 Firestore Rules 已發布；網站端登入及存檔 CRUD 冒煙測試已通過。

## 官方依據

- [Cloud Firestore 計費與免費額度](https://firebase.google.com/docs/firestore/pricing)
- [Firebase 產品定價（Authentication 與 Firestore）](https://firebase.google.com/pricing)
- [Firestore 安全規則條件與驗證](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Firebase Authentication 使用者管理](https://firebase.google.com/docs/auth/admin/manage-users)
- [Firebase 預算警示](https://firebase.google.com/docs/projects/billing/budget-alerts)
- [Firebase Spend Caps 與適用範圍](https://firebase.google.com/docs/projects/billing/spend-caps)
