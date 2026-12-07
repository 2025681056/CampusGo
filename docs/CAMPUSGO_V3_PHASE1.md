# CampusGo V3.0 Phase 1 行程引擎

Phase 1 的多地点计划使用 `/api/v3/trips`。现有单地点计划继续通过 `/api/plans` 保存、查询和删除。两套记录独立，没有批量回填或双写。地点、天气、周边、认证及现有页面继续使用 V2.4 接口。

## SQLite 迁移

FastAPI 启动时先运行既有初始化，再运行 `init_trip_storage()`。V3 编号迁移 1 只新增 `trip_schema_migrations`、`trip_plans`、`trip_plan_revisions`、`trip_stops`、`trip_legs`、`trip_alerts`、`trip_plan_proposals`、`trip_proposal_requests` 和 `trip_signing_key`。它使用独立事务、启用外键并记迁移版本；重复启动不改签名密钥或已有记录。

计划所有权和当前版本放在计划根表。版本主字段、偏好和停靠/路段/提醒在同一事务保存，子项各自引用同一计划的同一版本。读取历史时按稳定站点 ID 和行程序号重组完整快照。版本、站点和路段都保留历史记录。V3 删除由所有者执行软删除，详情、历史及关联方案随即在 API 中不可见。V2 删除仍使用原逻辑。

真实环境上线前备份 `DATABASE_PATH` 对应 SQLite 库。备份及还原应涵盖 V3 数据与数据库内的预览签名密钥。此前的 V2 程序仍可读取原有表。测试使用临时数据库。在需要单独测试启动时，可把 `DATABASE_PATH` 设到新路径再启动应用。

## 接口与示例

下列路径均相对 `/api/v3`。先通过旧 `POST /api/auth/login` 登录。脚本可复用登录响应的 Bearer token。浏览器沿用会话 Cookie，并为写请求使用同源 Origin。每个 POST 需带 `Idempotency-Key`。创建、局部修改和恢复的操作键用于返回同一草案。同一作用域下用同键提交不同内容返回 409。重复确认返回 `409 PROPOSAL_ALREADY_APPLIED` 及原计划 ID、版本号，不会再次写入。放弃可安全重试。

成功结构如下，后续表格中的输出均为 `data` 的节选：

```json
{"success":true,"data":{"trip_id":"<trip-id>","revision_no":1,"proposal_id":"<proposal-id>"},"error":null,"meta":{"api_version":"3","request_id":"<request-id>"}}
```

`POST /trips` 创建草案的请求：

```json
{
  "title": "深圳周末出行",
  "travel_date": "2027-01-02",
  "budget": "120.00",
  "preferences": {"party_size": 2},
  "stops": [{"name": "深圳大学粤海校区"}, {"name": "梧桐山"}]
}
```

请求可以附上带 `coordinate_system` 的坐标、带时区偏移的到达与离开时间及 `stay_duration_s`。预算为可空的人民币金额，响应以十进制字符串保留金额精度。存储和 API 采用秒及米。路段缺失时，`route_status` 为 `pending`，`transport_mode`、`distance_m`、`duration_s` 和 `route` 均为空。已调用 provider 但无可用结果时标为 `unavailable`。只有 provider 返回匹配请求的路线时才标为 `available`。

| 请求 | 示例请求参数 | 成功返回节选 |
| --- | --- | --- |
| `POST /trips` | 上述两地点 JSON | 201 `{id:"<proposal-id>",trip_id:null,kind:"create",status:"pending",base_revision_no:null,preview_token:"<token>",candidate:{stops:[...],legs:[...],alerts:[...]},diff:[...],review:{...}}`。`Location` 指向预览。 |
| `GET /plan-proposals` | `?status=pending&limit=20`，可加 `trip_id` 或 `cursor` | 200 `{items:[{id:"<proposal-id>",status:"pending"}],next_cursor:null}`。 |
| `GET /plan-proposals/{proposal_id}` | 路径写入草案 ID | 200 `ProposalView`，同创建返回。仅待确认且未过期时带预览令牌。 |
| `POST /plan-proposals/{proposal_id}/confirm` | `{"expected_base_revision_no":null,"preview_token":"<token>"}`。首次保存基线为 null，修改或恢复用草案的版本号。 | 200 `{trip_id:"<trip-id>",revision_no:1,proposal_id:"<proposal-id>"}`。 |
| `GET /trips` | `?limit=20`，下一页传 `cursor` | 200 `{items:[{id:"<trip-id>",title:"深圳周末出行",travel_date:"2027-01-02",current_revision:1,stop_count:2}],next_cursor:null}`。 |
| `GET /trips/{trip_id}` | 路径写入已确认计划 ID | 200 `{id:"<trip-id>",status:"active",current_revision:1,title:"深圳周末出行",stops:[...],legs:[...],alerts:[...],revision:{revision_number:1,reason:"create"}}`。从返回的地点读取稳定站点 ID。 |
| `POST /trips/{trip_id}/proposals` | `{"base_revision_no":1,"operations":[{"op":"replace_stop","stop_id":"<第二站 ID>","stop":{"name":"莲花山公园"}}]}` | 201 `{kind:"edit",base_revision_no:1,candidate:{...},diff:[{operation:"update",entity:"stop",field:"name",before:"梧桐山",after:"莲花山公园"}],preview_token:"<token>"}`。确认后写第 2 版。 |
| `POST /plan-proposals/{proposal_id}/discard` | `{}` | 200 `{id:"<proposal-id>",status:"discarded"}`。 |
| `GET /trips/{trip_id}/revisions` | `?limit=20`，下一页传 `cursor` | 200 `{items:[{revision_number:2,parent_revision_no:1,reason:"edit"},{revision_number:1,parent_revision_no:null,reason:"create"}],next_cursor:null}`。 |
| `GET /trips/{trip_id}/revisions/1` | 路径写入历史版本号 | 200 `{current_revision:2,revision:{revision_number:1},stops:[...],legs:[...]}`，内容为指定快照。 |
| `POST /trips/{trip_id}/revisions/1/restore-proposals` | `{"base_revision_no":2}` | 201 `{kind:"restore",base_revision_no:2,restored_from_revision_no:1,preview_token:"<token>",candidate:{...},diff:[...]}`。确认后写第 3 版，第 1、2 版不变。 |
| `DELETE /trips/{trip_id}` | 无请求体 | 200 `{id:"<trip-id>",status:"deleted"}`。 |

编辑可按顺序组合 `add_stop`、`remove_stop`、`replace_stop`、`move_stop`、`rename`、`set_preferences`、`update_time_window`。草案默认 24 小时有效。错误返回 `success:false`、`data:null` 和 `error:{code,message,details}`。常见状态为 401 未登录、403 Cookie 写请求来源错误、404 资源不存在或不归本人、409 方案已提交或基线过期、410 草案过期、422 验证失败。响应中的令牌绑定用户、草案内容、基线与有效期，确认请求不接受替换后的行程数据。

## 后续接入点

- Agent 经已授权的后端入口调用 `TripPlanEngine.create_proposal`、`edit_proposal` 或 `restore_proposal`，读取 `proposal` 的快照和差异交给页面。正式版本由用户触发独立确认接口。向 Agent 暴露的白名单只包含读取和生成草案。
- 成员 2 可在现有 `registry.route` 注册真实 provider。引擎也接受 `RouteProvider(RouteQuery) -> RouteResult` 直接注入。已确认坐标且明确指定一种允许的交通方式时，预览阶段才查询。未注册路线服务、缺坐标或未确定方式时仍然能保存。Mock provider 不会因注册为演示能力而被 Web 引擎用于正式草案。
- 此阶段不包含 Agent 会话、真实路线 provider、风险和天气自动调整、旧计划主动导入或 V3 页面。测试中的路线只是注入的结构验证数据。

## 验证命令

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
.\.venv\Scripts\python.exe -m unittest review_pr1_checks
node --test tests/weather-summary.test.mjs
```
