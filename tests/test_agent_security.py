import http.cookiejar
import importlib.util
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("netpro_agent", ROOT / "netpro_agent.py")
agent = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(agent)


class AgentSecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        agent.LOG_PATH = Path(cls.tmp.name) / "agent.log"
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), agent.NetProAgentHandler)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        with agent.SECURITY_LOCK:
            agent.PAIRED_TOKENS.clear()
            agent.PAIRING_STATE.update({"code": "", "expires_at": 0.0, "attempts": 0})
        agent.clear_modem_session()
        agent.MODEM_SESSION["ip"] = "192.168.1.1"

    def request(self, path, method="GET", body=None, token=None, origin="http://127.0.0.1:8765"):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Origin", origin)
        if data:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        try:
            with urllib.request.urlopen(req, timeout=3) as resp:
                return resp.status, json.loads(resp.read().decode()), resp.headers
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode()), exc.headers

    def pair(self):
        code = agent.new_pairing_code()
        status, payload, _ = self.request("/api/pair", "POST", {"code": code})
        self.assertEqual(status, 200)
        return code, payload["token"]

    def test_status_public_is_minimal_and_sensitive_requires_pairing(self):
        status, payload, headers = self.request("/api/status")
        self.assertEqual(status, 200)
        self.assertFalse(payload["paired"])
        self.assertNotIn("modem_ip", payload)
        self.assertNotEqual(headers.get("Access-Control-Allow-Origin"), "*")

        status, payload, _ = self.request("/api/devices")
        self.assertEqual(status, 401)
        self.assertIn("الاقتران", payload["message"])

    def test_pairing_code_is_one_time(self):
        code, token = self.pair()
        self.assertTrue(token)
        status, _, _ = self.request("/api/pair", "POST", {"code": code})
        self.assertEqual(status, 401)

    def test_wrong_origin_rejected(self):
        status, _, _ = self.request("/api/status", origin="https://evil.example")
        self.assertEqual(status, 403)

    def test_diagnostics_have_no_fake_values(self):
        _, token = self.pair()
        status, payload, _ = self.request("/api/modem/diagnostics", token=token)
        self.assertEqual(status, 200)
        self.assertFalse(payload["live"])
        self.assertIsNone(payload["optical"]["rx_power"])
        self.assertIsNone(payload["system"]["cpu_usage"])
        self.assertEqual(payload["lan_ports"], [])

    def test_reboot_requires_confirmation(self):
        _, token = self.pair()
        status, payload, _ = self.request("/api/modem/reboot", "POST", {}, token=token)
        self.assertEqual(status, 400)
        self.assertIn("تأكيد", payload["message"])

    def test_disconnect_clears_modem_password_and_cookies(self):
        _, token = self.pair()
        agent.MODEM_SESSION.update({
            "connected": True,
            "username": "user",
            "password": "secret-not-logged",
            "hw_token": "token-not-logged",
            "auth_mode": "huawei_api",
            "cookie_jar": http.cookiejar.CookieJar(),
        })
        status, payload, _ = self.request("/api/modem/disconnect", "POST", {}, token=token)
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        self.assertEqual(agent.MODEM_SESSION["password"], "")
        self.assertEqual(agent.MODEM_SESSION["hw_token"], "")
        self.assertFalse(agent.MODEM_SESSION["connected"])
        log = agent.LOG_PATH.read_text(encoding="utf-8")
        self.assertNotIn("secret-not-logged", log)
        self.assertNotIn("token-not-logged", log)

    def test_ui_has_no_embedded_demo_accounts(self):
        html = (ROOT / "home_network_system.html").read_text(encoding="utf-8")
        for forbidden in ("DEMO_ACCOUNTS", "admin123", "@netpro.sa", "openDemoModal", "loginDemoAccount"):
            self.assertNotIn(forbidden, html)
        self.assertIn("رمز الاقتران لمرة واحدة", html)
        self.assertIn("إيقاف الوسيط", html)

    def test_bat_does_not_kill_processes(self):
        bat = (ROOT / "start_netpro.bat").read_text(encoding="utf-8").lower()
        self.assertNotIn("taskkill", bat)
        self.assertIn(r"agent\netpro_agent.py", bat)

    def test_safe_plan_preview_and_connect_timeout_without_fake_accounts(self):
        html = (ROOT / "home_network_system.html").read_text(encoding="utf-8")
        for expected in (
            "معاينة محلية للباقات",
            "ليست حسابًا أو اشتراكًا حقيقيًا",
            "لوحة مالك المنصة — قيد الربط",
            "function previewPlan(plan)",
            "function clearPhoneError()",
            "function normalizeSaudiMobile(value)",
            "new AbortController()",
            "انتهت مهلة الاقتران بالوسيط (8 ثوانٍ)",
            "passInput.value = '';",
        ):
            self.assertIn(expected, html)
        for forbidden in (
            "Zain_Fiber_5G",
            "NetPro@2026",
            "Welcome@Guest2026",
            "-18.4 dBm",
            "3 أيام و 14 ساعة",
            "يدعم STC، زين، موبايلي، سلام، جود",
            "تحكّم كامل بشبكة منزلك",
            "تم تفعيل التجربة المجانية 14 يوماً",
            "تمت الترقية إلى",
        ):
            self.assertNotIn(forbidden, html)

    def test_scope_wifi_websites_speed_without_device_blocking(self):
        html = (ROOT / "home_network_system.html").read_text(encoding="utf-8")
        for expected in (
            "إدارة الواي فاي وأوقات عمله",
            "أوقات عمل الواي فاي لكل SSID",
            "إيقاف الجدولة وعودة للتشغيل الدائم",
            "قائمة سماح دائمة",
            "استعادة: مسح القوائم",
            "سرعة الجهاز / المجموعة",
            "إلغاء الحد وعودة للسرعة الكاملة",
            "تنزيل الوسيط المحلي لويندوز",
            "normalizeLocalAgentUrl",
        ):
            self.assertIn(expected, html)
        for forbidden in ("dm-blocked", "dev-stat-blocked", "الأجهزة المحظورة", "openDeviceManageModal"):
            self.assertNotIn(forbidden, html)
        self.assertTrue((ROOT / "index.html").exists())

    def test_wifi_schedule_and_speed_require_pairing_confirm_and_honest_unsupported(self):
        status, _, _ = self.request("/api/modem/wifi")
        self.assertEqual(status, 401)
        _, token = self.pair()
        status, payload, headers = self.request(
            "/api/modem/wifi", token=token, origin="https://halshuhib.github.io"
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["networks"], [])
        self.assertFalse(payload["capabilities"]["write"])
        self.assertFalse(payload["capabilities"]["schedule"])
        self.assertEqual(headers.get("Access-Control-Allow-Private-Network"), "true")

        for path, body in (
            ("/api/modem/wifi/update", {"target_ssid": "Home", "new_password": "secret-wifi-pass"}),
            ("/api/modem/wifi/schedule", {"target_ssid": "Home", "enabled": True, "days": ["sun"], "on_time": "07:00", "off_time": "23:00"}),
            ("/api/devices/speed", {"scope": "device", "download_mbps": 50, "upload_mbps": 10}),
        ):
            status, payload, _ = self.request(path, "POST", body, token=token)
            self.assertEqual(status, 400)
            self.assertIn("تأكيد", payload["message"])
            status, payload, _ = self.request(path, "POST", {**body, "confirm": True}, token=token)
            self.assertEqual(status, 409)
            self.assertFalse(payload["ok"])
            self.assertIn("غير مثبت", payload["message"])
            self.assertNotIn("secret-wifi-pass", json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()
