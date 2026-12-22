#!/usr/bin/env python3
"""Safe Huawei/Brovi H155 HiLink adapter (stdlib only).

Credentials and session material stay in memory.  Reads are whitelist-only;
the sole write is toggling guest SSIDs, with snapshot, read-back verification
and rollback.  No label/default credential is embedded or used.
"""
import copy, json, os, threading, time
import base64, hashlib, hmac, http.client, ipaddress, re, secrets
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

class ModemError(Exception):
    def __init__(self, message, code="modem_error", status=502, **attrs):
        super().__init__(message); self.code=code; self.status=status
        for k,v in attrs.items(): setattr(self,k,v)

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
        # One modem session = one operation at a time. The agent is a
        # ThreadingHTTPServer: UI polls, health checks and auto-reconnect
        # used to race a block write on the same session/token, each
        # re-login invalidating the others mid-write.
        self._lock=threading.RLock(); self.read_lock_timeout=3
        # Learned security/mac-filter entry template (field structure only,
        # values blanked). An empty container list carries no template, so
        # without this a manually-added-then-removed entry teaches nothing.
        self.security_template_path=None; self._security_template=None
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
        with self._lock:
            return self._rename_wifi_locked(index,name)
    def _rename_wifi_locked(self,index,name):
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
        with self._lock:
            return self._set_guest_locked(enabled)
    def _set_guest_locked(self,enabled):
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
        if not self._lock.acquire(timeout=self.read_lock_timeout):
            raise ModemError("الوسيط مشغول بتطبيق تغيير على المودم الآن؛ حدّث بعد قليل.","modem_busy",409)
        try: return self._devices_locked()
        finally: self._lock.release()
    def _devices_locked(self):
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
        with self._lock:
            return self._update_network_locked(indexes,ssid,password,enabled)
    def _update_network_locked(self,indexes,ssid=None,password=None,enabled=None):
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
        with self._lock:
            return self._reboot_locked()
    def _reboot_locked(self):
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
        if not self._lock.acquire(timeout=self.read_lock_timeout):
            raise ModemError("الوسيط مشغول بتطبيق تغيير على المودم الآن؛ حدّث بعد قليل.","modem_busy",409)
        try:
            # Two independent lists exist on HiLink CPEs: the per-SSID WLAN
            # deny-list (wlan/multi-macfilter-settings) and the firewall
            # LAN MAC filter shown under Security in the modem page
            # (security/mac-filter). A device blocked in either one is
            # blocked; reading only the WLAN list showed "مسموح" for a
            # device the firewall list held, and vice versa.
            wlan=None; wlan_err=None; security=None; security_err=None
            try: wlan=self._mac_filter_locked()
            except ModemError as e: wlan_err=e
            try: security=self._security_mac_filter_locked()
            except ModemError as e: security_err=e
            if wlan is None and security is None: raise wlan_err
            blocked=sorted(set((wlan or {}).get("blocked") or []) |
                           set((security or {}).get("blocked") or []))
            return {"path":(wlan or security)["path"],
                    "data":(wlan or security).get("data"),
                    "blocked":blocked,
                    "wlanBlocked":(wlan or {}).get("blocked"),
                    "securityBlocked":(security or {}).get("blocked"),
                    "securityStatus":(security or {}).get("status") or
                        getattr(security_err,"security_status",None),
                    "securityEntries":len((security or {}).get("entries") or []),
                    "securityTemplateLearned":bool((security or {}).get("templateLearned")),
                    "securitySchemaKeys":(security or {}).get("schemaKeys") or
                        getattr(security_err,"schema_keys",None),
                    "securityError":getattr(security_err,"code",None)}
        finally: self._lock.release()
    def _mac_filter_locked(self):
        if not self.authenticated: self.login()
        errors=[]; codes=[]
        for path in ("wlan/multi-macfilter-settings","wlan/mac-filter"):
            try:
                data=self.request("GET",path); return {"path":path,"data":data,"blocked":self._blocked_macs(data)}
            except ModemError as e: errors.append(str(e)); codes.append(getattr(e,"code",""))
        # Preserve session/transport codes: wrapping them as
        # "unavailable" hid a dead session from the verify loop, which
        # then gave up instead of re-logging in (NP-MODEM-03).
        for c in codes:
            if c in ("modem_125001","modem_125002","modem_125003","unreachable"):
                raise ModemError("جلسة المودم انقطعت أثناء قراءة قائمة الحظر.","modem_125003" if c.startswith("modem_") else c)
        raise ModemError("لا يعرض هذا المودم قائمة حظر MAC عبر واجهته: "+"؛ ".join(errors),"mac_filter_unavailable",409)
    @staticmethod
    def _slot_macs(row):
        """MACs in a multi-macfilter Ssid row: 16 slots, either casing.
        Hussein's proven h155_381_gui.py (2026-12-22, fast on his modem)
        reads/writes WifiMacFilterMac{i} and wifimacfiltermac{i} for
        i in 0..15; NetPro previously saw only 10 CamelCase slots, so an
        entry the GUI wrote in slot 10+ or lowercase was invisible to
        read-back verification."""
        macs=[]
        for i in range(16):
            v=row.get("WifiMacFilterMac%d"%i) or row.get("wifimacfiltermac%d"%i)
            if v: macs.append(str(v).replace("-",":").upper())
        return macs
    @staticmethod
    def _mac_rows(data):
        """{index: (status, [macs])} from a multi-macfilter response."""
        ssids=((data.get("Ssids") or {}).get("Ssid") if isinstance(data,dict) and isinstance(data.get("Ssids"),dict) else None)
        if ssids is None: return None
        if isinstance(ssids,dict): ssids=[ssids]
        rows={}
        for r in ssids:
            if not isinstance(r,dict): continue
            rows[str(r.get("Index",""))]=(str(r.get("WifiMacFilterStatus","0")),
                                           HuaweiH155._slot_macs(r))
        return rows
    @classmethod
    def _blocked_macs(cls,data):
        rows=cls._mac_rows(data)
        if rows is not None:
            # Status semantics (HiLink): 0=off, 1=allow-list, 2=deny-list.
            # A MAC left in a status-0 row is NOT blocked; counting it made
            # unblock verification fail forever and showed stale "محظور".
            return sorted({m for status,macs in rows.values() if status=="2" for m in macs})
        text=str(data).upper(); return sorted(set(re.findall(r"(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}",text)))
    # --- Firewall LAN MAC filter (security/mac-filter) -------------------
    # huawei-lte-api documents the getter (client.security.mac_filter ->
    # GET security/mac-filter) and the firewall switch setter
    # (security/firewall-switch, firewallmacfilterswitch), but no setter
    # or field layout for the list itself. So the write is strictly
    # read-modify-write: POST back the modem's own GET structure with
    # only the recognized status/entry fields changed. If the structure
    # is not recognized, nothing is written and the field names (never
    # values) are reported for diagnosis.
    # Live H155-381 (2026-12-22 log): security/mac-filter root is exactly
    # {policy, macfilters}; policy is the mode field (HiLink encoding
    # 0=disable, 1=allow, 2=deny, same as WifiMacFilterStatus) and the
    # modem page showed deny mode with an empty list. It was not
    # recognized, so status logged as --=-- and no template was learned.
    _SEC_STATUS_FIELDS=("MacFilterStatus","FirewallMacFilterStatus",
                        "WifiMacFilterStatus","LanMacFilterStatus","FilterStatus",
                        "policy","Policy")
    _SEC_SLOT_PREFIXES=("MacFilterMac","FirewallMacFilterMac",
                        "LanMacFilterMac","WifiMacFilterMac")
    _SEC_CONTAINERS=(("macfilters","macfilter"),("MacFilters","MacFilter"),
                     ("Clients","Client"),("Filters","Filter"),
                     ("Rules","Rule"),("Hosts","Host"))
    _SEC_MAC_FIELDS=("MacAddress","MACAddress","macaddress","Mac","MAC",
                     "SourceMacAddress","MacFilterMac",
                     "FirewallMacFilterMac","WifiMacFilterMac")
    _SEC_NAME_FIELDS=("HostName","Hostname","hostname","DeviceName","Name",
                      "wifihostname","MacFilterHostName",
                      "FirewallMacFilterHostName")
    @staticmethod
    def _norm_mac(v):
        m=str(v or "").replace("-",":").upper()
        return m if re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",m) else ""
    @classmethod
    def _security_schema(cls,data):
        """Recognize the security/mac-filter layout from the modem's own
        GET, generically: any status/mode field, any numbered MAC slots,
        any container of entry dicts holding a MAC-valued field. The
        H155 live test proved the guessed names/status encoding wrong
        (manual entry blocked the device yet NetPro showed مسموح and
        learned nothing), so recognition must not depend on guessed
        field names. Returns None only when no MAC entry/container and
        no slots exist at all (caller must not write; capture still
        records the skeleton)."""
        if not isinstance(data,dict): return None
        status_field=next((f for f in cls._SEC_STATUS_FIELDS if f in data),None)
        if status_field is None:
            status_field=next((k for k,v in data.items()
                               if isinstance(v,str) and
                               ("status" in k.lower() or "mode" in k.lower())),None)
        status=str(data.get(status_field,"")) if status_field else ""
        prefixes=list(cls._SEC_SLOT_PREFIXES)
        for k in data:
            m=re.fullmatch(r"(.+?)(\d+)",str(k))
            if m and "mac" in m.group(1).lower() and m.group(1) not in prefixes:
                prefixes.append(m.group(1))
        for prefix in prefixes:
            idx=[int(k[len(prefix):]) for k in data
                 if k.startswith(prefix) and k[len(prefix):].isdigit()]
            if idx:
                macs=[cls._norm_mac(data.get("%s%d"%(prefix,i))) for i in range(max(idx)+1)]
                return {"kind":"slots","statusField":status_field,"status":status,
                        "prefix":prefix,"slots":max(idx)+1,
                        "entries":[m for m in macs if m]}
        def row_mac_field(r):
            return (next((x for x in cls._SEC_MAC_FIELDS if cls._norm_mac(r.get(x))),None)
                    or next((x for x,v in r.items() if cls._norm_mac(v)),None))
        def container(outer,inner,rows):
            if rows is None or rows=="": rows=[]
            if isinstance(rows,dict): rows=[rows]
            # String entries: <macfilters><macfilter>AA:..</macfilter>…
            # or a bare MAC string in the container itself.
            if isinstance(rows,str) and cls._norm_mac(rows): rows=[rows]
            if isinstance(rows,list) and rows and all(
                    isinstance(r,str) and cls._norm_mac(r) for r in rows):
                return {"kind":"container","statusField":status_field,
                        "status":status,"outer":outer,"inner":inner,
                        "macField":None,"nameField":None,
                        "entries":[cls._norm_mac(r) for r in rows],
                        "template":""}
            if not isinstance(rows,list) or not all(isinstance(r,dict) for r in rows):
                return None
            mac_field=None; name_field=None; entries=[]
            for r in rows:
                f=row_mac_field(r)
                if not f: return None
                mac_field=mac_field or f
                name_field=name_field or next((x for x in cls._SEC_NAME_FIELDS if x in r),None) \
                    or next((x for x in r if "name" in x.lower() or "host" in x.lower()),None)
                entries.append(cls._norm_mac(r.get(f)))
            return {"kind":"container","statusField":status_field,"status":status,
                    "outer":outer,"inner":inner,"macField":mac_field,
                    "nameField":name_field,"entries":entries,
                    "template":copy.deepcopy(rows[0]) if rows else None}
        for outer,inner in cls._SEC_CONTAINERS:
            if outer not in data: continue
            v=data[outer]
            rows=v.get(inner) if isinstance(v,dict) else v
            got=container(outer,inner,rows)
            if got: return got
        # Generic containers: any top-level list of entry dicts, any
        # dict wrapping entry dicts, or a lone entry dict.
        for outer,v in data.items():
            if outer==status_field: continue
            if v=="" and any(t in outer.lower() for t in ("mac","filter","host","client","rule")):
                return {"kind":"container","statusField":status_field,
                        "status":status,"outer":outer,"inner":None,
                        "macField":None,"nameField":None,"entries":[],
                        "template":None}
            if isinstance(v,str) and cls._norm_mac(v):
                return {"kind":"container","statusField":status_field,
                        "status":status,"outer":outer,"inner":None,
                        "macField":None,"nameField":None,
                        "entries":[cls._norm_mac(v)],"template":""}
            if isinstance(v,list):
                got=container(outer,None,v)
                if got and got["entries"]: return got
            elif isinstance(v,dict):
                if row_mac_field(v):
                    got=container(outer,None,[v])
                    if got: return got
                for inner,rows in v.items():
                    got=container(outer,inner,rows)
                    if got and got["entries"]: return got
                # Empty generic container: recognizable by name only;
                # learned template supplies the entry structure.
                if v=="" or v=={}:
                    if any(t in outer.lower() for t in ("mac","filter","host","client","rule")):
                        return {"kind":"container","statusField":status_field,
                                "status":status,"outer":outer,"inner":None,
                                "macField":None,"nameField":None,"entries":[],
                                "template":None}
        return None
    @staticmethod
    def _schema_keys(data):
        """Full field-name paths (never values), including list-item fields,
        so one diagnostic log line captures the modem's actual structure."""
        keys=[]
        def walk(v,path,depth):
            if len(keys)>=60 or depth>5: return
            if isinstance(v,dict):
                for k,x in v.items():
                    p="%s.%s"%(path,k) if path else str(k)
                    keys.append(p); walk(x,p,depth+1)
            elif isinstance(v,list):
                for x in v[:1]: walk(x,path+"[]",depth+1)
        walk(data,"",0)
        return keys[:60]
    def _capture_security_structure(self,data,schema):
        """Persist the modem's actual security/mac-filter skeleton on
        every read (device list included): field-name paths, status
        field+value, container/entry field names and a blanked entry
        template. No MACs, names, passwords or session material. This
        runs even when the schema is unrecognized, so one manual entry
        + one device refresh captures the structure with certainty
        instead of the failure being swallowed by the WLAN fallback."""
        capture={"schemaKeys":self._schema_keys(data),
                 "statusField":(schema or {}).get("statusField"),
                 "status":(schema or {}).get("status"),
                 "kind":(schema or {}).get("kind"),
                 "outer":(schema or {}).get("outer"),
                 "inner":(schema or {}).get("inner"),
                 "macField":(schema or {}).get("macField"),
                 "nameField":(schema or {}).get("nameField"),
                 "entriesCount":len((schema or {}).get("entries") or [])}
        if schema and schema.get("kind")=="container" and schema.get("template") is not None:
            self._learn_security_template(schema,capture)
        elif self.security_template_path:
            existing=None
            try:
                with open(self.security_template_path,encoding="utf-8") as f:
                    existing=json.load(f)
            except (OSError,ValueError): pass
            if isinstance(existing,dict) and isinstance(existing.get("template"),dict):
                capture=dict(existing,capture=capture)
            try:
                with open(self.security_template_path,"w",encoding="utf-8") as f:
                    json.dump(capture,f)
            except OSError: pass
        return capture
    def _learn_security_template(self,schema,capture=None):
        if schema.get("kind")!="container" or schema.get("template") is None: return
        tpl=copy.deepcopy(schema["template"])
        def blank(v):
            if isinstance(v,dict): return {k:blank(x) for k,x in v.items()}
            if isinstance(v,list): return [blank(x) for x in v[:1]]
            return ""
        tpl=blank(tpl)
        for idf in ("ID","Id","Index"):
            if idf in tpl: tpl[idf]="1"
        learned={"outer":schema["outer"],"inner":schema["inner"],
                 "macField":schema["macField"],"nameField":schema["nameField"],
                 "statusField":schema["statusField"],"status":schema.get("status"),
                 "capture":capture,"template":tpl}
        self._security_template=learned
        if self.security_template_path:
            try:
                with open(self.security_template_path,"w",encoding="utf-8") as f:
                    json.dump(learned,f)
            except OSError: pass
    def _learned_security_template(self,schema):
        learned=self._security_template
        if learned is None and self.security_template_path:
            try:
                with open(self.security_template_path,encoding="utf-8") as f:
                    learned=json.load(f)
                self._security_template=learned
            except (OSError,ValueError): learned=None
        if not isinstance(learned,dict): return None
        if (learned.get("outer")!=schema.get("outer") or
                (schema.get("inner") is not None and
                 learned.get("inner")!=schema.get("inner")) or
                not (isinstance(learned.get("template"),str) or
                     (learned.get("macField") and
                      isinstance(learned.get("template"),dict)))):
            return None
        return learned
    def _security_mac_filter_locked(self):
        if not self.authenticated: self.login()
        try:
            data=self.request("GET","security/mac-filter")
        except ModemError as e:
            raise ModemError("لا يعرض هذا المودم قائمة تصفية MAC في جدار الحماية.",
                             "security_mac_filter_unavailable",409) from e
        schema=self._security_schema(data)
        capture=self._capture_security_structure(data,schema)
        if schema is None:
            raise ModemError("بنية قائمة تصفية MAC في جدار الحماية غير معروفة؛ لم يُرسل أي تغيير.",
                             "security_mac_filter_schema",409,
                             schema_keys=self._schema_keys(data),
                             security_status="%s=%s"%(capture.get("statusField") or "--",
                                                      capture.get("status") or "--"))
        blocked=(sorted(set(schema["entries"]))
                 if str(schema["status"]).lower() not in
                 ("0","1","allow","whitelist","disable","disabled","off")
                 else [])
        return {"path":"security/mac-filter","data":data,"schema":schema,
                "status":"%s=%s"%(schema["statusField"] or "--",schema["status"] or "--"),
                "blocked":blocked,"entries":schema["entries"],
                "statusField":schema["statusField"],
                # Accurate: a learned template on disk counts even when
                # the current list is empty (template None in schema).
                "templateLearned":bool(schema.get("template") is not None or
                                       self._learned_security_template(schema)),
                "schemaKeys":self._schema_keys(data)}
    def _ensure_firewall_mac_switch(self):
        """Documented setter fields (huawei-lte-api set_firewall_switch).
        Read-modify-write: preserve every other switch exactly."""
        try:
            data=self.request("GET","security/firewall-switch")
        except ModemError:
            return "unreadable"
        if not isinstance(data,dict): return "unreadable"
        field=next((f for f in ("firewallmacfilterswitch","FirewallMacFilterSwitch",
                                "FirewallMACFilterSwitch") if f in data),None)
        if field is None: return "unknown-field"
        if str(data.get(field))=="1": return "already-on"
        payload=copy.deepcopy(data); payload[field]="1"
        self.request("POST","security/firewall-switch",payload)
        after=self.request("GET","security/firewall-switch")
        if str((after or {}).get(field))!="1":
            raise ModemError("لم يُفعَّل مفتاح تصفية MAC في جدار الحماية؛ لم يثبت الحظر.",
                             "firewall_mac_switch_unverified",409)
        return "turned-on"
    def _security_payload(self,data,schema,macs,blocked,names):
        payload=copy.deepcopy(data)
        entries=[m for m in schema["entries"] if m not in macs]
        if blocked:
            for m in macs:
                if m not in entries: entries.append(m)
        if schema.get("statusField"):
            payload[schema["statusField"]]=("2" if entries and schema["status"] in ("0","2")
                                            else schema["status"])
        if schema["kind"]=="slots":
            if len(entries)>schema["slots"]:
                raise ModemError("قائمة تصفية MAC في جدار الحماية ممتلئة (%d أجهزة)."%schema["slots"],
                                 "mac_filter_full",409)
            for i in range(schema["slots"]):
                payload["%s%d"%(schema["prefix"],i)]=entries[i] if i<len(entries) else ""
                for nf in ("wifihostname","MacFilterHostName","FirewallMacFilterHostName","HostName"):
                    if "%s%d"%(nf,i) in payload:
                        payload["%s%d"%(nf,i)]=(names.get(entries[i]) or "NetPro-device") if i<len(entries) else ""
            return payload
        if blocked and schema["template"] is None:
            learned=self._learned_security_template(schema)
            if learned is not None:
                schema=dict(schema,template=copy.deepcopy(learned["template"]),
                            inner=schema.get("inner") or learned.get("inner"),
                            macField=learned["macField"],nameField=learned.get("nameField"))
            elif schema.get("outer")=="macfilters":
                # Live H155 structure {policy, macfilters} with an empty
                # list: no entry exists to learn from, and refusing here
                # was the v3.28.51-53 failure. Build the entry in the
                # same lowercase naming (macfilter/macaddress/hostname),
                # preserve policy exactly, and let read-back verification
                # prove or refute it; a wrong shape surfaces as
                # security_verify_pending, never as success.
                schema=dict(schema,inner=schema.get("inner") or "macfilter",
                            macField="macaddress",nameField="hostname",
                            template={"macaddress":"","hostname":""})
            else:
                raise ModemError("قائمة تصفية MAC في جدار الحماية فارغة وبنية عناصرها غير معروفة؛ لم يُرسل أي تغيير.",
                                 "security_mac_filter_schema",409,
                                 schema_keys=self._schema_keys(data),
                                 security_status="%s=%s"%(schema["statusField"],schema["status"]))
        outer=payload.get(schema["outer"])
        if schema.get("inner") is None:
            rows=outer if isinstance(outer,list) else (
                [outer] if (isinstance(outer,dict) and outer) or
                (isinstance(outer,str) and outer) else [])
        else:
            rows=((outer.get(schema["inner"]) if isinstance(outer,dict) else outer) or [])
        if isinstance(rows,dict): rows=[rows]
        if isinstance(rows,str): rows=[rows] if rows else []
        def row_mac(r):
            return self._norm_mac(r if isinstance(r,str)
                                  else r.get(schema["macField"]))
        kept=[r for r in rows if row_mac(r) not in macs]
        if blocked:
            present={row_mac(r) for r in kept}
            for m in macs:
                if m in present: continue
                if isinstance(schema["template"],str):
                    kept.append(m); continue
                row=copy.deepcopy(schema["template"])
                row[schema["macField"]]=m
                if schema["nameField"]:
                    row[schema["nameField"]]=names.get(m) or "NetPro-device"
                for idf in ("ID","Id","Index"):
                    if idf in row and str(row[idf]).isdigit():
                        used=[int(x[idf]) for x in kept
                              if isinstance(x,dict) and str(x.get(idf,"")).isdigit()]
                        row[idf]=str(max(used)+1) if used else row[idf]
                kept.append(row)
        if isinstance(outer,list) or schema.get("inner") is None:
            payload[schema["outer"]]=kept
        else: payload[schema["outer"]]={schema["inner"]:kept}
        return payload
    def _set_security_blocked_locked(self,macs,blocked,names,verify_secs):
        state=self._security_mac_filter_locked(); schema=state["schema"]
        if str(schema["status"]).lower() in ("1","allow","whitelist"):
            # Allow-list mode: listed = allowed. Flipping it to deny would
            # invert every existing entry; never do that silently.
            raise ModemError("قائمة تصفية MAC في جدار الحماية بوضع السماح؛ لم يُغيَّر وضعها.",
                             "security_mac_filter_allow_mode",409,
                             schema_keys=self._schema_keys(state["data"]),
                             security_status="%s=%s"%(schema["statusField"],schema["status"]))
        if not blocked and not any(m in schema["entries"] for m in macs):
            return None   # nothing to remove here
        switch=self._ensure_firewall_mac_switch() if blocked else "not-needed"
        payload=self._security_payload(state["data"],schema,macs,blocked,names)
        try:
            self.request("POST","security/mac-filter",payload)
        except ModemError as e:
            if getattr(e,"code","") not in ("unreachable","transport","timeout",
                                            "modem_125001","modem_125002","modem_125003"):
                raise ModemError("رفض المودم كتابة قائمة تصفية MAC في جدار الحماية.",
                                 "security_mac_filter_rejected",409,
                                 schema_keys=self._schema_keys(state["data"]),
                                 security_status="%s=%s"%(schema["statusField"],schema["status"])) from e
        try:
            ok,last_read,used=self._verify_blocked(
                macs,blocked,verify_secs,
                reader=lambda: self._security_mac_filter_locked()["blocked"])
        except ModemError as e:
            raise ModemError("لم يثبت "+("الحظر" if blocked else "فك الحظر")+
                             " في قائمة تصفية MAC بجدار الحماية بعد القراءة الراجعة.",
                             "security_verify_pending",409,last_read=None,
                             schema_keys=self._schema_keys(state["data"]),
                             security_status="%s=%s"%(schema["statusField"],schema["status"])) from e
        if not ok:
            raise ModemError("لم يثبت "+("الحظر" if blocked else "فك الحظر")+
                             " في قائمة تصفية MAC بجدار الحماية بعد القراءة الراجعة.",
                             "security_verify_pending",409,last_read=last_read,
                             schema_keys=self._schema_keys(state["data"]),
                             security_status="%s=%s"%(schema["statusField"],schema["status"]))
        return {"blockPath":"security/mac-filter",
                "payloadShape":"security-read-modify-write",
                "firewallMacSwitch":switch,"blockedMacs":last_read,
                "loginsDuringVerify":used}
    def _read_blocked(self,deadline_secs,reader=None):
        """Read the deny-list, surviving the WLAN restart a block causes.

        No login churn: read with the live session first and re-login
        only when the modem says the session died (125001/2/3) or is
        unreachable. The old code did a full SCRAM login on every poll,
        which can trip the modem's login throttling and make a block
        that WAS applied look unverifiable (NP-MODEM-03).
        Returns (blocked_macs_or_None, logins_used). None = never got a
        successful read before the deadline."""
        deadline=time.time()+deadline_secs; delay=2; logins=0; need_login=False
        while True:
            try:
                if need_login:
                    self.authenticated=False; self.cookie=""; self.token=""
                    self.login(); logins+=1; need_login=False
                return (reader() if reader else self._mac_filter_locked()["blocked"]),logins
            except ModemError as e:
                if getattr(e,"code","") in ("modem_125001","modem_125002","modem_125003","unreachable","no_session","login_failed"):
                    need_login=True
                elif getattr(e,"code","")=="modem_busy":
                    pass
                else:
                    raise
            except Exception:
                need_login=True
            if time.time()>=deadline: return None,logins
            time.sleep(min(delay,max(0.1,deadline-time.time()))); delay=min(delay*2,8)
    def _verify_blocked(self,mac,blocked,deadline_secs=40,reader=None):
        macs=[mac] if isinstance(mac,str) else list(mac)
        """Poll until the deny-list reflects the write or deadline passes.
        Returns (verified, last_read_list_or_None, logins). A successful
        read whose list is unchanged is proof the write did not take —
        the caller may then retry with the other payload shape. No read
        at all means unknown: never rewrite blindly."""
        deadline=time.time()+deadline_secs; logins=0; last=None
        while True:
            remaining=deadline-time.time()
            if remaining<=0: return False,last,logins
            now,used=self._read_blocked(min(remaining,20),reader=reader); logins+=used
            if now is not None:
                last=now
                if all((m in now)==bool(blocked) for m in macs): return True,now,logins
                if time.time()>=deadline: return False,last,logins
                time.sleep(min(3,max(0.1,deadline-time.time())))
            else:
                return False,last,logins
    def _device_gone(self,mac,deadline_secs=15):
        macs={mac} if isinstance(mac,str) else set(mac)
        """Secondary proof: device no longer associated. Host lists can
        be stale, so this never overrides the deny-list read; it only
        upgrades the report from "in list" to "actually kicked"."""
        deadline=time.time()+deadline_secs
        while True:
            try:
                hosts=self._devices_locked()
                if not any(d.get("mac") in macs and d.get("active",True) for d in hosts):
                    return True
            except Exception:
                pass
            if time.time()>=deadline: return False
            time.sleep(3)
    def _target_ssid_indexes(self,mac,rows,blocked):
        """Indexes of the network(s) this device actually uses.

        The old payload wrote the same block list into EVERY SSID row
        (2.4 + 5GHz + guest + phantom), restarting every radio and
        dropping the agent PC itself. The documented HiLink form sends
        one Ssid row per Index; we touch only the device's own network.
        """
        slots=self._slot_macs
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
            # Unknown network: every enabled real network incl. guest,
            # else the device escapes through the one we skipped.
            main=[x["index"] for x in self._ssids()
                  if x["enabled"] and not x["ssid"].upper().startswith("H155")]
            row_idx={str(r.get("Index","")) for r in rows}
            main=[i for i in main if i in row_idx]
            if main: return main
        except Exception:
            pass
        return [str(rows[0].get("Index","0"))] if rows else ["0"]
    def set_blocked(self,mac,blocked,verify_secs=40):
        with self._lock:
            return self._set_blocked_locked([mac],blocked,verify_secs)
    def set_blocked_many(self,macs,blocked,verify_secs=40):
        """Block every known Wi-Fi interface of one grouped device in one
        modem write. The UI groups interfaces by device name; sending only
        the first MAC left the same phone reachable through another
        private/interface MAC shown in the same row."""
        with self._lock:
            return self._set_blocked_locked(list(macs or []),blocked,verify_secs)
    def _set_blocked_locked(self,macs_in,blocked,verify_secs=40):
        """WLAN deny-list first, firewall LAN MAC filter as fallback.
        Order flipped 2026-12-22: Hussein's own h155_381_gui.py proved
        wlan/multi-macfilter-settings block/unblock fast on his H155-381,
        while the security/mac-filter entry shape is still guessed
        (v3.28.54, untested on his modem). Unblock removes from both
        lists and verifies the union is clear."""
        if not self.authenticated: self.login()
        macs=[]
        for raw in macs_in:
            mac=str(raw or "").replace("-",":").upper()
            if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",mac):
                raise ModemError("عنوان MAC غير صالح.","bad_mac",400)
            if mac not in macs: macs.append(mac)
        if not macs: raise ModemError("عنوان MAC غير صالح.","bad_mac",400)
        started=time.time(); names={}
        try:
            for d in self._devices_locked():
                if d.get("mac") in macs and d.get("name") not in ("","--"):
                    names[d["mac"]]=re.sub(r"[^A-Za-z0-9 _.-]","",d["name"])[:32]
        except Exception: pass
        wlan_result=None; wlan_error=None
        try:
            wlan_result=self._set_wlan_blocked_locked(macs,blocked,verify_secs)
        except ModemError as e:
            if getattr(e,"code","")=="verify_pending" and getattr(e,"last_read",None) is None and blocked:
                # Modem never answered after the write: outcome unknown,
                # never rewrite blindly on the other list.
                raise
            wlan_error=e
        if blocked and wlan_result:
            wlan_result.setdefault("blockPath","wlan/multi-macfilter-settings")
            return wlan_result
        security_result=None; security_error=None
        try:
            security_result=self._set_security_blocked_locked(
                macs,blocked,names,min(verify_secs,15))
        except ModemError as e:
            if getattr(e,"code","")=="security_verify_pending" and getattr(e,"last_read",None) is None and blocked:
                raise ModemError("أُرسل طلب الحظر ولم يرد المودم للتحقق؛ لم يثبت التنفيذ بعد، حدّث الأجهزة بعد قليل.",
                                 "verify_pending",409) from e
            security_error=e
        if blocked:
            if security_result:
                gone=self._device_gone(macs,deadline_secs=3)
                return {"mac":macs[0],"macs":macs,"blocked":True,"verified":True,
                        "deviceGone":gone,"targetIndexes":[],
                        "elapsedSecs":round(time.time()-started,1),
                        "note":"طُبّق الحظر وتُحقق منه في قائمة تصفية MAC بجدار الحماية"+
                               (" وانقطع الجهاز فعلًا." if gone else
                                "؛ قد يبقى الجهاز ظاهرًا متصلًا لكن بلا إنترنت، جرّبه فعليًا."),
                        **security_result}
            raise ModemError("لم يثبت الحظر في قائمة الواي فاي ولا في قائمة جدار الحماية بعد القراءة الراجعة؛ لم يُعلن نجاحًا.",
                             "verify_pending",409,
                             security_error=getattr(security_error,"code","") if security_error else "",
                             schema_keys=getattr(security_error,"schema_keys",None) if security_error else None,
                             security_status=getattr(security_error,"security_status",None) if security_error else None) from (wlan_error or security_error)
        # Unblock: both lists attempted above; the union read is proof.
        try:
            still=[m for m in macs if m in self.mac_filter()["blocked"]]
        except Exception:
            still=None
        if still:
            raise ModemError("ما زال الجهاز في قائمة حظر بالمودم؛ لم يثبت فك الحظر كاملًا.",
                             "verify_pending",409,
                             security_error=getattr(security_error,"code","") if security_error else "",
                             schema_keys=getattr(security_error,"schema_keys",None) if security_error else None,
                             security_status=getattr(security_error,"security_status",None) if security_error else None)
        if still is None and wlan_result is None and security_result is None:
            raise wlan_error or security_error or ModemError(
                "لم يثبت فك الحظر بعد القراءة الراجعة؛ لم يُعلن نجاحًا.","verify_pending",409)
        result=wlan_result or {"mac":macs[0],"macs":macs,"blocked":False,
                               "verified":True,"deviceGone":None,
                               "note":"فُك الحظر وتُحقق من قوائم المودم."}
        result.setdefault("blockPath","wlan/multi-macfilter-settings")
        if security_error is not None and still is not None:
            result["securityError"]=getattr(security_error,"code","")
            result["securitySchemaKeys"]=getattr(security_error,"schema_keys",None)
            result["securityStatus"]=getattr(security_error,"security_status",None)
        return result
    def _set_wlan_blocked_locked(self,macs_in,blocked,verify_secs=40):
        if not self.authenticated: self.login()
        macs=[]
        for raw in macs_in:
            mac=str(raw or "").replace("-",":").upper()
            if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",mac):
                raise ModemError("عنوان MAC غير صالح.","bad_mac",400)
            if mac not in macs: macs.append(mac)
        if not macs: raise ModemError("عنوان MAC غير صالح.","bad_mac",400)
        mac=macs[0]
        started=time.time()
        state=self._mac_filter_locked(); path=state["path"]; data=state["data"]
        ssids=((data.get("Ssids") or {}).get("Ssid") if isinstance(data.get("Ssids"),dict) else None)
        if ssids is not None:
            if isinstance(ssids,dict): ssids=[ssids]
            slots=self._slot_macs
            def hostnames(row):
                out={}
                for i in range(16):
                    v=row.get("WifiMacFilterMac%d"%i) or row.get("wifimacfiltermac%d"%i)
                    if v: out[str(v).replace("-",":").upper()]=str(row.get("wifihostname%d"%i,""))
                return out
            original=[dict(r) for r in ssids if isinstance(r,dict)]
            targets=[]
            for _m in macs:
                for _idx in self._target_ssid_indexes(_m,original,blocked):
                    if _idx not in targets: targets.append(_idx)
            # Device hostname for its slot: documented HiLink examples
            # always send wifihostname{i}; blank hostnames and full-row
            # copies with read-only fields are the prime suspects for a
            # write the firmware silently ignores.
            dev_names={}
            try:
                for d in self._devices_locked():
                    if d.get("mac") in macs and d.get("name") not in ("","--"):
                        dev_names[d["mac"]]=re.sub(r"[^A-Za-z0-9 _.-]","",d["name"])[:32]
            except Exception: pass
            plans={}   # index -> (new_list, {mac: hostname})
            other_lists={}
            for r in original:
                idx=str(r.get("Index","")); cur=slots(r); names=hostnames(r)
                if idx in targets:
                    if str(r.get("WifiMacFilterStatus","0"))=="1":
                        raise ModemError("قائمة حظر الواي فاي بوضع السماح؛ لم يُغيَّر وضعها حتى لا تنقلب قائمتها.",
                                         "mac_filter_allow_mode",409)
                    kept=[m for m in cur if m not in macs]
                    if blocked:
                        if len(kept)+len(macs)>16: raise ModemError("قائمة الحظر ممتلئة (16 جهازًا).","mac_filter_full",409)
                        for _m in macs:
                            kept.append(_m); names[_m]=dev_names.get(_m) or "NetPro-device"
                    plans[idx]=(kept,names)
                elif cur:
                    other_lists[idx]=(cur,names)
            if not plans:
                raise ModemError("تعذر تحديد شبكة الجهاز في قائمة الحظر؛ لم يُرسل تغيير.","mac_filter_schema",409)
            def hussein_rows():
                # Hussein's proven shape (h155_381_gui.py, fast on his
                # H155-381): POST every Ssid row exactly as read, mutate
                # only the target row(s): status=2 and the MAC in the
                # first empty of 16 slots (existing key casing kept);
                # unblock clears the matching slot to "" and leaves the
                # status untouched. No fields added or stripped. NetPro
                # previously sent target rows only, rebuilt, with added
                # wifihostname{i} fields -- never tried this exact form.
                rows=copy.deepcopy(original)
                for r in rows:
                    idx=str(r.get("Index",""))
                    if idx not in plans: continue
                    if blocked:
                        r["WifiMacFilterStatus"]="2"
                        present=set(slots(r))
                        for _m in macs:
                            if _m in present: continue
                            for i in range(16):
                                camel="WifiMacFilterMac%d"%i; lower="wifimacfiltermac%d"%i
                                if camel in r and not r.get(camel):
                                    r[camel]=_m; break
                                if lower in r and not r.get(lower):
                                    r[lower]=_m; break
                                if camel not in r and lower not in r:
                                    r[camel]=_m; break
                            present.add(_m)
                    else:
                        for i in range(16):
                            for k in ("WifiMacFilterMac%d"%i,"wifimacfiltermac%d"%i):
                                v=r.get(k)
                                if v and str(v).replace("-",":").upper() in macs:
                                    r[k]=""
                return rows
            def minimal_rows():
                rows=[]
                for idx,(macs,names) in plans.items():
                    item={"Index":idx,"WifiMacFilterStatus":"2" if macs else "0"}
                    for i,m in enumerate(macs):
                        item["WifiMacFilterMac%d"%i]=m
                        item["wifihostname%d"%i]=names.get(m) or "NetPro-device"
                    rows.append(item)
                return rows
            def full_rows():
                rows=[]
                for r in original:
                    idx=str(r.get("Index",""))
                    if idx not in plans: continue
                    macs,names=plans[idx]; item=dict(r)
                    item["WifiMacFilterStatus"]="2" if macs else "0"
                    for i in range(16):
                        item["WifiMacFilterMac%d"%i]=macs[i] if i<len(macs) else ""
                        if "wifihostname%d"%i in item or i<len(macs):
                            item["wifihostname%d"%i]=names.get(macs[i],"") if i<len(macs) else ""
                    rows.append(item)
                return rows
            shapes=[("hussein-all-rows",hussein_rows),("minimal",minimal_rows),("full",full_rows)]
            logins=0; last_read=None
            for pos,(shape,build) in enumerate(shapes):
                try:
                    self.request("POST",path,{"Ssids":{"Ssid":build()}})
                except ModemError as e:
                    if getattr(e,"code","") not in ("unreachable","transport","timeout","modem_125001","modem_125002","modem_125003"):
                        if pos<len(shapes)-1: continue   # rejected shape: try the next
                        raise
                    # Connection dropped mid-restart: write may have
                    # landed. Verify by read; do not rewrite blindly.
                ok,last_read,used=self._verify_blocked(macs,blocked,verify_secs); logins+=used
                if ok:
                    # Restore other networks only if a shape wiped them.
                    if other_lists:
                        try:
                            after=self._mac_filter_locked()["data"]
                            arows=self._mac_rows(after) or {}
                            lost=[idx for idx,(cur,_n) in other_lists.items()
                                  if set(arows.get(idx,("0",[]))[1])!=set(cur)]
                            if lost:
                                saved=dict(plans); plans.clear()
                                for idx in lost: plans[idx]=other_lists[idx]
                                self.request("POST",path,{"Ssids":{"Ssid":minimal_rows()}})
                                plans.clear(); plans.update(saved)
                                _n,used=self._read_blocked(20); logins+=used
                        except Exception:
                            pass
                    gone=self._device_gone(macs,deadline_secs=5) if blocked else None
                    return {"mac":mac,"macs":macs,"blocked":bool(blocked),"verified":True,
                            "deviceGone":gone,"payloadShape":shape,
                            "targetIndexes":targets,"blockedMacs":last_read,
                            "loginsDuringVerify":logins,
                            "elapsedSecs":round(time.time()-started,1),
                            "note":("طُبّق الحظر وتُحقق من قائمة المودم"+(" وانقطع الجهاز فعلًا." if gone else "؛ لم يختفِ الجهاز من قائمة المتصلين بعد، جرّبه فعليًا."))
                            if blocked else "فُك الحظر وتُحقق من قائمة المودم."}
                if last_read is None:
                    break   # modem never answered: unknown, don't rewrite
                # Read succeeded and list is unchanged: this shape was
                # silently ignored. One retry with the other shape.
            raise ModemError("لم يثبت "+("الحظر" if blocked else "فك الحظر")+" في قائمة الواي فاي بعد القراءة الراجعة؛ لم يُعلن نجاحًا.","verify_pending",409,last_read=last_read)
        # Non-Ssids structures: build only from recognized shapes.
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
        kept=[c for c in original if cmac(c) not in macs]
        if blocked:
            if len(kept)+len(macs)>10: raise ModemError("قائمة الحظر ممتلئة (10 أجهزة).","mac_filter_full",409)
            kept.extend({"wifihostname":"NetPro-device","WifiMacFilterMac":m} for m in macs)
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
        ok,now,_used=self._verify_blocked(macs,blocked,verify_secs)
        if not ok:
            raise ModemError("لم يثبت "+("الحظر" if blocked else "فك الحظر")+" بعد القراءة الراجعة؛ لم يُعلن نجاحًا.","verify_pending",409)
        return {"mac":mac,"macs":macs,"blocked":bool(blocked),"verified":True,"blockedMacs":now,
                "deviceGone":self._device_gone(macs) if blocked else None}
