# Privacy Policy / 隐私政策

**Last updated / 最后更新：2026-12-28**

Campus Hub（「Campus Hub · 校园面板」）is a local-only Microsoft Edge Manifest V3 extension designed for Hong Kong Metropolitan University (HKMU) students to organize their weekly timetable, assignments, deadlines, course news, and read-only attendance progress.

---

## English

### 1. Data Collection & Transmission
- **No developer backend servers**: Campus Hub does not operate any remote server, database, cloud sync, or third-party analytics/telemetry service.
- **No credential collection**: The extension never asks for, reads, stores, or transmits your university password or authentication credentials.
- **Local-only storage**: All user data (weekly timetable, custom deadlines, cached OLE assignments, cached course news, cached read-only attendance progress, attendance targets, course archive snapshots, notification deduplication history, and display theme preference) is stored exclusively on your device using `chrome.storage.local` and `localStorage`.
- **Direct university portal requests only**: When you manually trigger sync or enable optional background sync, the extension communicates directly between your browser and HKMU's official portals (`iole.hkmu.edu.hk`, `iattend.hkmu.edu.hk`, `vis90prd.hkmu.edu.hk`, `vip91prd.hkmu.edu.hk`) using your existing browser session cookies. No data is forwarded elsewhere.

### 2. Permissions Explained
| Permission | Purpose |
| --- | --- |
| `storage` | Store timetable entries, cached assignments, course news, read-only attendance progress, attendance targets, archive snapshots, custom deadlines, and user preferences locally on your device. |
| `alarms` | Schedule optional periodic assignment/news/attendance sync, deadline reminders, and pre-class reminders. |
| `notifications` | Display local desktop notifications for upcoming deadlines and classes. |
| `scripting` | Read timetable table content from an already-open MyHKMU PeopleSoft List View tab only when you explicitly click the import button. |
| `https://iole.hkmu.edu.hk/*` | Check whether an OLE session is active and read course list, assignments, course news, and attendance progress metadata using your existing session. |
| `https://iattend.hkmu.edu.hk/*` | Read-only retrieval of your course attendance progress records using your existing browser session. The extension never modifies or submits attendance records. |
| `https://vis90prd.hkmu.edu.hk/*`, `https://vip91prd.hkmu.edu.hk/*` | Read your MyHKMU PeopleSoft class schedule (List View) when you explicitly trigger schedule import. |

### 3. Data Export, Control & Deletion
- You can manually export or import your timetable configuration as a local JSON file from the extension settings drawer.
- Uninstalling the extension or clearing extension storage removes all locally stored data from your browser.

### 4. Third-Party Services & Children
- Campus Hub does not integrate advertising SDKs, trackers, or third-party data processors.
- Clicking Quick Launch links (HKMU OLE or Outlook) simply opens those official websites in a new tab governed by their respective privacy policies.

### 5. Contact
If you have questions about this privacy policy or wish to report an issue, please open an issue on the project's public GitHub repository.

---

## 简体中文

### 1. 数据收集与传输
- **无开发者服务器**：Campus Hub 不运营任何后端服务器、数据库、云端同步或第三方统计/遥测服务。
- **不收集账号密码**：扩展不会要求输入、读取、存储或上传你的学校账号密码。
- **纯本地存储**：每周课表、自定义 DDL、OLE 作业与公告缓存、只读考勤进度与出勤目标、课程归档快照、提醒去重记录以及深浅色主题偏好均仅保存在你本机的 `chrome.storage.local` 与 `localStorage` 中。
- **仅直连学校官方门户**：仅在你手动点击同步或主动开启定时同步时，扩展才会复用浏览器现有登录会话，直接与 HKMU 官方站点（`iole.hkmu.edu.hk`、`iattend.hkmu.edu.hk`、`vis90prd.hkmu.edu.hk`、`vip91prd.hkmu.edu.hk`）通信，不会向任何第三方转发数据。

### 2. 权限说明
| 权限 | 用途 |
| --- | --- |
| `storage` | 在本机保存课表、作业与公告缓存、只读考勤进度、出勤目标、归档快照、自定义 DDL 与偏好设置。 |
| `alarms` | 调度可选的定时同步、DDL 提醒与课前通知。 |
| `notifications` | 发送 DDL 截止与课前桌面弹窗通知。 |
| `scripting` | 仅在你点击「自动读取 MyHKMU 课表」时，读取已打开的 MyHKMU List View 标签页中的课表内容。 |
| `https://iole.hkmu.edu.hk/*` | 检测 OLE 登录状态并读取课程列表、作业截止时间、课程公告与考勤进度页面信息。 |
| `https://iattend.hkmu.edu.hk/*` | 仅以只读方式获取你的课程出勤记录与考勤进度，扩展不会提交或修改任何考勤数据。 |
| `https://vis90prd.hkmu.edu.hk/*`, `https://vip91prd.hkmu.edu.hk/*` | 在你主动触发课表导入时，读取 MyHKMU PeopleSoft 课表（List View）。 |

### 3. 数据导出、管理与删除
- 你可在「设置与数据备份」中将课表手动导出或导入为本地 JSON 文件。
- 卸载扩展或清除浏览器扩展数据后，所有本地保存的信息都会被彻底移除。

### 4. 第三方链接
- 扩展不包含任何广告 SDK、追踪脚本或第三方数据处理服务。
- 点击「快速启动」卡片中的 HKMU OLE 或 Outlook 链接仅会在新标签页打开对应官网，其数据处理受相应平台隐私政策约束。

### 5. 联系方式
如对本隐私政策有疑问或需要反馈问题，请在项目公开的 GitHub 仓库提交 Issue。
