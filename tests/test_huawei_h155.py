import hashlib,hmac,os,sys,unittest
import xml.etree.ElementTree as ET
sys.path.insert(0,os.path.join(os.path.dirname(__file__),"..","agent"))
from huawei_h155 import HuaweiH155,ModemError,scram_proof

class Fake:
    def __init__(self): self.guest="0"; self.fail_write=False; self.calls=[]
    def __call__(self,method,path,body,headers):
        self.calls.append((method,path,body,headers))
        def x(s): return 200,{"Set-Cookie":"SessionID=test; Path=/","__RequestVerificationToken":"tok2"},s.encode()
        if path.endswith("SesTokInfo"): return x("<response><SesInfo>SessionID=test</SesInfo><TokInfo>tok</TokInfo></response>")
        if path.endswith("challenge_login"):
            root=ET.fromstring(body); self.first=root.findtext("firstnonce")
            return x("<response><salt>00112233</salt><iterations>100</iterations><servernonce>server123</servernonce></response>")
        if path.endswith("authentication_login"):
            proof,sig=scram_proof("new-secret",bytes.fromhex("00112233"),100,self.first,"server123")
            root=ET.fromstring(body); assert root.findtext("clientproof")==proof
            return x("<response><serversignature>%s</serversignature></response>"%sig)
        if path.endswith("state-login"): return x("<response><State>0</State><Username>admin</Username></response>")
        if path.endswith("basic_information"): return x("<response><DeviceName>H155-381</DeviceName><SoftwareVersion>test</SoftwareVersion><Imei>secret</Imei></response>")
        if path.endswith("monitoring/status"): return x("<response><ConnectionStatus>901</ConnectionStatus><SignalIcon>5</SignalIcon></response>")
        if path.endswith("multi-basic-settings") and method=="GET":
            return x("""<response><Ssids>
            <Ssid><Index>0</Index><WifiEnable>1</WifiEnable><WifiSsid>Home</WifiSsid><WifiWpapsk>main-secret</WifiWpapsk><wifiisguestnetwork>0</wifiisguestnetwork></Ssid>
            <Ssid><Index>1</Index><WifiEnable>%s</WifiEnable><WifiSsid>Guest</WifiSsid><WifiWpapsk>guest-secret</WifiWpapsk><wifiisguestnetwork>1</wifiisguestnetwork></Ssid>
            </Ssids></response>"""%self.guest)
        if path.endswith("multi-basic-settings"):
            assert b"secret" not in body
            if self.fail_write: return x("<error><code>100002</code><message>no</message></error>")
            root=ET.fromstring(body)
            for s in root.findall("./Ssids/Ssid"):
                if s.findtext("wifiisguestnetwork")=="1": self.guest=s.findtext("WifiEnable")
            return x("<response>OK</response>")
        if path.endswith("logout"): return x("<response>OK</response>")
        return x("<error><code>100002</code><message>unsupported</message></error>")

class T(unittest.TestCase):
    def test_login_read_redacted_and_guest_toggle(self):
        f=Fake(); a=HuaweiH155("192.168.8.1","admin","new-secret",f)
        self.assertTrue(a.login()["authenticated"])
        r=a.read(); self.assertEqual(r["model"],"H155-381")
        self.assertNotIn("secret",str(r)); self.assertNotIn("Imei",str(r))
        self.assertTrue(a.set_guest(True)["verified"]); self.assertEqual(f.guest,"1")
        self.assertFalse(a.set_guest(True)["changed"])
        self.assertTrue(a.set_guest(False)["verified"]); self.assertEqual(f.guest,"0")
        a.logout(); self.assertEqual(a.password,"")
    def test_rename_preserves_keys_and_verifies(self):
        f=Fake(); names={"0":"Home","1":"Guest"}; writes=[]
        def transport(method,path,body,headers):
            if path.endswith("multi-basic-settings"):
                if method=="POST":
                    root=ET.fromstring(body); writes.append(root)
                    for row in root.findall("./Ssids/Ssid"):
                        names[row.findtext("Index")]=row.findtext("WifiSsid")
                    return 200,{},b"<response>OK</response>"
                status,h,data=f(method,path,body,headers)
                root=ET.fromstring(data)
                for row in root.findall("./Ssids/Ssid"):
                    row.find("WifiSsid").text=names[row.findtext("Index")]
                return status,h,ET.tostring(root)
            return f(method,path,body,headers)
        a=HuaweiH155("192.168.8.1","admin","new-secret",transport); a.login()
        self.assertTrue(a.rename_wifi("0","New Home")["verified"])
        self.assertEqual(names["0"],"New Home")
        self.assertEqual(writes[0].findtext("./Ssids/Ssid/WifiWpapsk"),"main-secret")
        self.assertNotIn("main-secret",str(a.read()))
    def test_rename_refuses_masked_keys_and_invalid_names(self):
        f=Fake()
        def masked(method,path,body,headers):
            status,h,data=f(method,path,body,headers)
            if method=="GET" and path.endswith("multi-basic-settings"):
                data=data.replace(b"main-secret",b"********")
            return status,h,data
        a=HuaweiH155("192.168.8.1","admin","new-secret",masked); a.login()
        for name in ("x"*33,"bad\nname"," New "):
            with self.assertRaises(ModemError): a.rename_wifi("0",name)
        with self.assertRaises(ModemError) as e: a.rename_wifi("0","New")
        self.assertEqual(e.exception.code,"credentials_unavailable")
        self.assertFalse(any(m=="POST" and p.endswith("multi-basic-settings") for m,p,_,_ in f.calls))
    def test_public_address_rejected(self):
        with self.assertRaises(ModemError): HuaweiH155("8.8.8.8","admin","x",Fake())
    def test_write_failure_rolls_back(self):
        f=Fake(); a=HuaweiH155("192.168.8.1","admin","new-secret",f); a.login()
        f.fail_write=True
        with self.assertRaises(ModemError): a.set_guest(True)
        self.assertEqual(f.guest,"0")
    def test_guest_write_requires_actual_h155(self):
        f=Fake()
        def other(method,path,body,headers):
            if path.endswith("basic_information"):
                return 200,{},b"<response><DeviceName>H122-373</DeviceName></response>"
            return f(method,path,body,headers)
        a=HuaweiH155("192.168.8.1","admin","new-secret",other); a.login()
        with self.assertRaises(ModemError) as e: a.set_guest(True)
        self.assertEqual(e.exception.code,"model_unverified")
        self.assertFalse(any(m=="POST" and p.endswith("multi-basic-settings") for m,p,_,_ in f.calls))
    def test_missing_guest_on_readback_is_failure(self):
        f=Fake(); reads=[0]
        def missing_once(method,path,body,headers):
            response=f(method,path,body,headers)
            if method=="GET" and path.endswith("multi-basic-settings"):
                reads[0]+=1
                if reads[0]==2: return 200,{},b"<response><Ssids></Ssids></response>"
            return response
        a=HuaweiH155("192.168.8.1","admin","new-secret",missing_once); a.login()
        with self.assertRaises(ModemError) as e: a.set_guest(True)
        self.assertEqual(e.exception.code,"verify_failed")
        self.assertEqual(f.guest,"0")

    def test_devices_block_unblock_and_guest_update(self):
        f=Fake(); blocked=[]
        def transport(method,path,body,headers):
            def x(v): return 200,{},v.encode()
            if path.endswith("host-list"):
                return x("<response><Hosts><Host><HostName>Phone</HostName><IpAddress>192.168.8.4</IpAddress><MacAddress>AA:BB:CC:DD:EE:FF</MacAddress></Host></Hosts></response>")
            if path.endswith("multi-macfilter-settings"):
                # V9 Ssids shape: one row per POST, user networks 0+1
                if method=="POST":
                    root=ET.fromstring(body)
                    for row in root.findall("./Ssids/Ssid"):
                        vals=[row.findtext("WifiMacFilterMac%d"%i) for i in range(16)
                              if row.findtext("WifiMacFilterMac%d"%i)]
                        for v in vals:
                            if v not in blocked: blocked.append(v)
                        if not vals: blocked.clear()
                    return x("<response>OK</response>")
                rows="".join("<Ssid><Index>%s</Index><WifiMacFilterStatus>%s</WifiMacFilterStatus>%s</Ssid>"%(
                    idx,"2" if blocked else "0",
                    "".join("<WifiMacFilterMac%d>%s</WifiMacFilterMac%d>"%(i,m,i)
                            for i,m in enumerate(blocked))) for idx in ("0","1"))
                return x("<response><Ssids>%s</Ssids></response>"%rows)
            return f(method,path,body,headers)
        a=HuaweiH155("192.168.8.1","admin","new-secret",transport);a.login()
        self.assertEqual(a.devices()[0]["name"],"Phone")
        self.assertTrue(a.set_blocked("AA:BB:CC:DD:EE:FF",True)["verified"])
        self.assertEqual(blocked,["AA:BB:CC:DD:EE:FF"])
        self.assertTrue(a.set_blocked("AA:BB:CC:DD:EE:FF",False)["verified"])
        self.assertEqual(blocked,[])
if __name__=="__main__": unittest.main()

class StrictTokenRotationT(unittest.TestCase):
    """Real modem token rotation (Hussein v3.28.58 link failure):
    SesTokInfo token is spent by challenge_login, which answers with a
    one/two pair; authentication_login must send token one, never the
    spent SesTokInfo token again (modem answers 125003)."""
    def test_scram_login_sends_fresh_pair_head_not_spent_token(self):
        sent=[]
        def transport(method,path,body,headers):
            sent.append((method,path,headers.get("__RequestVerificationToken")))
            def pair(one,two,xml):
                return 200,{"Set-Cookie":"SessionID=t; Path=/",
                            "__RequestVerificationTokenone":one,
                            "__RequestVerificationTokentwo":two},xml.encode()
            if path.endswith("SesTokInfo"):
                return 200,{"Set-Cookie":"SessionID=t; Path=/",
                            "__RequestVerificationTokenone":"hdr1",
                            "__RequestVerificationTokentwo":"hdr2"},(
                    "<response><SesInfo>SessionID=t</SesInfo>"
                    "<TokInfo>tok0</TokInfo></response>").encode()
            if path.endswith("challenge_login"):
                if headers.get("__RequestVerificationToken")!="tok0":
                    return 200,{},b"<error><code>125003</code><message>wrong token</message></error>"
                root=ET.fromstring(body); self.first=root.findtext("firstnonce")
                return pair("tok1","tok2","<response><salt>00112233</salt>"
                            "<iterations>100</iterations>"
                            "<servernonce>server123</servernonce></response>")
            if path.endswith("authentication_login"):
                if headers.get("__RequestVerificationToken")!="tok1":
                    return 200,{},b"<error><code>125003</code><message>wrong token</message></error>"
                proof,sig=scram_proof("new-secret",bytes.fromhex("00112233"),
                                      100,self.first,"server123")
                root=ET.fromstring(body); assert root.findtext("clientproof")==proof
                return pair("tok3","tok4","<response><serversignature>%s"
                            "</serversignature></response>"%sig)
            if path.endswith("state-login"):
                # Pair queued: GET sends no token (library behaviour).
                if "__RequestVerificationToken" in headers:
                    return 200,{},b"<error><code>125003</code><message>wrong token</message></error>"
                return pair("tok5","tok6","<response><State>0</State>"
                            "<Username>admin</Username></response>")
            if path.endswith("user/logout"):
                if headers.get("__RequestVerificationToken")!="tok5":
                    return 200,{},b"<error><code>125003</code><message>wrong token</message></error>"
                return pair("tok7","tok8","<response>OK</response>")
            return 200,{},b"<error><code>100002</code><message>unsupported</message></error>"
        a=HuaweiH155("192.168.8.1","admin","new-secret",transport)
        self.assertTrue(a.login()["authenticated"])
        a.logout()
        self.assertEqual([t for _,_,t in sent],
                         [None,"tok0","tok1",None,"tok5"])

class BlockFake:
    """H155 with 2.4 (idx0) + 5GHz (idx1) + guest (idx2); phone on 5GHz.
    Applying the filter drops the session once (WLAN restart)."""
    def __init__(self):
        self.lists={"0":["11:22:33:44:55:66"],"1":[],"2":[]}
        self.posts=[]; self.drop_next_login=False
    def __call__(self,method,path,body,headers):
        def x(v): return 200,{"Set-Cookie":"SessionID=t","__RequestVerificationToken":"tok2"},v.encode()
        if path.endswith("SesTokInfo"):
            if self.drop_next_login:
                self.drop_next_login=False
                raise OSError("wifi restarting")
            return x("<response><SesInfo>SessionID=t</SesInfo><TokInfo>tok</TokInfo></response>")
        if path.endswith("challenge_login"):
            root=ET.fromstring(body); self.first=root.findtext("firstnonce")
            return x("<response><salt>00112233</salt><iterations>100</iterations><servernonce>server123</servernonce></response>")
        if path.endswith("authentication_login"):
            proof,sig=scram_proof("new-secret",bytes.fromhex("00112233"),100,self.first,"server123")
            return x("<response><serversignature>%s</serversignature></response>"%sig)
        if path.endswith("state-login"):
            return x("<response><State>0</State><Username>admin</Username></response>")
        if path.endswith("host-list"):
            return x("<response><Hosts><Host><HostName>Phone</HostName><IpAddress>192.168.8.4</IpAddress><MacAddress>AA:BB:CC:DD:EE:FF</MacAddress><AssociatedSsid>Home_5G</AssociatedSsid></Host></Hosts></response>")
        if path.endswith("multi-basic-settings"):
            return x("""<response><Ssids>
            <Ssid><Index>0</Index><WifiEnable>1</WifiEnable><WifiSsid>Home</WifiSsid><wifiisguestnetwork>0</wifiisguestnetwork></Ssid>
            <Ssid><Index>1</Index><WifiEnable>1</WifiEnable><WifiSsid>Home_5G</WifiSsid><wifiisguestnetwork>0</wifiisguestnetwork></Ssid>
            <Ssid><Index>2</Index><WifiEnable>1</WifiEnable><WifiSsid>Guest</WifiSsid><wifiisguestnetwork>1</wifiisguestnetwork></Ssid>
            </Ssids></response>""")
        if path.endswith("multi-macfilter-settings"):
            if method=="POST":
                root=ET.fromstring(body); rows=root.findall("./Ssids/Ssid")
                self.posts.append([r.findtext("Index") for r in rows])
                for r in rows:
                    self.lists[r.findtext("Index")]=[
                        r.findtext("WifiMacFilterMac%d"%i)
                        for i in range(10) if r.findtext("WifiMacFilterMac%d"%i)]
                self.drop_next_login=True  # WLAN restart kills session once
                return x("<response>OK</response>")
            body_rows="".join(
                "<Ssid><Index>%s</Index><WifiMacFilterStatus>%s</WifiMacFilterStatus>%s</Ssid>"%(
                    idx,"2" if macs else "0",
                    "".join("<WifiMacFilterMac%d>%s</WifiMacFilterMac%d>"%(i,m,i)
                            for i,m in enumerate(macs)))
                for idx,macs in self.lists.items())
            return x("<response><Ssids>%s</Ssids></response>"%body_rows)
        return x("<error><code>100002</code><message>unsupported</message></error>")

class BlockT(unittest.TestCase):
    def test_block_all_user_networks_one_row_each_session_recovers(self):
        f=BlockFake(); a=HuaweiH155("192.168.8.1","admin","new-secret",f)
        a.login()
        r=a.set_blocked("AA:BB:CC:DD:EE:FF",True)
        self.assertTrue(r["verified"])
        self.assertEqual(r["targetIndexes"],["0","1","2"])  # V9: all user networks
        self.assertEqual(f.posts,[["0","1","2"]])       # his file: all rows, one POST
        self.assertIn("11:22:33:44:55:66",f.lists["0"])    # existing entry kept
        self.assertEqual(f.lists["2"],["AA:BB:CC:DD:EE:FF"])  # guest too, no escape
        self.assertTrue(a.authenticated)                  # session recovered
        r=a.set_blocked("AA:BB:CC:DD:EE:FF",False)
        self.assertTrue(r["verified"]); self.assertEqual(f.lists["1"],[])
        self.assertEqual(f.lists["2"],[])
        self.assertEqual(f.lists["0"],["11:22:33:44:55:66"])

class Block125003T(unittest.TestCase):
    """125003 = wrong session token after WLAN restart (Hussein screenshot).
    The write was applied; verification must re-login with a fresh token
    and confirm, never report failure."""
    def test_125003_on_verify_read_recovers_and_verifies(self):
        f=BlockFake(); state={"armed":False,"hits":0}
        orig=f.__call__
        def transport(method,path,body,headers):
            if method=="POST" and path.endswith("multi-macfilter-settings"):
                state["armed"]=True
            elif state["armed"] and method=="GET" and path.endswith("multi-macfilter-settings"):
                state["hits"]+=1
                if state["hits"]<=2:
                    return 200,{},b"<error><code>125003</code><message>wrong session token</message></error>"
            return orig(method,path,body,headers)
        a=HuaweiH155("192.168.8.1","admin","new-secret",transport); a.login()
        r=a.set_blocked("AA:BB:CC:DD:EE:FF",True)
        self.assertTrue(r["verified"]); self.assertEqual(f.lists["1"],["AA:BB:CC:DD:EE:FF"])
        self.assertGreaterEqual(state["hits"],1)
    def test_125003_on_write_is_applied_unverified_not_failure(self):
        f=BlockFake(); state={"writes":0}
        orig=f.__call__
        def transport(method,path,body,headers):
            if method=="POST" and path.endswith("multi-macfilter-settings"):
                state["writes"]+=1
                if state["writes"]==1:
                    # modem applied it, then WLAN restart killed the token
                    orig(method,path,body,headers)
                    return 200,{},b"<error><code>125003</code><message>wrong session token</message></error>"
            return orig(method,path,body,headers)
        a=HuaweiH155("192.168.8.1","admin","new-secret",transport); a.login()
        r=a.set_blocked("AA:BB:CC:DD:EE:FF",True)
        self.assertTrue(r["verified"]); self.assertEqual(f.lists["1"],["AA:BB:CC:DD:EE:FF"])
    def test_pure_toggle_works_with_masked_keys_and_ssid_refuses(self):
        f=Fake(); enabled={"0":"1","1":"0"}; writes=[]
        def masked(method,path,body,headers):
            if path.endswith("multi-basic-settings") and method=="POST":
                writes.append(body)
                assert b"****" not in body and b"WifiWpapsk" not in body
                root=ET.fromstring(body)
                for row in root.findall("./Ssids/Ssid"):
                    enabled[row.findtext("Index")]=row.findtext("WifiEnable")
                return 200,{},b"<response>OK</response>"
            status,h,data=f(method,path,body,headers)
            if method=="GET" and path.endswith("multi-basic-settings"):
                root=ET.fromstring(data)
                for row in root.findall("./Ssids/Ssid"):
                    row.find("WifiEnable").text=enabled[row.findtext("Index")]
                    row.find("WifiWpapsk").text="********"
                return status,h,ET.tostring(root)
            return status,h,data
        a=HuaweiH155("192.168.8.1","admin","new-secret",masked); a.login()
        # Pure enabled toggle (toggleWifi5 / set_all_wifi / sleep mode) succeeds without touching password
        r=a.update_network(["0"],enabled=False)
        self.assertTrue(r["verified"]); self.assertEqual(enabled["0"],"0")
        self.assertEqual(len(writes),1)
        # Re-enable all Wi-Fi
        r2=a.set_all_wifi(True)
        self.assertTrue(r2["verified"]); self.assertEqual(enabled["0"],"1"); self.assertEqual(enabled["1"],"1")
        # SSID rename via update_network still refuses masked passwords
        with self.assertRaises(ModemError) as e: a.update_network(["0"],ssid="NewHome")
        self.assertEqual(e.exception.code,"credentials_unavailable")
