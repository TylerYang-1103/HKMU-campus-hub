<div align="center">
  <img src="./icons/icon-300.png" alt="Campus Hub Logo" width="88" height="88" />
  <h1>Campus Hub · 校园面板</h1>
  <p><strong>把 HKMU OLE 作业 DDL、课程公告、出勤率与每周课表聚合成一个纯本地 Edge 面板 ✨</strong></p>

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
    <strong>🇨🇳 简体中文</strong> &nbsp;|&nbsp; <a href="./README.zh-HK.md">🇭🇰 繁體中文</a> &nbsp;|&nbsp; <a href="./README.en.md">🇬🇧 English</a>
  </p>

  <p>
    <a href="https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest"><strong>⬇️ 立即下载 v1.1.0（Edge 扩展包）</strong></a>
    &nbsp;·&nbsp;
    <a href="#install">🚀 30 秒安装教程</a>
    &nbsp;·&nbsp;
    <a href="#screenshots">📸 界面预览</a>
    &nbsp;·&nbsp;
    <a href="./PRIVACY.md">🔒 隐私说明</a>
  </p>
</div>

<p align="center">
  <img src="./docs/screenshots/01-dashboard-dark.png" alt="Campus Hub 夜间主题主面板与 DDL 脉冲概览" width="860" />
</p>

---

<a id="install"></a>
## 🚀 快速安装（30 秒上手）

> 💻 **适用环境**：支持 **Windows / macOS 桌面版 Microsoft Edge**（不支持手机浏览器或 Safari）。  
> 🛒 *Microsoft Edge 外接程序商店版本审核筹备中，上架后将支持一键获取与自动更新。*

1. 前往 [**Releases 最新版本**](https://github.com/TylerYang-1103/HKMU-campus-hub/releases/latest)，下载 Assets 中的 **`campus-hub-v1.1.0.zip`（约 256 KB）**。  
   ⚠️ **请勿点击下方的 `Source code (zip)` 或仓库顶部绿色 `Code → Download ZIP`！**
2. 右键下载好的压缩包 → **「全部解压缩」** 到一个**长期保留的文件夹**（后续请勿删除或移动该文件夹）。
3. 打开解压后的文件夹，确认能**直接看到 `manifest.json`**（避免多嵌套一层文件夹导致选错目录）。
4. 在 Microsoft Edge 地址栏输入 **`edge://extensions`** 回车：
   - 开启左侧 **「开发人员模式」**
   - 点击 **「加载解压缩的扩展」**
   - 选中包含 `manifest.json` 的那一层文件夹
5. 点击地址栏右侧拼图图标 🧩，将 **Campus Hub** 设为 **「在工具栏中显示」**，随时一键打开！

> [!IMPORTANT]
> Microsoft Edge **无法直接加载 `.zip` 压缩包**，务必先完整解压再选择文件夹加载。

### 🔄 如何无损更新
手动加载的扩展不会自动更新。后续发布新版本时：
1. 下载新版 `campus-hub-v*.zip`，解压并**覆盖原文件夹**中的文件。
2. 打开 `edge://extensions`，点击 Campus Hub 卡片上的 **「重新加载」** 即可保留全部本地课表、DDL 与设置。

---

<a id="screenshots"></a>
## 📸 界面预览

> 🧪 以下截图均使用模拟课程数据生成，不包含任何真实个人或账号信息。

<details open>
<summary><strong>🖼️ 展开 / 收起更多界面截图（浅色主题 / 课程公告 / 考勤进度 / 每周课表）</strong></summary>

<br />

| ☀️ 浅色磨砂玻璃主题 | 📢 课程公告聚合与考试/调课高亮 |
| :---: | :---: |
| <img src="./docs/screenshots/02-dashboard-light.png" width="420" alt="浅色磨砂玻璃主题" /> | <img src="./docs/screenshots/03-course-news-dark.png" width="420" alt="课程公告聚合与考试/调课高亮" /> |
| **📊 只读考勤进度与目标出勤率规划** | **🗓️ 每周课表网格视图** |
| <img src="./docs/screenshots/04-attendance-progress-dark.png" width="420" alt="只读考勤进度与目标出勤率规划" /> | <img src="./docs/screenshots/05-weekly-timetable-dark.png" width="420" alt="每周课表网格视图" /> |

</details>

---

## ✨ 核心功能

- 📚 **HKMU OLE 作业与 DDL 同步**
  - 复用浏览器已登录的 `iole.hkmu.edu.hk` 会话，在后台静默读取课程列表、作业截止时间、提交状态与提交页链接。
  - 可选开启课程页详情补全，自动获取成绩占比 `%`、题目文档链接与测验条目。
  - 支持手动新增 / 编辑 / 删除自定义 DDL、手动标记完成或隐藏 OLE 作业，以及可选的低频后台定时同步（1–24 小时）。
- 📢 **课程公告（Course News）聚合**
  - 自动汇总各门课程的 OLE 公告，标亮「考试 / Test」与「变动 / 回放」等重要关键词，支持按课程筛选、全文展开与未读状态追踪。
- 📊 **只读考勤进度与出勤目标规划**
  - 纯只读汇总各门课程在 OLE 与 `iattend.hkmu.edu.hk` 的出勤记录，展示当前出勤率与课程明细（绝不修改或提交考勤数据）。
  - 支持自定义各门课程的目标出勤率阈值，结合课表总节次计算剩余可缺席 / 需出席节次。
  - 支持学期课程归档库与文件夹分类管理，方便保留历史出勤快照。
- 🗓️ **每周课表与 MyHKMU 一键导入**
  - 支持 **网格 / 列表** 双视图与「含周末」开关，首页实时计算下一节课倒计时与课程配色。
  - 支持从已打开的 MyHKMU PeopleSoft List View 标签页一键导入课表，或导入本地保存的 HTML 文件。
  - 支持课表 JSON 导出与导入备份。
- 🔔 **DDL 与课前 Windows 系统通知**
  - 默认在 DDL 前 **3 天 / 24 小时 / 3 小时** 及刚逾期（48 小时内）发送桌面通知并自动去重；浏览器启动时立即补发遗漏提醒；点击通知直达对应列表。
  - 支持课前系统通知提醒（提前 1–120 分钟）。
- 🌐 **三语界面与磨砂玻璃主题**
  - 支持 **简体中文 / 繁體中文 / English** 三语切换，并同步本地化扩展清单与系统通知。
  - 顶部支持切换 **夜间 / 浅色 / 跟随系统** 三态纯磨砂玻璃主题，设置抽屉内可一键复制面板地址。

---

## ⚡ 快捷入口（Quick Launch）

面板内置独立「快捷入口」卡片，点击即可在新标签页一键直达常用校园平台：

| Logo | 平台 | 用途说明 | 直达链接 |
| :---: | --- | --- | --- |
| <img src="./docs/assets/readme-logo-ole.png" alt="HKMU OLE" height="28" /> | **HKMU OLE** | 在线学习平台 · 课程、作业与公告 | [打开 HKMU OLE ↗](https://iole.hkmu.edu.hk/ismart/myOLE.nsf/myNavigator?ReadForm) |
| <img src="./docs/assets/readme-logo-ole.png" alt="MyHKMU" height="28" /> | **MyHKMU** | 学生门户 · 课表、选课与校园服务 | [打开 MyHKMU ↗](https://www.hkmu.edu.hk/myhkmu) |
| <img src="./docs/assets/readme-logo-outlook.png" alt="Outlook" height="28" /> | **Outlook 邮箱** | 学校邮件与日程通知 | [打开 Outlook ↗](https://outlook.office.com/mail/) |

---

## 🔐 权限与隐私

无需服务器、无需注册第三方账号、不读取或保存密码，所有数据仅存储在你本机的 `chrome.storage.local` 与 `localStorage` 中。

| 权限 | 用途说明 |
| --- | --- |
| 💾 `storage` | 本地保存课表、作业与公告缓存、只读考勤进度、出勤目标、归档快照、手动 DDL 与偏好设置 |
| ⏰ `alarms` | 后台调度可选的定时同步、DDL 提醒与课前通知 |
| 🔔 `notifications` | 发送 DDL 与课前 Windows 系统弹窗通知 |
| 📄 `scripting` | 仅在你主动点击导入时，读取已打开的 MyHKMU PeopleSoft List View 标签页课表内容 |
| 🌐 `iole.hkmu.edu.hk` | 检测 OLE 登录状态并读取课程作业、公告与考勤进度页面信息 |
| 👀 `iattend.hkmu.edu.hk` | 纯只读获取你的课程出勤记录与考勤进度，绝不提交或修改任何考勤数据 |
| 📅 `vis90prd` / `vip91prd.hkmu.edu.hk` | 仅在你主动触发导入时读取 MyHKMU PeopleSoft 课表 |

👉 查看完整中英文隐私政策：[**PRIVACY.md**](./PRIVACY.md)

---

## 🛠️ 开发、测试与打包

面向希望自行构建、贡献代码或从源码加载的开发者：

```powershell
# 1. 克隆仓库（加载时直接选择仓库根目录即可）
git clone https://github.com/TylerYang-1103/HKMU-campus-hub.git
cd HKMU-campus-hub

# 2. 运行单元测试（28 项测试）
npm test

# 3. 构建仅含纯运行时文件的商店 / Release 上传包（输出到 release/campus-hub-v<version>.zip）
npm run package
```

发现 OLE / MyHKMU 页面改版或 Bug？欢迎通过 [Issues（问题反馈）](https://github.com/TylerYang-1103/HKMU-campus-hub/issues/new/choose) 提交反馈（**请勿上传任何含学号、姓名、密码或 Cookie 的截图**）。

---

## 📂 目录结构

- `manifest.json`：扩展配置与权限声明（Manifest V3）
- `time.js`：时区与日期时间工具
- `schedule.js`：每周课表校验、下一节课计算与课前提醒逻辑
- `ps-schedule.js` / `ps-schedule-reader.js`：MyHKMU PeopleSoft 课表解析与页面读取器
- `assignments.js`：OLE 作业与课程公告解析、合并、手动 DDL 校验、倒计时与通知去重
- `attendance-progress.js`：只读考勤进度解析、记录合并、目标出勤率规划与课程归档工具
- `i18n.js` / `_locales/`：简体中文、繁體中文与英文三语字典及扩展清单本地化
- `background.js`：后台服务、静默会话检测、作业/公告同步、课表读取与系统通知调度
- `theme-init.js` / `dashboard.html` / `dashboard.css` / `dashboard.js`：磨砂玻璃控制面板
- `icons/`：扩展运行时图标与快捷入口图标
- `docs/assets/`：README 暗黑/浅色模式自适应图标（不打入安装包）
- `docs/screenshots/`：简体中文 / 繁體中文 / 英文演示截图（模拟数据，不打入安装包）
- `docs/social-preview.png`：GitHub 分享封面图（`1280×640`，不打入安装包）
- `.github/ISSUE_TEMPLATE/bug_report.yml`：双语隐私提醒 Issue 反馈模板
- `scripts/package.mjs`：生成仅包含纯运行时文件的 `.zip` 安装包
- `PRIVACY.md` / `README.md` / `README.zh-HK.md` / `README.en.md` / `LICENSE`：隐私政策、三语文档与 MIT 协议

## 📄 开源协议

本项目基于 [**MIT License**](./LICENSE) 开源。
