<div align="center">

# 🖥️ 企业AI知识库助手 · 管理后台

**infra-ui** —— 钉钉 AI 知识库机器人的管理后台前端

配置机器人、管理知识库、看懂员工怎么用、量化回答质量，都在这一个后台里完成。

![Vue](https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Ant Design Vue](https://img.shields.io/badge/Ant%20Design%20Vue-4-1677FF?logo=antdesign&logoColor=white)
![Pinia](https://img.shields.io/badge/Pinia-2-FFD859)
![ECharts](https://img.shields.io/badge/ECharts-5-AA344D?logo=apacheecharts&logoColor=white)
![Playwright](https://img.shields.io/badge/E2E-Playwright-2EAD33?logo=playwright&logoColor=white)

[功能地图](#-功能地图) · [数据模式](#-演示--混合--真实三种数据模式) · [快速开始](#-快速开始) · [常用命令](#-常用命令) ·
[联调](#-与后端联调) · [接口约定](#-接口约定) · [部署](#-部署) · [目录](#-目录结构)

</div>

---

## 🗺️ 功能地图

左侧菜单只在一个地方定义：`src/router/routes.ts` 的 `MENU`，下表按菜单顺序排列。新旧地址对照见后端 `docs/12-菜单重构改动说明.md`。

| 菜单 | 页面 | 能做什么 |
|---|---|---|
| 🤖 **Agent 管理** | 卡片墙 → 模型配置 · Token 管理 · 在线调试 | 切换主 / 备模型、调参数、设额度与告警；调试抽屉可以逐节点看 Agentic 执行轨迹 |
| 📈 **领导驾驶舱** | 总览 · 知识流通 · 知识库健康 · 员工投入度 · 部门对比 | 有效解决率、跨部门知识调用、知识缺口、需要关注的信号（只用汇总数据） |
| 💬 **部门/员工聊天分析** | 聊天记录 · 部门分析 · 员工总体 · 员工详细 · 员工画像 | 使用量趋势、话题热力图、未命中问题、满意度（👍/👎 与连续对话评分）、画像雷达图 |
| 👥 **组织与员工** | 员工 · 岗位族 | 员工档案（来自钉钉通讯录）、岗位族归并、分析豁免名单 |
| ⚙️ **聊天设置** | 聊天属性 · 言语偏好 · 安全过滤 · **Agentic 策略** | 人设、语气、欢迎语、引用格式预览、敏感信息规则；检索轮数、重排、核对强度、同义词 |
| 🧠 **记忆系统管理** | 性能分析 · 记忆设置 · 长期记忆 · 待审核 · 降流与偏好 | 三层存储拓扑、按员工管理记忆、质量与性能 |
| 📚 **知识库管理** | 知识库 · 同步任务 · 投稿审核 · **检索质量** · 快捷操作 · FAQ 直答 · 向量库 | 钉盘目录树、版本与切块查看、同步进度与体检、质量门报告（含线上 👍/👎 和满意度）、答案后按钮、标准问答 |
| 🧰 **Harness 管理** | 能力 | Agent 可调用的工具：开关与参数 |
| 🚨 **告警性能管理** | 系统实时告警 · 系统性能 | 组件健康、告警、性能趋势 |
| 🛣️ **路由管理** | 流量大屏 · 本地模型 · 云模型 · 流量追踪 | 模型流量走本地 GPU 还是云模型（本期为演示数据） |
| 🔐 **系统管理** | 系统设置 · 权限管理 | 数据模式切换、按人 / 角色组授权、操作日志 |

<details>
<summary><b>📊 聊天分析页细节（点开）</b></summary>

- **部门分析**：部门使用量、趋势、部门 × 话题热力图、高频 / 未命中问题。点「查看员工」可以下钻到员工详细分析。
- **员工总体分析**（`/analysis/user`）：活跃员工、提问数、人均提问、知识库提问占比、满意度等 8 项指标，都带环比；另有趋势图、话题分布（7 类）、提问最多的员工、使用时段和提问次数分布。
- **员工详细分析**（`/analysis/user-detail`）：可按姓名 / 工号 / 部门、职位、使用状态筛选。列表显示部门完整路径、命中率、满意度、Token、首次与最近使用时间，支持导出 CSV。
- **员工画像**（`/analysis/profile/:userId`）：
  - 两张雷达图：话题偏好（与同部门同事对比）、使用习惯（全员百分位，提问少于 5 条时不显示）。
  - 24 小时提问分布、模型生成的画像总结、常问问题与最近会话。

</details>

---

## 🎭 演示 / 混合 / 真实：三种数据模式

同一个生产包，数据来源在**运行时**决定（`src/utils/runtime.ts`），切换不需要重新打包。

```mermaid
flowchart LR
    S[启动] --> C{GET /api/app/config}
    C -- 连不上后端 --> D[演示 demo<br/>全部用浏览器内演示数据]
    C -- dataMode=hybrid --> H[混合 hybrid<br/>勾选的模块用演示数据]
    C -- dataMode=live --> L[真实 live<br/>全部走后端]
```

| 模式 | 数据来源 | 登录方式 | 用途 |
| --- | --- | --- | --- |
| 演示 demo | 全部来自 `src/mock` | 演示账号 | 给领导展示、培训；**后端连不上时自动进入** |
| 混合 hybrid | 勾选的模块走演示数据，其余走后端 | 钉钉扫码 / 应急账号 | 过渡期 |
| 真实 live | 全部走后端 | 钉钉扫码 / 应急账号 | 正式使用 |

- 超级管理员在「系统管理 → 系统设置」切换模式，需要二次确认。只要页面用到了演示数据，顶栏就会显示「演示数据」标签。
- 开发时可以用 `VITE_DATA_MODE=demo|hybrid|live` 强制指定模式。
- **演示数据就是接口契约**：运行 `npx tsx scripts/contract.ts --base http://127.0.0.1:8000`，同一组请求会分别发给演示数据和真实后端，逐字段比对结构。

<details>
<summary><b>🔑 演示账号（仅演示模式）</b></summary>

| 账号 | 密码 | 角色 | 可见模块 |
| --- | --- | --- | --- |
| admin | Admin@123 | 超级管理员 | 全部（读写） |
| kb | Kb@123 | 知识库管理员 | 聊天分析（读）、知识库与向量库（读写） |
| audit | Audit@123 | 审计员 | 全部（只读） |

也可以在登录页选「钉钉扫码」，再点「模拟手机扫码」直接登录。

</details>

---

## 🚀 快速开始

```bash
# 需要 Node.js 18.18+（推荐 20 / 22）
npm install            # 国内网络可加 --registry=https://registry.npmmirror.com
npm run dev            # http://localhost:5173 ；/api 转发到本机后端，后端没开时进入演示模式
```

Windows 双击脚本（`scripts\`，输出写入 `logs\`）：

| 脚本 | 作用 |
| --- | --- |
| `start-dev.cmd` | 启动开发服务器，连接本机后端 `127.0.0.1:8000` |
| `check.cmd` | 一键自检：缺依赖时自动安装，然后依次做类型检查、单元测试、构建、端到端测试；`check.cmd perf` 会另跑性能验证 |

---

## 🧪 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发服务器（连不上后端时用演示数据） |
| `npm run build` | 类型检查 + 生产构建（关闭 Mock），产物在 `dist/` |
| `npm run build:preview` | 演示包：生产级构建 + Mock + hash 路由，产物在 `dist-preview/` |
| `npm run serve:demo` | 本地托管演示包 <http://localhost:4173> |
| `npm run type-check` | vue-tsc 类型检查 |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run test:unit` | Vitest 单元测试（`tests/unit/`） |
| `npm run test:e2e` | Playwright 端到端测试（`tests/e2e/`，首次需 `npx playwright install chromium`） |
| `npm run test:e2e:local` | 连接本机真实后端的端到端测试（`tests/e2e-local/`） |
| `npm run perf` | 性能验证（需先 `build:preview`），报告写入 `perf-report.json` |
| `npm run analyze` | 包体积分析 `dist/stats.html` |

端到端测试覆盖登录、Agent / Agentic 策略、聊天、分析、驾驶舱、知识库与同步、检索质量、告警路由、系统设置、布局。

---

## ⚙️ 环境变量

在项目根目录新建 `.env.local`（不会提交到仓库）覆盖默认值：

```ini
# 强制数据模式（不设时由后端「系统设置」决定；后端连不上时为 demo）
# VITE_DATA_MODE=demo
# 接口前缀，默认 /api
VITE_API_BASE=/api
# 开发时 /api 转发到哪个后端（默认 http://127.0.0.1:8000；填 off 表示不转发，纯演示）
# VITE_API_PROXY=http://127.0.0.1:8000
# 路由模式：history（默认，需要服务端回退到 index.html）或 hash
VITE_ROUTER_HISTORY=history
# 钉钉扫码登录的回调地址（默认当前页面；AppKey 由后端 /api/app/config 下发）
# VITE_DD_REDIRECT_URI=https://admin.example.com/login
```

---

## 🔗 与后端联调

```mermaid
sequenceDiagram
    participant B as 浏览器 :5173
    participant V as Vite 开发服务器
    participant S as 后端 :8000
    B->>V: /api/...
    V->>S: 转发（VITE_API_PROXY）
    S-->>V: { code, message, data }
    V-->>B: 响应
    Note over B,S: 连不上后端时自动进入演示模式，顶栏出现红色提示
```

1. 先启动后端（见后端 README，`DATABASE_URL` 必填）。
2. 运行 `scripts\start-dev.cmd`，打开 <http://localhost:5173>。如果顶栏出现红色的「演示数据 · 未连接后端」，说明后端没连上，此时做的修改**不会保存**。
3. 登录：
   - 钉钉扫码：需要后台权限，钉钉管理员自动是超级管理员。
   - 应急账号：后端 `.env` 里的 `ADMIN_INITIAL_*`。
   - 用局域网 IP 访问时，这个地址的 `/login` 要先在钉钉开发者后台登记为回调地址。

---

## 📐 接口约定

| 约定 | 说明 |
|---|---|
| 统一响应 | `{ code: number, message: string, data: T }`，`code === 0` 表示成功 |
| 分页 | `data = { list, total, page, pageSize }` |
| 鉴权 | `Authorization: Bearer <accessToken>`。收到 401 时先调用 `POST /auth/refresh`，用 HttpOnly Cookie 里的 Refresh Token 静默刷新一次；仍失败就回到登录页 |
| 错误码 | 文案映射见 `src/locales/*/common.ts` 的 `errors` |
| 定义位置 | 接口在 `src/api/*.ts`，类型在 `src/types/*.ts`，Mock 实现在 `src/mock/handlers/*.ts`（可以直接当接口文档看） |

---

## 📦 部署

生产环境由后端项目的 `scripts\win\package.cmd` 统一打包（会调用本项目的 `npm run build`），在 Linux 上用 `install.sh` 一键部署：Nginx 容器托管 `dist/`，并反向代理 `/api`（逐字输出时关闭缓冲）。

<details>
<summary><b>手工部署的 Nginx 示例</b></summary>

```nginx
server {
  listen 80;
  root /usr/share/nginx/html;          # dist 目录
  gzip_static on;                      # 构建时已生成 .gz / .br
  location /api/ { proxy_pass http://backend:8000; proxy_buffering off; }
  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
  location / { try_files $uri $uri/ /index.html; add_header Cache-Control "no-cache"; }
}
```

</details>

---

## 📁 目录结构

```text
src/
├─ api/          接口：auth / agents / robot / chat / analysis / insight / knowledge / org / system / ops / routing …
├─ components/   通用组件：PageContainer · SearchForm · StatCard · BaseChart · ChatBubble · VirtualList · OnlineQualityCard …
├─ composables/  useTable · useRequest · usePolling · useTheme · useLocale · useDirtyGuard …
├─ directives/   v-permission · v-debounce
├─ layouts/      BasicLayout · SideBar · HeaderBar · TabsBar
├─ locales/      zh-CN / en-US（按模块拆分，英文包懒加载）
├─ mock/         演示数据（按需懒加载，真实模式下不下载）
├─ router/       路由表（MENU 唯一定义）与守卫
├─ stores/       user · app · org（Pinia，部分持久化）
├─ styles/       设计 Token（亮 / 暗）、动画
├─ types/        接口数据结构
├─ utils/        request · runtime（数据模式）· dingtalk（扫码）· format · markdown · upload · storage
└─ views/        login · agents · insight · analysis · org · dialog · memory · knowledge · harness · ops · routing · system · error
tests/
├─ unit/         Vitest：菜单、数据模式、格式化、Agentic 字段、知识库同步、驾驶舱、Mock 契约 …
├─ e2e/          Playwright：演示数据下的全流程
└─ e2e-local/    Playwright：连接本机真实后端
```

---

## 🎨 体验细节

- 🌗 亮 / 暗主题，设计 Token 统一管理
- 🌐 中英文切换（英文包懒加载）
- 🗂️ 多标签页（刷新 / 关闭其他 / 关闭左右）
- 🛡️ 表单有未保存修改时离开会提醒（`useDirtyGuard`）
- 🔒 按钮级权限（`v-permission`）：部门负责人只能看本部门
- ⚡ 演示数据和英文包按需加载，构建时预压缩 gzip / brotli

<div align="center">

**企业内部项目 · 未经许可请勿外传**

后端见 [`InfraAIRobot`](../HQDingTalkrobot)

</div>
