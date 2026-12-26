<div align="center">

# AI Hub Core

**独立轻量 · 开箱即用的企业级 AI 智能体、技能（Skill）与 MCP 管理平台**

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Vue 3](https://img.shields.io/badge/Vue-3.x-4FC08D?style=flat-square&logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Element Plus](https://img.shields.io/badge/Element%20Plus-UI-409EFF?style=flat-square&logo=element&logoColor=white)](https://element-plus.org/)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](#)

</div>

---

## 项目简介

**AI Hub Core** 是一个独立部署的 AI 能力中枢与智能体工作台，集成了 **Agent 对话与隔离运行时**、**Skill 技能全生命周期管理**、**MCP 服务接入与调试**、**提示词模板库**、**模型网关与多模型路由**、**AI Infra 控制面**、**知识库控制台**、**积分计费与用量看板** 等核心模块。

系统采用 **前后端分离架构 + 本地 JWT 账号体系**，无需依赖外部网关或统一身份认证服务，仅需启动后端（FastAPI）与前端（Vite + Vue 3）即可完整运行。

---

## 核心特性

| 模块 | 功能说明 |
| :--- | :--- |
| **Agent 工作台** | 支持默认助手与自定义专家 Agent，提供 SSE 流式对话、工具调用追踪、权限确认、工作区文件树、HTML/Markdown 实时预览与会话分享 |
| **Skill 技能中心** | 支持 `SKILL.md` / ZIP 导入、在线树形编辑、Git 同步（GitHub / GitLab）、版本发布（Release）、公开分享与安全审计 |
| **MCP 服务管理** | 支持 HTTP / SSE / Stdio 类型 MCP 服务注册、请求头加密存储、在线工具/资源探测与权限隔离 |
| **提示词与资产** | 支持系统提示词模板管理、自定义模型配置、模型网关（Model Gateway）凭证签发与兼容性校验 |
| **知识库控制台** | 支持对接阿里云百炼知识库，提供文件上传解析、检索测试与调用用量统计 |
| **积分计费与看板** | 内置个人/全局积分账户、每日额度领取、运行消耗实时结算、异常任务恢复及 Token/积分用量统计 |
| **AI Infra 控制面** | 模型网关逐次记录延迟、首字时间（TTFT）、Token 与结果；提供运行总览、按模型的流量策略（暂停 / 每分钟限流，网关实时生效）、调用追踪与单次运行瀑布图、组件健康与安全基线检查 |
| **独立本地鉴权** | 内置 `users` 用户表与 PBKDF2-SHA256 + HS256 JWT 认证，首次启动自动初始化管理员，提供后台用户管理界面 |

---

## 系统架构

```mermaid
flowchart LR
    Browser["Vue 3 前端工作台 (:15173)"] -->|"/api/* & /uploads/*"| Backend["FastAPI 后端服务 (:15174)"]
    Backend --> MySQL[("MySQL 业务库")]
    Backend --> Redis[("Redis 对话流缓存")]
    Backend --> Runtime["Agent Runtime Cell (Container / Native)"]
    Runtime -->|"一次性 Run 凭证"| Gateway["Model Gateway (/api/model-gateway)"]
    Gateway -->|"策略检查：暂停 / RPM 限流"| Upstream["上游大模型 API"]
    Gateway -->|"逐次记录延迟 / TTFT / Token"| Traces[("model_gateway_traces")]
    Traces --> Infra["AI Infra 控制面 (/admin/infra, /api/infra/*)"]
    Infra -->|"写入策略"| Policy[("infra_model_policies")]
    Policy -.->|"5 秒内生效"| Gateway
```

---

## 目录结构

```text
aihub-core/
├── backend/                  # FastAPI 后端
│   ├── main.py               # 应用入口与路由注册
│   ├── auth.py               # 本地 JWT 认证与默认管理员初始化
│   ├── models.py             # SQLAlchemy 数据模型（含 User / Skill / Mcp / Agent / Credit 等）
│   ├── database.py           # 环境配置与数据库连接
│   ├── agent_routes.py       # Agent 管理与对话接口
│   ├── agent_service.py      # Agent 运行编排与流式事件处理
│   ├── model_gateway.py      # 模型网关与用量采集
│   ├── gateway_telemetry.py  # 网关遥测（延迟 / TTFT / Token）与流量策略执行
│   ├── infra_routes.py       # AI Infra 控制面接口 /api/infra/*
│   ├── seed_infra_traffic.py # 生成带 synthetic 标记的演示流量
│   ├── enterprise_routes.py  # 工作台引导、全局设置与积分接口
│   ├── credit_billing.py     # 积分计费与对账逻辑
│   ├── knowledge_routes.py   # 知识库管理与检索代理
│   ├── git_routes.py         # Skill Git 同步接口
│   └── user_management_routes.py # 本地用户管理接口
├── frontend/                 # Vue 3 + Vite + Element Plus 前端
│   ├── vite.config.js        # 本地开发代理配置（/api -> :15174）
│   └── src/
│       ├── api/              # Axios 实例与业务 API 封装
│       ├── stores/           # Pinia 状态管理（auth / app）
│       ├── router/           # 路由与鉴权守卫
│       ├── components/       # 公共布局与导航组件
│       └── views/            # 登录页、公开广场、工作台与管理后台（admin/infra/ 为 AI Infra 控制面）
├── .env.example              # 环境变量模板
└── start-local.ps1           # Windows 一键本地启动脚本
```

---

## 快速开始

### 方式零：Docker Compose 一键部署（推荐 · 10 分钟跑通第一条对话）

适用于 Windows（Docker Desktop）、macOS、Linux 同一套命令，自动拉起后端、前端构建产物、Redis 与智能体运行时镜像：

```bash
# 1. 构建智能体容器运行时镜像（仅首次或镜像更新时需要）
docker compose --profile runtime build claude-runtime

# 2. 启动全套服务（Redis + FastAPI 后端 + Nginx 前端）
docker compose up -d --build
```

启动完成后打开浏览器访问 [http://localhost:15173](http://localhost:15173)，使用本机初始管理员登录后系统会引导修改密码并自动打开「开始使用清单」完成模型连接测试与默认助手发布。

---

### 1. 本地开发模式环境准备

- **Python** 3.11+
- **Node.js** 20+
- **MySQL** 8.0+（或本地 SQLite）
- **Redis** 5.0+（用于 Web 对话流式输出）

### 2. 配置环境变量

复制环境变量模板并填写数据库连接、Redis 及加密密钥：

```bash
cp .env.example .env
```

重点配置项说明：
- `DATABASE_URL`：数据库连接串（支持 MySQL 或 `sqlite:///./aihub.db`）
- `REDIS_HOST` / `REDIS_PORT`：Redis 服务地址
- `JWT_SECRET_KEY`：本地 JWT 签名密钥（生产环境请务必修改为强随机串）
- `AGENT_CREDENTIAL_ENCRYPTION_KEY`：32 字节密钥，用于加密存储模型与连接器凭证

### 3. 启动后端与前端（本地开发模式）

**方式一：Windows 一键启动（含热重载守护进程）**

```powershell
.\restart-aihub.bat
# 或
.\start-local.ps1
```

**方式二：分别手动启动**

```bash
# 1. 启动后端（默认监听 15174）
cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 15174

# 2. 启动前端（默认监听 15173）
cd frontend
npm install
npm run dev
```

### 4. 访问系统

打开浏览器访问：[http://localhost:15173](http://localhost:15173)

- **默认管理员账号**：`admin`
- **默认管理员密码**：`admin123`（可通过 `.env` 中的 `DEFAULT_ADMIN_USERNAME` / `DEFAULT_ADMIN_PASSWORD` 自定义，仅在 `users` 表为空时自动初始化）

### 5. 查看 AI Infra 控制面

登录后切到「管理后台」，从左侧菜单「AI Infra」进入，或直接打开 <http://localhost:15173/admin/infra/overview>。普通用户是只读视图，管理员可以改策略并看到全部明细。

图表数据来自经过模型网关的真实调用。还没有流量时，可以先生成一份演示流量（写入的行带 `origin=synthetic` 标记，页面上可一键隐藏，也可随时清除）：

```bash
cd backend
python seed_infra_traffic.py            # 生成最近 7 天的模拟调用
python seed_infra_traffic.py --clear    # 清除全部模拟数据
```

---

## AI Infra 控制面

AI Hub 的 Agent 在沙箱里运行，沙箱只拿到一次性的 Run 凭证，所有平台模型请求都经过后端的模型网关。控制面就建立在这条必经之路上：

| 页面 | 内容 | 数据来源 |
| :--- | :--- | :--- |
| **运行总览** | 请求量、成功率、P50/P95/P99 延迟、首字时间、解码吞吐（输出 token ÷ 首字后的生成时间）、Token 用量，与上一周期对比；延迟区间图；模型流量分布；主要错误；Agent 运行状态 | `model_gateway_traces`、`agent_runs` |
| **模型网关** | 每个模型的走势与指标；暂停流量（返回 `503 MODEL_PAUSED`）和每分钟请求上限（返回 `429 MODEL_RATE_LIMITED`，计数放在 Redis，多实例共享） | `infra_model_policies`，网关 5 秒内生效 |
| **调用追踪** | 按状态 / 模型 / 来源 / 运行 ID / 慢调用筛选；点开任一调用看整个运行的调用瀑布图（等待首字、生成输出、工具执行空隙） | `model_gateway_traces` |
| **健康与安全** | 数据库、Redis、模型网关、沙箱、调度的实时探测与告警（含租约过期的卡死运行）；按当前部署配置逐项检查的安全基线 | 实时探测 + `Settings` |

- 登录用户可以只读访问总览、模型网关、调用追踪和健康与安全。范围由后端裁剪：普通用户只能看到自己的调用和模拟流量，看不到别人的私有模型、上游地址、部署细节和安全检查结果。
- 修改网关策略、启动自检、初始化清单、体验指标和演示数据接口只对超级管理员开放。
- 遥测写入是尽力而为的：写失败只记日志，不影响模型调用和计费。
- 新增表 `model_gateway_traces`、`infra_model_policies` 在后端启动时自动创建；需要提前建表的部署执行 `backend/migrations/064_ai_infra_observability.sql`。
- 测试：`cd backend && pytest test_infra_routes.py`（使用内存 SQLite，不会连接配置的 MySQL）。

---

## 技术栈

- **后端**：FastAPI · SQLAlchemy · PyMySQL · Pydantic v2 · Redis · Claude Agent SDK · MCP
- **前端**：Vue 3 · Vite · Element Plus · Pinia · Vue Router · Axios · CodeMirror（图表为手写 SVG，无额外图表依赖）
