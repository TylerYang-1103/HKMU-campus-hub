<div align="center">
  <img src="./icons/icon-300.png" alt="Campus Hub Logo" width="88" height="88" />
  <h1>Campus Hub</h1>
  <p><strong>All your HKMU OLE deadlines, course news, attendance rate &amp; weekly timetable in one local-only Edge dashboard ✨</strong></p>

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
    <a href="./README.md">🇨🇳 简体中文</a> &nbsp;|&nbsp; <a href="./README.zh-HK.md">🇭🇰 繁體中文</a> &nbsp;|&nbsp; <strong>🇬🇧 English</strong>
  </p>

  <p>
    <a href="https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest"><strong>⬇️ Download v1.1.0 (Edge Extension ZIP)</strong></a>
    &nbsp;·&nbsp;
    <a href="#install">🚀 30-Second Setup</a>
    &nbsp;·&nbsp;
    <a href="#screenshots">📸 Screenshots</a>
    &nbsp;·&nbsp;
    <a href="./PRIVACY.md">🔒 Privacy Policy</a>
  </p>
</div>

<p align="center">
  <img src="./docs/screenshots/01-dashboard-dark-en.png" alt="Campus Hub Dark Theme Dashboard (English UI)" width="860" />
</p>

---

<a id="install"></a>
## 🚀 Quick Install (30 Seconds)

> 💻 **Supported Platforms**: **Desktop Microsoft Edge on Windows / macOS** (mobile browsers and Safari are not supported).  
> 🛒 *Microsoft Edge Add-ons Store listing is in preparation—automatic updates will be available once published.*

1. Go to the [**latest release**](https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest) and download **`campus-hub-v1.1.0.zip` (~256 KB)** under **Assets**.  
   ⚠️ **Do NOT click `Source code (zip)` below or the green `Code → Download ZIP` button at the top of the repo!**
2. Right-click the downloaded archive → **Extract All...** to a **permanent folder** (do not delete or move it after loading).
3. Open the extracted folder and confirm **`manifest.json` is directly inside** (avoid selecting a nested wrapper folder).
4. Navigate to **`edge://extensions`** in Microsoft Edge:
   - Enable **Developer mode**
   - Click **Load unpacked**
   - Select the folder containing `manifest.json`
5. Click the extensions icon 🧩 next to the address bar and **pin Campus Hub** to the toolbar for one-click access!

> [!IMPORTANT]
> Microsoft Edge **cannot load a `.zip` file directly**. Always extract the archive first before selecting the folder.

### 🔄 How to Update Without Losing Data
Manually loaded extensions do not auto-update. When a new version is released:
1. Download the new `campus-hub-v*.zip` and extract it **over your existing folder**.
2. Open `edge://extensions` and click **Reload** on the Campus Hub card—all local schedules, deadlines, and settings remain intact.

---

<a id="screenshots"></a>
## 📸 Screenshots

> 🧪 All screenshots below use synthetic demo data and contain no real personal or account information.

<details open>
<summary><strong>🖼️ Show / Hide More Screenshots (Light Theme / Course News / Attendance Progress / Weekly Timetable)</strong></summary>

<br />

| ☀️ Light Frosted-Glass Theme | 📢 Course News &amp; Exam Highlights |
| :---: | :---: |
| <img src="./docs/screenshots/02-dashboard-light-en.png" width="420" alt="Light Frosted-Glass Theme (English UI)" /> | <img src="./docs/screenshots/03-course-news-dark-en.png" width="420" alt="Course News and Exam Highlights (English UI)" /> |
| **📊 Read-Only Attendance Progress &amp; Targets** | **🗓️ Weekly Timetable Grid View** |
| <img src="./docs/screenshots/04-attendance-progress-dark-en.png" width="420" alt="Read-Only Attendance Progress and Targets (English UI)" /> | <img src="./docs/screenshots/05-weekly-timetable-dark-en.png" width="420" alt="Weekly Timetable Grid View (English UI)" /> |

</details>

---

## ✨ Key Features

- 📚 **HKMU OLE Assignments & DDL Sync**
  - Reuses your existing browser session on `iole.hkmu.edu.hk` to silently retrieve your course list, due dates, submission status, and submission links.
  - Optional course-page detail enrichment pulls weighting percentages (`%`), prompt links, and quiz items.
  - Add, edit, or delete custom manual deadlines, manually mark OLE items complete or hidden, and enable optional low-frequency background sync (1–24 hours).
- 📢 **Course News Aggregation**
  - Consolidates OLE announcements across all courses, highlights **Exam / Test** and **Schedule Change** notices automatically, and supports filtering, full-text expansion, and unread tracking.
- 📊 **Read-Only Attendance Progress & Target Planning**
  - Combines read-only attendance records from HKMU OLE and `iattend.hkmu.edu.hk` to show current attendance rates and per-course breakdowns (never modifies or submits attendance records).
  - Set custom target attendance thresholds per course and calculate remaining allowable absences or required sessions based on your timetable.
  - Organize completed semesters with folder-based course archiving and historical snapshots.
- 🗓️ **Weekly Timetable & MyHKMU Import**
  - Switch between **Grid** and **List** views (with an optional weekend toggle), complete with a live next-class countdown and deterministic course color coding.
  - Import your schedule directly from an open MyHKMU PeopleSoft List View tab, or from a saved local HTML file.
  - Export and import your timetable configuration as local JSON backups.
- 🔔 **DDL & Pre-Class Desktop Notifications**
  - Sends deduplicated Windows notifications by default at **3 days / 24 hours / 3 hours** before each deadline and for recently overdue items (within 48 hours). Missed deadline reminders fire immediately when Edge starts; clicking a notification opens the matching view.
  - Configurable pre-class notifications (1–120 minutes ahead).
- 🌐 **Trilingual UI & Frosted-Glass Themes**
  - Full **Simplified Chinese / Traditional Chinese / English** UI switching with localized manifest metadata and desktop notifications.
  - Switch between **Dark / Light / System** frosted-glass themes from the top bar and copy the dashboard URL from Settings.

---

## ⚡ Quick Launch

The dashboard includes a dedicated **Quick Launch** card for one-click access to essential university portals in a new tab:

| Logo | Platform | Description | Direct Link |
| :---: | --- | --- | --- |
| <img src="./docs/assets/readme-logo-ole.png" alt="HKMU OLE" height="28" /> | **HKMU OLE** | Online learning platform · courses, assignments, and announcements | [Open HKMU OLE ↗](https://iole.hkmu.edu.hk/ismart/myOLE.nsf/myNavigator?ReadForm) |
| <img src="./docs/assets/readme-logo-ole.png" alt="MyHKMU" height="28" /> | **MyHKMU** | Student portal · timetable, enrollment, and campus services | [Open MyHKMU ↗](https://www.hkmu.edu.hk/myhkmu) |
| <img src="./docs/assets/readme-logo-outlook.png" alt="Outlook" height="28" /> | **Outlook Mail** | University email and calendar notifications | [Open Outlook ↗](https://outlook.office.com/mail/) |

---

## 🔐 Permissions & Privacy

No remote servers, no third-party accounts, and no password storage. All data stays strictly on your device in `chrome.storage.local` and `localStorage`.

| Permission | Purpose |
| --- | --- |
| 💾 `storage` | Stores your timetable, cached assignments/news, read-only attendance progress, targets, archive snapshots, manual deadlines, and preferences locally |
| ⏰ `alarms` | Schedules optional periodic sync, deadline reminders, and pre-class notifications |
| 🔔 `notifications` | Displays local Windows notifications for upcoming deadlines and classes |
| 📄 `scripting` | Reads schedule markup from an already-open MyHKMU PeopleSoft List View tab only when you explicitly click import |
| 🌐 `iole.hkmu.edu.hk` | Checks OLE login status and reads course assignments, announcements, and attendance progress metadata |
| 👀 `iattend.hkmu.edu.hk` | Read-only retrieval of your course attendance records. Never modifies or submits attendance records |
| 📅 `vis90prd` / `vip91prd.hkmu.edu.hk` | Reads your MyHKMU PeopleSoft class schedule only when you explicitly trigger import |

👉 Read the full bilingual privacy policy: [**PRIVACY.md**](./PRIVACY.md)

---

## 🛠️ Development, Testing & Packaging

For contributors or developers loading directly from source:

```powershell
# 1. Clone the repository (load the repo root folder in edge://extensions)
git clone https://github.com/TylerYang-1103/HKMU-campus-hub.git
cd HKMU-campus-hub

# 2. Run unit tests (28 tests)
npm test

# 3. Build the runtime-only store / release ZIP (outputs to release/campus-hub-v<version>.zip)
npm run package
```

Found a bug or portal layout change? Open an issue via [Issues](https://github.com/TylerYang-1103/HKMU-campus-hub/issues/new/choose) (**never upload screenshots or logs containing student IDs, real names, passwords, or cookies**).

---

## 📂 Project Structure

- `manifest.json`: Extension configuration and permissions manifest (Manifest V3)
- `time.js`: Timezone and date/time utilities
- `schedule.js`: Weekly timetable validation, next-class calculation, and pre-class reminder logic
- `ps-schedule.js` / `ps-schedule-reader.js`: MyHKMU PeopleSoft timetable parser and page reader
- `assignments.js`: OLE assignment & Course News parsing, merging, manual deadline validation, countdowns, and notification deduplication
- `attendance-progress.js`: Read-only attendance progress parsing, merging, target planning, and course archive utilities
- `i18n.js` / `_locales/`: Trilingual UI dictionary (Simplified Chinese, Traditional Chinese, English) and localized manifest strings
- `background.js`: Service worker handling silent session checks, assignment/news sync, schedule reading, and notification scheduling
- `theme-init.js` / `dashboard.html` / `dashboard.css` / `dashboard.js`: Frosted-glass dashboard UI
- `icons/`: Extension runtime icons and Quick Launch logos
- `docs/assets/`: Dark/light-mode adaptive README logos (excluded from release ZIP)
- `docs/screenshots/`: Simplified Chinese, Traditional Chinese & English demo screenshots (excluded from release ZIP)
- `docs/social-preview.png`: Custom GitHub social preview cover (`1280×640`, excluded from release ZIP)
- `.github/ISSUE_TEMPLATE/bug_report.yml`: Bilingual bug report template with privacy reminder
- `scripts/package.mjs`: Packages runtime-only files into a store-ready `.zip` archive
- `PRIVACY.md` / `README.md` / `README.zh-HK.md` / `README.en.md` / `LICENSE`: Privacy policy, trilingual docs, and MIT License

## 📄 License

Released under the [**MIT License**](./LICENSE).
