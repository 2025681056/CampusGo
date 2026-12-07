import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient

from web_app import storage
from web_app.main import app


class AccountFlowTests(unittest.IsolatedAsyncioTestCase):
    async def test_registration_login_and_plan_isolation(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(storage, "DB_PATH", Path(directory) / "test.sqlite"):
                async with app.router.lifespan_context(app):
                    async with AsyncClient(
                        transport=ASGITransport(app=app), base_url="http://testserver",
                    ) as client:
                        short = await client.post("/api/auth/register", json={
                            "username": "   ", "password": "x!yz",
                        })
                        self.assertEqual(short.status_code, 422)
                        self.assertNotIn("x!yz", short.text)
                        self.assertEqual(
                            [field["loc"][-1] for field in short.json()["detail"]],
                            ["username", "password"],
                        )
                        credentials = {"username": "  同学甲  ", "password": "test-password"}
                        self.assertEqual((await client.get("/")).status_code, 200)
                        self.assertEqual((await client.post("/api/auth/register", json=credentials)).status_code, 200)
                        self.assertEqual((await client.post("/api/auth/register", json=credentials)).status_code, 409)
                        denied = await client.post("/api/auth/login", json={**credentials, "password": "wrong-pass"})
                        self.assertEqual(denied.status_code, 401)
                        login = await client.post("/api/auth/login", json=credentials)
                        self.assertEqual(login.status_code, 200)
                        self.assertIn("HttpOnly", login.headers["set-cookie"])
                        self.assertEqual((await client.get("/api/auth/me")).json()["username"], "同学甲")
                        self.assertEqual((await client.post("/api/plans", json={"title": "出行测试"})).status_code, 200)
                        self.assertEqual(len((await client.get("/api/plans")).json()["plans"]), 1)
                        self.assertEqual((await client.post("/api/auth/logout")).status_code, 200)
                        self.assertEqual((await client.get("/api/plans")).status_code, 401)
                        old_token = login.json()["token"]
                        self.assertEqual((await client.get("/api/auth/me", headers={
                            "Authorization": f"Bearer {old_token}",
                        })).status_code, 401)
                        second = {**credentials, "username": "同学乙"}
                        self.assertEqual((await client.post("/api/auth/register", json=second)).status_code, 200)
                        self.assertEqual((await client.post("/api/auth/login", json=second)).status_code, 200)
                        self.assertEqual((await client.get("/api/plans")).json()["plans"], [])
