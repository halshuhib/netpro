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
    def __init__(self, ignore_minimal=False, ignore_all=False, drop_after_post=False, reject_wlan=False):
        self.lists = {"0": ["11:22:33:44:55:66"], "1": [], "2": []}
        self.status = {"0": "2", "1": "0", "2": "0"}
        self.posts = []; self.logins = 0
        self.ignore_minimal = ignore_minimal; self.ignore_all = ignore_all
        self.drop_after_post = drop_after_post; self.gone = False
        self.reject_wlan = reject_wlan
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
            if method == "POST" and self.reject_wlan:
                self.posts.append([])
                return x("<error><code>9003</code><message>rejected</message></error>")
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
    def test_hussein_all_rows_payload_fast_path(self):
        # Hussein's proven h155_381_gui.py shape: every Ssid row posted
        # exactly as read, only the target row mutated (status=2, MAC in
        # first empty slot), no fields added or stripped.
        f = Fake(); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertIsNone(r["deviceGone"])  # no device-gone wait
        self.assertEqual(r["payloadShape"], "hussein-all-rows")
        self.assertEqual(r["blockPath"], "wlan/multi-macfilter-settings")
        self.assertEqual(r["targetIndexes"], ["1"])
        rows = f.posts[0]
        self.assertEqual([row["Index"] for row in rows], ["0", "1", "2"])
        row = rows[1]
        self.assertEqual(row["WifiSsid"], "Home_5G")      # row as read
        self.assertEqual(row["WifiMacFilterStatus"], "2")
        self.assertEqual(row["WifiMacFilterMac0"], MAC)
        self.assertNotIn("wifihostname0", row)             # nothing added
        self.assertEqual(rows[0]["WifiMacFilterMac0"], "11:22:33:44:55:66")
        self.assertEqual(f.lists["0"], ["11:22:33:44:55:66"])  # other network intact
        self.assertEqual(r["loginsDuringVerify"], 0)       # no login churn

    def test_grouped_device_blocks_all_wifi_macs_in_one_write(self):
        f = Fake(); a = adapter(f)
        other = "AA:BB:CC:DD:EE:00"
        r = a.set_blocked_many([MAC, other], True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(r["macs"], [MAC, other])
        self.assertEqual(len(f.posts), 1)
        self.assertEqual(set(f.lists["1"]), {MAC, other})

    def test_rows_without_wifissid_ignored_hussein_shape_applies(self):
        # Firmware that drops rebuilt rows lacking WifiSsid accepts the
        # all-rows-as-read shape on the first write.
        f = Fake(ignore_minimal=True); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=4)
        self.assertTrue(r["verified"]); self.assertEqual(r["payloadShape"], "hussein-all-rows")
        self.assertEqual(f.lists["1"], [MAC]); self.assertEqual(len(f.posts), 1)

    def test_status0_stale_mac_is_not_blocked_and_unblock_verifies(self):
        f = Fake(); f.lists["1"] = [MAC]; f.status["1"] = "0"
        a = adapter(f)
        self.assertNotIn(MAC, a.mac_filter()["blocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"])

    def test_write_ignored_is_pending_not_false_success(self):
        # Fast path: ONE write + ONE read-back. A silently ignored write
        # is an explicit failure (read-back unchanged), never success,
        # and no extra payload shapes are tried.
        f = Fake(ignore_all=True); a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=1)
        self.assertEqual(e.exception.code, "verify_pending")
        self.assertEqual(len(f.posts), 1)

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

class HusseinGuiShapeT(unittest.TestCase):
    def test_lowercase_slot12_entry_seen_and_unblocked(self):
        # Entry written by Hussein's GUI in lowercase slot 12 must be
        # visible to NetPro read-back and removable by unblock.
        f = Fake(); a = adapter(f)
        orig = f.__call__; state = {"cleared": False}
        def transport(method, path, body, headers):
            if method == "POST" and path.endswith("multi-macfilter-settings"):
                state["cleared"] = True
            if method == "GET" and path.endswith("multi-macfilter-settings") and not state["cleared"]:
                rows = ("<Ssid><Index>0</Index><WifiSsid>Home</WifiSsid>"
                        "<WifiMacFilterStatus>0</WifiMacFilterStatus></Ssid>"
                        "<Ssid><Index>1</Index><WifiSsid>Home_5G</WifiSsid>"
                        "<WifiMacFilterStatus>2</WifiMacFilterStatus>"
                        "<wifimacfiltermac12>%s</wifimacfiltermac12></Ssid>"
                        "<Ssid><Index>2</Index><WifiSsid>Guest</WifiSsid>"
                        "<WifiMacFilterStatus>0</WifiMacFilterStatus></Ssid>" % MAC)
                return 200, {"Set-Cookie": "SessionID=t",
                             "__RequestVerificationToken": "tok2"}, (
                    "<response><Ssids>%s</Ssids></response>" % rows).encode()
            return orig(method, path, body, headers)
        a.transport = transport
        self.assertIn(MAC, a.mac_filter()["wlanBlocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"])
        posted = f.posts[0][1]
        self.assertIn("wifimacfiltermac12", posted)
        self.assertFalse(posted.get("wifimacfiltermac12"))  # cleared to empty
        self.assertEqual(posted["WifiMacFilterStatus"], "2")  # GUI: status untouched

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
    def test_wlan_rejected_security_slots_fallback(self):
        f = SecurityFake(reject_wlan=True); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "security/mac-filter")
        self.assertEqual(f.sec_entries, [MAC])
        self.assertIn(MAC, a.mac_filter()["blocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(f.sec_entries, [])
        self.assertNotIn(MAC, a.mac_filter()["blocked"])

    def test_security_container_preserves_existing_entries(self):
        f = SecurityFake(mode="container", reject_wlan=True); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_entries, ["11:22:33:44:55:66", MAC])
        self.assertIn("<ID>2</ID>", f.sec_posts[0])

    def test_unknown_security_schema_irrelevant_wlan_proven_first(self):
        f = SecurityFake(mode="unknown"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "wlan/multi-macfilter-settings")
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.lists["1"], [MAC])

    def test_allow_mode_never_flipped_falls_back_to_wlan(self):
        f = SecurityFake(mode="allow"); f.sec_entries = ["11:22:33:44:55:66"]
        a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.sec_status, "1")
        self.assertEqual(f.lists["1"], [MAC])

    def test_wlan_rejected_and_security_ignored_is_pending(self):
        f = SecurityFake(mode="ignore", reject_wlan=True); a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=2)
        self.assertEqual(e.exception.code, "verify_pending")
        self.assertEqual(e.exception.security_error, "security_verify_pending")
        self.assertEqual(f.lists["1"], [])

    def test_empty_container_uses_learned_template(self):
        # Manual entry once (seen on a read) teaches the entry structure;
        # after it is removed the empty list must still be writable.
        f = SecurityFake(mode="container", reject_wlan=True); a = adapter(f)
        a.mac_filter()  # learns template from the existing entry
        f.sec_entries = []
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "security/mac-filter")
        self.assertEqual(f.sec_entries, [MAC])

    def test_empty_container_without_template_reports_schema_keys(self):
        f = SecurityFake(mode="container", reject_wlan=True); f.sec_entries = []
        a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=5)
        self.assertEqual(e.exception.code, "verify_pending")
        self.assertEqual(e.exception.security_error, "security_mac_filter_schema")
        self.assertIn("MacFilters", e.exception.schema_keys)
        self.assertEqual(e.exception.security_status, "MacFilterStatus=2")
        self.assertEqual(f.sec_posts, [])

    def test_schema_keys_include_list_item_fields(self):
        keys = HuaweiH155._schema_keys(
            {"MacFilterStatus": "2",
             "MacFilters": {"MacFilter": [{"ID": "1", "MacAddress": "x"}]}})
        self.assertIn("MacFilters.MacFilter[].MacAddress", keys)

    def test_firewall_mac_switch_turned_on_preserving_others(self):
        f = SecurityFake(switch="0", reject_wlan=True); a = adapter(f)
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
            f.sec_entries = []; f.reject_wlan = True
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

class PolicyMacfiltersFake(SecurityFake):
    """Live H155-381 structure from Hussein's 2026-12-22 log:
    <policy>2</policy><macfilters/> empty, entries as
    macfilters/macfilter/{macaddress,hostname}."""
    def __init__(self, policy="2", entries=None, string_entries=False, **kw):
        super().__init__(mode="container", **kw)
        self.policy = policy
        self.sec_entries = list(entries or [])
        self.string_entries = string_entries
    def __call__(self, method, path, body, headers):
        def x(v): return 200, {"Set-Cookie": "SessionID=t", "__RequestVerificationToken": "tok2"}, v.encode()
        if path.endswith("security/mac-filter"):
            if method == "POST":
                root = ET.fromstring(body)
                self.sec_posts.append(body.decode())
                self.policy = root.findtext("policy") or self.policy
                if self.string_entries:
                    self.sec_entries = [e.text for e in
                                        root.findall("./macfilters/macfilter") if e.text]
                else:
                    self.sec_entries = [e.findtext("macaddress") for e in
                                        root.findall("./macfilters/macfilter")
                                        if e.findtext("macaddress")]
                return x("<response>OK</response>")
            if self.string_entries:
                rows = "".join("<macfilter>%s</macfilter>" % m
                               for m in self.sec_entries)
            else:
                rows = "".join("<macfilter><macaddress>%s</macaddress>"
                               "<hostname>old</hostname></macfilter>" % m
                               for m in self.sec_entries)
            return x("<response><policy>%s</policy>"
                     "<macfilters>%s</macfilters></response>"
                     % (self.policy, rows))
        return super().__call__(method, path, body, headers)

class PolicyMacfiltersT(unittest.TestCase):
    def test_empty_macfilters_block_and_unblock_without_template(self):
        # The exact v3.28.53 live failure: policy+empty macfilters,
        # templateLearned=False, write refused as schema. Now the entry
        # is built in lowercase naming, policy preserved, read-back proves.
        f = PolicyMacfiltersFake(reject_wlan=True); a = adapter(f)
        mf = a.mac_filter()
        self.assertEqual(mf["securityStatus"], "policy=2")
        self.assertEqual(mf["securityEntries"], 0)
        self.assertFalse(mf["securityTemplateLearned"])
        self.assertEqual(mf["securitySchemaKeys"], ["policy", "macfilters"])
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "security/mac-filter")
        self.assertEqual(f.sec_entries, [MAC]); self.assertEqual(f.policy, "2")
        self.assertIn("<macaddress>%s</macaddress>" % MAC, f.sec_posts[0])
        self.assertIn(MAC, a.mac_filter()["blocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(f.sec_entries, [])
        self.assertEqual(f.policy, "2")  # deny mode preserved, not flipped

    def test_manual_entry_recognized_and_template_learned(self):
        import tempfile, os, json
        f = PolicyMacfiltersFake(entries=[MAC]); a = adapter(f)
        with tempfile.TemporaryDirectory() as d:
            a.security_template_path = os.path.join(d, "tpl.json")
            mf = a.mac_filter()
            self.assertIn(MAC, mf["securityBlocked"])
            self.assertTrue(mf["securityTemplateLearned"])
            saved = json.load(open(a.security_template_path))
            self.assertEqual(saved["outer"], "macfilters")
            self.assertEqual(saved["inner"], "macfilter")
            self.assertEqual(saved["macField"], "macaddress")
            self.assertNotIn(MAC, json.dumps(saved))
            f.sec_entries = []; f.reject_wlan = True  # removed manually
            mf = a.mac_filter()
            self.assertTrue(mf["securityTemplateLearned"])
            r = a.set_blocked(MAC, True, verify_secs=5)
            self.assertTrue(r["verified"]); self.assertEqual(f.sec_entries, [MAC])

    def test_policy_allow_never_written_falls_back_to_wlan(self):
        f = PolicyMacfiltersFake(policy="1", entries=["11:22:33:44:55:66"])
        a = adapter(f)
        self.assertNotIn("11:22:33:44:55:66", a.mac_filter()["securityBlocked"])
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.policy, "1")
        self.assertEqual(f.lists["1"], [MAC])

    def test_string_entries_recognized_and_unblocked(self):
        f = PolicyMacfiltersFake(entries=[MAC], string_entries=True)
        a = adapter(f)
        self.assertIn(MAC, a.mac_filter()["securityBlocked"])
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(f.sec_entries, [])

if __name__ == "__main__":
    unittest.main()


class FastPathT(unittest.TestCase):
    def test_block_is_one_write_one_readback_no_security_touch(self):
        f = SecurityFake(); a = adapter(f)
        gets = {"n": 0}
        orig = f.__call__
        def transport(method, path, body, headers):
            if method == "GET" and path.endswith("multi-macfilter-settings"):
                gets["n"] += 1
            return orig(method, path, body, headers)
        a.transport = transport
        t0 = time.time()
        r = a.set_blocked(MAC, True, verify_secs=40)
        self.assertTrue(r["verified"])
        self.assertEqual(len(f.posts), 1)          # one direct write
        self.assertEqual(gets["n"], 2)             # initial read + ONE read-back
        self.assertEqual(f.sec_posts, [])          # firewall untouched on success
        self.assertLess(time.time() - t0, 2)       # no polling / gone-wait

    def test_unblock_removes_firewall_entry_only_if_present(self):
        f = PolicyMacfiltersFake(entries=[MAC]); f.lists["1"] = [MAC]; f.status["1"] = "2"
        a = adapter(f)
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.lists["1"], []); self.assertEqual(f.sec_entries, [])
        # Second unblock: nothing anywhere, no security write needed.
        n = len(f.sec_posts)
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(len(f.sec_posts), n)
