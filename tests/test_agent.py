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
    def call(self, path, data=None, token=None, origin=None):
        req = urllib.request.Request(self.base + path,
            data=json.dumps(data).encode() if data is not None else None,
            headers={"Content-Type": "application/json",
                     **({"X-NetPro-Token": token} if token else {}),
                     **({"Origin": origin} if origin else {})},
            method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
    def test_01_status(self):
        s, j = self.call("/api/status"); self.assertEqual(s, 200); self.assertEqual(j["version"], "2.0.0")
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
        s, j = self.call("/api/modem/connect", {"address": "127.0.0.1", "username": "user", "password": "secret-x"}, token=self.token)
        self.assertEqual(s, 200); self.assertNotIn("secret-x", json.dumps(j))
        s, _ = self.call("/api/modem/disconnect", {}, token=self.token)
        self.assertEqual(s, 200); self.assertIsNone(agent.STATE.modem)
    def test_09_no_device_blocking_action(self):
        s, _ = self.call("/api/apply", {"action": "device.block", "confirmed": True}, token=self.token)
        self.assertEqual(s, 400)
    def test_10_arp_parse(self):
        devs = agent.parse_arp(" 192.168.1.10  aa-bb-cc-00-00-01  dynamic\n 192.168.1.255 ff-ff-ff-ff-ff-ff static")
        self.assertEqual(len(devs), 1); self.assertEqual(devs[0]["mac"], "AA:BB:CC:00:00:01")

if __name__ == "__main__":
    unittest.main()
