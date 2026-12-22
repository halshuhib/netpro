"""Simulation tests for the 2026-12-22 block fix. No real modem."""
import sys, threading, time, unittest
import xml.etree.ElementTree as ET
sys.path.insert(0, "agent")
from huawei_h155 import HuaweiH155, ModemError, scram_proof

MAC = "AA:BB:CC:DD:EE:FF"

class Fake:
    """2.4 idx0 (other device blocked), 5G idx1 (phone), guest idx2.
    ignore_minimal: firmware silently drops rows without WifiSsid.
    ignore_all: drops every write. drop_after_post: modem vanishes."""
    def __init__(self, ignore_minimal=False, ignore_all=False, drop_after_post=False):
        self.lists = {"0": ["11:22:33:44:55:66"], "1": [], "2": []}
        self.status = {"0": "2", "1": "0", "2": "0"}
        self.posts = []; self.logins = 0
        self.ignore_minimal = ignore_minimal; self.ignore_all = ignore_all
        self.drop_after_post = drop_after_post; self.gone = False
    def __call__(self, method, path, body, headers):
        def x(v): return 200, {"Set-Cookie": "SessionID=t", "__RequestVerificationToken": "tok2"}, v.encode()
        if self.gone and not path.endswith("SesTokInfo"):
            raise OSError("modem restarting")
        if path.endswith("SesTokInfo"):
            if self.gone: raise OSError("modem restarting")
            return x("<response><SesInfo>SessionID=t</SesInfo><TokInfo>tok</TokInfo></response>")
        if path.endswith("challenge_login"):
            self.logins += 1
            self.first = ET.fromstring(body).findtext("firstnonce")
            return x("<response><salt>00112233</salt><iterations>100</iterations><servernonce>server123</servernonce></response>")
        if path.endswith("authentication_login"):
            proof, sig = scram_proof("new-secret", bytes.fromhex("00112233"), 100, self.first, "server123")
            return x("<response><serversignature>%s</serversignature></response>" % sig)
        if path.endswith("state-login"):
            return x("<response><State>0</State><Username>admin</Username></response>")
        if path.endswith("host-list"):
            host = "" if MAC in self.lists["1"] and self.status["1"] == "2" else (
                "<Host><HostName>Phone</HostName><IpAddress>192.168.8.4</IpAddress>"
                "<MacAddress>%s</MacAddress><AssociatedSsid>Home_5G</AssociatedSsid></Host>" % MAC)
            return x("<response><Hosts>%s</Hosts></response>" % host)
        if path.endswith("multi-basic-settings"):
            return x("""<response><Ssids>
            <Ssid><Index>0</Index><WifiEnable>1</WifiEnable><WifiSsid>Home</WifiSsid><wifiisguestnetwork>0</wifiisguestnetwork></Ssid>
            <Ssid><Index>1</Index><WifiEnable>1</WifiEnable><WifiSsid>Home_5G</WifiSsid><wifiisguestnetwork>0</wifiisguestnetwork></Ssid>
            <Ssid><Index>2</Index><WifiEnable>1</WifiEnable><WifiSsid>Guest</WifiSsid><wifiisguestnetwork>1</wifiisguestnetwork></Ssid>
            </Ssids></response>""")
        if path.endswith("multi-macfilter-settings"):
            if method == "POST":
                rows = ET.fromstring(body).findall("./Ssids/Ssid")
                self.posts.append([{c.tag: c.text for c in r} for r in rows])
                for r in rows:
                    if self.ignore_all: continue
                    if self.ignore_minimal and r.findtext("WifiSsid") is None: continue
                    idx = r.findtext("Index")
                    self.lists[idx] = [r.findtext("WifiMacFilterMac%d" % i) for i in range(10)
                                       if r.findtext("WifiMacFilterMac%d" % i)]
                    self.status[idx] = r.findtext("WifiMacFilterStatus") or "0"
                if self.drop_after_post: self.gone = True
                return x("<response>OK</response>")
            body_rows = "".join(
                "<Ssid><Index>%s</Index><WifiSsid>%s</WifiSsid><WifiMacFilterStatus>%s</WifiMacFilterStatus>%s</Ssid>" % (
                    idx, {"0": "Home", "1": "Home_5G", "2": "Guest"}[idx], self.status[idx],
                    "".join("<WifiMacFilterMac%d>%s</WifiMacFilterMac%d><wifihostname%d>dev</wifihostname%d>"
                            % (i, m, i, i, i) for i, m in enumerate(macs)))
                for idx, macs in self.lists.items())
            return x("<response><Ssids>%s</Ssids></response>" % body_rows)
        return x("<error><code>100002</code><message>unsupported</message></error>")

def adapter(f):
    a = HuaweiH155("192.168.8.1", "admin", "new-secret", f); a.login(); return a

class BlockFixT(unittest.TestCase):
    def test_minimal_documented_payload_and_device_gone(self):
        f = Fake(); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertTrue(r["deviceGone"])
        self.assertEqual(r["payloadShape"], "minimal")
        self.assertEqual(r["targetIndexes"], ["1"])
        row = f.posts[0][0]
        self.assertEqual(set(row), {"Index", "WifiMacFilterStatus", "WifiMacFilterMac0", "wifihostname0"})
        self.assertEqual(row["WifiMacFilterStatus"], "2")
        self.assertEqual(row["wifihostname0"], "Phone")   # hostname sent, not blank
        self.assertEqual(f.lists["0"], ["11:22:33:44:55:66"])  # other network intact
        self.assertEqual(r["loginsDuringVerify"], 0)       # no login churn

    def test_grouped_device_blocks_all_wifi_macs_in_one_write(self):
        f = Fake(); a = adapter(f)
        other = "AA:BB:CC:DD:EE:00"
        r = a.set_blocked_many([MAC, other], True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(r["macs"], [MAC, other])
        self.assertEqual(len(f.posts), 1)
        self.assertEqual(set(f.lists["1"]), {MAC, other})

    def test_silent_ignore_falls_back_to_full_row(self):
        f = Fake(ignore_minimal=True); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=4)
        self.assertTrue(r["verified"]); self.assertEqual(r["payloadShape"], "full")
        self.assertEqual(f.lists["1"], [MAC]); self.assertEqual(len(f.posts), 2)

    def test_status0_stale_mac_is_not_blocked_and_unblock_verifies(self):
        f = Fake(); f.lists["1"] = [MAC]; f.status["1"] = "0"
        a = adapter(f)
        self.assertNotIn(MAC, a.mac_filter()["blocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"])

    def test_both_shapes_ignored_is_pending_not_false_success(self):
        f = Fake(ignore_all=True); a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=3)
        self.assertEqual(e.exception.code, "verify_pending")
        self.assertEqual(len(f.posts), 2)  # tried both shapes, claimed nothing

    def test_modem_vanishes_no_blind_rewrite(self):
        f = Fake(drop_after_post=True); a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=3)
        self.assertEqual(e.exception.code, "verify_pending")
        self.assertEqual(len(f.posts), 1)  # unknown outcome: never rewrite

    def test_read_during_write_is_busy_not_racing(self):
        f = Fake(); a = adapter(f); a.read_lock_timeout = 0.2
        held = threading.Event(); release = threading.Event()
        def hold():
            a._lock.acquire(); held.set(); release.wait(5); a._lock.release()
        t = threading.Thread(target=hold, daemon=True); t.start(); held.wait(2)
        try:
            t0 = time.time()
            with self.assertRaises(ModemError) as e: a.mac_filter()
            self.assertEqual(e.exception.code, "modem_busy")
            self.assertLess(time.time() - t0, 2)
        finally:
            release.set(); t.join(2)

class SecurityFake(Fake):
    """Firewall LAN MAC filter (security/mac-filter) + firewall switch.
    mode: slots | container | unknown | allow | ignore"""
    def __init__(self, mode="slots", switch="1", **kw):
        super().__init__(**kw)
        self.mode = mode; self.switch = switch
        self.sec_entries = ["11:22:33:44:55:66"] if mode == "container" else []
        self.sec_status = "1" if mode == "allow" else "2"
        self.sec_posts = []; self.switch_posts = []
    def __call__(self, method, path, body, headers):
        def x(v): return 200, {"Set-Cookie": "SessionID=t", "__RequestVerificationToken": "tok2"}, v.encode()
        if path.endswith("security/firewall-switch"):
            if method == "POST":
                root = ET.fromstring(body)
                self.switch_posts.append({c.tag: c.text for c in root})
                self.switch = root.findtext("firewallmacfilterswitch") or self.switch
                return x("<response>OK</response>")
            return x("<response><FirewallMainSwitch>1</FirewallMainSwitch>"
                     "<FirewallIPFilterSwitch>1</FirewallIPFilterSwitch>"
                     "<firewallmacfilterswitch>%s</firewallmacfilterswitch></response>" % self.switch)
        if path.endswith("security/mac-filter"):
            if method == "POST":
                root = ET.fromstring(body)
                self.sec_posts.append(body.decode())
                if self.mode != "ignore":
                    self.sec_status = root.findtext("MacFilterStatus") or self.sec_status
                    if self.mode == "container":
                        self.sec_entries = [e.findtext("MacAddress") for e in
                                            root.findall("./MacFilters/MacFilter")]
                    else:
                        self.sec_entries = [root.findtext("MacFilterMac%d" % i) for i in range(10)
                                            if root.findtext("MacFilterMac%d" % i)]
                return x("<response>OK</response>")
            if self.mode == "unknown":
                return x("<response><SomethingElse>1</SomethingElse></response>")
            if self.mode == "container":
                rows = "".join("<MacFilter><ID>%d</ID><MacAddress>%s</MacAddress>"
                               "<HostName>old</HostName></MacFilter>" % (i + 1, m)
                               for i, m in enumerate(self.sec_entries))
                return x("<response><MacFilterStatus>%s</MacFilterStatus>"
                         "<MacFilters>%s</MacFilters></response>" % (self.sec_status, rows))
            slots = "".join("<MacFilterMac%d>%s</MacFilterMac%d>" % (i, m, i)
                            for i, m in enumerate(self.sec_entries))
            slots += "".join("<MacFilterMac%d></MacFilterMac%d>" % (i, i)
                             for i in range(len(self.sec_entries), 10))
            return x("<response><MacFilterStatus>%s</MacFilterStatus>%s</response>"
                     % (self.sec_status, slots))
        return super().__call__(method, path, body, headers)

class SecurityBlockT(unittest.TestCase):
    def test_security_slots_block_first_no_wlan_write(self):
        f = SecurityFake(); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "security/mac-filter")
        self.assertEqual(f.sec_entries, [MAC]); self.assertEqual(f.posts, [])
        self.assertIn(MAC, a.mac_filter()["blocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(f.sec_entries, [])
        self.assertNotIn(MAC, a.mac_filter()["blocked"])

    def test_security_container_preserves_existing_entries(self):
        f = SecurityFake(mode="container"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_entries, ["11:22:33:44:55:66", MAC])
        self.assertIn("<ID>2</ID>", f.sec_posts[0])

    def test_unknown_security_schema_falls_back_to_wlan(self):
        f = SecurityFake(mode="unknown"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["securityError"], "security_mac_filter_schema")
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.lists["1"], [MAC])

    def test_allow_mode_never_flipped_falls_back_to_wlan(self):
        f = SecurityFake(mode="allow"); f.sec_entries = ["11:22:33:44:55:66"]
        a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.sec_status, "1")
        self.assertEqual(f.lists["1"], [MAC])

    def test_security_silent_ignore_falls_back_to_wlan(self):
        f = SecurityFake(mode="ignore"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=3)
        self.assertTrue(r["verified"])
        self.assertEqual(r["securityError"], "security_verify_pending")
        self.assertEqual(f.lists["1"], [MAC])

    def test_empty_container_uses_learned_template(self):
        # Manual entry once (seen on a read) teaches the entry structure;
        # after it is removed the empty list must still be writable.
        f = SecurityFake(mode="container"); a = adapter(f)
        a.mac_filter()  # learns template from the existing entry
        f.sec_entries = []
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "security/mac-filter")
        self.assertEqual(f.sec_entries, [MAC])

    def test_empty_container_without_template_reports_schema_keys(self):
        f = SecurityFake(mode="container"); f.sec_entries = []
        a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertEqual(r["securityError"], "security_mac_filter_schema")
        self.assertIn("MacFilters", r["securitySchemaKeys"])
        self.assertEqual(r["securityStatus"], "MacFilterStatus=2")
        self.assertEqual(f.sec_posts, [])

    def test_schema_keys_include_list_item_fields(self):
        keys = HuaweiH155._schema_keys(
            {"MacFilterStatus": "2",
             "MacFilters": {"MacFilter": [{"ID": "1", "MacAddress": "x"}]}})
        self.assertIn("MacFilters.MacFilter[].MacAddress", keys)

    def test_firewall_mac_switch_turned_on_preserving_others(self):
        f = SecurityFake(switch="0"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(r["firewallMacSwitch"], "turned-on")
        self.assertEqual(f.switch_posts[0]["FirewallIPFilterSwitch"], "1")
        self.assertEqual(f.switch_posts[0]["firewallmacfilterswitch"], "1")


class GenericSecurityFake(SecurityFake):
    """Unknown field names + mode encoding, as the live H155 may use."""
    def __call__(self, method, path, body, headers):
        def x(v): return 200, {"Set-Cookie": "SessionID=t", "__RequestVerificationToken": "tok2"}, v.encode()
        if path.endswith("security/mac-filter"):
            if method == "POST":
                root = ET.fromstring(body)
                self.sec_posts.append(body.decode())
                self.sec_entries = [e.findtext("DeviceMac") for e in
                                    root.findall("./LanFilter/Entry")]
                return x("<response>OK</response>")
            rows = "".join("<Entry><Seq>%d</Seq><DeviceMac>%s</DeviceMac>"
                           "<Label>old</Label></Entry>" % (i + 1, m)
                           for i, m in enumerate(self.sec_entries))
            return x("<response><LanFilterMode>deny</LanFilterMode>"
                     "<LanFilter>%s</LanFilter></response>" % rows)
        return super().__call__(method, path, body, headers)

class GenericCaptureT(unittest.TestCase):
    def test_generic_names_and_mode_recognized_and_learned(self):
        import tempfile, os, json
        f = GenericSecurityFake(mode="container"); a = adapter(f)
        with tempfile.TemporaryDirectory() as d:
            a.security_template_path = os.path.join(d, "tpl.json")
            mf = a.mac_filter()
            self.assertIn("11:22:33:44:55:66", mf["securityBlocked"])
            self.assertEqual(mf["securityStatus"], "LanFilterMode=deny")
            self.assertTrue(mf["securityTemplateLearned"])
            saved = json.load(open(a.security_template_path))
            self.assertEqual(saved["outer"], "LanFilter")
            self.assertEqual(saved["macField"], "DeviceMac")
            self.assertNotIn("11:22:33:44:55:66", json.dumps(saved))
            f.sec_entries = []
            r = a.set_blocked(MAC, True, verify_secs=5)
            self.assertTrue(r["verified"])
            self.assertEqual(f.sec_entries, [MAC])

    def test_unknown_schema_still_captures_skeleton(self):
        import tempfile, os, json
        f = SecurityFake(mode="unknown"); a = adapter(f)
        with tempfile.TemporaryDirectory() as d:
            a.security_template_path = os.path.join(d, "tpl.json")
            mf = a.mac_filter()  # WLAN fallback; security error surfaced
            self.assertEqual(mf["securityError"], "security_mac_filter_schema")
            saved = json.load(open(a.security_template_path))
            self.assertIn("SomethingElse", saved["schemaKeys"])

if __name__ == "__main__":
    unittest.main()
