<div align="center">
  <img src="./icons/icon-300.png" alt="Campus Hub Logo" width="88" height="88" />
  <h1>Campus Hub · 校園面板</h1>
  <p><strong>將 HKMU OLE 功課 DDL、課程公告、出席率與每週課表聚合成一個純本地 Edge 面板 ✨</strong></p>

  <p>
    <a href="https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest">
      <img src="https://img.shields.io/github/v/release/TylerYang-1103/HKMU-campus-hub?label=Release&color=0078D4" alt="Release" />
    </a>
    <img src="https://img.shields.io/badge/Edge-MV3-0078D4?logo=microsoftedge&logoColor=white" alt="Edge MV3" />
    <img src="https://img.shields.io/badge/Privacy-100%25%20Local--Only-2ea44f" alt="100% Local-Only" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/github/license/TylerYang-1103/HKMU-campus-hub" alt="License" />
    </a>
  </p>

  <p>
    <a href="./README.md">🇨🇳 简体中文</a> &nbsp;|&nbsp; <strong>🇭🇰 繁體中文</strong> &nbsp;|&nbsp; <a href="./README.en.md">🇬🇧 English</a>
  </p>

  <p>
    <a href="https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest"><strong>⬇️ 立即下載 v1.1.0（Edge 擴充包）</strong></a>
    &nbsp;·&nbsp;
    <a href="#install">🚀 30 秒安裝教學</a>
    &nbsp;·&nbsp;
    <a href="#screenshots">📸 介面預覽</a>
    &nbsp;·&nbsp;
    <a href="./PRIVACY.md">🔒 私隱說明</a>
  </p>
</div>

<p align="center">
  <img src="./docs/screenshots/01-dashboard-dark-zh-hk.png" alt="Campus Hub 夜間主題主面板與 DDL 脈衝概覽（繁體中文介面）" width="860" />
</p>

---

<a id="install"></a>
## 🚀 快速安裝（30 秒上手）

> 💻 **適用環境**：支援 **Windows / macOS 桌面版 Microsoft Edge**（不支援手機瀏覽器或 Safari）。  
> 🛒 *Microsoft Edge 附加元件商店版本審核籌備中，上架後將支援一鍵取得與自動更新。*

1. 前往 [**Releases 最新版本**](https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest)，下載 Assets 中的 **`campus-hub-v1.1.0.zip`（約 256 KB）**。  
   ⚠️ **切勿點擊下方的 `Source code (zip)` 或倉庫頂部綠色 `Code → Download ZIP`！**
2. 右鍵下載好的壓縮檔 → **「全部解壓縮」** 到一個**長期保留的資料夾**（其後請勿刪除或移動該資料夾）。
3. 打開解壓後的資料夾，確認能**直接看到 `manifest.json`**（避免多嵌套一層資料夾導致選錯目錄）。
4. 在 Microsoft Edge 網址列輸入 **`edge://extensions`** 按 Enter：
   - 開啟左側 **「開發人員模式」**
   - 點擊 **「載入解壓縮的擴充功能」**
   - 選中包含 `manifest.json` 的那一層資料夾
5. 點擊網址列右側拼圖圖示 🧩，將 **Campus Hub** 設為 **「在工具列中顯示」**，隨時一鍵開啟！

> [!IMPORTANT]
> Microsoft Edge **無法直接載入 `.zip` 壓縮檔**，務必先完整解壓縮後再選擇資料夾載入。

### 🔄 如何無損更新
手動載入的擴充功能不會自動更新。後續發佈新版本時：
1. 下載新版 `campus-hub-v*.zip`，解壓並**覆蓋原資料夾**中的檔案。
2. 打開 `edge://extensions`，點擊 Campus Hub 卡片上的 **「重新載入」** 即可保留全部本地課表、DDL 與設定。

---

<a id="screenshots"></a>
## 📸 介面預覽

> 🧪 以下截圖均使用模擬課程資料生成，不包含任何真實個人或帳號資訊。

<details open>
<summary><strong>🖼️ 展開 / 收起更多介面截圖（淺色主題 / 課程公告 / 考勤進度 / 每週課表）</strong></summary>

<br />

| ☀️ 淺色霧面玻璃主題 | 📢 課程公告彙整與考試/調堂標記 |
| :---: | :---: |
| <img src="./docs/screenshots/02-dashboard-light-zh-hk.png" width="420" alt="淺色霧面玻璃主題（繁體中文）" /> | <img src="./docs/screenshots/03-course-news-dark-zh-hk.png" width="420" alt="課程公告彙整與考試/調堂標記（繁體中文）" /> |
| **📊 唯讀考勤進度與目標出席率規劃** | **🗓️ 每週課表網格檢視** |
| <img src="./docs/screenshots/04-attendance-progress-dark-zh-hk.png" width="420" alt="唯讀考勤進度與目標出席率規劃（繁體中文）" /> | <img src="./docs/screenshots/05-weekly-timetable-dark-zh-hk.png" width="420" alt="每週課表網格檢視（繁體中文）" /> |

</details>

---

## ✨ 核心功能

- 📚 **HKMU OLE 功課與 DDL 同步**
  - 沿用瀏覽器已登入的 `iole.hkmu.edu.hk` 連線，於背景靜默讀取課程清單、功課截止時間、繳交狀態與繳交連結。
  - 可選開啟課程頁詳情補全，自動取得成績佔比 `%`、題目文件連結與測驗項目。
  - 支援手動新增 / 編輯 / 刪除自訂 DDL、手動標記完成或隱藏 OLE 項目，以及可選的低頻背景定時同步（1–24 小時）。
- 📢 **課程公告（Course News）彙整**
  - 自動集中各門課程的 OLE 公告，標亮「考試 / Test」與「調堂 / 變動」等重要關鍵字，支援按課程篩選、展開全文與未讀狀態追蹤。
- 📊 **唯讀考勤進度與出勤目標規劃**
  - 純唯讀彙整各門課程在 OLE 與 `iattend.hkmu.edu.hk` 的出勤紀錄，顯示目前出席率與課程明細（絕不修改或提交考勤資料）。
  - 支援自訂各門課程的目標出席率門檻，結合課表總堂數計算剩餘可缺席 / 需出席堂數。
  - 支援學期課程歸檔庫與資料夾分類管理，方便保留歷年出席快照。
- 🗓️ **每週課表與 MyHKMU 一鍵匯入**
  - 支援 **網格 / 清單** 雙檢視與「含週末」開關，首頁即時計算下一堂課倒數與課程配色。
  - 支援從已開啟的 MyHKMU PeopleSoft List View 分頁一鍵匯入課表，或匯入本地儲存的 HTML 檔案。
  - 支援課表 JSON 匯出與匯入備份。
- 🔔 **DDL 與課前 Windows 桌面通知**
  - 預設於 DDL 前 **3 天 / 24 小時 / 3 小時** 及剛逾期（48 小時內）發送桌面通知並自動去重；瀏覽器啟動時立即補發遺漏提醒；點擊通知直達對應清單。
  - 支援課前系統通知提醒（提前 1–120 分鐘）。
- 🌐 **三語介面與霧面玻璃主題**
  - 支援 **简体中文 / 繁體中文 / English** 三語切換，並同步本地化擴充清單與桌面通知。
  - 頂部支援切換 **夜間 / 淺色 / 跟隨系統** 三態純霧面玻璃主題，設定抽屜內可一鍵複製面板網址。

---

## ⚡ 快捷入口（Quick Launch）

面板內建獨立「快捷入口」卡片，點擊即可在新分頁一鍵直達常用校園平台：

| Logo | 平台 | 用途說明 | 直達連結 |
| :---: | --- | --- | --- |
| <img src="./docs/assets/readme-logo-ole.png" alt="HKMU OLE" height="28" /> | **HKMU OLE** | 網上學習平台 · 課程、功課與公告 | [開啟 HKMU OLE ↗](https://iole.hkmu.edu.hk/ismart/myOLE.nsf/myNavigator?ReadForm) |
| <img src="./docs/assets/readme-logo-ole.png" alt="MyHKMU" height="28" /> | **MyHKMU** | 學生入口網站 · 課表、選科與校園服務 | [開啟 MyHKMU ↗](https://www.hkmu.edu.hk/myhkmu) |
| <img src="./docs/assets/readme-logo-outlook.png" alt="Outlook" height="28" /> | **Outlook 電郵** | 學校電郵與日程通知 | [開啟 Outlook ↗](https://outlook.office.com/mail/) |

---

## 🔐 權限與私隱

無需伺服器、無需註冊第三方帳號、不讀取或儲存密碼，所有資料僅儲存於你本機的 `chrome.storage.local` 與 `localStorage` 中。

| 權限 | 用途說明 |
| --- | --- |
| 💾 `storage` | 於本機儲存課表、功課與公告快取、唯讀考勤進度、出勤目標、歸檔快照、自訂 DDL 與偏好設定 |
| ⏰ `alarms` | 背景排程可選的定時同步、DDL 提醒與課前通知 |
| 🔔 `notifications` | 發送 DDL 與課前 Windows 桌面彈出通知 |
| 📄 `scripting` | 僅在你主動點擊匯入時，讀取已開啟的 MyHKMU PeopleSoft List View 分頁課表內容 |
| 🌐 `iole.hkmu.edu.hk` | 檢測 OLE 登入狀態並讀取課程功課、公告與考勤進度頁面資訊 |
| 👀 `iattend.hkmu.edu.hk` | 純唯讀取得你的課程出勤紀錄與考勤進度，絕不提交或修改任何考勤資料 |
| 📅 `vis90prd` / `vip91prd.hkmu.edu.hk` | 僅在你主動觸發匯入時讀取 MyHKMU PeopleSoft 課表 |

👉 查看完整中英文私隱政策：[**PRIVACY.md**](./PRIVACY.md)

---

## 🛠️ 開發、測試與打包

面向希望自行建置、貢獻程式碼或從原始碼載入的開發者：

```powershell
# 1. Clone 倉庫（載入時直接選擇倉庫根目錄即可）
git clone https://github.com/TylerYang-1103/HKMU-campus-hub.git
cd HKMU-campus-hub

# 2. 執行單元測試（28 項測試）
npm test

# 3. 建置僅含純執行檔的商店 / Release 安裝包（輸出至 release/campus-hub-v<version>.zip）
npm run package
```

發現 OLE / MyHKMU 頁面改版或 Bug？歡迎透過 [Issues（問題回報）](https://github.com/TylerYang-1103/HKMU-campus-hub/issues/new/choose) 回報（**切勿上傳任何含學號、姓名、密碼或 Cookie 的截圖**）。

---

## 📂 目錄結構

- `manifest.json`：擴充功能設定與權限聲明（Manifest V3）
- `time.js`：時區與日期時間工具
- `schedule.js`：每週課表驗證、下一堂課計算與課前提醒邏輯
- `ps-schedule.js` / `ps-schedule-reader.js`：MyHKMU PeopleSoft 課表解析與頁面讀取器
- `assignments.js`：OLE 功課與課程公告解析、合併、自訂 DDL 驗證、倒數與通知去重
- `attendance-progress.js`：唯讀考勤進度解析、紀錄合併、目標出席率規劃與課程歸檔工具
- `i18n.js` / `_locales/`：简体中文、繁體中文與英文三語字典及擴充清單本地化
- `background.js`：背景服務、靜默連線檢測、功課/公告同步、課表讀取與系統通知排程
- `theme-init.js` / `dashboard.html` / `dashboard.css` / `dashboard.js`：霧面玻璃控制面板
- `icons/`：擴充執行期圖示與快捷入口圖示
- `docs/assets/`：README 深/淺色模式自適應圖示（不打入安裝包）
- `docs/screenshots/`：簡體中文 / 繁體中文 / 英文示範截圖（模擬資料，不打入安裝包）
- `docs/social-preview.png`：GitHub 分享封面圖（`1280×640`，不打入安裝包）
- `.github/ISSUE_TEMPLATE/bug_report.yml`：雙語私隱提醒 Issue 回報範本
- `scripts/package.mjs`：產生僅包含純執行檔的 `.zip` 安裝包
- `PRIVACY.md` / `README.md` / `README.zh-HK.md` / `README.en.md` / `LICENSE`：私隱政策、三語文件與 MIT 授權

## 📄 開源授權

本專案採用 [**MIT License**](./LICENSE) 開源授權。
