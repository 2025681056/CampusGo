"""Optional browser regression. Run with Playwright and Microsoft Edge installed."""

import socket
import tempfile
import time
from threading import Thread
from pathlib import Path
from unittest.mock import patch

import uvicorn
from playwright.sync_api import expect, sync_playwright

from web_app import storage
from web_app.main import app


def verify_trip_flow(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1200, "height": 800})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(5000)
        places = {
            "地点甲": {"name": "地点甲", "address": "南山区", "type": "学校;高等院校",
                       "latitude": 22.50, "longitude": 113.93, "coordinate_system": "GCJ-02"},
            "地点乙": {"name": "地点乙", "address": "罗湖区", "type": "公园",
                       "latitude": 22.56, "longitude": 114.13, "coordinate_system": "GCJ-02"},
        }
        calls = []

        def search(route):
            query = route.request.post_data_json["keyword"]
            candidates = list(places.values()) if query == "地点甲" else [places[query]]
            route.fulfill(json={"success": True, "exact_match": [], "fuzzy_match": candidates})

        def weather(route):
            payload = route.request.post_data_json
            calls.append(payload)
            if payload["start_hour"] == 12:
                route.fulfill(json={"success": False, "error": "天气上游暂时不可用"})
                return
            rainy = payload["longitude"] == places["地点乙"]["longitude"]
            rows = [
                {"time": f"{payload['date']}T{hour:02d}:00", "temperature": 22 + hour / 10,
                 "precipitation_probability": 65 if rainy and hour in (15, 16) else 20,
                 "precipitation": 0.7 if rainy and hour == 18 else 0, "wind_speed": 8}
                for hour in range(payload["start_hour"], payload["end_hour"] + 1)
            ]
            route.fulfill(json={"success": True, "weather": rows,
                                "summary": {"data_quality": {"complete": True}}})

        page.route("**/api/location/search", search)
        page.route("**/api/weather", weather)
        page.goto(url)
        expect(page.locator("#capabilitiesStatus")).to_contain_text("路线规划 待接入")
        weather_button = page.locator("#weather")
        expect(weather_button).to_be_disabled()
        page.fill("#keyword", "地点甲")
        page.click("#search")
        expect(page.locator(".candidate")).to_have_count(2)
        expect(page.locator(".candidate").first).to_contain_text("高等院校")
        page.locator(".candidate").first.click()
        expect(page.locator("#placeResults")).to_be_hidden()
        expect(page.locator("#searchForm")).to_be_hidden()
        expect(page.locator("#destinationName")).to_have_text("地点甲")
        weather_button.click()
        expect(page.locator(".temperature")).to_have_text("22.8–24 °C")
        expect(page.locator(".rain-note")).to_have_count(0)
        expect(page.locator("#weatherResult table")).to_have_count(0)

        page.click("#changeDestination")
        expect(page.locator("#searchForm")).to_be_visible()
        expect(page.locator("#weatherResult")).to_be_empty()
        page.fill("#keyword", "地点乙")
        page.click("#search")
        page.locator(".candidate").click()
        expect(page.locator("#destinationName")).to_have_text("地点乙")
        weather_button.click()
        expect(page.locator(".rain-note")).to_contain_text("15:00–16:00、18:00")
        assert calls[-1]["longitude"] == 114.13 and calls[-1]["latitude"] == 22.56

        page.fill("#date", "2026-12-08")
        page.select_option("#start", "12")
        expect(page.locator("#weatherResult")).to_be_empty()
        weather_button.click()
        expect(page.locator("#weatherStatus")).to_have_text("天气上游暂时不可用")
        expect(page.locator("#planActions")).to_be_hidden()
        page.select_option("#start", "15")
        page.select_option("#end", "17")
        weather_button.click()
        expect(page.locator(".rain-note")).to_contain_text("15:00–16:00")
        assert (calls[-1]["date"], calls[-1]["start_hour"], calls[-1]["end_hour"]) == ("2026-12-08", 15, 17)

        expect(page.locator("#save")).to_have_text("登录后保存")
        page.click("#save")
        page.click("#authSwitch")
        page.fill("#username", "浏览器测试")
        password = "temporary-test-password"
        page.fill("#password", password)
        page.click("#authSubmit")
        expect(page.locator("#authMsg")).to_contain_text("注册成功")
        page.fill("#password", password)
        page.click("#authSubmit")
        expect(page.locator("#accountName")).to_have_text("浏览器测试")
        saves = []
        page.on("request", lambda request: saves.append(request) if
                request.url.endswith("/api/plans") and request.method == "POST" else None)
        with page.expect_request(lambda request: request.url.endswith("/api/plans") and request.method == "POST") as saved:
            page.locator("#save").evaluate("(button) => { button.click(); button.click(); }")
        assert saved.value.post_data_json["destination_lon"] == 114.13
        expect(page.locator("#plans")).to_contain_text("2026-12-08 · 15:00–17:00")
        expect(page.locator("#save")).to_be_disabled()
        expect(page.locator(".plan-row")).to_have_count(1)
        assert len(saves) == 1

        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 844})
            assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
            expect(page.locator(".rain-note")).to_be_visible()
        page.reload()
        expect(page.locator("#accountName")).to_have_text("浏览器测试")
        expect(page.locator("#plans")).to_contain_text("2026-12-08 · 15:00–17:00")
        page.locator(".delete-plan").click()
        expect(page.locator("#deleteDescription")).to_have_text("确定删除这条出行计划吗？删除后无法恢复。")
        page.click("#cancelDelete")
        expect(page.locator(".plan-row")).to_have_count(1)
        page.route("**/api/plans/*", lambda route: route.fulfill(
            status=503, json={"detail": "删除服务暂时不可用"},
        ), times=1)
        page.locator(".delete-plan").click()
        page.click("#confirmDelete")
        expect(page.locator("#deleteError")).to_have_text("删除服务暂时不可用")
        expect(page.locator(".plan-row")).to_have_count(1)
        page.click("#confirmDelete")
        expect(page.locator("#plansFeedback")).to_have_text("出行计划已删除。")
        expect(page.locator(".plan-row")).to_have_count(0)
        expect(page.locator("#plansEmpty")).to_contain_text("还没有保存出行计划")
        page.reload()
        expect(page.locator("#plansEmpty")).to_be_visible()
        expect(page.locator(".plan-row")).to_have_count(0)
        page.click("#logout")
        expect(page.locator("#accountName")).to_have_text("游客")
        assert not errors, errors
        browser.close()


def main():
    with tempfile.TemporaryDirectory() as directory, socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        config = uvicorn.Config(app, log_level="warning")
        server = uvicorn.Server(config)
        with patch.object(storage, "DB_PATH", Path(directory) / "browser.sqlite"):
            thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
            thread.start()
            try:
                deadline = time.monotonic() + 10
                while not server.started:
                    if time.monotonic() >= deadline or not thread.is_alive():
                        raise RuntimeError("Browser test server did not start")
                    time.sleep(0.05)
                verify_trip_flow(f"http://127.0.0.1:{port}")
            finally:
                server.should_exit = True
                thread.join(timeout=10)
    print("CampusGo browser trip flow passed at desktop, 320 px and 390 px.")


if __name__ == "__main__":
    main()
