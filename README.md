<div align="center">
  <img src="./icons/icon-300.png" alt="Campus Hub Logo" width="96" height="96" />
  <h1>Campus Hub · 校园面板</h1>
  <p>纯本地运行的 Microsoft Edge Manifest V3 学习控制面板扩展</p>
  <p><strong>简体中文</strong> | <a href="./README.en.md">English</a></p>
</div>

纯本地运行的 Microsoft Edge Manifest V3 学习面板扩展：同步 **HKMU OLE 作业、课程公告（Course News）与只读考勤进度**，一键导入 **MyHKMU（PeopleSoft）每周课表**，并提供出勤目标规划、DDL 与课前 Windows 系统通知及夜间 / 浅色 / 跟随系统磨砂玻璃界面。

无需服务器、无需登录第三方账号、不读取或保存密码。

## 快捷入口（Quick Launch）

面板内置独立「快捷入口」卡片，点击即可在新标签页一键直达常用校园平台：

| Logo | 平台 | 用途说明 | 直达链接 |
| :---: | --- | --- | --- |
| <img src="./icons/logo-ole.png" alt="HKMU OLE" height="28" /> | **HKMU OLE** | 在线学习平台 · 课程、作业与公告 | [打开 HKMU OLE ↗](https://iole.hkmu.edu.hk/ismart/myOLE.nsf/myNavigator?ReadForm) |
| <img src="./icons/logo-ole.png" alt="MyHKMU" height="28" /> | **MyHKMU** | 学生门户 · 课表、选课与校园服务 | [打开 MyHKMU ↗](https://www.hkmu.edu.hk/myhkmu) |
| <img src="./icons/logo-outlook.png" alt="Outlook" height="32" /> | **Outlook 邮箱** | 学校邮件与日程通知 | [打开 Outlook ↗](https://outlook.office.com/mail/) |

## 界面预览

> 以下截图均使用模拟课程数据生成，不包含任何真实个人或账号信息。

### 1. 夜间主题主面板与 DDL 脉冲概览
首页实时展示**下一节课程倒计时**、**OLE 登录会话状态**、**DDL 脉冲统计卡片**（待完成 / 3 天内 / 已逾期 / 已完成）以及最近截止任务，配合顶部三态主题切换与快捷入口卡片。

![夜间主题主面板与 DDL 脉冲概览](./docs/screenshots/01-dashboard-dark.png)

### 2. 浅色磨砂玻璃主题
一键切换浅色 / 夜间 / 跟随系统三态磨砂玻璃外观，所有统计卡片、状态条与快捷入口均保持清晰对比度。

![浅色磨砂玻璃主题](./docs/screenshots/02-dashboard-light.png)

### 3. 课程公告聚合与考试/调课高亮
自动汇总各门课程的 HKMU OLE 公告，标亮「考试 / Test」与「变动 / 回放」等重要标签，支持按课程、类型筛选、全文展开与未读状态追踪。

![课程公告聚合与考试/调课高亮](./docs/screenshots/03-course-news-dark.png)

### 4. 只读考勤进度与目标出勤率规划
只读聚合 OLE 与 `iattend.hkmu.edu.hk` 出勤记录，结合课表进度计算当前出勤率、目标出勤率所需节次与剩余可缺席余量，并支持学期归档库分类管理。

![只读考勤进度与目标出勤率规划](./docs/screenshots/04-attendance-progress-dark.png)

### 5. 每周课表网格视图
支持网格与列表双视图及「含周末」开关，按课程自动分配配色并标注教室、时间段与直达链接，可从 MyHKMU 一键导入或手动维护。

![每周课表网格视图](./docs/screenshots/05-weekly-timetable-dark.png)

## 安装方式

- **方式一：Microsoft Edge 外接程序商店**（上架后直接点击「获取」安装）
- **方式二：从 GitHub Releases 下载安装包（推荐 · 无需克隆仓库）**
  1. 前往 [Releases 最新版本](https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest)，下载 **`campus-hub-v1.0.1.zip`**。
  2. 右键压缩包 →「全部解压缩」，解压到一个**长期保留的文件夹**（后续请勿删除该文件夹）。
  3. 在 Microsoft Edge 打开 `edge://extensions`，开启「开发人员模式」→ 点击「加载解压缩的扩展」，选择刚解压出来的文件夹（内含 `manifest.json`）。
  4. 点击地址栏右侧拼图图标，将「Campus Hub」固定到工具栏即可一键打开。
- **方式三：本地加载源码**
  1. 克隆本仓库并在 Microsoft Edge 打开 `edge://extensions`。
  2. 开启「开发人员模式」→ 点击「加载解压缩的扩展」，选择整个项目文件夹。

## 主要功能

- **HKMU OLE 作业与 DDL 同步**
  - 复用浏览器已登录的 `iole.hkmu.edu.hk` 会话，在后台静默读取课程列表、作业截止时间、提交状态与提交页链接。
  - 可选开启课程页详情补全，自动获取成绩占比 `%`、题目文档链接与测验条目。
  - 支持手动新增/编辑/删除自定义 DDL、手动标记完成或隐藏 OLE 作业，并可开启低频后台定时同步（1–24 小时）。
- **课程公告（Course News）聚合**
  - 自动汇总各门课程的 OLE 公告，高亮考试、时间变动等重要关键词，并追踪未读状态。
- **考勤进度与出勤目标规划（纯只读）**
  - 汇总各门课程在 OLE 与 `iattend.hkmu.edu.hk` 的出勤记录，展示当前出勤率与课程明细。
  - 支持自定义各门课程的目标出勤率阈值，结合课表总节次计算剩余可缺席/需出席节次。
  - 支持学期课程归档与文件夹分类管理，方便保留历史出勤快照。
- **每周课表与 MyHKMU 一键导入**
  - 支持「网格视图」与「列表视图」双模式，首页实时计算下一节课倒计时与课程配色。
  - 支持从已打开的 MyHKMU PeopleSoft List View 标签页一键导入课表，或导入本地保存的 HTML 文件。
  - 支持课表 JSON 导出与导入备份。
- **DDL 与课前系统提醒**
  - 默认在 DDL 前 **3 天 / 24 小时 / 3 小时** 及刚逾期（48 小时内）发送 Windows 系统通知并自动去重；浏览器启动时会立即补发遗漏提醒；点击通知直达对应列表。
  - 支持课前系统通知提醒（提前 1–120 分钟）。
- **快速入口与外观主题**
  - 独立「快速启动」卡片一键直达 **HKMU OLE**、**MyHKMU** 与 **Outlook 邮箱**。
  - 顶部支持切换 **夜间 / 浅色 / 跟随系统** 三态磨砂玻璃主题。
  - 支持 **三语界面切换（简体中文 / 繁體中文 / English）**，并同步本地化扩展清单与系统通知。
  - 设置抽屉内支持一键复制面板地址，方便保存为书签或配合固定工具栏图标使用。

## 权限说明

- `storage`：本地保存课表、作业与公告缓存、手动 DDL 与提醒记录。
- `alarms`：后台调度可选的定时同步、DDL 提醒与课前通知。
- `notifications`：发送 DDL 与课前 Windows 系统弹窗通知。
- `scripting`：仅在你主动点击导入时，读取已打开的 MyHKMU PeopleSoft List View 标签页中的课表内容。
- `host_permissions`：
  - `https://iole.hkmu.edu.hk/*`：仅用于检测 OLE 登录状态与读取课程作业、公告及考勤进度页面信息。
  - `https://iattend.hkmu.edu.hk/*`：仅以只读方式获取你的课程出勤记录与考勤进度，不提交或修改任何考勤数据。
  - `https://vis90prd.hkmu.edu.hk/*`、`https://vip91prd.hkmu.edu.hk/*`：仅用于在你主动触发导入时读取 MyHKMU PeopleSoft 课表。

详见完整隐私政策：[PRIVACY.md](./PRIVACY.md)。

## 开发、测试与打包

```powershell
# 运行单元测试
npm test

# 构建 Microsoft Edge 商店上传包（输出到 release/campus-hub-v<version>.zip）
npm run package
```

## 目录结构

- `manifest.json`：扩展配置与权限声明。
- `time.js`：时区与日期时间工具。
- `schedule.js`：每周课表校验、下一节课计算与课前提醒逻辑。
- `ps-schedule.js` / `ps-schedule-reader.js`：MyHKMU PeopleSoft 课表解析与页面读取器。
- `assignments.js`：OLE 作业与课程公告解析、合并、手动 DDL 校验、倒计时与通知去重。
- `attendance-progress.js`：只读考勤进度解析、记录合并、目标出勤率规划与课程归档工具。
- `i18n.js` / `_locales/`：简体中文、繁體中文与英文三语字典及扩展清单本地化。
- `background.js`：后台服务、静默会话检测、作业/公告同步、课表读取与系统通知调度。
- `theme-init.js` / `dashboard.html` / `dashboard.css` / `dashboard.js`：磨砂玻璃控制面板。
- `icons/`：扩展图标与快速启动图标。
- `docs/screenshots/`：README 展示截图（模拟数据，不打入商店安装包）。
- `scripts/package.mjs`：生成仅包含运行时文件的 Edge 商店 `.zip` 上传包。
- `PRIVACY.md`：中英文隐私政策。
- `README.md` / `README.en.md`：中英文项目说明文档。
- `LICENSE`：MIT 开源协议。

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
