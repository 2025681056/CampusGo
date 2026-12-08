# CampusGo V3.0 Phase 2.1 工具注册表

本阶段交付进程内 Python 接口。既有 Web 路由、MCP 工具和 Trip Plan Engine 沿用原实现。Agent 侧公开名使用 `route_planning` 和 `assess_risk`，分别绑定既有 `RouteService.get_route` 和 `RecommendationService.recommend_outing`。

## 定义与输入 Schema

`ToolDefinition` 声明名称、说明、业务模块、调用方法、Pydantic 参数与结果类、数据来源和可选输出白名单。用 `build_tool_registry()` 装入五项定义。 `get(name)` 查询定义，`is_available(name)` 查询是否可执行，`argument_schema(name)` 生成单个 JSON Schema，`list_tools(available_only=True)` 返回可用于 Function Calling 的 `name / description / parameters` 及状态信息。工具能力随现有 Service 的配置变化，`mock` 不进入默认可执行清单。

| 工具 | 必填 | 可选字段 | Service 与成功数据 |
| --- | --- | --- | --- |
| `search_location` | `keyword: str`（1–100 字符） | `city: str`（默认深圳，1–40 字符） | `LocationService.search_location`。精确与模糊候选、是否需确认。 |
| `get_weather` | `place_ref: str`、`date: "YYYY-MM-DD"`、`start_hour: int`、`end_hour: int` | 无。小时为 0–23 且结束不早于开始。 | `WeatherService.get_weather`。地点、日期、时区、逐小时天气、摘要与完整性。 |
| `search_places` | `center_ref: str`，并提供关键词或分类 | `keyword: str`（最多 100 字符）、`category: dining/park/attraction/mall` 或对应中文、`radius_m: int`（默认 2000，1–5000 米）、`limit: int`（默认 10，1–25） | `NearbyService.search_places`。地点数组，坐标为 GCJ-02，真实距离（米）可空。 |
| `route_planning` | `origin_ref: str`、`destination_ref: str`、`mode: walking/transit/driving` | `city: str`（默认深圳，1–40 字符） | `RouteService.get_route`。当前 `unavailable`。 |
| `assess_risk` | `purpose: str`（1–200 字符），并提供至少一份证据引用 | `weather_evidence_id: str`、`route_evidence_id: str` | `RecommendationService.recommend_outing`。当前 `unavailable`。 |

引用长度为 1–128 字符。参数模型拒绝额外字段、错误类型和格式。缺地点或证据时返回 `REFERENCE_NOT_FOUND`。模型只提交引用，确认坐标和证据通过独立的 `ToolContext` 传入。调用方负责在认证后按当前用户和会话填充有效引用，筛除过期或不匹配证据。工具执行层不读数据库、不接收计划 ID 或用户 ID。当前的 Web `/api/capabilities` 保持原样。

## 调用与结果

由 Orchestrator 创建并复用一个执行器，在进程关闭时调用 `close()`。执行接口是同步的，异步调用方应在工作线程调用。

```python
from web_app.agent.tool_executor import ToolExecutor
from web_app.agent.tool_registry import build_tool_registry
from web_app.agent.tool_schemas import ToolContext

registry = build_tool_registry()
executor = ToolExecutor(registry)

# confirmed_places 由调用方填充为当前会话确认过的 {str: Coordinates}。
context = ToolContext(places=confirmed_places)
result = executor.execute("search_places", {
    "center_ref": "confirmed-campus",
    "keyword": "咖啡店",
    "radius_m": 1000,
}, context=context)
```

返回含 `tool_name / status / data / error / source`。成功来源为 `amap` 或 `open_meteo`。地点或周边的有效空查询仍返回 `success` 和空列表。缺 provider 时返回 `unavailable / PROVIDER_NOT_CONFIGURED`。错误和不可用结果的 `source` 为 `agent_tool_registry`，`data` 为 null。可见错误包含 `UNKNOWN_TOOL`、`INVALID_ARGUMENT`、`REFERENCE_NOT_FOUND`、`RATE_LIMITED`、`UPSTREAM_TIMEOUT` 等。若上游提供有效的等待秒数，保留在 `error.retry_after_seconds`。高德 HTTP 200、业务码 10045 归为限流。

默认最多 4 个并发工作线程，每次等待最多 30 秒，无额外排队。超时后不等待结果，已发出的同步网络请求仍由现有 HTTP 超时收尾，完成前继续占用工作线程槽位。工具输出过滤上游自由字段和原始异常，脱敏高德 Key。进程内工具调用的 urllib3 请求日志若包含 Key 则过滤相应消息。高德 Key 在服务端环境变量 `AMAP_KEY` 中配置。 [高德开放平台「我的应用」](https://console.amap.com/dev/key/app)

后续真实路线或风险 provider 注册到对应 Service 后，已有工具定义按能力自动更新。调试 provider 必须标为 mock，不能出现在实际查询结果。测试通过替换出站 HTTP 验证真实 Service 与 MCP 调用链，未访问高德或 Open-Meteo 生产 API。
