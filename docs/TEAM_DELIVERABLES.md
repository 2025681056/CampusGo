# CampusGo 六人交付清单

| 成员 | 负责范围 | 代码放哪里 | 交付与验收 |
| --- | --- | --- | --- |
| 1 | 地点搜索与天气查询 | 已有 `weather_mcp.py`，适配器为 `web_app/services/location.py` 和 `weather.py` | 交付原工具、配置说明和成功与错误测试。验证地点确认、双坐标系、真实天气以及高德额度、天气限流分支。 |
| 2 | 路线规划 | `web_app/services/route_provider.py` | 交付 `get_route(query)`、步行/公交/驾车样例、距离（米）、耗时（秒）、步骤和同一坐标系的轨迹。覆盖无路线、错误坐标、超时。 |
| 3 | 周边地点搜索 | `web_app/services/nearby_provider.py` | 交付 `search_places(query)`、六类 POI 映射、地点名称、地址、坐标、类别和距离（米）。覆盖空结果、半径、额度及类别校验。 |
| 4 | 出行建议与决策 | `web_app/services/recommendation_provider.py` | 交付 `recommend_outing(query)`、风险与推荐规则、边界样例。使用入口已有天气和路线数据，覆盖缺证据、降雨以及不同活动场景。 |
| 5 | WorkBuddy Agent 与工具集成 | `web_app/services/agent_provider.py` 和自己的 WorkBuddy 入口或配置说明 | 交付 `process_user_request(query)`、工具调度顺序、会话状态设计与 WorkBuddy 能力实测结果。覆盖缺参数、地点候选确认、工具失败和多轮流程。 |
| 6 | 系统测试、文档与 Demo | `tests/`、`docs/`、根目录 README | 交付接口与异常回归、集成与端到端测试、演示步骤和实测记录。说明哪些用真实数据、哪些是演示数据。无需新增业务接口。 |

每人提交自己的实现文件、可运行测试、最小调用样例与所需环境变量名。真实 Key 存在各自环境中。先用 [接口契约](API_CONTRACTS.md) 对齐，再按 [接入流程](MODULE_INTEGRATION.md) 修改 `services/registry.py`。提交中注明新增或变更的 Schema、测试命令及执行结果。集成验收后再调整前端入口或接入 WorkBuddy。

给 AI 编程助手的任务说明可直接用这段：读取本表中我的分工、接口契约和集成指南，实现我负责的 provider 与测试。保持现有网页登录、计划和 MCP 工具兼容。输出改动文件、如何运行测试、仍待确认的服务权限及数据。
