"""CampusGo 模块三：周边地点搜索 MCP Server

工具：search_places(latitude, longitude, keyword, radius, limit, category)
数据源：高德地图 POI 周边搜索 v3  (/v3/place/around)
约束：Python + FastMCP(mcp<2) + mcp.run(transport="stdio")；AMAP_KEY 只从环境变量读取

运行：
    pip install -r requirements.txt
    set AMAP_KEY=你的高德Web服务Key          (PowerShell: $env:AMAP_KEY="...")
    python places_mcp.py                     # 作为 MCP Server 启动（stdio）
"""

from __future__ import annotations

import os
import sys

try:
    import requests
    from mcp.server.fastmcp import FastMCP
except ModuleNotFoundError as exc:
    print(f'缺少依赖 {exc.name}，请先执行：pip install -r requirements.txt', file=sys.stderr)
    raise SystemExit(1)
#      API地址   （周边地点搜索）
AMAP_URL = "https://restapi.amap.com/v3/place/around"
TIMEOUT = 10

# 关键词 -> 高德 POI 分类码（务必对照高德《POI 分类编码表》核对后再交付）
CATEGORY_TYPES = {
    "公园": "110100",   # 风景名胜 > 公园广场
    "景点": "110000",   # 风景名胜
    "餐饮": "050000",   # 餐饮服务
    "商场": "060100",   # 购物服务 > 商场
}

RADIUS_MAX = 50000   # 高德 radius 上限 50000 米
LIMIT_MAX = 25       # 高德 offset 单页上限 25

mcp = FastMCP("campusgo-places")


def _fail(message: str, **extra) -> dict:
    """统一失败返回结构。"""
    return {"success": False, "message": message, "count": 0, "places": [], **extra}


def _clean(value) -> str:
    """高德无字段时返回 [] 而不是 ""，这里统一成字符串。"""
    if isinstance(value, list):
        return ""
    return "" if value is None else str(value)


def _api_key() -> str:
    key = os.environ.get("AMAP_KEY", "").strip()
    if not key:
        raise RuntimeError("未配置环境变量 AMAP_KEY")
    return key


def _fetch(latitude: float, longitude: float, keywords: str, types: str,
           radius: int, limit: int) -> tuple[list[dict], str]:
    """调用高德周边搜索，返回 (归一化地点列表, 错误信息)。"""
    params = {
        "key": _api_key(),
        "location": f"{longitude:.6f},{latitude:.6f}",  # 高德坐标为 经度,纬度
        "radius": radius,
        "offset": limit,
        "page": 1,
        "extensions": "all",
        "sortrule": "distance",
    }
    if keywords:
        params["keywords"] = keywords
    if types:
        params["types"] = types

    try:
        resp = requests.get(AMAP_URL, params=params, timeout=TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
    except requests.exceptions.Timeout:
        return [], "高德 API 请求超时"
    except requests.exceptions.RequestException as exc:
        return [], f"高德 API 网络错误：{type(exc).__name__}"
    except ValueError:
        return [], "高德 API 返回内容无法解析为 JSON"

    if str(data.get("status")) != "1":
        # info/infocode 是排查依据；不要回传 key
        info = _clean(data.get("info"))
        infocode = _clean(data.get("infocode"))
        if any(w in info.upper() for w in ("LIMIT", "FREQUENT", "EXCEEDED")):
            # 高德免费 Key 有 QPS/日配额限制，连续快速请求会被拒
            return [], (f"高德 API 限流：{info}({infocode})，请降低请求频率后重试"
                        "（免费 Key 有每秒/每日调用上限）")
        return [], f"高德 API 错误：{info}({infocode})"

    places: list[dict] = []
    for poi in data.get("pois") or []:
        loc = _clean(poi.get("location"))
        if "," not in loc:
            continue  # 个别 POI 无坐标，直接跳过，保证下游路线可用
        lng_s, lat_s = loc.split(",", 1)
        try:
            poi_lng, poi_lat = float(lng_s), float(lat_s)
        except ValueError:
            continue
        item = {
            "name": _clean(poi.get("name")),
            "address": _clean(poi.get("address")),
            "latitude": poi_lat,
            "longitude": poi_lng,
            "type": _clean(poi.get("type")),
            "typecode": _clean(poi.get("typecode")),
            "distance_meters": int(poi["distance"]) if _clean(poi.get("distance")).isdigit() else None,
        }
        places.append(item)
    return places, ""


@mcp.tool()
def search_places(
    latitude: float,
    longitude: float,
    keyword: str = "",
    radius: int = 3000,
    limit: int = 10,
    category: str = "",
) -> dict:
    """按中心坐标搜索周边地点（公园 / 餐饮 / 景点 / 商场）。

    Args:
        latitude: 中心点纬度，-90 ~ 90
        longitude: 中心点经度，-180 ~ 180
        keyword: 搜索关键词，如 "公园" / "咖啡" / "深圳湾"
        radius: 搜索半径（米），1 ~ 50000，默认 3000
        limit: 返回数量上限，1 ~ 25，默认 10
        category: 可选分类，取值 公园 / 景点 / 餐饮 / 商场；与 keyword 二选一或叠加

    Returns:
        success、center、keyword、category、count、places[]、message
        places 每项：name、address、latitude、longitude、type、typecode、distance_meters
    """
    # ---- 参数校验 ----
    if not isinstance(latitude, (int, float)) or not -90 <= latitude <= 90:
        return _fail("latitude 必须是 -90 ~ 90 之间的数值")
    if not isinstance(longitude, (int, float)) or not -180 <= longitude <= 180:
        return _fail("longitude 必须是 -180 ~ 180 之间的数值")
    if not isinstance(radius, int) or not 1 <= radius <= RADIUS_MAX:
        return _fail(f"radius 必须是 1 ~ {RADIUS_MAX} 之间的整数（单位：米）")
    if not isinstance(limit, int) or not 1 <= limit <= LIMIT_MAX:
        return _fail(f"limit 必须是 1 ~ {LIMIT_MAX} 之间的整数")

    keyword = (keyword or "").strip()
    category = (category or "").strip()
    if category and category not in CATEGORY_TYPES:
        return _fail(f"category 不支持：{category}，可选 {list(CATEGORY_TYPES)}")
    if not keyword and not category:
        return _fail("keyword 与 category 至少提供一个")

    poi_types = CATEGORY_TYPES.get(category, "")

    # ---- 调用 ----
    try:
        places, err = _fetch(latitude, longitude, keyword, poi_types, radius, limit)
    except RuntimeError as exc:
        return _fail(str(exc))

    if err:
        return _fail(err, center={"latitude": latitude, "longitude": longitude})

    if not places:
        # 无结果是正常业务结果，不能补数据
        return {
            "success": True,
            "center": {"latitude": latitude, "longitude": longitude},
            "keyword": keyword or category,
            "category": category,
            "count": 0,
            "places": [],
            "message": f"半径 {radius} 米内未找到匹配地点，可扩大半径或更换关键词",
        }

    return {
        "success": True,
        "center": {"latitude": latitude, "longitude": longitude},
        "keyword": keyword or category,
        "category": category,
        "count": len(places),
        "places": places,
        "message": "",
    }


if __name__ == "__main__":
    mcp.run(transport="stdio")
