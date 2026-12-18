# AI Hub：企业 Agent 平台与它的 AI Infra 控制面

AI Hub 是一个可以独立部署的企业 Agent 平台：员工在工作台里和 Agent 对话，Agent 在隔离沙箱中调用 Skill 和 MCP 完成任务。
「AI Infra」是平台内置的控制面，回答运维最关心的三个问题：模型调用快不快、稳不稳；出了问题在哪一步；部署本身安不安全。

## 架构

```mermaid
flowchart LR
    U["员工 / 开放接口 / 钉钉"] --> WB["工作台 (Vue 3, :15173)"]
    WB -->|"/api/*  JWT"| API["FastAPI 后端 (:15174)"]
    API --> Q["Agent 调度<br/>执行租约 + 恢复"]
    Q --> SB["Agent 沙箱<br/>容器 / 原生账户隔离"]
    SB -->|"一次性 Run 凭证"| GW["模型网关<br/>/api/model-gateway"]
    GW -->|"暂停 / RPM 限流"| LLM["上游模型<br/>Anthropic / vLLM"]
    GW -->|"延迟 · TTFT · Token · 结果"| TR[("model_gateway_traces")]
    TR --> CP["AI Infra 控制面<br/>/admin/infra"]
    CP -->|"策略"| PO[("infra_model_policies")]
    PO -.->|"5 秒内生效"| GW
```

关键点：沙箱拿不到真实模型 Key，只有一次性的 Run 凭证，所以**每一次模型调用都必须经过网关**。可观测性和流量治理都放在这条必经之路上，不依赖 Agent 自己上报。

## 三分钟演示

准备：`.\start-local.ps1 -SeedInfraTraffic` 启动，并写入 7 天模拟流量（带 `synthetic` 标记）。用 `admin / admin123` 登录。

1. **业务侧（工作台）**：在「技能管理」打开 `order-troubleshoot` 的 `SKILL.md`，在「MCP 管理」打开 `erp-mock-mcp`；在工作台让 Agent 排查一个订单，展示工具调用卡片和写操作前的人工确认。
2. **运行总览**：左侧「AI Infra → 运行总览」。讲 KPI 的定义：成功率不计用户主动取消；解码吞吐 = 输出 token ÷ 首字之后的生成时间，和首字时间分开衡量；延迟区间图上能看到两小时前那段延迟抬升（模拟的上游故障）。
3. **调用追踪**：点「主要错误」里的 `UPSTREAM_TIMEOUT` 跳到失败调用，再点一行，打开这次运行的瀑布图：几次模型调用、每次的首字等待和生成时间、调用之间的工具执行空隙，一眼看出时间花在模型还是工具上。
4. **模型网关**：暂停一个模型，回到工作台发起对话，网关直接返回 `503 MODEL_PAUSED`；把每分钟上限设为 1，连续请求返回 `429 MODEL_RATE_LIMITED`。这一步证明控制面真的在控制数据面。
5. **健康与安全**：组件实时探测（数据库、Redis、网关、沙箱、调度，含租约过期的卡死运行）；安全基线按当前 `.env` 逐项检查，例如默认管理员密码、JWT 默认密钥会被标为高风险。

## 设计取舍（面试可展开）

- **遥测不能影响主链路**：网关请求结束后异步写一行 trace，写失败只记日志；包装原有处理函数，不改动计费逻辑，原有 15 个网关计费测试全部通过。
- **TTFT 取第一个 `content_block_delta`**，不是第一个字节：`message_start` 几乎立即返回，用它会让首字时间失真。
- **限流计数放在 Redis**（按分钟的 `INCR` + `EXPIRE`），多实例共享；Redis 不可用时退回进程内计数，保证不会因限流组件故障而拒绝全部请求。
- **策略缓存 5 秒**：避免每个请求查库，同时让运维改动足够快生效。
- **百分位在应用层计算**：当前规模下扫描窗口内的行最简单可靠；量再大时的演进路线是按分钟预聚合或导出到 Prometheus / ClickHouse。
- **演示数据诚实可辨**：模拟流量单独标记 `origin=synthetic`，页面显示「含模拟流量」并可一键关闭，不与计费和真实运行混在一起。

## 代码入口

| 位置 | 内容 |
| :--- | :--- |
| `backend/gateway_telemetry.py` | 网关探针、策略执行、Redis 限流 |
| `backend/model_gateway.py` | 网关；`anthropic_messages` 外层包装记录遥测 |
| `backend/infra_routes.py` | `/api/infra/*`：总览、模型与策略、调用追踪、运行瀑布、健康、安全基线 |
| `backend/seed_infra_traffic.py` | 模拟流量生成与清除 |
| `backend/test_infra_routes.py` | 鉴权、指标计算、策略执行、网关流式遥测的测试 |
| `frontend/src/views/admin/infra/` | 控制面页面；`components/LatencyChart.vue` 延迟区间图，`RunWaterfall.vue` 运行瀑布图 |
