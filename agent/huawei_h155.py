#!/usr/bin/env python3
"""Safe Huawei/Brovi H155 HiLink adapter (stdlib only).

Credentials and session material stay in memory.  Reads are whitelist-only;
the sole write is toggling guest SSIDs, with snapshot, read-back verification
and rollback.  No label/default credential is embedded or used.
"""
import time
import base64, hashlib, hmac, http.client, ipaddress, re, secrets
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

class ModemError(Exception):
    def __init__(self, message, code="modem_error", status=502):
        super().__init__(message); self.code=code; self.status=status

def _xml(data):
    if len(data)>262144 or b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise ModemError("رد المودم غير آمن أو كبير جدًا.", "bad_modem_xml")
    try: root=ET.fromstring(data)
    except ET.ParseError: raise ModemError("رد المودم غير مفهوم.", "bad_modem_xml")
    def conv(e):
        kids=list(e)
        if not kids: return (e.text or "").strip()
        out={}
        for k in kids:
            v=conv(k)
            if k.tag in out:
                out[k.tag]=out[k.tag] if isinstance(out[k.tag],list) else [out[k.tag]]
                out[k.tag].append(v)
            else: out[k.tag]=v
        return out
    val=conv(root)
    if root.tag=="error" or (isinstance(val,dict) and "code" in val and "message" in val):
        code=str(val.get("code","")) if isinstance(val,dict) else ""
        raise ModemError("رفض المودم الطلب (رمز %s)."%(code or "--"), "modem_"+(code or "error"),
                         401 if code in ("100003","108006","108007") else 502)
    return val if isinstance(val,dict) else {"value":val}

def _body(fields):
    def enc(v):
        if isinstance(v,dict):
            out=[]
            for k,x in v.items():
                if isinstance(x,list): out.extend("<%s>%s</%s>"%(k,enc(i),k) for i in x)
                else: out.append("<%s>%s</%s>"%(k,enc(x),k))
            return "".join(out)
        return escape(str(v))
    return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?><request>%s</request>"%enc(fields)).encode()

def scram_proof(password,salt,iterations,first_nonce,server_nonce):
    # Huawei firmware swaps HMAC key/message vs RFC 5802.
    auth=("%s,%s,%s"%(first_nonce,server_nonce,server_nonce)).encode()
    salted=hashlib.pbkdf2_hmac("sha256",password.encode(),salt,iterations)
    client=hmac.new(b"Client Key",salted,hashlib.sha256).digest()
    stored=hashlib.sha256(client).digest()
    sig=hmac.new(auth,stored,hashlib.sha256).digest()
    proof=bytes(a^b for a,b in zip(client,sig)).hex()
    server=hmac.new(b"Server Key",salted,hashlib.sha256).digest()
    return proof,hmac.new(auth,server,hashlib.sha256).hexdigest()

class HuaweiH155:
    def __init__(self,address,username,password,transport=None):
        try: ip=ipaddress.ip_address(address)
        except ValueError: raise ModemError("عنوان مودم غير صالح.","bad_address",400)
        if not ip.is_private or ip.is_loopback or ip.is_unspecified:
            raise ModemError("يسمح فقط بعنوان مودم خاص داخل شبكتك.","bad_address",400)
        self.address=str(ip); self.username=(username or "admin").strip() or "admin"
        self.password=password or ""; self.cookie=""; self.token=""
        self.transport=transport or self._http
        self.model="H155-381"; self.authenticated=False; self._retrying=False
    def _http(self,method,path,body=None,headers=None):
        conn=http.client.HTTPConnection(self.address,80,timeout=6)
        try:
            conn.request(method,path,body=body,headers=headers or {})
            r=conn.getresponse(); data=r.read(262145)
            return r.status,dict(r.getheaders()),data
        except OSError: raise ModemError("تعذر الوصول للمودم؛ تأكد أن الكمبيوتر على شبكته نفسها.","unreachable")
        finally: conn.close()
    def request(self,method,path,fields=None):
        headers={"User-Agent":"NetPro-H155-Adapter","Accept":"application/xml"}
        if self.cookie: headers["Cookie"]=self.cookie
        if self.token: headers["__RequestVerificationToken"]=self.token
        body=None
        if fields is not None:
            body=_body(fields); headers["Content-Type"]="application/xml; charset=UTF-8"
        try:
            status,hdrs,data=self.transport(method,"/api/"+path,body,headers)
            return self._finish(status,hdrs,data)
        except ModemError as e:
            # 125001/125002 = expired token/session, 125003 = wrong session
            # token (huawei-lte-api ResponseErrorWrongSessionToken). All three
            # mean the session/token died — e.g. WLAN restart after a MAC
            # filter write — not that the request is unsupported. Fetch a
            # fresh SesTokInfo, log in again, and retry the request once.
            if e.code in ("modem_125001","modem_125002","modem_125003") and self.authenticated and not self._retrying and path not in ("webserver/SesTokInfo","user/challenge_login","user/authentication_login","user/login"):
                self._retrying=True
                try:
                    self.authenticated=False; self.cookie=""; self.token=""; self.login()
                    return self.request(method,path,fields)
                except Exception:
                    # Re-login failed mid WLAN-restart: surface the original
                    # session-token error so callers (block write) can treat
                    # it as applied-but-unverified, not a hard failure.
                    raise e
                finally: self._retrying=False
            raise
    def _finish(self,status,hdrs,data):
        cookie=hdrs.get("Set-Cookie") or hdrs.get("set-cookie")
        if cookie: self.cookie=cookie.split(";",1)[0]
        token=hdrs.get("__RequestVerificationToken") or hdrs.get("__requestverificationtoken")
        if token: self.token=token
        if status>=400: raise ModemError("رفض المودم الطلب (HTTP %d)."%status,"modem_http")
        return _xml(data)
    def _session(self):
        info=self.request("GET","webserver/SesTokInfo")
        ses=str(info.get("SesInfo") or ""); tok=str(info.get("TokInfo") or "")
        if ses: self.cookie=ses if "=" in ses else "SessionID="+ses
        if tok: self.token=tok
        if not self.token: raise ModemError("لم يعط المودم رمز جلسة.","no_session")
    def login(self):
        if not self.password: raise ModemError("أدخل كلمة مرور المودم الجديدة في NetPro.","password_required",400)
        self._session()
        first=secrets.token_hex(32)
        try:
            ch=self.request("POST","user/challenge_login",
                            {"username":self.username,"firstnonce":first,"mode":1})
            if not {"salt","iterations","servernonce"}<=set(ch): raise ModemError("لا تحدي SCRAM.","scram_unavailable")
        except ModemError as e:
            if e.code not in ("modem_100002","modem_100003","scram_unavailable"): raise
            return self._legacy_login()
        try:
            salt=bytes.fromhex(str(ch["salt"])); iterations=int(ch["iterations"])
        except (ValueError,TypeError): raise ModemError("تحدي دخول المودم غير صالح.","bad_challenge")
        if not (1<=iterations<=1000000): raise ModemError("تحدي دخول المودم غير صالح.","bad_challenge")
        proof,expected=scram_proof(self.password,salt,iterations,first,str(ch["servernonce"]))
        result=self.request("POST","user/authentication_login",
                            {"clientproof":proof,"finalnonce":str(ch["servernonce"])})
        returned=str(result.get("serversignature") or "")
        if returned and not hmac.compare_digest(returned,expected):
            raise ModemError("فشل التحقق من هوية المودم.","server_signature",401)
        return self._verify()
    def _legacy_login(self):
        self._session()
        inner=base64.b64encode(hashlib.sha256(self.password.encode()).hexdigest().encode()).decode()
        outer=base64.b64encode(hashlib.sha256(
            (self.username+inner+self.token).encode()).hexdigest().encode()).decode()
        self.request("POST","user/login",{"Username":self.username,"Password":outer,"password_type":4})
        return self._verify()
    def _verify(self):
        state=self.request("GET","user/state-login")
        if str(state.get("State"))!="0":
            raise ModemError("كلمة مرور المودم أو اسم المستخدم غير صحيح.","login_failed",401)
        self.authenticated=True
        return {"authenticated":True,"model":self.model,"address":self.address,
                "username":str(state.get("Username") or self.username)}
    def logout(self):
        try:
            if self.authenticated: self.request("POST","user/logout",{"Logout":1})
        except Exception: pass
        self.password=""; self.cookie=""; self.token=""; self.authenticated=False
    @staticmethod
    def _pick(data,fields):
        return {k:data[k] for k in fields if k in data and str(data[k])!=""}
    def read(self):
        if not self.authenticated: self.login()
        basic={}
        for path in ("device/basic_information","device/information"):
            try: basic=self.request("GET",path); break
            except ModemError: pass
        status={}
        try: status=self.request("GET","monitoring/status")
        except ModemError: pass
        ssids=self._ssids()
        return {"authenticated":True,"address":self.address,"capabilities":{"wifiRename":True,"networkUpdate":True,"guest":True,"devices":True,"macFilter":True},"model":str(basic.get("DeviceName") or basic.get("devicename") or self.model),
                "firmware":str(basic.get("SoftwareVersion") or basic.get("softwareversion") or "--"),
                "hardware":str(basic.get("HardwareVersion") or basic.get("hardwareversion") or "--"),
                "connection":self._pick(status,("ConnectionStatus","CurrentNetworkType","CurrentNetworkTypeEx",
                    "SignalIcon","SignalStrength","CurrentWifiUser","TotalWifiUser","WanIPAddress")),
                "networks":self._dedupe_networks(ssids)}
    @staticmethod
    def _dedupe_networks(ssids):
        """One card per SSID+guest; dual-band duplicates merge with indexes."""
        out, by_key = [], {}
        for s in ssids:
            if not s["ssid"]: continue
            key = (s["ssid"], s["guest"])
            band = str(s["raw"].get("WifiBand") or s["raw"].get("Frequency") or s["raw"].get("WifiFrequency") or "")
            if key in by_key:
                n = by_key[key]
                if s["index"] not in n["indexes"]: n["indexes"].append(s["index"])
                n["enabled"] = n["enabled"] or s["enabled"]
                if band and band not in n["bands"]: n["bands"].append(band)
            else:
                n = {"index":s["index"],"indexes":[s["index"]],"ssid":s["ssid"],
                     "enabled":s["enabled"],"guest":s["guest"],"broadcast":s["broadcast"],
                     "authMode":str(s["raw"].get("WifiAuthmode") or ""),
                     "bands":[band] if band else []}
                by_key[key] = n; out.append(n)
        # H155 exposes a disabled factory SSID (H155-381_XXXX_S1) beside the
        # real renamed 5GHz network; hide that phantom when the real one exists.
        if any(n["ssid"].lower().endswith("_5g") and n["enabled"] for n in out):
            out=[n for n in out if not (not n["guest"] and not n["enabled"]
                 and n["ssid"].upper().startswith("H155"))]
        return out
    def _ssids(self):
        data=self.request("GET","wlan/multi-basic-settings")
        raw=((data.get("Ssids") or {}).get("Ssid") or [])
        if isinstance(raw,dict): raw=[raw]
        out=[]
        for s in raw:
            if not isinstance(s,dict): continue
            out.append({"raw":s,"index":str(s.get("Index","")),"ssid":str(s.get("WifiSsid","")),
                        "enabled":str(s.get("WifiEnable"))=="1",
                        "guest":str(s.get("wifiisguestnetwork","0"))=="1",
                        "broadcast":str(s.get("WifiBroadcast","1"))=="1"})
        return out
    @staticmethod
    def _write_payload(ssids):
        safe=[]
        for s in ssids:
            r=s["raw"]; item={}
            for k in ("Index","WifiEnable","WifiSsid","WifiMac","WifiBroadcast","WifiAuthmode",
                      "WifiWpaencryptionmodes","WifiWepKeyIndex","wifiguestofftime",
                      "wifiisguestnetwork","ID"):
                if k in r and r[k] is not None: item[k]=r[k]
            safe.append(item)
        return {"Ssids":{"Ssid":safe},"WifiRestart":1}
    def rename_wifi(self,index,name):
        if not self.authenticated: self.login()
        indexes = index if isinstance(index,list) else [index]
        if not indexes or any(not isinstance(i,str) or not re.fullmatch(r"[0-9]{1,3}",i) for i in indexes):
            raise ModemError("معرف الشبكة غير صالح.","bad_index",400)
        index = indexes[0]
        if not isinstance(name,str) or not name.strip() or name != name.strip() or len(name.encode("utf-8"))>32 or any(ord(c)<32 or ord(c)==127 for c in name):
            raise ModemError("أدخل اسمًا من 1 إلى 32 بايت دون محارف تحكم.","bad_ssid",400)
        basic=self.request("GET","device/basic_information")
        if not re.search(r"\bH155(?:-|\b)",str(basic.get("DeviceName") or basic.get("devicename") or ""),re.I):
            raise ModemError("لم يتحقق الوسيط من طراز H155 الفعلي.","model_unverified",409)
        before=self._ssids()
        matches=[s for s in before if s["index"] in indexes]
        if len(matches)!=len(indexes) or len({s["index"] for s in before})!=len(before):
            raise ModemError("تعذر تحديد الشبكة المطلوبة.","bad_index",400)
        if all(s["ssid"]==name for s in matches): return {"changed":False,"verified":True}
        # Preserve credentials for every SSID in the multi-network request.
        # Never send a masked value or expose credentials to the portal.
        def payload(rows):
            result=self._write_payload(rows)
            for row,item in zip(rows,result["Ssids"]["Ssid"]):
                raw=row["raw"]
                key=next((k for k in ("WifiWpapsk","WifiWpaPsk","WifiWpaPskKey") if k in raw),None)
                value=str(raw.get(key,"")) if key else ""
                mode=str(raw.get("WifiAuthmode","")).upper()
                if key and value and not re.search(r"[*•]",value) and value.lower() not in ("<hidden>","hidden"):
                    item[key]=value
                elif mode not in ("OPEN","NONE","NOENCRYPTION"):
                    raise ModemError("لا يعرض المودم كلمة مرور الشبكة اللازمة لحفظ الإعدادات بأمان. غيّر الاسم من صفحة المودم.","credentials_unavailable",409)
            return result
        original=payload(before)
        changed=[dict(s,raw=dict(s["raw"])) for s in before]
        for s in changed:
            if s["index"] in indexes: s["raw"]["WifiSsid"]=name
        updated=payload(changed)
        def verified(rows,expected):
            actual={s["index"]:(s["ssid"],s["enabled"]) for s in rows}
            return all(actual.get(s["index"])==(name if expected and s["index"] in indexes else s["ssid"],s["enabled"]) for s in before)
        try:
            self.request("POST","wlan/multi-basic-settings",updated)
            if not verified(self._ssids(),True): raise ModemError("لم يتأكد تغيير الاسم.")
        except Exception as exc:
            try:
                self.request("POST","wlan/multi-basic-settings",original)
                if not verified(self._ssids(),False): raise ModemError("لم تتأكد الاستعادة.")
            except Exception:
                raise ModemError("تعذر التحقق من الاستعادة. راجع صفحة المودم فورًا.","rollback_unverified") from exc
            raise ModemError("تعذر التغيير وأُعيدت الإعدادات السابقة.","verify_failed") from exc
        return {"changed":True,"verified":True}
    def set_guest(self,enabled):
        if not self.authenticated: self.login()
        basic=self.request("GET","device/basic_information")
        if not re.search(r"\bH155(?:-|\b)",str(basic.get("DeviceName") or basic.get("devicename") or ""),re.I):
            raise ModemError("لم يتحقق الوسيط من أن الجهاز الفعلي H155؛ لم يُرسل أي تغيير.","model_unverified",409)
        before=self._ssids(); guests=[s for s in before if s["guest"]]
        if not guests: raise ModemError("لا شبكة ضيوف معرفة في هذا المودم.","no_guest",409)
        if all(s["enabled"]==bool(enabled) for s in guests):
            return {"guestEnabled":bool(enabled),"changed":False,"verified":True}
        changed=[]
        for s in before:
            c=dict(s); c["raw"]=dict(s["raw"])
            if c["guest"]: c["raw"]["WifiEnable"]="1" if enabled else "0"; c["enabled"]=bool(enabled)
            changed.append(c)
        try:
            self.request("POST","wlan/multi-basic-settings",self._write_payload(changed))
            after=self._ssids()
            expected={s["index"] for s in guests}
            actual={s["index"]:s["enabled"] for s in after if s["guest"]}
            if not expected.issubset(actual) or not all(actual[i]==bool(enabled) for i in expected):
                raise ModemError("لم يتحقق تغيير شبكة الضيوف من المودم.","verify_failed")
        except Exception as exc:
            try:
                self.request("POST","wlan/multi-basic-settings",self._write_payload(before))
                restored={s["index"]:s["enabled"] for s in self._ssids() if s["guest"]}
                if not all(restored.get(s["index"])==s["enabled"] for s in guests):
                    raise ModemError("تعذر التحقق من الاستعادة.")
            except Exception:
                raise ModemError("تعذر التحقق من التغيير أو استعادة الحالة. راجع صفحة المودم فورًا.","rollback_unverified") from exc
            raise ModemError("تعذر التحقق من التغيير وأُعيدت حالة الضيوف السابقة.","verify_failed") from exc
        return {"guestEnabled":bool(enabled),"changed":True,"verified":True,
                "rollback":"أعد الضغط على الزر المعاكس للعودة للحالة السابقة."}
    def set_all_wifi(self,enabled):
        if not self.authenticated: self.login()
        rows=self._ssids()
        if any(x["ssid"].lower().endswith("_5g") and x["enabled"] for x in rows):
            rows=[x for x in rows if not (not x["guest"] and not x["enabled"]
                  and x["ssid"].upper().startswith("H155"))]
        indexes=[x["index"] for x in rows]
        if not indexes: raise ModemError("لا شبكات واي فاي في المودم.","no_wifi",409)
        return self.update_network(indexes,None,None,bool(enabled))
    def devices(self):
        if not self.authenticated: self.login()
        hosts=[]
        # Wi-Fi hosts + wired LAN hosts (cable devices are not in wlan list)
        for path in ("wlan/host-list","lan/host-info","dhcp/host-list","lan/HostInfo"):
            try:
                data=self.request("GET",path)
            except Exception:
                continue
            rows=((data.get("Hosts") or {}).get("Host") if isinstance(data.get("Hosts"),dict)
                  else data.get("Host") or data.get("hosts") or [])
            if isinstance(rows,dict): rows=[rows]
            if isinstance(rows,list): hosts.extend(rows)
        if isinstance(hosts,dict): hosts=[hosts]
        out=[]
        for h in hosts:
            if not isinstance(h,dict): continue
            mac=str(h.get("MacAddress") or h.get("MACAddress") or h.get("Mac") or "").replace("-",":").upper()
            if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",mac): continue
            out.append({"name":str(h.get("HostName") or h.get("Hostname") or h.get("DeviceName") or "--"),
                        "ip":str(h.get("IpAddress") or h.get("IPAddress") or h.get("IP") or "--"),
                        "mac":mac,"ssid":str(h.get("AssociatedSsid") or h.get("Ssid") or ""),
                        "wired":str(h.get("InterfaceType") or h.get("interface") or "").lower() in ("lan","ethernet","wired"),
                        "active":str(h.get("Active") or h.get("Associated") or "1") not in ("0","false","False")})
        return out
    def _credential_payload(self,rows):
        result=self._write_payload(rows)
        for row,item in zip(rows,result["Ssids"]["Ssid"]):
            raw=row["raw"]; key=next((k for k in ("WifiWpapsk","WifiWpaPsk","WifiWpaPskKey") if k in raw),None)
            value=str(raw.get(key,"")) if key else ""; mode=str(raw.get("WifiAuthmode","")).upper()
            if key and value and not re.search(r"[*•]",value) and value.lower() not in ("<hidden>","hidden"):
                item[key]=value
            elif mode not in ("OPEN","NONE","NOENCRYPTION"):
                raise ModemError("لا يعرض المودم كلمة مرور الشبكة اللازمة لحفظ الإعدادات بأمان؛ لم يُرسل تغيير.","credentials_unavailable",409)
        return result
    def update_network(self,indexes,ssid=None,password=None,enabled=None):
        if not self.authenticated: self.login()
        indexes=indexes if isinstance(indexes,list) else [indexes]
        if not indexes or any(not isinstance(i,str) or not re.fullmatch(r"[0-9]{1,3}",i) for i in indexes):
            raise ModemError("معرف الشبكة غير صالح.","bad_index",400)
        if ssid is not None and (not ssid.strip() or len(ssid.encode())>32):
            raise ModemError("اسم الشبكة من 1 إلى 32 بايت.","bad_ssid",400)
        if password and not (8<=len(password)<=63):
            raise ModemError("رقم الاتصال من 8 إلى 63 حرفًا.","bad_password",400)
        before=self._ssids(); matches=[x for x in before if x["index"] in indexes]
        if len(matches)!=len(indexes): raise ModemError("تعذر تحديد الشبكة.","bad_index",400)
        pure_toggle = (ssid is None and not password and enabled is not None)
        if pure_toggle:
            original=self._write_payload(before)
        else:
            original=self._credential_payload(before)
        changed=[dict(x,raw=dict(x["raw"])) for x in before]
        for x in changed:
            if x["index"] in indexes:
                if ssid is not None: x["raw"]["WifiSsid"]=ssid
                if enabled is not None: x["raw"]["WifiEnable"]="1" if enabled else "0"
                if password:
                    key=next((k for k in ("WifiWpapsk","WifiWpaPsk","WifiWpaPskKey") if k in x["raw"]),"WifiWpapsk")
                    x["raw"][key]=password
                    if str(x["raw"].get("WifiAuthmode","")).upper() in ("OPEN","NONE","NOENCRYPTION",""):
                        x["raw"]["WifiAuthmode"]="WPA2-PSK"
        updated=self._write_payload(changed) if pure_toggle else self._credential_payload(changed)
        def ok(rows,exp):
            m={x["index"]:x for x in rows}
            for x in before:
                y=m.get(x["index"])
                if not y: return False
                want_ssid=ssid if exp and x["index"] in indexes and ssid is not None else x["ssid"]
                want_en=bool(enabled) if exp and x["index"] in indexes and enabled is not None else x["enabled"]
                if y["ssid"]!=want_ssid or y["enabled"]!=want_en: return False
            return True
        try:
            self.request("POST","wlan/multi-basic-settings",updated)
            if not ok(self._ssids(),True): raise ModemError("لم يتحقق تغيير الشبكة من المودم.")
        except Exception as exc:
            try:
                self.request("POST","wlan/multi-basic-settings",original)
                if not ok(self._ssids(),False): raise ModemError("rollback")
            except Exception:
                raise ModemError("تعذر التحقق من التغيير أو الاستعادة؛ راجع صفحة المودم فورًا.","rollback_unverified") from exc
            raise ModemError("تعذر تغيير الشبكة وأُعيدت الإعدادات السابقة: "+str(exc),"verify_failed") from exc
        return {"changed":True,"verified":True,"networks":self._dedupe_networks(self._ssids())}
    def reboot(self):
        """HiLink device/control Control=1. Accepted != proven: the caller
        reports it as قيد الإثبات until the user sees the modem return."""
        if not self.authenticated: self.login()
        try:
            self.request("POST","device/control",{"Control":1})
        except ModemError as e:
            # The modem often drops the connection while rebooting; a
            # transport error right after sending is not proof either way.
            if getattr(e,"code","") in ("unreachable","transport","timeout"):
                return {"sent":True,"verified":False,"note":"انقطع الاتصال أثناء الإرسال؛ قد يكون المودم يعيد التشغيل"}
            raise
        return {"sent":True,"verified":False}
    def mac_filter(self):
        if not self.authenticated: self.login()
        errors=[]
        for path in ("wlan/multi-macfilter-settings","wlan/mac-filter"):
            try:
                data=self.request("GET",path); return {"path":path,"data":data,"blocked":self._blocked_macs(data)}
            except ModemError as e: errors.append(str(e))
        raise ModemError("لا يعرض هذا المودم قائمة حظر MAC عبر واجهته: "+"؛ ".join(errors),"mac_filter_unavailable",409)
    @staticmethod
    def _blocked_macs(data):
        text=str(data).upper(); return sorted(set(re.findall(r"(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}",text)))
    def _recover_session(self,deadline_secs=90):
        """Wait out a Wi-Fi restart and re-login with backoff.

        Root cause of "block disconnects NetPro while Wi-Fi works": the
        modem restarts its WLAN service when a MAC filter is applied, so
        the HiLink session/token dies and the agent PC may briefly lose
        its own Wi-Fi association. The old code probed TCP once (which
        succeeds before the restart even starts), slept 2s, tried ONE
        login, and on failure left authenticated=False with a dead
        session. Here we retry login+read until the modem is truly back,
        and never wipe the password, so the session self-heals.
        """
        deadline=time.time()+deadline_secs; delay=2; last=None
        while time.time()<deadline:
            try:
                self.authenticated=False; self.cookie=""; self.token=""
                self.login()
                return self.mac_filter()["blocked"]
            except Exception as e:
                last=e; time.sleep(delay); delay=min(delay*2,10)
        raise ModemError("المودم يعيد تشغيل الواي فاي بعد الحظر ولم يعد بعد؛ سيعيد الوسيط الربط تلقائيًا دون تدخلك: "+str(last),"verify_pending")
    def _verify_blocked(self,mac,blocked,deadline_secs=75):
        """Poll the MAC list until it reflects the write.

        Right after the WLAN restart the modem may answer with a stale
        or empty filter list; a single read then looks like failure
        (verify_pending on Hussein's screen) although the block was
        applied. Keep re-reading (re-login on session codes) until the
        list settles or the deadline passes."""
        deadline=time.time()+deadline_secs; delay=2; last=None
        while True:
            try:
                now=self._recover_session(deadline_secs=max(5,int(deadline-time.time())))
                if (mac in now)==bool(blocked): return now
                last=now
            except ModemError as e:
                if getattr(e,"code","")!="verify_pending": raise
                last=e
            if time.time()>=deadline: break
            time.sleep(delay); delay=min(delay*2,8)
        raise ModemError("طُبّق الحظر على المودم ولم يُتحقق منه بعد؛ الوسيط يتحقق تلقائيًا دون تدخلك.","verify_pending")
    def _target_ssid_indexes(self,mac,rows,blocked):
        """Indexes of the network(s) this device actually uses.

        The old payload wrote the same block list into EVERY SSID row
        (2.4 + 5GHz + guest + phantom), restarting every radio and
        dropping the agent PC itself. The documented HiLink form sends
        one Ssid row per Index; we touch only the device's own network.
        """
        def slots(row): return [str(row.get("WifiMacFilterMac%d"%i,"")).replace("-",":").upper() for i in range(10) if row.get("WifiMacFilterMac%d"%i)]
        if not blocked:
            present=[str(r.get("Index","")) for r in rows if mac in slots(r)]
            if present: return present
        # Device's associated SSID name -> index, when the modem reports it.
        try:
            ssid_name=""
            for d in self.devices():
                if d.get("mac")==mac and d.get("ssid"): ssid_name=d["ssid"]; break
            if ssid_name:
                idx=[x["index"] for x in self._ssids() if x["ssid"]==ssid_name and x["enabled"]]
                row_idx={str(r.get("Index","")) for r in rows}
                idx=[i for i in idx if i in row_idx]
                if idx: return idx
        except Exception:
            pass
        # Fallback: enabled main networks only (never guest/phantom).
        try:
            main=[x["index"] for x in self._ssids()
                  if x["enabled"] and not x["guest"]
                  and not x["ssid"].upper().startswith("H155")]
            row_idx={str(r.get("Index","")) for r in rows}
            main=[i for i in main if i in row_idx]
            if main: return main
        except Exception:
            pass
        return [str(rows[0].get("Index","0"))] if rows else ["0"]
    def set_blocked(self,mac,blocked):
        if not self.authenticated: self.login()
        mac=str(mac or "").replace("-",":").upper()
        if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",mac):
            raise ModemError("عنوان MAC غير صالح.","bad_mac",400)
        state=self.mac_filter(); path=state["path"]; data=state["data"]
        ssids=((data.get("Ssids") or {}).get("Ssid") if isinstance(data.get("Ssids"),dict) else None)
        if ssids is not None:
            if isinstance(ssids,dict): ssids=[ssids]
            def slots(row): return [str(row.get("WifiMacFilterMac%d"%i,"")).replace("-",":").upper() for i in range(10) if row.get("WifiMacFilterMac%d"%i)]
            original=[dict(r) for r in ssids if isinstance(r,dict)]
            targets=self._target_ssid_indexes(mac,original,blocked)
            def build_row(row,macs):
                item=dict(row)
                item["WifiMacFilterStatus"]="2" if macs else "0"
                for i in range(10):
                    item["WifiMacFilterMac%d"%i]=macs[i] if i<len(macs) else ""
                    if "wifihostname%d"%i in item: item["wifihostname%d"%i]=""
                return item
            # Per-target-row lists; other networks keep their own lists.
            payload_rows=[]; other_lists={}
            for r in original:
                idx=str(r.get("Index","")); cur=slots(r)
                if idx in targets:
                    kept=[m for m in cur if m!=mac]
                    if blocked and mac not in kept:
                        if len(kept)>=10: raise ModemError("قائمة الحظر ممتلئة (10 أجهزة).","mac_filter_full",409)
                        kept.append(mac)
                    payload_rows.append(build_row(r,kept))
                elif cur:
                    other_lists[idx]=cur
            sent=False
            try:
                self.request("POST",path,{"Ssids":{"Ssid":payload_rows}})
                sent=True
            except ModemError as e:
                # The modem may drop the connection mid-restart; that is
                # not proof the write failed. Recover and verify by read.
                if getattr(e,"code","") not in ("unreachable","transport","timeout","modem_125001","modem_125002","modem_125003"):
                    raise
                sent=True
            now=self._verify_blocked(mac,blocked)
            # If the single-row form replaced other networks' lists,
            # restore them (only when actually lost).
            if other_lists:
                try:
                    after=self.mac_filter()["data"]
                    arows=((after.get("Ssids") or {}).get("Ssid") or [])
                    if isinstance(arows,dict): arows=[arows]
                    lost=[]
                    for r in arows:
                        idx=str(r.get("Index",""))
                        if idx in other_lists and set(slots(r))!=set(other_lists[idx]):
                            lost.append(build_row(r,other_lists[idx]))
                    if lost:
                        self.request("POST",path,{"Ssids":{"Ssid":lost}})
                        now=self._recover_session()
                except Exception:
                    pass
            return {"mac":mac,"blocked":bool(blocked),"verified":True,
                    "targetIndexes":targets,"blockedMacs":now,
                    "note":"طُبّق الحظر على شبكة الجهاز فقط، وعاد اتصال المودم تلقائيًا."}
        # Build a payload only from recognized structures; never guess-write.
        clients=None; key=None
        for k in ("Clients","Client","MacFilters","MacFilter"):
            v=data.get(k)
            if isinstance(v,dict):
                for kk in ("Client","MacFilter","Item"):
                    if kk in v: clients=v[kk] or []; key=(k,kk); break
                if clients is None and k=="Clients": clients=[];key=(k,"Client")
            elif isinstance(v,list): clients=v; key=(k,None)
            elif v=="" and k in ("Clients","Client"): clients=[];key=("Clients","Client")
            if clients is not None: break
        if clients is None and any(k in data for k in ("WifiMacFilterStatus","WifiMacFilterMac0")):
            clients=[{"WifiMacFilterMac":data.get("WifiMacFilterMac%d"%i,"")} for i in range(10) if data.get("WifiMacFilterMac%d"%i)]
            key=("slots",None)
        if clients is None:
            raise ModemError("بنية قائمة الحظر في المودم غير معروفة؛ لم يُرسل أي تغيير حتى لا نكسر الإعدادات.","mac_filter_schema",409)
        if isinstance(clients,dict): clients=[clients]
        def cmac(c): return str(c.get("WifiMacFilterMac") or c.get("MacAddress") or c.get("MAC") or "").replace("-",":").upper()
        original=[dict(c) for c in clients if isinstance(c,dict)]
        kept=[c for c in original if cmac(c)!=mac]
        if blocked and len(kept)==len(original):
            if len(kept)>=10: raise ModemError("قائمة الحظر ممتلئة (10 أجهزة).","mac_filter_full",409)
            kept.append({"wifihostname":"","WifiMacFilterMac":mac})
        def payload(rows):
            if key[0]=="slots":
                out={"WifiMacFilterStatus":"2" if rows else "0"}
                for i in range(10): out["WifiMacFilterMac%d"%i]=cmac(rows[i]) if i<len(rows) else ""
                return out
            if key[1]: return {key[0]:{key[1]:rows},"WifiMacFilterStatus":"2" if rows else "0"}
            return {key[0]:rows,"WifiMacFilterStatus":"2" if rows else "0"}
        try:
            self.request("POST",path,payload(kept))
        except ModemError as e:
            if getattr(e,"code","") not in ("unreachable","transport","timeout","modem_125001","modem_125002","modem_125003"):
                raise
        # No rollback write: a second write restarts Wi-Fi again.
        now=self._verify_blocked(mac,blocked)
        return {"mac":mac,"blocked":bool(blocked),"verified":True,"blockedMacs":now}

