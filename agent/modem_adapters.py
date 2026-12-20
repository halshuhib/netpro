#!/usr/bin/env python3
"""Family login adapters + credential-free fingerprint detection.

Implemented families log in with the client's own typed password and verify
the session before claiming success; fingerprint-only families are detected
and then refused explicitly.  No default/super-admin credential exists here.
Reads are whitelist-only and never return wifi passwords, IMEI or serials.
"""
import base64, hashlib, http.client, ipaddress, json, re, socket
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urlencode
try:
    from huawei_h155 import ModemError
except Exception:  # pragma: no cover - partial install fallback
    class ModemError(Exception):
        def __init__(self, message, code="modem_error", status=502):
            super().__init__(message); self.code = code; self.status = status
import modem_registry as registry

def private_ip(address, allow_loopback=False):
    try:
        ip = ipaddress.ip_address(str(address or "").strip())
    except ValueError:
        raise ModemError("عنوان مودم غير صالح.", "bad_address", 400)
    if ip.is_unspecified or ip.is_multicast or ip.is_reserved:
        raise ModemError("يسمح فقط بعنوان مودم خاص داخل شبكتك.", "bad_address", 400)
    if ip.is_loopback:
        if allow_loopback:
            return str(ip)
        raise ModemError("يسمح فقط بعنوان مودم خاص داخل شبكتك.", "bad_address", 400)
    if not ip.is_private:
        raise ModemError("يسمح فقط بعنوان مودم خاص داخل شبكتك.", "bad_address", 400)
    return str(ip)

def http_transport(address, timeout=3):
    def call(method, path, body=None, headers=None):
        conn = http.client.HTTPConnection(address, 80, timeout=timeout)
        try:
            conn.request(method, path, body=body, headers=headers or {})
            r = conn.getresponse(); data = r.read(262145)
            return r.status, dict(r.getheaders()), data
        except OSError:
            raise ModemError("تعذر الوصول للمودم؛ تأكد أن الكمبيوتر على شبكته نفسها.", "unreachable")
        finally:
            conn.close()
    return call

class _Base:
    family_id = ""
    def __init__(self, address, username, password, model="", transport=None):
        self.address = private_ip(address)
        self.username = str(username or "").strip()
        self.password = password or ""
        self.model = model or "--"
        self.transport = transport or http_transport(self.address)
        self.cookie = ""; self.authenticated = False
    def _call(self, method, path, body=None, headers=None):
        h = {"User-Agent": "NetPro-ModemAdapter"}
        if self.cookie:
            h["Cookie"] = self.cookie
        h.update(headers or {})
        status, hdrs, data = self.transport(method, path, body, h)
        cookie = hdrs.get("Set-Cookie") or hdrs.get("set-cookie")
        if cookie:
            self.cookie = cookie.split(";", 1)[0]
        if len(data) > 262144:
            raise ModemError("رد المودم كبير جدًا.", "bad_modem_reply")
        return status, hdrs, data
    def _require_password(self):
        if not self.password:
            raise ModemError("أدخل كلمة مرور المودم الحالية في NetPro.", "password_required", 400)
    def logout(self):
        self.password = ""; self.cookie = ""; self.authenticated = False

class ZteAdapter(_Base):
    """ZTE goform login: LD nonce + SHA-256(password+LD), verified by a
    follow-up command read.  CPE/MiFi are password-only; ONT adds username."""
    family_id = "zte-cpe-ont"
    def __init__(self, address, username, password, model="", auth_type="password-only", transport=None):
        super().__init__(address, username, password, model, transport)
        self.auth_type = auth_type
    def _cmd(self, cmd):
        path = "/goform/goform_get_cmd_process?isTest=false&multi_data=1&cmd=" + quote(cmd, safe=",")
        status, _, data = self._call("GET", path, headers={"Referer": "http://" + self.address + "/"})
        if status >= 400:
            raise ModemError("رفض مودم ZTE الطلب (HTTP %d)." % status, "modem_http")
        try:
            return json.loads(data.decode("utf-8", "ignore"))
        except ValueError:
            raise ModemError("رد مودم ZTE غير مفهوم.", "bad_modem_reply")
    def login(self):
        self._require_password()
        if self.auth_type == "username-password" and not self.username:
            raise ModemError("أدخل اسم مستخدم المودم كما يظهر في صفحة دخوله.", "username_required", 400)
        ld = str(self._cmd("LD").get("LD") or "")
        if not ld:
            raise ModemError("لم يعط مودم ZTE رمز دخول (LD)؛ قد تختلف نسخة برنامجه.", "no_ld")
        digest = hashlib.sha256((self.password + ld).encode()).hexdigest()
        fields = {"isTest": "false", "goformId": "LOGIN", "password": digest}
        if self.auth_type == "username-password":
            fields["username"] = self.username
        status, _, data = self._call(
            "POST", "/goform/goform_set_cmd_process", urlencode(fields).encode(),
            {"Content-Type": "application/x-www-form-urlencoded",
             "Referer": "http://" + self.address + "/"})
        if status >= 400:
            raise ModemError("رفض مودم ZTE الدخول (HTTP %d)." % status, "login_failed", 401)
        try:
            result = json.loads(data.decode("utf-8", "ignore"))
        except ValueError:
            result = {}
        if str(result.get("result")) not in ("0", "success", "SUCCESS"):
            raise ModemError("كلمة مرور المودم" + (" أو اسم المستخدم" if self.auth_type == "username-password" else "") +
                             " غير صحيحة، أو تغيّرت طريقة دخول هذا الطراز.", "login_failed", 401)
        # Verify with a protected read; a bare HTTP 200 is never success.
        info = self._cmd("wa_inner_version,cr_version,network_type,signalbar")
        if not any(str(info.get(k) or "") for k in ("wa_inner_version", "cr_version", "network_type")):
            raise ModemError("لم يتحقق دخول ZTE بقراءة لاحقة؛ لن ندّعي النجاح.", "verify_failed", 401)
        self.authenticated = True; self._info = info; self.password = ""
        return {"authenticated": True, "model": self.model, "address": self.address,
                "familyId": self.family_id}
    def read(self):
        if not self.authenticated:
            self.login()
        info = getattr(self, "_info", {}) or {}
        try:
            info = {**info, **self._cmd("wa_inner_version,cr_version,network_type,signalbar,rssi,rsrp,sinr")}
        except ModemError:
            pass
        pick = {k: info[k] for k in ("network_type", "signalbar", "rssi", "rsrp", "sinr")
                if str(info.get(k) or "") not in ("", "null")}
        return {"authenticated": True, "model": self.model,
                "firmware": str(info.get("wa_inner_version") or info.get("cr_version") or "--"),
                "hardware": "--", "connection": pick, "networks": []}

class HuaweiOntAdapter(_Base):
    """Huawei ONT login.cgi with RandCount + base64 password (client-typed),
    verified by fetching a protected page that is not the login form."""
    family_id = "huawei-ont-ftth"
    def login(self):
        self._require_password()
        if not self.username:
            raise ModemError("أدخل اسم مستخدم المودم كما يظهر في صفحة دخوله.", "username_required", 400)
        status, _, data = self._call("GET", "/asp/GetRandCount.asp")
        rand = data.decode("utf-8", "ignore").strip().strip('"')
        if status >= 400 or not re.fullmatch(r"[A-Za-z0-9_\-]{4,128}", rand or ""):
            raise ModemError("لم يعط مودم Huawei ONT رمز دخول؛ قد تختلف نسخة برنامجه.", "no_rand")
        fields = {"UserName": self.username,
                  "PassWord": base64.b64encode(self.password.encode()).decode(),
                  "Language": "english", "x.X_HW_Token": rand}
        status, _, data = self._call(
            "POST", "/login.cgi", urlencode(fields).encode(),
            {"Content-Type": "application/x-www-form-urlencoded",
             "Referer": "http://" + self.address + "/"})
        body = data.decode("utf-8", "ignore")
        if status >= 400 or re.search(r"(password|UserName).{0,40}(error|incorrect|invalid)", body, re.I):
            raise ModemError("اسم مستخدم المودم أو كلمة مروره غير صحيحة.", "login_failed", 401)
        # Verify: a protected status page must answer without the login form.
        verified = False; firmware = "--"
        for path in ("/html/ssmp/deviceinfo/deviceinfo.asp", "/html/bbsp/common/ontinfo.asp", "/index.asp"):
            try:
                s2, _, d2 = self._call("GET", path)
            except ModemError:
                continue
            text = d2.decode("utf-8", "ignore")
            if s2 < 400 and "login.cgi" not in text and not re.search(r'name=["\']PassWord', text):
                verified = True
                m = re.search(r"\b(V\d+R\d+[A-Z0-9]*)\b", text)
                if m:
                    firmware = m.group(1)
                break
        if not verified:
            raise ModemError("لم يتحقق دخول Huawei ONT بصفحة محمية؛ لن ندّعي النجاح. "
                             "تأكد من اسم المستخدم وكلمة المرور في صفحة المودم نفسها.", "verify_failed", 401)
        self.authenticated = True; self._firmware = firmware; self.password = ""
        return {"authenticated": True, "model": self.model, "address": self.address,
                "familyId": self.family_id}
    def read(self):
        if not self.authenticated:
            self.login()
        return {"authenticated": True, "model": self.model,
                "firmware": getattr(self, "_firmware", "--"), "hardware": "--",
                "connection": {}, "networks": []}

# ---- credential-free fingerprint detection (auto-detect is the main path) ----
def _get(transport, path):
    try:
        status, hdrs, data = transport("GET", path, None, {"User-Agent": "NetPro-Detect"})
        return status, hdrs, data.decode("utf-8", "ignore")
    except Exception:
        return None, {}, ""

def _model_hint(text, entries):
    norm = re.sub(r"[^a-z0-9]", "", text.lower())
    pairs = [(e, model) for e in entries for model in e["models"]]
    # 1) Full name or distinctive code, e.g. "H155-381".
    for e, model in pairs:
        key = re.sub(r"[^a-z0-9]", "", model.lower())
        codes = re.findall(r"[a-z]{1,4}\d{3,4}[a-z0-9\-]*", model.lower())
        if key and key in norm:
            return e, model
        for code in codes:
            if re.sub(r"[^a-z0-9]", "", code) in norm and len(code) >= 5:
                return e, model
    # 2) Base name without the parenthesised code: the H155 login page only
    # announces "5G CPE 5", never "H155-381".  Longest base first so
    # "5G CPE 5 Ultra" (H158) wins over its "5G CPE 5" (H155) prefix.
    bases = []
    for e, model in pairs:
        base = re.sub(r"\s*\([^)]*\)\s*", " ", model).strip()
        key = re.sub(r"[^a-z0-9]", "", base.lower())
        if len(key) >= 5:
            bases.append((len(key), e, model, key))
    for _, e, model, key in sorted(bases, key=lambda b: -b[0]):
        if key in norm:
            return e, model
    return None, ""

def _tcp_reachable(address, timeout=0.4):
    try:
        with socket.create_connection((address, 80), timeout=timeout):
            return True
    except OSError:
        return False

def fingerprint(address, transport=None):
    """Detect family/model hints at one private address.  Sends no password."""
    address = private_ip(address, allow_loopback=True)
    if transport is None and not _tcp_reachable(address):
        return {"address": address, "reachable": False, "familyId": None,
                "familyLabel": "--", "confidence": "none", "evidence": [],
                "title": "", "server": "", "modelHint": "--", "entryId": None,
                "candidates": []}
    transport = transport or http_transport(address, timeout=1.5)
    evidence = []; family_id = ""; confidence = "none"; title = ""; server = ""
    status, hdrs, body = _get(transport, "/api/webserver/SesTokInfo")
    if status and status < 400 and ("SesInfo" in body or "TokInfo" in body):
        family_id, confidence = "huawei-hilink-5g", "high"; evidence.append("HiLink SesTokInfo")
    if not family_id:
        status, hdrs, body = _get(transport, "/goform/goform_get_cmd_process?isTest=false&cmd=LD")
        if status and status < 400 and '"LD"' in body:
            family_id, confidence = "zte-cpe-ont", "high"; evidence.append("ZTE goform LD")
    if not family_id:
        status, hdrs, body = _get(transport, "/asp/GetRandCount.asp")
        if status and status < 400 and re.fullmatch(r'"?[A-Za-z0-9_\-]{4,128}"?\s*', body or ""):
            family_id, confidence = "huawei-ont-ftth", "high"; evidence.append("Huawei ONT RandCount")
    status, hdrs, home = _get(transport, "/")
    server = str(hdrs.get("Server") or hdrs.get("server") or "")[:80]
    m = re.search(r"<title[^>]*>([^<]{1,120})</title>", home, re.I)
    title = m.group(1).strip() if m else ""
    text = (title + " " + server + " " + home[:4000])
    if not family_id:
        status, _, login_page = _get(transport, "/login.cgi")
        if status and status < 400 and re.search(r"nokia|alcatel|AdminGPON|G-2\d\d", login_page + text, re.I):
            family_id, confidence = "nokia-ont-ftth", "medium"; evidence.append("Nokia ONT login page")
            text += " " + login_page[:4000]
    if not family_id:
        status, _, body = _get(transport, "/cgi-bin/luci/;stok=/locale?form=lang")
        if (status and status < 400 and ("lang" in body or "Archer" in body)) or \
           re.search(r"archer|deco|tp-link", text, re.I):
            family_id, confidence = "tplink-archer-5g", "medium"; evidence.append("TP-Link locale/Archer")
    if not family_id and home:
        family_id, confidence = "generic-web-ui", "low"; evidence.append("واجهة ويب تستجيب")
    if family_id == "huawei-hilink-5g":
        # Unauthenticated HiLink basic info names the device (DeviceName)
        # even when the login page title is only "5G CPE 5".  Whitelist:
        # only the name fields feed the hint; IMEI/serial are never read out.
        _, _, basic = _get(transport, "/api/device/basic_information")
        names = re.findall(r"<(?:DeviceName|devicename|ProductFamily)>([^<]{1,80})</",
                           basic or "")
        if names:
            text += " " + " ".join(names)
            evidence.append("HiLink basic_information")
    entries = registry.entries_for_family(family_id, address) if family_id else []
    entry, model = _model_hint(text, entries or registry.ENTRIES)
    if entry and entry not in entries:
        entries = [entry] + entries
    reachable = bool(home or evidence)
    return {"address": address, "reachable": reachable, "familyId": family_id or None,
            "familyLabel": registry.FAMILIES[family_id]["label"] if family_id else "--",
            "confidence": confidence, "evidence": evidence, "title": title[:120],
            "server": server, "modelHint": model or "--",
            "entryId": entry["id"] if entry else None,
            "candidates": [{"entryId": e["id"], "manufacturer": e["manufacturer"],
                            "models": e["models"], "authType": e["authType"],
                            "usernameHint": e["usernameHint"], "gateways": e["gateways"],
                            "adapter": e["adapter"]} for e in entries]}

def detect(addresses=None, fingerprint_fn=None):
    """Auto-detect across candidate gateways; first high-confidence wins,
    otherwise every reachable match is returned for manual fallback."""
    fingerprint_fn = fingerprint_fn or fingerprint
    targets = addresses or registry.candidate_gateways()
    matches = []
    if fingerprint_fn is fingerprint and len(targets) > 1:
        # Parallel real probing: silent gateways no longer delay the modem
        # that actually answers (H155 at 192.168.8.1 was behind three of them).
        def probe(address):
            try:
                return fingerprint_fn(address)
            except ModemError:
                return None
        with ThreadPoolExecutor(max_workers=min(8, len(targets))) as pool:
            results = list(pool.map(probe, targets))
        matches = [fp for fp in results if fp and fp.get("reachable") and fp.get("familyId")]
    else:
        for address in targets:
            try:
                fp = fingerprint_fn(address)
            except ModemError:
                continue
            if fp.get("reachable") and fp.get("familyId"):
                matches.append(fp)
                if fp.get("confidence") == "high" and not addresses:
                    break
    best = None
    for fp in matches:
        if best is None or (fp["confidence"] == "high" and best["confidence"] != "high"):
            best = fp
    return {"matches": matches, "best": best,
            "needsManualSelection": bool(best and len(best.get("candidates") or []) != 1
                                         and not best.get("entryId"))}
