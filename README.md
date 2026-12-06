# CampusGo

CampusGo 是一个校园出行智能体的 MCP 工具项目。

目前包含：

- `search_location`：通过高德 POI 搜索校园地点，返回候选地点、地址、GCJ-02 与 WGS84 坐标。
- `get_weather`：根据确认后的地点坐标查询逐小时天气，并返回温度、湿度、降水、风速和统计摘要。

## 环境要求

- Python 3.12（当前开发环境）
- 高德地图 Web 服务 API Key

## 安装

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt