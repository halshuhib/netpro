import hashlib, json, os, re, sys, unittest
from unittest.mock import patch
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "agent"))
import modem_registry as registry
import modem_adapters
from modem_adapters import ZteAdapter, HuaweiOntAdapter, fingerprint, detect
from huawei_h155 import ModemError

ROOT = os.path.join(os.path.dirname(__file__), "..")

class RegistryTest(unittest.TestCase):
    def test_sanitized_database(self):
        self.assertEqual(len(registry.ENTRIES), 12)
        self.assertEqual(sum(len(e["models"]) for e in registry.ENTRIES), 37)
        blob = json.dumps(registry.ENTRIES) + json.dumps(registry.FAMILIES)
        for forbidden in ("default_password", "defaultPasswords", "super_admin",
                          "telecomadmin", "admintelecom", "HuaweiUser"):
            self.assertNotIn(forbidden, blob)
        self.assertTrue(all(e["provenServices"] == [] for e in registry.ENTRIES))

    def test_auth_shape_per_entry(self):
        by_id = {e["id"]: e for e in registry.ENTRIES}
        self.assertEqual(by_id["ksa_huawei_brovi_5g_cpe"]["authType"], "password-only")
        self.assertEqual(by_id["ksa_zte_5g_cpe"]["authType"], "password-only")
        self.assertEqual(by_id["mobily_zte_ont"]["authType"], "username-password")
        self.assertEqual(by_id["stc_huawei_hg8145x6"]["authType"], "username-password")
        entry, model = registry.resolve("huawei-h155")
        self.assertEqual(entry["id"], "ksa_huawei_brovi_5g_cpe")
        self.assertIn("H155-381", model)

    def test_js_python_registry_consistent(self):
        core = open(os.path.join(ROOT, "assets", "core.js"), encoding="utf-8").read()
        for e in registry.ENTRIES:
            self.assertIn('"%s"' % e["id"], core)
            for model in e["models"]:
                self.assertIn(model, core)
        for family_id in registry.FAMILIES:
            self.assertIn('"%s"' % family_id, core)

class DetectionTest(unittest.TestCase):
    def fake(self, routes):
        def call(method, path, body=None, headers=None):
            for prefix, payload in routes.items():
                if path.startswith(prefix):
                    return 200, {"Server": "test"}, payload.encode()
            return 404, {}, b""
        return call

    def test_hilink_detection_no_password(self):
        fp = fingerprint("192.168.8.1", self.fake({
            "/api/webserver/SesTokInfo": "<response><SesInfo>SessionID=x</SesInfo><TokInfo>y</TokInfo></response>",
            "/": "<title>5G CPE 5 H155-381</title>"}))
        self.assertEqual(fp["familyId"], "huawei-hilink-5g")
        self.assertEqual(fp["entryId"], "ksa_huawei_brovi_5g_cpe")
        self.assertIn("H155-381", fp["modelHint"])

    def test_hilink_public_basic_information_identifies_model(self):
        fp = fingerprint("192.168.8.1", self.fake({
            "/api/webserver/SesTokInfo": "<response><SesInfo>x</SesInfo><TokInfo>y</TokInfo></response>",
            "/api/device/basic_information": "<response><devicename>H155-381</devicename></response>",
            "/": "<title>Home</title>"}))
        self.assertEqual(fp["entryId"], "ksa_huawei_brovi_5g_cpe")
        self.assertIn("H155-381", fp["modelHint"])
        self.assertIn("HiLink basic_information device name", fp["evidence"])

    def test_zte_and_huawei_ont_detection(self):
        fp = fingerprint("192.168.0.1", self.fake({
            "/goform/goform_get_cmd_process": '{"LD":"abc"}', "/": "<title>ZTE MC888</title>"}))
        self.assertEqual(fp["familyId"], "zte-cpe-ont")
        fp = fingerprint("192.168.100.1", self.fake({
            "/asp/GetRandCount.asp": "AbC123xYz", "/": "<title>OptiXstar HG8145X6</title>"}))
        self.assertEqual(fp["familyId"], "huawei-ont-ftth")
        self.assertEqual(fp["entryId"], "stc_huawei_hg8145x6")

    def test_detect_stops_at_high_confidence(self):
        seen = []
        def fn(address):
            seen.append(address)
            return {"address": address, "reachable": True, "familyId": "huawei-hilink-5g",
                    "confidence": "high", "candidates": [{}], "entryId": "x"}
        result = detect(fingerprint_fn=fn)
        self.assertEqual(len(seen), 1)
        self.assertFalse(result["needsManualSelection"])

    def test_public_address_rejected(self):
        with self.assertRaises(ModemError):
            fingerprint("8.8.8.8", self.fake({"/": "x"}))

    def test_default_route_precedes_registry(self):
        calls = []
        def fake(address):
            calls.append(address)
            return {"address": address, "reachable": True, "familyId": "zte-cpe-ont",
                    "confidence": "high", "entryId": None, "candidates": []}
        with patch.object(modem_adapters, "system_gateways", return_value=["10.20.30.1"]), \
             patch.object(modem_adapters, "fingerprint", side_effect=fake):
            result = modem_adapters.detect()
        self.assertEqual(calls, ["10.20.30.1"])
        self.assertEqual(result["best"]["address"], "10.20.30.1")
        self.assertEqual(result["checkedAddresses"], calls)

    def test_explicit_address_does_not_scan_other_gateways(self):
        calls = []
        def fake(address):
            calls.append(address)
            return {"address": address, "reachable": False}
        result = modem_adapters.detect(["10.20.30.1"], fake)
        self.assertEqual(calls, ["10.20.30.1"])
        self.assertIsNone(result["best"])

    def test_specific_model_wins_and_unknown_is_not_invented(self):
        fp = fingerprint("192.168.0.1", self.fake({
            "/goform/goform_get_cmd_process": '{"LD":"abc"}',
            "/": "<title>ZTE MC888 Pro</title>"}))
        self.assertEqual(fp["modelHint"], "MC888 Pro")
        fp = fingerprint("192.168.8.1", self.fake({
            "/api/webserver/SesTokInfo": "<response><SesInfo>x</SesInfo></response>",
            "/": "<title>Home gateway</title>"}))
        self.assertEqual(fp["modelHint"], "--")
        self.assertIsNone(fp["entryId"])
        self.assertTrue(fp["candidates"])

    def test_unreachable_host_stops_after_first_request(self):
        calls = []
        def fail(method, path, body=None, headers=None):
            calls.append(path)
            raise OSError("unreachable")
        fp = fingerprint("192.168.0.1", fail)
        self.assertFalse(fp["reachable"])
        self.assertEqual(calls, ["/"])

class AdapterTest(unittest.TestCase):
    def test_zte_password_only_login_verified(self):
        calls = []
        def call(method, path, body=None, headers=None):
            calls.append((method, path, body))
            if "cmd=LD" in path:
                return 200, {}, b'{"LD":"nonce-1"}'
            if method == "POST":
                expected = hashlib.sha256(b"my-passnonce-1").hexdigest()
                self.assertIn(expected.encode(), body)
                self.assertNotIn(b"username", body)
                return 200, {"Set-Cookie": "sid=1"}, b'{"result":"0"}'
            return 200, {}, b'{"wa_inner_version":"BD_TEST","network_type":"5G","signalbar":"4"}'
        a = ZteAdapter("192.168.0.1", "", "my-pass", "MC888", "password-only", call)
        self.assertTrue(a.login()["authenticated"])
        self.assertEqual(a.password, "")
        self.assertEqual(a.read()["firmware"], "BD_TEST")

    def test_zte_wrong_password_refused(self):
        def call(method, path, body=None, headers=None):
            if "cmd=LD" in path:
                return 200, {}, b'{"LD":"n"}'
            return 200, {}, b'{"result":"3"}'
        a = ZteAdapter("192.168.0.1", "", "wrong", "MC888", "password-only", call)
        with self.assertRaises(ModemError):
            a.login()

    def test_huawei_ont_login_verified(self):
        def call(method, path, body=None, headers=None):
            if path.startswith("/asp/GetRandCount"):
                return 200, {}, b"Rand1234"
            if path == "/login.cgi":
                self.assertIn(b"UserName=user", body)
                return 200, {"Set-Cookie": "sid=2"}, b"<html>ok</html>"
            return 200, {}, b"<html>Device V5R021C00 logout</html>"
        a = HuaweiOntAdapter("192.168.100.1", "user", "my-pass", "HG8145X6", call)
        self.assertTrue(a.login()["authenticated"])
        self.assertEqual(a.read()["firmware"], "V5R021C00")
        self.assertEqual(a.password, "")

if __name__ == "__main__":
    unittest.main()
