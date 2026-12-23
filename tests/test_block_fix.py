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
    def test_v9_one_row_per_post_all_user_networks(self):
        # V9 (2026-12-23): ONE network row per POST, every user network,
        # read-back per row. Combined all-rows POST was the 3.28.56
        # failure (firmware ignores later rows / verify missed).
        f = Fake(); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertIsNone(r["deviceGone"])
        self.assertEqual(r["payloadShape"], "hussein-all-rows")
        self.assertEqual(r["blockPath"], "wlan/multi-macfilter-settings")
        self.assertEqual(r["targetIndexes"], ["0", "1", "2"])
        self.assertEqual(len(f.posts), 1)  # his file: ALL rows, ONE POST
        self.assertEqual([r["Index"] for r in f.posts[0]], ["0", "1", "2"])
        for row in f.posts[0]:
            self.assertEqual(row["WifiMacFilterStatus"], "2")
            self.assertIn(MAC, row.values())
        self.assertIn("11:22:33:44:55:66", f.lists["0"])  # existing entry kept
        self.assertEqual(r["loginsDuringVerify"], 0)

    def test_grouped_device_blocks_macs_sequentially_one_at_a_time(self):
        # V9: one MAC fully across user networks before the next;
        # never 3 grouped MACs in one all-rows write (20:06 log).
        f = Fake(); a = adapter(f)
        other = "AA:BB:CC:DD:EE:00"
        r = a.set_blocked_many([MAC, other], True, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(r["macs"], [MAC, other])
        self.assertEqual(len(f.posts), 2)  # one all-rows POST per MAC
        self.assertTrue(all(len(rows) == 3 for rows in f.posts))
        for idx in ("0", "1", "2"):
            self.assertTrue({MAC, other} <= set(f.lists[idx]))

    def test_rows_without_wifissid_ignored_hussein_shape_applies(self):
        # Firmware that drops rebuilt rows lacking WifiSsid accepts the
        # all-rows-as-read shape on the first write.
        f = Fake(ignore_minimal=True); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=4)
        self.assertTrue(r["verified"]); self.assertEqual(r["payloadShape"], "hussein-all-rows")
        self.assertIn(MAC, f.lists["1"])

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
        self.assertEqual(len(f.posts), 1)  # stops at first unverified row
        self.assertEqual(e.exception.completed_rows, [])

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
        posted = [r for rows in f.posts for r in rows if r["Index"] == "1"][0]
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
    """V9: firewall list is READ for display union only, never written.
    The guessed security entry shape was silently ignored on the live
    H155 (2026-12-22 20:06, policy=2, list stayed empty)."""
    def test_wlan_rejected_no_firewall_fallback(self):
        f = SecurityFake(reject_wlan=True); a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=5)
        self.assertEqual(e.exception.code, "wlan_mac_filter_rejected")
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.switch_posts, [])

    def test_unknown_security_schema_irrelevant_wlan_only(self):
        f = SecurityFake(mode="unknown"); a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["blockPath"], "wlan/multi-macfilter-settings")
        self.assertEqual(f.sec_posts, []); self.assertIn(MAC, f.lists["1"])

    def test_allow_mode_security_never_flipped(self):
        f = SecurityFake(mode="allow"); f.sec_entries = ["11:22:33:44:55:66"]
        a = adapter(f)
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.sec_status, "1")
        self.assertIn(MAC, f.lists["1"])

    def test_schema_keys_include_list_item_fields(self):
        keys = HuaweiH155._schema_keys(
            {"MacFilterStatus": "2",
             "MacFilters": {"MacFilter": [{"ID": "1", "MacAddress": "x"}]}})
        self.assertIn("MacFilters.MacFilter[].MacAddress", keys)

    def test_stale_off_list_refused_not_activated(self):
        # V9: status 0 with old entries must not suddenly activate.
        f = Fake(); f.lists["1"] = ["11:22:33:44:55:66"]; f.status["1"] = "0"
        a = adapter(f)
        with self.assertRaises(ModemError) as e:
            a.set_blocked(MAC, True, verify_secs=5)
        self.assertEqual(e.exception.code, "mac_filter_stale_entries")

    def test_session_freeze_read_busy_during_write(self):
        f = Fake(); a = adapter(f); a.read_lock_timeout = 0.2
        held = threading.Event(); release = threading.Event()
        def hold():
            a._lock.acquire(); held.set(); release.wait(5); a._lock.release()
        t = threading.Thread(target=hold, daemon=True); t.start(); held.wait(2)
        try:
            self.assertTrue(a.busy)
            with self.assertRaises(ModemError) as e: a.read()
            self.assertEqual(e.exception.code, "modem_busy")
        finally:
            release.set(); t.join(2)
        self.assertFalse(a.busy)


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

    def test_unknown_schema_still_captures_skeleton(self):
        import tempfile, os, json
        f = SecurityFake(mode="unknown"); a = adapter(f)
        with tempfile.TemporaryDirectory() as d:
            a.security_template_path = os.path.join(d, "tpl.json")
            mf = a.mac_filter()
            self.assertEqual(mf["securityError"], "security_mac_filter_schema")
            saved = json.load(open(a.security_template_path))
            self.assertIn("SomethingElse", saved["schemaKeys"])

class PolicyMacfiltersT(unittest.TestCase):
    def test_empty_macfilters_read_policy2_block_via_wlan_only(self):
        # Live structure policy=2 + empty macfilters: read for display,
        # block writes WLAN rows only, firewall untouched.
        f = PolicyMacfiltersFake(); a = adapter(f)
        mf = a.mac_filter()
        self.assertEqual(mf["securityStatus"], "policy=2")
        self.assertEqual(mf["securityEntries"], 0)
        self.assertEqual(mf["securitySchemaKeys"], ["policy", "macfilters"])
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(r["payloadShape"], "hussein-all-rows")
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.policy, "2")
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"]); self.assertEqual(f.sec_posts, [])

    def test_manual_entry_recognized_for_display(self):
        f = PolicyMacfiltersFake(entries=[MAC]); a = adapter(f)
        mf = a.mac_filter()
        self.assertIn(MAC, mf["securityBlocked"])
        self.assertIn(MAC, mf["blocked"])  # union: never shows مسموح

    def test_policy_allow_never_written(self):
        f = PolicyMacfiltersFake(policy="1", entries=["11:22:33:44:55:66"])
        a = adapter(f)
        self.assertNotIn("11:22:33:44:55:66", a.mac_filter()["securityBlocked"])
        r = a.set_blocked(MAC, True, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.sec_posts, []); self.assertEqual(f.policy, "1")
        self.assertIn(MAC, f.lists["1"])

    def test_string_entries_recognized_for_display(self):
        f = PolicyMacfiltersFake(entries=[MAC], string_entries=True)
        a = adapter(f)
        self.assertIn(MAC, a.mac_filter()["securityBlocked"])

class V9PathT(unittest.TestCase):
    def test_block_one_row_posts_no_security_touch_fast(self):
        f = SecurityFake(); a = adapter(f)
        t0 = time.time()
        r = a.set_blocked(MAC, True, verify_secs=40)
        self.assertTrue(r["verified"])
        self.assertEqual(len(f.posts), 1)               # all rows, one POST
        self.assertEqual(len(f.posts[0]), 3)
        self.assertEqual(f.sec_posts, [])               # firewall never touched
        self.assertLess(time.time() - t0, 2)

    def test_unblock_wlan_only_firewall_entry_stays_visible(self):
        # Manual firewall entry is not removed by NetPro (V9); union
        # read keeps showing it blocked instead of a false مسموح.
        f = PolicyMacfiltersFake(entries=[MAC]); f.lists["1"] = [MAC]; f.status["1"] = "2"
        a = adapter(f)
        r = a.set_blocked(MAC, False, verify_secs=5)
        self.assertTrue(r["verified"])
        self.assertEqual(f.lists["1"], []); self.assertEqual(f.sec_posts, [])
        self.assertIn(MAC, a.mac_filter()["blocked"])

if __name__ == "__main__":
    unittest.main()

class HusseinSerializationT(unittest.TestCase):
    def test_empty_slots_self_closing_like_xmltodict(self):
        # huawei-lte-api parses empty elements as None and xmltodict
        # unparses them self-closing; NetPro sent <tag></tag>.
        from huawei_h155 import _body
        body = _body({"Ssids": {"Ssid": [{"Index": "0",
                       "WifiMacFilterMac0": MAC, "wifihostname0": ""}]}}).decode()
        self.assertIn("<wifihostname0/>", body)
        self.assertNotIn("</wifihostname0>", body)
        self.assertIn('encoding="utf-8"', body)

    def test_token_one_two_queue(self):
        # Modem may answer POSTs with Tokenone/Tokentwo pair; library
        # queues both and pops head on next POST. NetPro ignored them.
        f = Fake(); a = adapter(f)
        a._finish(200, {"__RequestVerificationTokenone": "t1",
                        "__RequestVerificationTokentwo": "t2"},
                  b"<response>OK</response>")
        self.assertEqual(a._tokens[-2:], ["t1", "t2"])
