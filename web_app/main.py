import json
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, Header
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from . import storage
from weather_mcp import get_weather, search_location

ROOT = Path(__file__).resolve().parent
app = FastAPI(title="CampusGo Web API", version="2.0.0")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")

class SearchRequest(BaseModel): keyword: str = Field(min_length=1, max_length=100); city: str = "深圳"
class WeatherRequest(BaseModel): latitude: float; longitude: float; date: str; start_hour: int = Field(8, ge=0, le=23); end_hour: int = Field(20, ge=0, le=23); coordinate_system: Literal["GCJ-02", "WGS84"] = "GCJ-02"
class Credentials(BaseModel): username: str = Field(min_length=3, max_length=40); password: str = Field(min_length=8, max_length=128)
class PlanRequest(BaseModel): title: str = Field(min_length=1, max_length=100); destination_name: str = ""; destination_lat: float | None = None; destination_lon: float | None = None; plan: dict = {}

@app.on_event("startup")
def startup(): storage.init_db()

@app.get("/")
def home(): return FileResponse(ROOT / "static" / "index.html")

@app.get("/api/health")
def health(): return {"success": True, "service": "CampusGo Web API", "real_tools": ["search_location", "get_weather"], "unavailable_tools": ["route_planning", "nearby_search"]}

@app.post("/api/location/search")
def location_search(body: SearchRequest): return search_location(body.keyword.strip(), body.city.strip())

@app.post("/api/weather")
def weather(body: WeatherRequest): return get_weather(**body.model_dump())

@app.post("/api/auth/register")
def create_user(body: Credentials):
    try: storage.register(body.username.strip(), body.password)
    except Exception: raise HTTPException(409, "用户名已存在")
    return {"success": True, "message": "注册成功，请登录"}

@app.post("/api/auth/login")
def sign_in(body: Credentials):
    token = storage.login(body.username.strip(), body.password)
    if not token: raise HTTPException(401, "用户名或密码错误")
    return {"success": True, "token": token}

def current_user(authorization: str | None):
    return storage.user_for_token(authorization.removeprefix("Bearer ") if authorization else None)

@app.post("/api/plans")
def save_plan(body: PlanRequest, authorization: str | None = Header(None)):
    user_id = current_user(authorization)
    if not user_id: raise HTTPException(401, "登录后才能保存计划")
    with storage.connection() as conn:
        cur = conn.execute("INSERT INTO travel_plans(user_id,title,destination_name,destination_lat,destination_lon,plan_json,created_at) VALUES(?,?,?,?,?,?,?)", (user_id, body.title, body.destination_name, body.destination_lat, body.destination_lon, json.dumps(body.plan, ensure_ascii=False), storage.now()))
    return {"success": True, "id": cur.lastrowid}

@app.get("/api/plans")
def list_plans(authorization: str | None = Header(None)):
    user_id = current_user(authorization)
    if not user_id: raise HTTPException(401, "登录后才能查看计划")
    with storage.connection() as conn:
        rows = conn.execute("SELECT * FROM travel_plans WHERE user_id=? ORDER BY id DESC", (user_id,)).fetchall()
    return {"success": True, "plans": [{**dict(r), "plan": json.loads(r["plan_json"])} for r in rows]}
