<div align="center">
  <img src="./icons/icon-300.png" alt="Campus Hub Logo" width="96" height="96" />
  <h1>Campus Hub</h1>
  <p>Local-only Microsoft Edge Manifest V3 academic dashboard for HKMU students</p>
  <p><a href="./README.md">简体中文</a> | <strong>English</strong></p>
</div>

A local-only Microsoft Edge Manifest V3 study dashboard built for **Hong Kong Metropolitan University (HKMU)** students. Sync **HKMU OLE assignments, Course News, and read-only attendance progress**, import your **MyHKMU (PeopleSoft) weekly timetable**, plan attendance targets, and receive Windows desktop notifications for deadlines and upcoming classes—all inside a frosted-glass interface with Dark, Light, and System themes.

No remote servers, no third-party accounts, and no password storage.

## Quick Launch

The dashboard includes a dedicated **Quick Launch** card for one-click access to essential university portals in a new tab:

| Logo | Platform | Description | Direct Link |
| :---: | --- | --- | --- |
| <img src="./icons/logo-ole.png" alt="HKMU OLE" height="28" /> | **HKMU OLE** | Online learning platform · courses, assignments, and announcements | [Open HKMU OLE ↗](https://iole.hkmu.edu.hk/ismart/myOLE.nsf/myNavigator?ReadForm) |
| <img src="./icons/logo-ole.png" alt="MyHKMU" height="28" /> | **MyHKMU** | Student portal · timetable, enrollment, and campus services | [Open MyHKMU ↗](https://www.hkmu.edu.hk/myhkmu) |
| <img src="./icons/logo-outlook.png" alt="Outlook" height="32" /> | **Outlook Mail** | University email and calendar notifications | [Open Outlook ↗](https://outlook.office.com/mail/) |

## Screenshots

> All screenshots below use synthetic demo data and contain no real personal or account information.

### 1. Dark Theme Dashboard & DDL Pulse
The home screen highlights your **next class countdown**, **OLE session status**, **DDL Pulse summary** (Pending / Within 3 Days / Overdue / Completed), and the nearest upcoming deadline alongside the Quick Launch bar.

![Dark Theme Dashboard and DDL Pulse](./docs/screenshots/01-dashboard-dark.png)

### 2. Light Frosted-Glass Theme
Switch seamlessly between Light, Dark, and System frosted-glass themes while keeping cards, status strips, and Quick Launch tiles crisp and legible.

![Light Frosted-Glass Theme](./docs/screenshots/02-dashboard-light.png)

### 3. Course News Aggregation & Highlights
Consolidates announcements across all HKMU OLE courses, highlights **Exam / Test** and **Schedule Change** notices automatically, and supports course/type filters, full-text expansion, and unread tracking.

![Course News Aggregation and Highlights](./docs/screenshots/03-course-news-dark.png)

### 4. Read-Only Attendance Progress & Target Planning
Combines read-only attendance records from OLE and `iattend.hkmu.edu.hk` against your timetable to show current attendance rates, target thresholds, remaining absence allowance, and semester archive folders.

![Read-Only Attendance Progress and Target Planning](./docs/screenshots/04-attendance-progress-dark.png)

### 5. Weekly Timetable Grid View
Toggle between Grid and List views (with an optional weekend toggle). Courses are automatically color-coded with room details, time ranges, and direct links, ready for one-click MyHKMU import or manual editing.

![Weekly Timetable Grid View](./docs/screenshots/05-weekly-timetable-dark.png)

## Installation

- **Option 1: Microsoft Edge Add-ons Store** (click **Get** once published)
- **Option 2: Download ZIP from GitHub Releases (Recommended)**
  1. Go to the [latest release](https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest) and download **`campus-hub-v1.0.1.zip`**.
  2. Right-click the `.zip` archive → **Extract All...** to a **permanent folder** (do not delete this folder after loading).
  3. Open `edge://extensions` in Microsoft Edge, enable **Developer mode** → click **Load unpacked**, and select the extracted folder (containing `manifest.json`).
  4. Click the extensions icon (puzzle piece) next to the address bar and pin **Campus Hub** to the toolbar for one-click access.
- **Option 3: Load Unpacked from Source**
  1. Clone this repository and open `edge://extensions` in Microsoft Edge.
  2. Enable **Developer mode** → click **Load unpacked**, and select the repository folder.

## Key Features

- **HKMU OLE Assignments & DDL Sync**
  - Reuses your existing browser session on `iole.hkmu.edu.hk` to silently retrieve your course list, assignment due dates, submission status, and submission links.
  - Optional course-page detail enrichment pulls weighting percentages (`%`), assignment prompt links, and quiz items.
  - Add, edit, or delete custom manual deadlines, manually mark OLE items complete or hidden, and enable optional low-frequency background sync (1–24 hours).
- **Course News Aggregation**
  - Consolidates OLE announcements across all courses, highlights exam, test, and schedule-change keywords, and tracks unread items.
- **Read-Only Attendance Progress & Target Planning**
  - Combines read-only attendance records from HKMU OLE and `iattend.hkmu.edu.hk` to display current attendance rates and per-course session breakdowns.
  - Set custom target attendance thresholds per course and calculate remaining allowable absences or required sessions based on your timetable.
  - Organize completed semesters with folder-based course archiving and historical snapshots.
- **Weekly Timetable & MyHKMU Import**
  - Switch between **Grid** and **List** views, with a live next-class countdown and deterministic per-course colors on the home screen.
  - Import your schedule directly from an open MyHKMU PeopleSoft List View tab, or from a saved local HTML file.
  - Export and import your timetable configuration as local JSON backups.
- **DDL & Pre-Class Desktop Notifications**
  - Sends deduplicated Windows notifications by default at **3 days / 24 hours / 3 hours** before each deadline and for recently overdue items (within 48 hours). Missed deadline reminders fire immediately when Edge starts; clicking a notification jumps directly to the matching list.
  - Configurable pre-class notifications (1–120 minutes ahead).
- **Quick Launch & Themes**
  - Dedicated **Quick Launch** card with direct links to **HKMU OLE**, **MyHKMU**, and **Outlook Mail**.
  - Switch between **Dark / Light / System** frosted-glass themes from the top bar.
  - **Trilingual UI (`简体中文` / `繁體中文` / `English`)** with localized extension manifest metadata and desktop notifications.
  - Copy the extension dashboard URL from the Settings drawer for easy bookmarking alongside pinning the toolbar icon.

## Permissions

- `storage`: Stores your timetable, cached assignments and announcements, read-only attendance progress, targets, archive snapshots, manual deadlines, and preferences locally.
- `alarms`: Schedules optional periodic sync, deadline reminders, and pre-class notifications.
- `notifications`: Displays local Windows notifications for upcoming deadlines and classes.
- `scripting`: Reads schedule table markup from an already-open MyHKMU PeopleSoft List View tab only when you explicitly click the import button.
- `host_permissions`:
  - `https://iole.hkmu.edu.hk/*`: Checks OLE login status and reads course assignments, announcements, and attendance progress metadata.
  - `https://iattend.hkmu.edu.hk/*`: Read-only retrieval of your course attendance records and progress. The extension never modifies or submits attendance records.
  - `https://vis90prd.hkmu.edu.hk/*`, `https://vip91prd.hkmu.edu.hk/*`: Reads your MyHKMU PeopleSoft class schedule only when you explicitly trigger import.

See the full privacy policy: [PRIVACY.md](./PRIVACY.md).

## Development, Testing & Packaging

```powershell
# Run unit tests
npm test

# Build the Microsoft Edge Add-ons store package (outputs to release/campus-hub-v<version>.zip)
npm run package
```

## Project Structure

- `manifest.json`: Extension configuration and permissions manifest.
- `time.js`: Timezone and date/time utilities.
- `schedule.js`: Weekly timetable validation, next-class calculation, and pre-class reminder logic.
- `ps-schedule.js` / `ps-schedule-reader.js`: MyHKMU PeopleSoft timetable parser and page reader.
- `assignments.js`: OLE assignment & Course News parsing, merging, manual deadline validation, countdowns, and notification deduplication.
- `attendance-progress.js`: Read-only attendance progress parsing, merging, target planning, and course archive utilities.
- `i18n.js` / `_locales/`: Trilingual UI dictionary (Simplified Chinese, Traditional Chinese, English) and localized manifest strings.
- `background.js`: Service worker handling silent session checks, assignment/news sync, schedule reading, and notification scheduling.
- `theme-init.js` / `dashboard.html` / `dashboard.css` / `dashboard.js`: Frosted-glass dashboard UI.
- `icons/`: Extension icons and Quick Launch platform logos.
- `docs/screenshots/`: Demo screenshots used in READMEs (excluded from the store package).
- `scripts/package.mjs`: Packages runtime-only files into a store-ready `.zip` archive.
- `PRIVACY.md`: Bilingual privacy policy (English & Simplified Chinese).
- `README.md` / `README.en.md`: Chinese & English documentation.
- `LICENSE`: MIT License.

## License

Released under the [MIT License](./LICENSE).
