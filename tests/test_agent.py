import json, os, sys, threading, unittest, urllib.request, urllib.error
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "agent"))
import netpro_agent as agent
from http.server import ThreadingHTTPServer

class AgentTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv, cls.port = agent.pick_port(18765)
        agent.STATE.port = cls.port
        cls.code = agent.STATE.new_pair_code()
        cls.t = threading.Thread(target=cls.srv.serve_forever, daemon=True); cls.t.start()
        cls.base = "http://127.0.0.1:%d" % cls.port
    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
    def call(self, path, data=None, token=None, origin=None, extra=None):
        req = urllib.request.Request(self.base + path,
            data=json.dumps(data).encode() if data is not None else None,
            headers={"Content-Type": "application/json",
                     **({"X-NetPro-Token": token} if token else {}),
                     **({"Origin": origin} if origin else {}),
                     **(extra or {})},
            method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
    def test_01_status(self):
        s, j = self.call("/api/status"); self.assertEqual(s, 200); self.assertEqual(j["version"], agent.VERSION)
    def test_02_sensitive_without_pairing_rejected(self):
        s, _ = self.call("/api/ping", {"host": "127.0.0.1"}); self.assertEqual(s, 401)
    def test_03_foreign_origin_rejected(self):
        s, _ = self.call("/api/pair", {"code": self.code}, origin="https://evil.example"); self.assertEqual(s, 403)
    def test_04_pair_once(self):
        s, j = self.call("/api/pair", {"code": self.code}, origin="https://halshuhib.github.io")
        self.assertEqual(s, 200); self.token = j["token"]; type(self).token = j["token"]
        s, _ = self.call("/api/pair", {"code": self.code}); self.assertEqual(s, 401)
    def test_05_ping_localhost(self):
        s, j = self.call("/api/ping", {"host": "127.0.0.1"}, token=self.token)
        self.assertIn(s, (200, 502))  # sandbox may lack ping binary; never fake
        if s == 200: self.assertIsInstance(j["avgMs"], (int, float))
    def test_06_write_unproven_409(self):
        s, j = self.call("/api/apply", {"action": "wifi.schedule", "confirmed": True}, token=self.token)
        self.assertEqual(s, 409); self.assertEqual(j["code"], "capability_unproven")
    def test_07_write_without_confirm_428(self):
        s, _ = self.call("/api/apply", {"action": "qos.update"}, token=self.token); self.assertEqual(s, 428)
    def test_08_modem_password_memory_and_wipe(self):
        # Auto-detection is primary; an undetectable address must not store
        # the typed password or pretend a session exists.
        s, j = self.call("/api/modem/connect", {"address": "127.0.0.1", "password": "secret-x"}, token=self.token)
        self.assertEqual(s, 409); self.assertNotIn("secret-x", json.dumps(j))
        self.assertIsNone(agent.STATE.modem)
        s, j = self.call("/api/modem/registry", token=self.token)
        self.assertEqual(s, 200); self.assertEqual(j["registry"]["entries"], 12)
        self.assertNotIn("secret-x", json.dumps(j))
        s, _ = self.call("/api/modem/detect", {"address": "127.0.0.1"}, token=self.token)
        self.assertEqual(s, 428)  # detection needs explicit consent
        s, _ = self.call("/api/modem/disconnect", {}, token=self.token)
        self.assertEqual(s, 200); self.assertIsNone(agent.STATE.modem)
    def test_09b_device_actions_unproven_409(self):
        self.fresh_token()
        for action in ("device.update", "device.schedule", "device.sites", "device.reset"):
            s, j = self.call("/api/apply", {"action": action, "confirmed": True}, token=self.token)
            self.assertEqual(s, 409, action)
    def test_09_device_blocking_unproven_409(self):
        self.fresh_token()
        for action in ("device.block","device.unblock","network.update","wifi.schedule.multi"):
            s, j = self.call("/api/apply", {"action": action, "confirmed": True}, token=self.token)
            self.assertEqual(s, 409, action); self.assertIn("اربط المودم", j.get("error",""))
    def test_11_autopair_arm_requires_local_launcher(self):
        nonce = "a" * 32
        # A web page (Origin present) can never arm autopairing.
        s, _ = self.call("/api/arm-autopair", {"nonce": nonce},
                         origin="https://halshuhib.github.io",
                         extra={"X-NetPro-Launcher": "1"})
        self.assertEqual(s, 403)
        # No launcher header: rejected.
        s, _ = self.call("/api/arm-autopair", {"nonce": nonce})
        self.assertEqual(s, 403)
        # Local launcher (no Origin + header): armed.
        s, j = self.call("/api/arm-autopair", {"nonce": nonce},
                         extra={"X-NetPro-Launcher": "1"})
        self.assertEqual(s, 200); self.assertTrue(j["ok"])
    def test_12_autopair_redeem_once_allowed_origin_only(self):
        nonce = "b" * 32
        s, _ = self.call("/api/arm-autopair", {"nonce": nonce},
                         extra={"X-NetPro-Launcher": "1"})
        self.assertEqual(s, 200)
        # Foreign origin cannot redeem, and does not burn the nonce.
        s, _ = self.call("/api/autopair", {"nonce": nonce}, origin="https://evil.example")
        self.assertEqual(s, 403)
        # Wrong nonce rejected.
        s, _ = self.call("/api/autopair", {"nonce": "c" * 32},
                         origin="https://halshuhib.github.io")
        self.assertEqual(s, 401)
        # Correct nonce from the NetPro origin: paired.
        s, j = self.call("/api/autopair", {"nonce": nonce},
                         origin="https://halshuhib.github.io")
        self.assertEqual(s, 200); self.assertTrue(j["token"])
        # One-time: replay rejected.
        s, _ = self.call("/api/autopair", {"nonce": nonce},
                         origin="https://halshuhib.github.io")
        self.assertEqual(s, 401)
    def test_13_autopair_expired_nonce_rejected(self):
        nonce = "d" * 32
        agent.STATE.arm_autopair(nonce)
        agent.STATE.autopair_expires = 0
        s, _ = self.call("/api/autopair", {"nonce": nonce},
                         origin="https://halshuhib.github.io")
        self.assertEqual(s, 401)
    def test_10_arp_parse(self):
        devs = agent.parse_arp(" 192.168.1.10  aa-bb-cc-00-00-01  dynamic\n 192.168.1.255 ff-ff-ff-ff-ff-ff static")
        self.assertEqual(len(devs), 1); self.assertEqual(devs[0]["mac"], "AA:BB:CC:00:00:01")
    def test_10b_arp_filters_multicast_gateway_dupes(self):
        text = (" 192.168.8.1  aa-bb-cc-00-00-01 dynamic\n"
                " 224.0.0.251  01-00-5e-00-00-fb static\n"
                " 239.255.255.250 01-00-5e-7f-ff-fa static\n"
                " 192.168.8.20 3c-22-fb-11-22-33 dynamic\n"
                " 192.168.8.21 3c-22-fb-11-22-33 dynamic\n")
        devs = agent.parse_arp(text, gateway="192.168.8.1")
        self.assertEqual(len(devs), 1)
        self.assertEqual(devs[0]["vendor"], "Apple")

    def fresh_token(self):
        nonce = "z" * 32
        self.call("/api/arm-autopair", {"nonce": nonce}, extra={"X-NetPro-Launcher": "1"})
        s, j = self.call("/api/autopair", {"nonce": nonce}, origin="https://halshuhib.github.io")
        type(self).token = j["token"]; return j["token"]
    def test_20_fingerprint_requires_consent(self):
        self.fresh_token()
        s, _ = self.call("/api/modem/fingerprint", {"address": "127.0.0.1"}, token=self.token)
        self.assertEqual(s, 428)
        s, j = self.call("/api/modem/fingerprint", {"address": "127.0.0.1", "consent": True}, token=self.token)
        self.assertEqual(s, 200)
        self.assertEqual(j["fingerprint"]["status"], agent.UNSUPPORTED_LABEL)
        self.assertNotIn("password", json.dumps(j).lower())
    def test_21_support_request_consent_and_sanitize(self):
        s, _ = self.call("/api/support-request", {"request": {"model": "X100"}}, token=self.token)
        self.assertEqual(s, 428)
        s, j = self.call("/api/support-request", {"consent": True, "request": {
            "brand": "Acme", "model": "X100", "firmware": "V1", "provider": "Zain",
            "connectionType": "5G", "capabilities": ["web"], "password": "secret-x",
            "wifiPassword": "secret-y", "devices": ["phone"]}}, token=self.token)
        self.assertEqual(s, 200)
        blob = json.dumps(j)
        self.assertNotIn("secret-x", blob); self.assertNotIn("secret-y", blob)
        self.assertEqual(j["request"]["status"], agent.UNSUPPORTED_LABEL)

if __name__ == "__main__":
    unittest.main()


class BackgroundPairingTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv, cls.port = agent.pick_port(18865)
        agent.STATE.port = cls.port
        cls.t = threading.Thread(target=cls.srv.serve_forever, daemon=True); cls.t.start()
        cls.base = "http://127.0.0.1:%d" % cls.port
    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
    def call(self, path, data=None, token=None, origin=None, extra=None):
        req = urllib.request.Request(self.base + path,
            data=json.dumps(data).encode() if data is not None else None,
            headers={"Content-Type": "application/json",
                     **({"X-NetPro-Token": token} if token else {}),
                     **({"Origin": origin} if origin else {}),
                     **(extra or {})},
            method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
    def test_01_status_has_started_at(self):
        s, j = self.call("/api/status")
        self.assertEqual(s, 200); self.assertIn("startedAtEpoch", j)
        self.assertGreaterEqual(j["uptimeSeconds"], 0)
        self.assertFalse(j["modemSession"])  # no modem password stored at start
    def test_02_pair_auto_allowed_origin_only(self):
        # Foreign origin refused even with the page header.
        s, _ = self.call("/api/pair-auto", {}, origin="https://evil.example",
                         extra={"X-NetPro-Page": "1"})
        self.assertEqual(s, 403)
        # Allowed origin without custom header (no preflight) refused.
        s, _ = self.call("/api/pair-auto", {}, origin="https://halshuhib.github.io")
        self.assertEqual(s, 403)
        # No origin refused.
        s, _ = self.call("/api/pair-auto", {}, extra={"X-NetPro-Page": "1"})
        self.assertEqual(s, 403)
        # Allowed origin + header: paired automatically, no code copied.
        s, j = self.call("/api/pair-auto", {}, origin="https://halshuhib.github.io",
                         extra={"X-NetPro-Page": "1"})
        self.assertEqual(s, 200); self.assertTrue(j["token"])
        type(self).token = j["token"]
    def test_03_autostart_change_requires_auth_and_confirm(self):
        s, _ = self.call("/api/autostart/disable", {"confirmed": True})
        self.assertEqual(s, 401)
        s, _ = self.call("/api/autostart/disable", {}, token=self.token)
        self.assertEqual(s, 428)
        s, _ = self.call("/api/autostart/enable", {}, token=self.token)
        self.assertEqual(s, 428)


class ServicesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv, cls.port = agent.pick_port(18965)
        agent.STATE.port = cls.port
        cls.t = threading.Thread(target=cls.srv.serve_forever, daemon=True); cls.t.start()
        cls.base = "http://127.0.0.1:%d" % cls.port
        nonce = "s" * 32
        agent.STATE.arm_autopair(nonce)
        req = urllib.request.Request(cls.base + "/api/autopair",
            data=json.dumps({"nonce": nonce}).encode(),
            headers={"Content-Type": "application/json", "Origin": "https://halshuhib.github.io"},
            method="POST")
        with urllib.request.urlopen(req, timeout=5) as r:
            cls.token = json.loads(r.read())["token"]
    @classmethod
    def tearDownClass(cls): cls.srv.shutdown()
    def call(self, path, data=None, token=None):
        req = urllib.request.Request(self.base + path,
            data=json.dumps(data).encode() if data is not None else None,
            headers={"Content-Type": "application/json",
                     **({"X-NetPro-Token": token} if token else {})},
            method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
    def test_dashboard_auth_and_honest_nulls(self):
        s, _ = self.call("/api/dashboard"); self.assertEqual(s, 401)
        s, j = self.call("/api/dashboard", token=self.token)
        self.assertEqual(s, 200); self.assertEqual(j["version"], agent.VERSION)
        self.assertIsNone(j["signalDbm"]); self.assertIsNone(j["temperatureC"])
    def test_alerts_check(self):
        s, j = self.call("/api/alerts/check", {}, token=self.token)
        self.assertEqual(s, 200); self.assertIn("internet", j)
    def test_support_ticket_consent(self):
        s, _ = self.call("/api/support-ticket", {"message": "hello problem"}, token=self.token)
        self.assertEqual(s, 428)
        s, j = self.call("/api/support-ticket",
            {"consent": True, "category": "مشكلة اتصال", "message": "الإنترنت ينقطع مساءً"}, token=self.token)
        self.assertEqual(s, 200); self.assertIn("مفتوح", j["ticket"]["status"])
    def test_service_writes_unproven_409(self):
        for action in ("mode.apply", "guest.update", "modem.backup", "modem.restore", "modem.reboot.schedule"):
            s, j = self.call("/api/apply", {"action": action, "confirmed": True}, token=self.token)
            self.assertEqual(s, 409, action)
    def test_speed_measure_math_with_fake_opener(self):
        class Resp:
            def __init__(self, data): self.data = data; self.done = False
            def read(self, n=-1):
                if self.done: return b""
                self.done = True; return self.data
            def __enter__(self): return self
            def __exit__(self, *a): pass
        def opener(req, timeout):
            return Resp(b"x" * 1000000)
        sample = agent.measure_speed(down_bytes=1000000, up_bytes=100000, opener=opener)
        self.assertGreater(sample["down"], 0); self.assertGreater(sample["up"], 0)
    def test_speed_steady_window_discards_warmup(self):
        # 206 Mbps line, slow first 1.2 s then steady: steady rate must
        # read ~206, not the whole-window average (~150).
        rate = 206e6 / 8  # bytes/s steady
        samples = [(0.0, 0), (1.2, int(rate * 0.3))]
        t, b = 1.2, rate * 0.3
        while t < 5.0:
            t += 0.5; b += rate * 0.5; samples.append((round(t, 2), int(b)))
        self.assertAlmostEqual(agent._steady_rate_mbps(samples, 1.2), 206, delta=2)
        whole = samples[-1][1] * 8 / samples[-1][0] / 1e6
        self.assertLess(whole, 180)  # old whole-window math under-reads
