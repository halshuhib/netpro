#!/usr/bin/env python3
"""NetPro local agent v3.16.1 - stdlib only, binds 127.0.0.1.

Security model:
- One-time pairing code (5 min) printed in this window -> session token.
- Background autostart: installer registers a hidden logon supervisor;
  the agent starts by itself with no modem password stored. The page
  discovers it and pairs automatically from an allowed origin only
  (custom header forces CORS preflight; foreign origins are refused).
  The one-time nonce protocol path remains as a manual fallback.
- CORS restricted to the NetPro Pages origin and localhost pages.
- Modem password lives only in this process memory; disconnect wipes it.
- H155 guest toggle is adapter-backed with verify/rollback; other writes return 409 until proven live.
- Device block/unblock user-requested; 409 until proven.
"""
import argparse, concurrent.futures, http.client, ipaddress, json, os, re, secrets, socket, subprocess, sys, threading, time, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from huawei_h155 import HuaweiH155, ModemError
    import modem_registry as registry
    from modem_adapters import ZteAdapter, HuaweiOntAdapter, fingerprint as modem_fingerprint, detect as modem_detect, private_ip
except Exception:  # old partial installs fail explicitly, never fake control
    HuaweiH155 = None; registry = None
    class ModemError(Exception):
        code="adapter_missing"; status=502

VERSION = "3.28.58"
NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{16,64}$")
ALLOWED_ORIGINS = {"https://halshuhib.github.io"}
LOCAL_ORIGIN = re.compile(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$")
HOST_RE = re.compile(r"^[A-Za-z0-9.\-]{1,253}$")
IP_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")

def hidden_subprocess_kwargs():
    """No CMD/console flash on Windows for ping/arp/launcher children."""
    if os.name != "nt":
        return {}
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = 0  # SW_HIDE
    return {"creationflags": 0x08000000, "startupinfo": si}  # CREATE_NO_WINDOW

class State:
    def __init__(self):
        self.lock = threading.Lock()
        self.pair_code = None
        self.pair_expires = 0
        self.token = None
        self.tokens = set()
        self.modem = None          # {address, username, password} memory only
        self.port = None
        self.autopair_nonce = None
        self.autopair_expires = 0
    def new_pair_code(self):
        with self.lock:
            self.pair_code = "%06d" % secrets.randbelow(1000000)
            self.pair_expires = time.time() + 300
            return self.pair_code
    def pair(self, code):
        with self.lock:
            if not self.pair_code or time.time() > self.pair_expires:
                return None, "انتهت صلاحية رمز الاقتران؛ أعد تشغيل الوسيط لرمز جديد."
            if not secrets.compare_digest(str(code or ""), self.pair_code):
                return None, "رمز الاقتران غير صحيح."
            self.pair_code = None  # one-time
            self.token = secrets.token_urlsafe(24); self.tokens.add(self.token)
            return self.token, None
    def arm_autopair(self, nonce):
        if not NONCE_RE.match(str(nonce or "")):
            return False
        with self.lock:
            self.autopair_nonce = str(nonce)
            self.autopair_expires = time.time() + 120
        return True
    def autopair(self, nonce):
        with self.lock:
            if not self.autopair_nonce or time.time() > self.autopair_expires:
                self.autopair_nonce = None
                return None, "انتهت مهلة الاقتران التلقائي؛ اضغط زر التشغيل مجددًا."
            if not secrets.compare_digest(str(nonce or ""), self.autopair_nonce):
                return None, "رمز الاقتران التلقائي غير مطابق."
            self.autopair_nonce = None  # one-time
            self.token = secrets.token_urlsafe(24); self.tokens.add(self.token)
            return self.token, None
    def issue_token(self):
        with self.lock:
            self.token = secrets.token_urlsafe(24); self.tokens.add(self.token)
            return self.token
    def authed(self, token):
        return bool(token and any(secrets.compare_digest(str(token), t) for t in list(self.tokens)))
    def wipe_modem(self):
        adapter = (self.modem or {}).get("adapter") if isinstance(self.modem, dict) else None
        with self.lock:
            self.modem = None
        if adapter:
            try: adapter.logout()
            except Exception: pass

STATE = State()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG_PATH = os.path.join(ROOT, "netpro-diagnostic.log")
STARTED_AT = time.strftime("%Y-%m-%d %H:%M:%S")
STARTED_EPOCH = int(time.time())

def device_id():
    """Stable 48-bit id for Chrome Private Network Access; not a secret."""
    path = os.path.join(ROOT, "netpro-device-id.txt")
    try:
        with open(path, encoding="utf-8") as f:
            v = f.read().strip()
        if re.fullmatch(r"([0-9a-f]{2}:){5}[0-9a-f]{2}", v):
            return v
    except OSError:
        pass
    v = ":".join("%02x" % b for b in secrets.token_bytes(6))
    try:
        with open(path, "w") as f:
            f.write(v)
    except OSError:
        pass
    return v

def log(msg):
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write("%s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg))
    except OSError:
        pass

VENDOR_OUI = {"00:1B:63":"Apple","3C:22:FB":"Apple","F0:18:98":"Apple","AC:BC:32":"Apple",
 "5C:3C:27":"Samsung","8C:77:12":"Samsung","D0:03:4B":"Apple","00:1A:11":"Google",
 "F4:F5:D8":"Google","3C:5A:B4":"Google","00:E0:FC":"Huawei","48:DB:50":"Huawei",
 "00:9A:CD":"Huawei","54:25:EA":"Huawei","B8:BC:5B":"Xiaomi","64:CC:2E":"Xiaomi",
 "00:17:88":"Philips Hue","EC:B5:FA":"Philips","00:04:4B":"NVIDIA","48:B0:2D":"NVIDIA",
 "B8:27:EB":"Raspberry Pi","DC:A6:32":"Raspberry Pi","00:1E:C0":"HP","3C:D9:2B":"HP",
 "00:14:22":"Dell","F8:BC:12":"Dell","00:23:24":"Lenovo","54:EE:75":"Lenovo",
 "00:1C:7F":"Sony","FC:0F:E6":"Sony","00:09:BF":"Nintendo","7C:BB:8A":"Nintendo"}
def device_vendor(mac):
    return VENDOR_OUI.get(mac[:8].upper(), "")
def device_type(name, vendor):
    n = (name or "").lower()
    if re.search(r"iphone|ipad|galaxy|pixel|android|phone|redmi|honor", n): return "جوال/لوحي"
    if re.search(r"tv|chromecast|apple-tv|shield|bravia", n): return "تلفزيون"
    if re.search(r"laptop|pc|desktop|macbook|windows|imac|thinkpad", n): return "كمبيوتر"
    if re.search(r"printer|hp-|canon|epson|brother", n): return "طابعة"
    if vendor in ("Apple", "Samsung", "Google", "Xiaomi"): return "جوال/لوحي غالبًا"
    if vendor in ("HP",): return "طابعة غالبًا"
    if vendor in ("Dell", "Lenovo"): return "كمبيوتر غالبًا"
    return "جهاز شبكة"
def _hostname(ip):
    try:
        name = socket.gethostbyaddr(ip)[0].strip().rstrip(".")
        return "" if name == ip else name
    except OSError:
        return ""
def parse_arp(text, gateway=None, resolve=False):
    """Real unicast LAN devices only: no multicast/broadcast/gateway/dupes."""
    devices, seen = [], set()
    for line in text.splitlines():
        m = re.search(r"(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})", line)
        if not m: continue
        ip_s, mac = m.group(1), m.group(2).replace("-", ":").upper()
        try: ip = ipaddress.ip_address(ip_s)
        except ValueError: continue
        if (not ip.is_private or ip.is_multicast or ip.is_reserved or ip.is_unspecified
                or ip.is_loopback or ip.is_link_local or ip_s.endswith(".255")
                or ip_s == gateway or mac in seen
                or mac == "FF:FF:FF:FF:FF:FF" or mac.startswith("01:00:5E")
                or int(mac[:2], 16) & 1):
            continue
        seen.add(mac)
        vendor = device_vendor(mac)
        devices.append({"ip": ip_s, "mac": mac, "name": "--", "vendor": vendor,
                        "type": device_type("", vendor)})
    if resolve and devices:
        # bounded per-host lookups; a slow resolver must not stall the page
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            futs = {ex.submit(_hostname, d["ip"]): d for d in devices}
            try:
                for fut in concurrent.futures.as_completed(futs, timeout=3):
                    name = fut.result()
                    if name:
                        d = futs[fut]; d["name"] = name; d["type"] = device_type(name, d["vendor"])
            except concurrent.futures.TimeoutError:
                pass
    return devices
def default_gateway():
    try:
        if os.name == "nt":
            out = subprocess.run(["route", "print", "-4"], capture_output=True, text=True, timeout=5, **hidden_subprocess_kwargs()).stdout
            m = re.search(r"0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)", out)
        else:
            out = subprocess.run(["ip", "route"], capture_output=True, text=True, timeout=5).stdout
            m = re.search(r"default via (\d+\.\d+\.\d+\.\d+)", out)
        return m.group(1) if m else None
    except (OSError, subprocess.TimeoutExpired):
        return None

def run_ping(host):
    if not HOST_RE.match(host or ""):
        return None, "عنوان غير صالح للبنق."
    flag = "-n" if os.name == "nt" else "-c"
    try:
        out = subprocess.run(["ping", flag, "3", host], capture_output=True, text=True, timeout=15, **hidden_subprocess_kwargs())
    except (OSError, subprocess.TimeoutExpired):
        return None, "تعذر تنفيذ البنق."
    times = [float(x) for x in re.findall(r"time[=<]([\d.]+)\s*ms", out.stdout)]
    if not times:
        return None, "لا رد من العنوان."
    return round(sum(times) / len(times), 1), None

def probe_modem(address):
    try:
        address = private_ip(address, allow_loopback=True)
    except Exception:
        return None, "يسمح فقط بعنوان مودم خاص داخل شبكتك."
    result = {"address": address, "reachable": False, "ports": []}
    for port in (80, 443):
        try:
            with socket.create_connection((address, port), timeout=0.6):
                result["ports"].append(port)
                break  # one answering port is enough; do not wait on the other
        except OSError:
            pass
    result["reachable"] = bool(result["ports"])
    return result, None

SUPPORT_FIELDS = ("brand", "model", "firmware", "provider", "connectionType", "capabilities")
UNSUPPORTED_LABEL = "غير مدعوم حاليًا — سيتم إدراجه مستقبلًا"
SUPPORT_QUEUE = os.path.join(ROOT, "netpro-support-requests.jsonl")

def sanitize_support(data):
    out = {}
    for f in SUPPORT_FIELDS:
        v = (data or {}).get(f)
        if f == "capabilities":
            out[f] = [str(x)[:80] for x in v[:20]] if isinstance(v, list) else []
        else:
            out[f] = str(v or "").strip()[:120] or "--"
    out["status"] = UNSUPPORTED_LABEL
    return out

def fingerprint_modem(address):
    """Auto-detection fingerprint: family/model candidates, no password sent."""
    if registry is None:
        return None, "قاعدة المودمات غير موجودة في هذه النسخة؛ حدّث الوسيط بملف التحديث والربط."
    try:
        fp = modem_fingerprint(address)
    except ModemError as e:
        return None, str(e)
    entry = registry.entry_by_id(fp.get("entryId") or "")
    return {**fp,
            "brand": entry["manufacturer"] if entry else "--",
            "model": fp.get("modelHint") or "--", "firmware": "--", "provider": "--",
            "connectionType": "--",
            "capabilities": fp.get("evidence") or [],
            "status": UNSUPPORTED_LABEL if not entry else "مدرج في قاعدة المودمات السعودية"}, None


# ---- v2.7 services: alerts, real speed test, dashboard, support tickets ----
SPEED_QUEUE = os.path.join(ROOT, "netpro-speed-history.jsonl")
ALERT_QUEUE = os.path.join(ROOT, "netpro-alerts.jsonl")
TICKET_QUEUE = os.path.join(ROOT, "netpro-support-tickets.jsonl")
KNOWN_DEVICES = os.path.join(ROOT, "netpro-known-devices.json")
MONITOR_STATE = {"internet": None, "deviceMacs": None}

def read_jsonl(path, limit=200):
    items=[]
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                try: items.append(json.loads(line))
                except ValueError: pass
    except OSError: pass
    return items[-limit:]

def append_jsonl(path, obj):
    try:
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(obj, ensure_ascii=False) + "\n")
        return True
    except OSError:
        return False

SERVICE_STATE_PATH=os.path.join(ROOT,"netpro-service-state.json")
def load_service_state():
    try:
        with open(SERVICE_STATE_PATH,encoding="utf-8") as f:
            d=json.load(f)
        return {"deviceNames":d.get("deviceNames") or {},"schedules":d.get("schedules") or [],
                "speedLimits":d.get("speedLimits") or [],"siteRules":d.get("siteRules") or [],
                "rebootSchedule":d.get("rebootSchedule") or {"enabled":False,"time":"04:00"}}
    except Exception: return {"deviceNames":{},"schedules":[],"speedLimits":[],"siteRules":[],
                              "rebootSchedule":{"enabled":False,"time":"04:00"}}
def save_service_state(d):
    with open(SERVICE_STATE_PATH,"w",encoding="utf-8") as f: json.dump(d,f,ensure_ascii=False,indent=2)
def merged_devices():
    devs={d["mac"]:dict(d) for d in arp_devices()}
    adapter=(STATE.modem or {}).get("adapter")
    modem_error=None; blocked=[]
    if adapter and hasattr(adapter,"devices"):
        try:
            for d in adapter.devices():
                raw_mac=str(d.get("mac") or "").replace("-",":").upper()
                if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",raw_mac): continue
                cur=devs.get(raw_mac,{}); cur.update({k:v for k,v in d.items() if v not in ("",None,"--")}); cur["mac"]=raw_mac; devs[raw_mac]=cur
        except Exception as e: modem_error=str(e)
    if adapter and hasattr(adapter,"mac_filter"):
        try:
            mf=adapter.mac_filter(); blocked=mf["blocked"]
            # Device reads must not swallow the firewall-list diagnosis:
            # the live H155 test showed مسموح for a manually blocked
            # device with no log line at all. Log the security-list
            # capture once per signature change (polling-safe).
            sig=(mf.get("securityError"),mf.get("securityStatus"),
                 mf.get("securityEntries"),mf.get("securityTemplateLearned"),
                 tuple(mf.get("securitySchemaKeys") or []))
            if sig!=getattr(merged_devices,"_sec_sig",None):
                merged_devices._sec_sig=sig
                log("devices security agent=%s securityError=%s securityStatus=%s securityEntries=%s templateLearned=%s schemaKeys=%s" % (
                    VERSION,mf.get("securityError") or "--",mf.get("securityStatus") or "--",
                    mf.get("securityEntries"),mf.get("securityTemplateLearned"),
                    ",".join(mf.get("securitySchemaKeys") or [])))
        except Exception as e: modem_error=(modem_error+"; " if modem_error else "")+str(e)
    names=load_service_state()["deviceNames"]
    out=[]
    for mac,d in devs.items():
        meta=names.get(mac) or {}; vendor=d.get("vendor") or device_vendor(mac)
        name=meta.get("name") or (d.get("name") if d.get("name") not in (None,"","--") else vendor or "--")
        out.append({"name":name,"hostname":d.get("name") or "--","ip":d.get("ip") or "--","mac":mac,
                    "vendor":vendor,"type":meta.get("type") or d.get("type") or device_type(name,vendor),
                    "category":meta.get("category") or "غير مصنف","ssid":d.get("ssid") or "",
                    "blocked":mac in blocked,"active":d.get("active",True),"wired":bool(d.get("wired"))})
    return sorted(out,key=lambda x:x["name"]),blocked,modem_error
def schedule_active(rule,now=None):
    def mins(v):
        m=re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)",str(v or "")); return int(m.group(1))*60+int(m.group(2)) if m else None
    a,b=mins(rule.get("from")),mins(rule.get("to"))
    if a is None or b is None or a==b: return False
    now=now or time.localtime(); cur=now.tm_hour*60+now.tm_min
    days=rule.get("days")
    if isinstance(days,list) and days:
        # Python tm_wday: Mon=0..Sun=6 ; UI days: 0=الأحد..6=السبت
        ui_day=(now.tm_wday+1)%7
        # overnight period belongs to the day it started
        if a>b and cur<b:
            ui_day=(ui_day-1)%7
        if ui_day not in days: return False
    return a<=cur<b if a<b else cur>=a or cur<b
def _schedule_target_key(rule):
    t=rule.get("target") or ""
    if t=="all-wifi": return ("all-wifi","")
    if t=="guest": return ("guest","")
    if t=="network": return ("network",",".join(sorted(str(i) for i in (rule.get("indexes") or []))))
    if t=="group": return ("group",str(rule.get("category") or ""))
    if rule.get("mac"): return ("mac",str(rule.get("mac") or "").replace("-",":").upper())
    return ("","")
def _apply_rule_state(adapter, st, rule, active):
    t=rule.get("target")
    if t=="all-wifi":
        if not hasattr(adapter,"set_all_wifi"): raise ModemError("إيقاف كامل الواي فاي غير متاح لهذا الطراز.","capability_unproven",409)
        adapter.set_all_wifi(not active)
    elif t=="guest":
        if not hasattr(adapter,"set_guest"): raise ModemError("تشغيل/إيقاف شبكة الضيوف غير متاح لهذا الطراز.","capability_unproven",409)
        adapter.set_guest(not active)
    elif t=="network" and rule.get("indexes"):
        if not hasattr(adapter,"update_network"): raise ModemError("تعديل هذه الشبكة غير متاح لهذا الطراز.","capability_unproven",409)
        adapter.update_network([str(i) for i in rule["indexes"]],None,None,not active)
    elif t=="group":
        if not hasattr(adapter,"set_blocked"): raise ModemError("حظر المجموعات غير متاح لهذا الطراز.","capability_unproven",409)
        cat=rule.get("category") or ""
        macs=[m for m,meta in (st.get("deviceNames") or {}).items()
              if (meta or {}).get("category")==cat]
        if not macs: raise ValueError("لا أجهزة مصنفة في مجموعة «"+cat+"» بعد؛ صنّف أجهزتها أولًا")
        for m in macs: adapter.set_blocked(m,active)
    elif rule.get("mac"):
        if not hasattr(adapter,"set_blocked"): raise ModemError("حظر الأجهزة غير متاح لهذا الطراز.","capability_unproven",409)
        adapter.set_blocked(rule["mac"],active)
    else: raise ValueError("هدف الجدولة غير محدد")
def revert_removed_schedules(prev_rules, new_rules, st):
    adapter=(STATE.modem or {}).get("adapter")
    still_active={_schedule_target_key(r) for r in (new_rules or [])
                  if r.get("enabled",True) and schedule_active(r)}
    new_by_id={r.get("id"):r for r in (new_rules or []) if r.get("id")}
    reverted=[]; errors=[]
    for old in (prev_rules or []):
        if old.get("lastApplied")!="active": continue
        cur=new_by_id.get(old.get("id"))
        if cur and cur.get("enabled",True): continue
        key=_schedule_target_key(old)
        if not key[0] or key in still_active: continue
        if not adapter:
            errors.append(str(old.get("label") or key[0])+": المودم غير مربوط لإعادة التشغيل")
            continue
        try:
            _apply_rule_state(adapter, st, old, False)
            reverted.append(str(old.get("label") or key[0]))
        except Exception as e:
            errors.append(str(old.get("label") or key[0])+": "+str(e))
    return reverted, errors
def modem_capabilities():
    m=STATE.modem or {}
    a=m.get("adapter")
    if not a:
        return {"connected":False,"wifiToggle":False,"wifiRename":False,"guestToggle":False,
                "deviceBlock":False,"reboot":False,"familyId":None,"modelName":"--"}
    return {"connected":True,
            "familyId":m.get("familyId"),
            "modelName":m.get("modelName") or "--",
            "wifiToggle":hasattr(a,"update_network") or hasattr(a,"set_all_wifi"),
            "wifiRename":hasattr(a,"rename_wifi") and "H155" in str(m.get("modelName") or ""),
            "guestToggle":hasattr(a,"set_guest"),
            "deviceBlock":hasattr(a,"set_blocked"),
            "reboot":hasattr(a,"reboot")}
def apply_schedules():
    st=load_service_state(); adapter=(STATE.modem or {}).get("adapter"); changed=False
    for rule in st["schedules"]:
        if not rule.get("enabled",True): continue
        active=schedule_active(rule); key="active" if active else "inactive"
        if rule.get("lastApplied")==key: continue
        # Newly added rule outside its window: do NOT disturb the modem unnecessarily.
        if not active and rule.get("lastApplied")!="active":
            rule["lastApplied"]="inactive"
            rule["status"]="بانتظار وقت التفعيل ("+str(rule.get("from") or "")+"–"+str(rule.get("to") or "")+")"
            rule["error"]=""
            changed=True; continue
        if not adapter:
            rule["status"]="بانتظار ربط المودم"; changed=True; continue
        try:
            _apply_rule_state(adapter, st, rule, active)
            rule["lastApplied"]=key
            rule["status"]="نُفذ على المودم الآن ✓" if active else "أُعيدت الحالة (خارج وقت الإيقاف)"
            rule["error"]=""
        except Exception as e:
            rule["status"]="تعذر التطبيق على المودم"; rule["error"]=str(e)
        changed=True
    if changed:
        try: save_service_state(st)
        except OSError: pass
    return st["schedules"]

def internet_up(timeout=2):
    try:
        with socket.create_connection(("1.1.1.1", 443), timeout=timeout):
            return True
    except OSError:
        return False

def arp_devices():
    try:
        out = subprocess.run(["arp", "-a"], capture_output=True, text=True, timeout=10, **hidden_subprocess_kwargs())
        gw = (STATE.modem or {}).get("address") or default_gateway()
        return parse_arp(out.stdout, gateway=gw, resolve=True)
    except (OSError, subprocess.TimeoutExpired):
        return []

PRESENCE_PATH = os.path.join(ROOT, "netpro-presence.json")
def load_presence():
    try:
        with open(PRESENCE_PATH, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}
def record_presence(macs, minutes=1):
    if not macs:
        return
    data = load_presence()
    today = time.strftime("%Y-%m-%d")
    day = data.get(today)
    if not isinstance(day, dict):
        day = {}
    for mac in macs:
        day[mac] = int(day.get(mac) or 0) + minutes
    data[today] = day
    # Keep last 30 calendar days only
    keys = sorted(data.keys())
    if len(keys) > 30:
        for k in keys[:-30]:
            data.pop(k, None)
    try:
        with open(PRESENCE_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except OSError:
        pass

def check_alerts(now=None, record_minutes=False):
    """Real checks only: internet reachability + new ARP devices.
    Signal/temperature stay null until a modem proves them."""
    now = now or time.strftime("%Y-%m-%dT%H:%M:%S")
    cur_internet = internet_up()
    macs = sorted({d["mac"] for d in arp_devices()})
    known = MONITOR_STATE["deviceMacs"]
    if known is None:
        try:
            with open(KNOWN_DEVICES, encoding="utf-8") as f:
                known = json.load(f)
        except Exception:
            known = None
    alerts = []
    if MONITOR_STATE["internet"] is True and not cur_internet:
        alerts.append({"kind":"outage","level":"danger","title":"انقطع الإنترنت","detail":"لا رد من الإنترنت؛ جرّب مساعد الإصلاح."})
    if MONITOR_STATE["internet"] is False and cur_internet:
        alerts.append({"kind":"back","level":"info","title":"عاد الإنترنت","detail":"الاتصال يعمل الآن."})
    if known is not None:
        for mac in macs:
            if mac not in known:
                alerts.append({"kind":"new-device","level":"info","title":"جهاز جديد على الشبكة","detail":"MAC: " + mac})
    for a in alerts:
        a.update({"id": a["kind"] + "-" + now, "at": now, "read": False})
        append_jsonl(ALERT_QUEUE, a)
    if record_minutes and macs:
        record_presence(macs, 1)
    MONITOR_STATE["internet"] = cur_internet
    MONITOR_STATE["deviceMacs"] = macs
    try:
        with open(KNOWN_DEVICES, "w", encoding="utf-8") as f: json.dump(macs, f)
    except OSError: pass
    return {"internet": cur_internet, "deviceMacs": macs, "newAlerts": alerts,
            "signalDbm": None, "temperatureC": None}

def apply_reboot_schedule():
    st=load_service_state(); rs=st.get("rebootSchedule") or {}
    if not rs.get("enabled"): return
    now=time.localtime(); today=time.strftime("%Y-%m-%d",now)
    if rs.get("lastDate")==today: return
    if time.strftime("%H:%M",now) < str(rs.get("time") or "04:00"): return
    adapter=(STATE.modem or {}).get("adapter")
    if not adapter: return
    try:
        adapter.reboot(); rs["lastDate"]=today; rs["status"]="أُرسل طلب إعادة التشغيل اليومي؛ قيد الإثبات حيًا"
        st["rebootSchedule"]=rs; save_service_state(st)
        append_jsonl(ALERT_QUEUE,{"id":"reboot-"+today,"at":time.strftime("%Y-%m-%dT%H:%M:%S"),
            "kind":"reboot","level":"info","title":"إعادة تشغيل مجدولة للمودم",
            "detail":"أُرسل الطلب في "+str(rs.get("time"))+"؛ تحقق من عودة الاتصال.","read":False})
    except Exception as e:
        rs["status"]="تعذر إعادة التشغيل المجدولة: "+str(e); st["rebootSchedule"]=rs
        try: save_service_state(st)
        except OSError: pass
def monitor_loop():
    while True:
        try: auto_reconnect_modem(); check_alerts(record_minutes=True); apply_schedules(); apply_reboot_schedule()
        except Exception: pass
        time.sleep(60)

def _steady_rate_mbps(samples, warmup):
    """Mbps over the steady window only: the first `warmup` seconds
    (TLS + TCP slow-start ramp) are discarded, like real speed tests.
    samples = [(elapsed_s, cumulative_bytes), ...]."""
    if len(samples) < 2:
        return 0.0
    t_end, b_end = samples[-1]
    if t_end <= warmup:  # cap hit during warmup (very fast line / fake)
        return b_end * 8 / max(t_end, 0.001) / 1e6
    b_warm = samples[0][1]
    for (t0, b0), (t1, b1) in zip(samples, samples[1:]):
        if t1 >= warmup:
            b_warm = b0 + (b1 - b0) * ((warmup - t0) / max(t1 - t0, 1e-9))
            break
    return max(b_end - b_warm, 0) * 8 / (t_end - warmup) / 1e6

def _parallel_transfer(kind, cap_bytes, max_seconds, warmup, streams, opener):
    """Measure with parallel connections (a single flow under-reads a
    fast line badly: 5 MB on one connection read 28.5 Mbps on a line
    Speedtest measured at 206). Counts real bytes, samples every
    100 ms, stops at the byte cap or the time cap, rates only the
    steady window after warmup. Raises if nothing transferred."""
    if opener is None:
        opener = lambda req, timeout: urllib.request.urlopen(req, timeout=timeout)
    counter = [0]; errors = []; lock = threading.Lock(); stop = threading.Event()
    def add(n):
        with lock:
            counter[0] += n
    def worker():
        payload = b"x" * 524288 if kind == "up" else None  # counted on server completion: honest, frequent enough
        while not stop.is_set():
            try:
                if kind == "down":
                    req = urllib.request.Request(
                        "https://speed.cloudflare.com/__down?bytes=10000000&r=" + secrets.token_hex(4),
                        headers={"User-Agent": "NetPro-SpeedTest"})
                    with opener(req, 15) as r:
                        while not stop.is_set():
                            chunk = r.read(262144)
                            if not chunk:
                                break
                            add(len(chunk))
                else:
                    req = urllib.request.Request(
                        "https://speed.cloudflare.com/__up", data=payload,
                        headers={"User-Agent": "NetPro-SpeedTest",
                                 "Content-Type": "application/octet-stream"})
                    with opener(req, 15) as r:
                        r.read()
                    add(len(payload))
            except Exception as e:  # one stream failing must not fake a result
                with lock:
                    errors.append(e)
                return
    threads = [threading.Thread(target=worker, daemon=True) for _ in range(streams)]
    t0 = time.time()
    for t in threads:
        t.start()
    samples = [(0.0, 0)]
    while True:
        time.sleep(0.1)
        elapsed = time.time() - t0
        with lock:
            total = counter[0]
        samples.append((elapsed, total))
        if total >= cap_bytes or elapsed >= max_seconds:
            break
        if not any(t.is_alive() for t in threads):
            break
    stop.set()
    for t in threads:
        t.join(timeout=2)
    if samples[-1][1] <= 0:
        raise errors[0] if errors else RuntimeError("speed transfer moved no bytes")
    return round(_steady_rate_mbps(samples, warmup), 1)

def measure_speed(down_bytes=100000000, up_bytes=25000000, opener=None):
    """Real measurement against Cloudflare's free speed endpoints:
    8 parallel download streams / 6 upload, byte caps 100 MB / 25 MB,
    steady-window rate after a warmup discard. Returns Mbps; raises
    on failure - never invents a number."""
    ping_ms, _ = run_ping("1.1.1.1")
    def transfer(kind, cap, secs, warmup, streams):
        try:
            return _parallel_transfer(kind, cap, secs, warmup, streams, opener)
        except Exception:
            # one calmer retry (fewer streams, longer) before failing
            return _parallel_transfer(kind, cap, secs + 4, warmup, 2, opener)
    down = transfer("down", down_bytes, 8, 1.2, 8)
    up = transfer("up", up_bytes, 7, 1.0, 6)
    sample = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "down": down, "up": up,
              "ping": ping_ms, "method": "parallel-steady"}
    append_jsonl(SPEED_QUEUE, sample)
    return sample


# --- Saved modem login (Windows DPAPI, this user only) for auto-reconnect ---
SAVED_MODEM_PATH = os.path.join(ROOT, "netpro-modem-login.json")
def _dpapi(data, protect=True):
    try:
        import ctypes, ctypes.wintypes as wt
        class Blob(ctypes.Structure):
            _fields_=[("cbData",wt.DWORD),("pbData",ctypes.POINTER(ctypes.c_char))]
        buf=ctypes.create_string_buffer(data,len(data))
        inp=Blob(len(data),ctypes.cast(buf,ctypes.POINTER(ctypes.c_char)))
        out=Blob()
        fn=ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
        if not fn(ctypes.byref(inp),None,None,None,None,0,ctypes.byref(out)): return None
        try: return ctypes.string_at(out.pbData,out.cbData)
        finally: ctypes.windll.kernel32.LocalFree(out.pbData)
    except Exception:
        return None
def save_modem_login(address,entry_id,model_name,family_id,auth_type,username,password):
    enc=_dpapi(password.encode())
    if not enc: return False
    import base64 as _b64
    try:
        with open(SAVED_MODEM_PATH,"w",encoding="utf-8") as f:
            json.dump({"address":address,"entryId":entry_id,"modelName":model_name,
                       "familyId":family_id,"authType":auth_type,"username":username,
                       "passwordDpapi":_b64.b64encode(enc).decode()},f)
        return True
    except OSError:
        return False
def load_modem_login():
    try:
        with open(SAVED_MODEM_PATH,encoding="utf-8") as f: d=json.load(f)
        import base64 as _b64
        raw=_dpapi(_b64.b64decode(d["passwordDpapi"]),protect=False)
        if not raw: return None
        d["password"]=raw.decode(); return d
    except Exception:
        return None
def forget_modem_login():
    try: os.remove(SAVED_MODEM_PATH)
    except OSError: pass
def auto_reconnect_modem():
    """Reconnect with the saved (DPAPI) login; no password prompt needed."""
    if STATE.modem:
        # Verify for real; a stale in-memory session must not block reconnect.
        if time.time()-(STATE.modem.get("lastVerifiedEpoch") or 0) < 60: return True
        adapter=STATE.modem.get("adapter")
        if adapter is not None:
            # Session freeze: never read/re-login against a session a
            # block write is using; that invalidated its token mid-write.
            if getattr(adapter,"busy",False): return True
            try:
                adapter.read(); STATE.modem["lastVerifiedEpoch"]=int(time.time()); return True
            except Exception:
                try:
                    adapter.authenticated=False; adapter.login(); adapter.read()
                    STATE.modem["lastVerifiedEpoch"]=int(time.time()); return True
                except Exception:
                    # Keep the adapter (password in memory) so the next
                    # minute's retry can self-heal after a Wi-Fi restart
                    # instead of killing the NetPro session outright.
                    pass
    d=load_modem_login()
    if not d: return False
    fam=d.get("familyId") or "huawei-hilink-5g"
    model_name=d.get("modelName") or ""
    username=d.get("username") or ""
    try:
        if fam=="huawei-hilink-5g":
            if HuaweiH155 is None: return False
            adapter=HuaweiH155(d["address"],"admin",d["password"]); adapter.model=model_name; adapter.security_template_path=os.path.join(ROOT,"netpro-security-macfilter-template.json")
        elif fam=="zte-cpe-ont":
            adapter=ZteAdapter(d["address"],username,d["password"],model_name,d.get("authType") or "password-only")
        elif fam=="huawei-ont-ftth":
            adapter=HuaweiOntAdapter(d["address"],username,d["password"],model_name)
        else:
            return False
        adapter.login(); adapter.read()
    except Exception:
        return False
    with STATE.lock:
        STATE.modem={"sinceEpoch":int(time.time()),"address":d["address"],"entryId":d.get("entryId"),
                     "modelName":model_name,"familyId":fam,
                     "authType":d.get("authType"),"adapter":adapter,"authenticated":True,"lastVerifiedEpoch":int(time.time())}
    log("modem auto-reconnected from saved login family=%s" % fam)
    return True

def dashboard_data(preloaded_devices=None):
    modem = STATE.modem or {}
    address = modem.get("address") or "192.168.1.1"
    probe, _ = probe_modem(address)
    if preloaded_devices is not None:
        devices,blocked,dev_err = preloaded_devices
    else:
        devices,blocked,dev_err = merged_devices()
    return {"ok": True, "version": VERSION, "agentRunning": True,
            "startedAt": STARTED_AT, "uptimeSeconds": int(time.time()) - STARTED_EPOCH,
            "internet": internet_up(), "modemAddress": address,
            "modemReachable": bool(probe and probe["reachable"]),
            "modemSession": bool(STATE.modem), "modemRegistry": registry.public_summary() if registry else None,
            "devicesActive": len(devices), "devices": devices, "blockedMacs":blocked, "devicesError":dev_err, "schedules":load_service_state()["schedules"],
            "alerts": read_jsonl(ALERT_QUEUE, 50),
            "speedHistory": read_jsonl(SPEED_QUEUE, 90),
            "presence": load_presence(),
            "signalDbm": None, "temperatureC": None,
            "note": "الإشارة والحرارة -- حتى يثبتها المودم حيًا."}

WRITE_ACTIONS = {"wifi.rename", "wifi.update", "wifi.schedule", "dns.update", "qos.update", "modem.reboot",
                 "device.update", "device.schedule", "device.sites", "device.reset",
                 "mode.apply", "guest.update", "modem.backup", "modem.restore", "modem.reboot.schedule",
                 "network.update", "wifi.schedule.multi", "device.block", "device.unblock"}

def run_launcher(arg, extra=None):
    launcher = os.path.join(os.path.dirname(os.path.abspath(__file__)), "netpro_launcher.py")
    try:
        r = subprocess.run([sys.executable, launcher, arg] + list(extra or []),
                           capture_output=True, text=True, timeout=20, **hidden_subprocess_kwargs())
        return r.returncode
    except (OSError, subprocess.TimeoutExpired):
        return 1

def autostart_status():
    launcher = os.path.join(os.path.dirname(os.path.abspath(__file__)), "netpro_launcher.py")
    try:
        r = subprocess.run([sys.executable, launcher, "--autostart-status"],
                           capture_output=True, text=True, timeout=10, **hidden_subprocess_kwargs())
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return {"enabled": False, "paused": False, "disabled": False, "agentPort": STATE.port}

_RATE={}
_RATE_LOCK=threading.Lock()
def rate_limited(key,limit=10,window=60):
    now=time.time()
    with _RATE_LOCK:
        hits=[t for t in _RATE.get(key,[]) if now-t<window]
        hits.append(now); _RATE[key]=hits
        return len(hits)>limit
class Handler(BaseHTTPRequestHandler):
    server_version = "NetProAgent/" + VERSION
    def log_message(self, *a):  # keep console clean, no secrets
        pass
    def origin_ok(self):
        origin = self.headers.get("Origin", "")
        return (not origin) or origin in ALLOWED_ORIGINS or bool(LOCAL_ORIGIN.match(origin))
    def pna_headers(self):
        self.send_header("Private-Network-Access-Name", "netpro-agent")
        self.send_header("Private-Network-Access-ID", device_id())
    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        origin = self.headers.get("Origin", "")
        if origin and self.origin_ok():
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("X-Frame-Options","DENY")
            self.send_header("Referrer-Policy","no-referrer")
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.pna_headers()
            self.send_header("Vary", "Origin")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_OPTIONS(self):
        if not self.origin_ok():
            return self.send_json(403, {"ok": False, "error": "أصل غير مسموح."})
        self.send_response(204)
        origin = self.headers.get("Origin", "")
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-NetPro-Token, X-NetPro-Launcher, X-NetPro-Page")
            self.send_header("Access-Control-Max-Age", "86400")
            self.pna_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()
    def body_json(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 2 * 1024 * 1024:
                return {}
            return json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}
    def require_auth(self):
        if not self.origin_ok():
            self.send_json(403, {"ok": False, "error": "أصل غير مسموح."}); return False
        if not STATE.authed(self.headers.get("X-NetPro-Token", "")):
            self.send_json(401, {"ok": False, "error": "يلزم الاقتران بالوسيط أولًا."}); return False
        return True
    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/health", "/api/health"):
            return self.send_json(200, {"ok": True, "service": "netpro-agent", "version": VERSION,
                                        "uptimeSeconds": int(time.time()) - STARTED_EPOCH,
                                        "modemConnected": bool(STATE.modem and time.time()-(STATE.modem.get("lastVerifiedEpoch") or 0) < 180),
                                        "modemSinceEpoch": (STATE.modem or {}).get("sinceEpoch")})
        if path == "/api/status":
            return self.send_json(200, {"ok": True, "service": "netpro-agent", "version": VERSION,
                                        "port": STATE.port, "paired": bool(STATE.token),
                                        "autopairArmed": bool(STATE.autopair_nonce),
                                        "modemSession": bool(STATE.modem),
                                        "startedAt": STARTED_AT, "startedAtEpoch": STARTED_EPOCH,
                                        "uptimeSeconds": int(time.time()) - STARTED_EPOCH,
                                        "pid": os.getpid()})
        if path in ("/", "/index.html"):
            return self.serve_file("index.html", "text/html; charset=utf-8")
        if path.startswith("/assets/") and ".." not in path:
            ctype = "text/css" if path.endswith(".css") else "application/javascript"
            return self.serve_file(path.lstrip("/"), ctype + "; charset=utf-8")
        if path == "/api/modem/registry":
            if not self.require_auth(): return
            if registry is None:
                return self.send_json(502, {"ok": False, "error": "قاعدة المودمات غير موجودة في هذه النسخة؛ حدّث الوسيط."})
            return self.send_json(200, {"ok": True, "registry": registry.public_summary(),
                "families": registry.FAMILIES, "entries": registry.ENTRIES})
        if path == "/api/autostart":
            if not self.require_auth(): return
            return self.send_json(200, {"ok": True, "autostart": autostart_status(),
                                        "startedAt": STARTED_AT, "startedAtEpoch": STARTED_EPOCH})
        if path == "/api/support-requests":
            if not self.require_auth(): return
            items = []
            try:
                for line in open(SUPPORT_QUEUE, encoding="utf-8"):
                    try:
                        raw = json.loads(line)
                        items.append(sanitize_support(raw) | {"at": raw.get("at")})
                    except ValueError: pass
            except OSError:
                pass
            return self.send_json(200, {"ok": True, "requests": items})
        if path == "/api/dashboard":
            if not self.require_auth(): return
            return self.send_json(200, dashboard_data())
        if path == "/api/alerts":
            if not self.require_auth(): return
            return self.send_json(200, {"ok": True, "alerts": read_jsonl(ALERT_QUEUE, 50),
                                        "speedHistory": read_jsonl(SPEED_QUEUE, 90)})
        if path == "/api/services/state":
            if not self.require_auth(): return
            modem=None; err=None; adapter=(STATE.modem or {}).get("adapter")
            if adapter:
                try: modem=adapter.read()
                except Exception as e:
                    # Transient modem/session error: keep the session and
                    # re-login with the retained password; never wipe it.
                    err=str(e)
                    for _ in range(3):
                        try:
                            adapter.authenticated=False; adapter.login()
                            modem=adapter.read(); err=None; break
                        except Exception as e2:
                            err=str(e2); time.sleep(2)
            elif auto_reconnect_modem():
                adapter=(STATE.modem or {}).get("adapter")
                try: modem=adapter.read()
                except Exception as e: err=str(e)
            devices,blocked,dev_err=merged_devices()
            return self.send_json(200,{"ok":True,"version":VERSION,"modem":modem,"modemError":err,
                "modemCapabilities":modem_capabilities(),
                "devices":devices,"blockedMacs":blocked,"devicesError":dev_err,
                "schedules":apply_schedules(),"serviceState":load_service_state(),
                "dashboard":dashboard_data(preloaded_devices=(devices,blocked,dev_err))})
        if path == "/api/devices":
            if not self.require_auth(): return
            try:
                devices,blocked,err=merged_devices(); return self.send_json(200, {"ok": True, "devices": devices,"blockedMacs":blocked,"error":err})
            except (OSError, subprocess.TimeoutExpired):
                return self.send_json(502, {"ok": False, "error": "تعذر قراءة جدول الأجهزة."})
        return self.send_json(404, {"ok": False, "error": "غير موجود."})
    def serve_file(self, rel, ctype):
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            return self.send_json(404, {"ok": False, "error": "الملف غير موجود في الحزمة."})
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_POST(self):
        path = urlparse(self.path).path
        data = self.body_json()
        if path == "/api/arm-autopair":
            # Local launcher only: browsers always send Origin on POST fetch,
            # so a web page can never satisfy "no Origin + launcher header".
            if self.headers.get("Origin") or self.headers.get("X-NetPro-Launcher") != "1":
                return self.send_json(403, {"ok": False, "error": "تسليح الاقتران للمشغّل المحلي فقط."})
            if not STATE.arm_autopair(data.get("nonce")):
                return self.send_json(400, {"ok": False, "error": "رمز اقتران تلقائي غير صالح."})
            log("autopair armed by local launcher")
            return self.send_json(200, {"ok": True})
        if path in ("/api/pair","/api/autopair","/api/pair-auto","/api/modem/connect") and rate_limited(path):
            return self.send_json(429, {"ok": False, "error": "محاولات كثيرة؛ انتظر دقيقة ثم أعد المحاولة."})
        if path == "/api/autopair":
            if not self.origin_ok() or not self.headers.get("Origin"):
                return self.send_json(403, {"ok": False, "error": "أصل غير مسموح."})
            token, err = STATE.autopair(data.get("nonce"))
            if err: return self.send_json(401, {"ok": False, "error": err})
            log("autopaired ok")
            return self.send_json(200, {"ok": True, "token": token, "port": STATE.port})
        if path == "/api/pair-auto":
            # Background agent pairing: allowed page origin only. The custom
            # header forces a CORS preflight, so a foreign site cannot even
            # attempt it; no modem password is involved or stored.
            origin = self.headers.get("Origin", "")
            if not origin or not self.origin_ok() or self.headers.get("X-NetPro-Page") != "1":
                return self.send_json(403, {"ok": False, "error": "أصل غير مسموح للاقتران التلقائي."})
            token = STATE.issue_token()
            log("auto-paired background agent from allowed origin")
            return self.send_json(200, {"ok": True, "token": token, "port": STATE.port,
                                        "startedAt": STARTED_AT, "startedAtEpoch": STARTED_EPOCH})
        if path in ("/api/autostart/enable", "/api/autostart/disable"):
            if not self.require_auth(): return
            enable = path.endswith("/enable")
            if not data.get("confirmed"):
                return self.send_json(428, {"ok": False, "error": "يلزم تأكيد صريح قبل تغيير البدء التلقائي."})
            rc = run_launcher("--enable-autostart" if enable else "--disable-autostart",
                              extra=[] if enable else ["--no-stop"])
            if rc != 0:
                return self.send_json(502, {"ok": False, "error": "تعذر تغيير إعداد البدء التلقائي على هذا الجهاز؛ أعد تشغيل المثبّت للإصلاح."})
            log("autostart %s from page" % ("enabled" if enable else "disabled"))
            if enable:
                return self.send_json(200, {"ok": True, "autostartEnabled": True,
                    "message": "فُعّل البدء التلقائي: سيعمل الوسيط في الخلفية مع كل تسجيل دخول لويندوز."})
            self.send_json(200, {"ok": True, "autostartEnabled": False,
                "message": "عُطّل البدء التلقائي ويُوقف الوسيط الآن وتُمسح جلسة المودم."})
            STATE.wipe_modem()
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return
        if path == "/api/pair":
            if not self.origin_ok():
                return self.send_json(403, {"ok": False, "error": "أصل غير مسموح."})
            token, err = STATE.pair(data.get("code"))
            if err: return self.send_json(401, {"ok": False, "error": err})
            log("paired ok")
            return self.send_json(200, {"ok": True, "token": token})
        if path == "/api/stop":
            # Only the local launcher header or an authed session may stop us.
            if self.headers.get("X-NetPro-Launcher") == "1" or STATE.authed(self.headers.get("X-NetPro-Token", "")):
                try:
                    with open(os.path.join(ROOT, "netpro-paused.flag"), "w") as f:
                        f.write(time.strftime("%Y-%m-%d %H:%M:%S"))
                except OSError:
                    pass
                STATE.wipe_modem()
                self.send_json(200, {"ok": True, "message": "يُوقف الوسيط الآن، ولن يعيد المشرف تشغيله حتى تشغّله يدويًا أو تسجل دخول ويندوز من جديد."})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            return self.send_json(403, {"ok": False, "error": "إيقاف غير مصرح."})
        if not self.require_auth(): return
        if path == "/api/modem/detect":
            # Auto-detection is the main path; it sends no password and only
            # probes private candidate gateways from the registry.
            if not data.get("consent"):
                return self.send_json(428, {"ok": False, "error": "يلزم موافقتك قبل كشف المودم تلقائيًا على شبكتك."})
            if registry is None:
                return self.send_json(502, {"ok": False, "error": "قاعدة المودمات غير موجودة في هذه النسخة؛ حدّث الوسيط."})
            address = str(data.get("address") or "").strip()
            try:
                result = modem_detect([address] if address else None)
            except ModemError as e:
                return self.send_json(getattr(e, "status", 400), {"ok": False, "error": str(e)})
            log("modem auto-detect matches=%d best=%s" % (len(result["matches"]),
                (result["best"] or {}).get("familyId") or "none"))
            return self.send_json(200, {"ok": True, **result,
                "message": ("كُشف المودم تلقائيًا؛ حقول الدخول الآن حسب نوعه." if result["best"]
                            else "تعذر الكشف التلقائي؛ الاختيار اليدوي احتياطي متاح دون كلمة مرور افتراضية.")})
        if path == "/api/modem/fingerprint":
            if not data.get("consent"):
                return self.send_json(428, {"ok": False, "error": "يلزم موافقتك الصريحة قبل الاتصال بالمودم وجمع بياناته التقنية."})
            fp, err = fingerprint_modem(str(data.get("address") or ""))
            if err: return self.send_json(400, {"ok": False, "error": err})
            log("modem fingerprint collected with consent; reachable=%s" % fp["reachable"])
            return self.send_json(200, {"ok": True, "fingerprint": fp})
        if path == "/api/support-request":
            if not data.get("consent"):
                return self.send_json(428, {"ok": False, "error": "لن يُرسل شيء دون موافقتك الصريحة."})
            clean = sanitize_support(data.get("request") or {})
            clean["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            try:
                with open(SUPPORT_QUEUE, "a", encoding="utf-8") as f:
                    f.write(json.dumps(clean, ensure_ascii=False) + "\n")
            except OSError:
                return self.send_json(502, {"ok": False, "error": "تعذر حفظ طلب الإدراج على الجهاز."})
            log("support request queued model=%s" % clean["model"])
            return self.send_json(200, {"ok": True, "request": clean,
                "message": "أُدرج طرازك في قائمة الطرازات المطلوبة: " + UNSUPPORTED_LABEL})
        if path == "/api/alerts/check":
            result = check_alerts()
            return self.send_json(200, {"ok": True, **result, "alerts": read_jsonl(ALERT_QUEUE, 50)})
        if path == "/api/speedtest":
            try:
                sample = measure_speed()
            except Exception as e:
                return self.send_json(502, {"ok": False,
                    "error": "تعذر قياس السرعة الحقيقي الآن؛ تأكد من الإنترنت ثم أعد المحاولة."})
            log("speedtest down=%s up=%s" % (sample["down"], sample["up"]))
            return self.send_json(200, {"ok": True, "sample": sample,
                                        "speedHistory": read_jsonl(SPEED_QUEUE, 90)})
        if path == "/api/support-ticket":
            if not data.get("consent"):
                return self.send_json(428, {"ok": False, "error": "لن يُرسل شيء دون موافقتك."})
            msg = str(data.get("message") or "").strip()[:2000]
            if len(msg) < 5:
                return self.send_json(400, {"ok": False, "error": "اكتب وصفًا قصيرًا للمشكلة."})
            ticket = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "message": msg,
                      "category": str(data.get("category") or "عام")[:60],
                      "status": "مفتوح — بانتظار مالك المنصة"}
            if not append_jsonl(TICKET_QUEUE, ticket):
                return self.send_json(502, {"ok": False, "error": "تعذر حفظ تذكرة الدعم على الجهاز."})
            return self.send_json(200, {"ok": True, "ticket": ticket,
                "message": "حُفظت تذكرة الدعم؛ ستصل مالك المنصة عند ربط الحسابات السحابية."})
        if path == "/api/ping":
            ms, err = run_ping(str(data.get("host") or "192.168.1.1"))
            if err: return self.send_json(502, {"ok": False, "error": err})
            return self.send_json(200, {"ok": True, "avgMs": ms})
        if path == "/api/modem/connect":
            # Registry-driven login.  Auto-detection is primary: with no
            # selection (or selection=auto) the agent detects the family at
            # the address first, then asks only for that modem's fields.
            if registry is None:
                return self.send_json(502, {"ok": False, "error": "قاعدة المودمات غير موجودة في هذه النسخة؛ حدّث الوسيط بملف التحديث والربط."})
            address = str(data.get("address") or "").strip()
            selection = str(data.get("entryId") or data.get("model") or "").strip()
            model_name = str(data.get("modelName") or "").strip()
            entry, model_name = registry.resolve(selection, model_name)
            detection = None
            if entry is None:
                if not address:
                    return self.send_json(400, {"ok": False, "code": "address_required",
                        "error": "اكشف المودم تلقائيًا أولًا أو أدخل عنوانه؛ الاختيار اليدوي احتياطي عند تعذر الكشف."})
                try:
                    detection = modem_detect([address])["best"]
                except ModemError as e:
                    return self.send_json(getattr(e, "status", 400), {"ok": False, "error": str(e)})
                if not detection or not detection.get("candidates"):
                    return self.send_json(409, {"ok": False, "code": "detect_failed", "detection": detection,
                        "error": "تعذر كشف نوع المودم تلقائيًا على هذا العنوان؛ اختر طرازه يدويًا كاحتياطي ثم أعد المحاولة."})
                if detection.get("entryId"):
                    entry, model_name = registry.resolve(detection["entryId"], detection.get("modelHint") or "")
                elif len(detection["candidates"]) == 1:
                    entry, model_name = registry.resolve(detection["candidates"][0]["entryId"], model_name)
                else:
                    return self.send_json(409, {"ok": False, "code": "needs_manual_selection",
                        "detection": detection,
                        "error": "كُشفت عائلة المودم تلقائيًا لكن الطراز غامض؛ اختره يدويًا من المرشحين ثم أعد المحاولة."})
            if not address:
                address = entry["gateways"][0]
            probe, err = probe_modem(address)
            if err: return self.send_json(400, {"ok": False, "error": err})
            if not probe["reachable"]:
                return self.send_json(502, {"ok": False, "code": "unreachable", "probe": probe,
                    "error": "المودم لم يرد على " + address + ". تأكد أن الكمبيوتر على شبكة المودم نفسها وأن العنوان من قاعدة طرازه (" +
                             " أو ".join(entry["gateways"]) + ")، ثم أعد المحاولة."})
            password = str(data.get("password") or "")
            username = str(data.get("username") or "").strip()
            if entry["authType"] == "password-only":
                username = ""  # never ask/store a username this modem does not use
            elif not username:
                return self.send_json(400, {"ok": False, "code": "username_required",
                    "entry": entry, "detection": detection,
                    "error": "هذا المودم يدخل باسم مستخدم وكلمة مرور؛ أدخل اسم المستخدم كما يظهر في صفحة دخوله."})
            if not password:
                return self.send_json(400, {"ok": False, "code": "password_required",
                    "entry": entry, "detection": detection,
                    "error": "أدخل كلمة مرور المودم الحالية التي غيّرتها أو المطبوعة على ملصقه؛ لا توجد كلمة مرور افتراضية في النظام."})
            if entry["adapter"] != "implemented":
                return self.send_json(409, {"ok": False, "code": "adapter_not_built",
                    "entry": entry, "detection": detection,
                    "error": "مودمك مدرج ومعروف في القاعدة (" + entry["manufacturer"] + " " + model_name +
                             ") لكن محوّل دخوله لم يُبنَ بعد، فلن نحفظ كلمة مرورك أو ندّعي التحكم. الخدمات المجانية والتشخيص تعمل، ويمكنك طلب تطويره."})
            try:
                if entry["familyId"] == "huawei-hilink-5g":
                    if HuaweiH155 is None:
                        return self.send_json(502, {"ok": False, "error": "محوّل HiLink غير موجود في هذه النسخة؛ حدّث الوسيط."})
                    adapter = HuaweiH155(address, "admin", password)
                    adapter.model = model_name
                    adapter.security_template_path=os.path.join(ROOT,"netpro-security-macfilter-template.json")
                elif entry["familyId"] == "zte-cpe-ont":
                    adapter = ZteAdapter(address, username, password, model_name, entry["authType"])
                elif entry["familyId"] == "huawei-ont-ftth":
                    adapter = HuaweiOntAdapter(address, username, password, model_name)
                else:
                    return self.send_json(409, {"ok": False, "code": "adapter_not_built",
                        "error": "محوّل دخول هذه العائلة لم يُبنَ بعد؛ لن ندّعي التحكم."})
                login = adapter.login(); read = adapter.read()
                saved_login = save_modem_login(address, entry["id"], model_name, entry["familyId"], entry["authType"], username, password)
            except ModemError as e:
                return self.send_json(getattr(e, "status", 502),
                    {"ok": False, "code": getattr(e, "code", "modem_error"), "entry": entry,
                     "error": str(e) + " الخطوة التالية: تأكد أن الكمبيوتر على شبكة المودم، وأن العنوان " + address +
                              (" وكلمة المرور هي الحالية؛ هذا المودم يدخل بكلمة المرور فقط." if entry["authType"] == "password-only"
                               else " واسم المستخدم وكلمة المرور هما الحاليان في صفحة المودم.")})
            STATE.wipe_modem()
            with STATE.lock:
                STATE.modem = {"sinceEpoch": int(time.time()), "address": address, "entryId": entry["id"], "modelName": model_name,
                               "familyId": entry["familyId"], "authType": entry["authType"],
                               "adapter": adapter, "authenticated": True, "lastVerifiedEpoch": int(time.time())}
            log("modem direct login verified family=%s entry=%s" % (entry["familyId"], entry["id"]))
            return self.send_json(200, {"ok": True, "probe": probe, "login": login, "modem": read,
                "entry": entry, "modelName": model_name, "detection": detection,
                "savedLogin": saved_login,
                "message": "دخل NetPro إلى " + entry["manufacturer"] + " " + model_name +
                           " مباشرة حسب نوعه في قاعدة المودمات وتُحقق من الجلسة. " +
                           ("كلمة المرور محفوظة مشفرة على كمبيوترك فقط لإعادة الاتصال تلقائيًا، وتُحذف عند الفصل."
                            if saved_login else
                            "تنبيه: تعذر حفظ كلمة المرور مشفرة على هذا الكمبيوتر (DPAPI)، فلن يعيد الاتصال تلقائيًا بعد إغلاق الوسيط؛ الجلسة الحالية تعمل.")})
        if path == "/api/modem/read":
            adapter = (STATE.modem or {}).get("adapter")
            if not adapter:
                return self.send_json(409, {"ok": False, "error": "اربط مودمك أولًا من معالج الربط؛ الكشف التلقائي هو الأساسي."})
            try: return self.send_json(200, {"ok": True, "modem": adapter.read()})
            except ModemError as e:
                return self.send_json(getattr(e, "status", 502), {"ok": False, "error": str(e)})
        if path == "/api/modem/disconnect":
            forget_modem_login(); STATE.wipe_modem()
            return self.send_json(200, {"ok": True, "message": "مُسحت جلسة المودم وكلمة مروره من الذاكرة."})

        if path == "/api/device/name":
            mac=str(data.get("mac") or "").replace("-",":").upper()
            if not re.fullmatch(r"([0-9A-F]{2}:){5}[0-9A-F]{2}",mac):
                return self.send_json(400,{"ok":False,"error":"عنوان MAC غير صالح."})
            st=load_service_state(); st["deviceNames"][mac]={"name":str(data.get("name") or "").strip()[:60],
                "category":str(data.get("category") or "غير مصنف")[:40]}
            try: save_service_state(st)
            except OSError: return self.send_json(502,{"ok":False,"error":"تعذر حفظ تسمية الجهاز على الكمبيوتر."})
            return self.send_json(200,{"ok":True,"message":"حُفظت تسمية الجهاز فعليًا على وسيطك المحلي."})
        if path == "/api/schedules":
            rules=data.get("schedules")
            if not isinstance(rules,list) or len(rules)>50:
                return self.send_json(400,{"ok":False,"error":"قائمة الجدولة غير صالحة."})
            clean=[]
            for r in rules:
                if not isinstance(r,dict): continue
                days=[int(d) for d in (r.get("days") or []) if str(d).isdigit() and 0<=int(d)<=6]
                clean.append({"id":str(r.get("id") or secrets.token_hex(4)),"label":str(r.get("label") or "فترة إيقاف")[:80],
                    "target":str(r.get("target") or "guest"),"mac":str(r.get("mac") or "").replace("-",":").upper(),
                    "category":str(r.get("category") or "")[:40],
                    "indexes":[str(i) for i in (r.get("indexes") or []) if str(i).isdigit()][:8],
                    "kind":str(r.get("kind") or "custom")[:20],"days":days,
                    "from":str(r.get("from") or ""),"to":str(r.get("to") or ""),"enabled":bool(r.get("enabled",True)),"archived":bool(r.get("archived")),
                    "lastApplied":str(r.get("lastApplied") or ""),"status":str(r.get("status") or "")[:120]})
            st=load_service_state()
            prev_rules=list(st.get("schedules") or [])
            st["schedules"]=clean
            try: save_service_state(st)
            except OSError: return self.send_json(502,{"ok":False,"error":"تعذر حفظ الجدولة على الكمبيوتر."})
            reverted,rev_errors=revert_removed_schedules(prev_rules,clean,st)
            applied_list=apply_schedules()
            active_now=[r for r in applied_list if r.get("enabled",True) and r.get("lastApplied")=="active"]
            err_now=[r for r in applied_list if r.get("enabled",True) and r.get("error")]
            parts=["حُفظت الجدولة في الوسيط."]
            if active_now: parts.append("نُفّذت الآن على المودم: "+str(len(active_now))+" فترة.")
            if reverted: parts.append("أُعيدت الحالة على المودم لـ: "+("، ".join(reverted))+".")
            if err_now: parts.append("تنبيه: "+str(len(err_now))+" فترة تعذر تطبيقها ("+str(err_now[0].get("error") or "")+").")
            if rev_errors: parts.append("تعذر إعادة الحالة لـ: "+("؛ ".join(rev_errors))+".")
            if not active_now and not reverted and not err_now and not rev_errors:
                parts.append("ستُطبّق تلقائيًا على المودم فور دخول وقتها ما دام الوسيط والمودم مربوطين.")
            return self.send_json(200,{"ok":True,"schedules":applied_list,
                "reverted":reverted,"revertErrors":rev_errors,
                "appliedCount":len(active_now),"errorCount":len(err_now),
                "message":" ".join(parts)})
        if path == "/api/service-rules":
            st=load_service_state()
            def safe_mbps(v):
                try: return max(0,min(1000,float(v or 0)))
                except (TypeError,ValueError): return 0.0
            if isinstance(data.get("speedLimits"),list):
                st["speedLimits"]=[{"mac":str(r.get("mac") or "").replace("-",":").upper(),
                    "name":str(r.get("name") or "")[:60],"downMbps":safe_mbps(r.get("downMbps")),
                    "upMbps":safe_mbps(r.get("upMbps")),
                    "archived":bool(r.get("archived")),"status":"محفوظة — قيد الإثبات على المودم"} for r in data["speedLimits"][:50] if isinstance(r,dict)]
            if isinstance(data.get("siteRules"),list):
                st["siteRules"]=[{"site":str(r.get("site") or "").strip().lower()[:120],
                    "target":str(r.get("target") or "group")[:20],"category":str(r.get("category") or "")[:40],
                    "mac":str(r.get("mac") or "").replace("-",":").upper(),
                    "from":str(r.get("from") or ""),"to":str(r.get("to") or ""),
                    "days":[int(d) for d in (r.get("days") or []) if str(d).isdigit() and 0<=int(d)<=6],
                    "archived":bool(r.get("archived")),"status":"محفوظة — قيد الإثبات على المودم"} for r in data["siteRules"][:50] if isinstance(r,dict) and str(r.get("site") or "").strip()]
            if isinstance(data.get("rebootSchedule"),dict):
                rs=data["rebootSchedule"]
                t_val=str(rs.get("time") or "04:00")[:5]
                if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d",t_val): t_val="04:00"
                st["rebootSchedule"]={"enabled":bool(rs.get("enabled")),
                    "time":t_val,
                    "lastDate":str((st.get("rebootSchedule") or {}).get("lastDate") or "")}
            try: save_service_state(st)
            except OSError: return self.send_json(502,{"ok":False,"error":"تعذر حفظ القواعد على الكمبيوتر."})
            return self.send_json(200,{"ok":True,"serviceState":st,
                "message":"حُفظت القواعد في الوسيط. حد السرعة وحظر المواقع قيد الإثبات على المودم ولن يُدّعى تنفيذهما قبل إثباتهما حيًا."})
        if path == "/api/restore":
            if not data.get("confirmed"):
                return self.send_json(428,{"ok":False,"error":"يلزم تأكيد صريح قبل الاستعادة."})
            backup=data.get("backup") or {}; svc=backup.get("serviceState") or {}
            if backup.get("product")!="NetPro" or not isinstance(svc,dict):
                return self.send_json(400,{"ok":False,"error":"هذا الملف ليس نسخة NetPro الاحتياطية؛ لم يُستعد شيء."})
            st=load_service_state()
            type_map={"deviceNames":dict,"schedules":list,"speedLimits":list,"siteRules":list,"rebootSchedule":dict}
            for k,expected_t in type_map.items():
                if k in svc and isinstance(svc[k],expected_t): st[k]=svc[k]
            try: save_service_state(st)
            except OSError: return self.send_json(502,{"ok":False,"error":"تعذر حفظ الاستعادة على الكمبيوتر."})
            return self.send_json(200,{"ok":True,"schedules":apply_schedules(),
                "message":"استُعيدت تسميات الأجهزة والجدولة والقواعد فعليًا في الوسيط. إعدادات المودم نفسه (أسماء/كلمات الشبكات) لا تُستعاد تلقائيًا لأن النسخة لا تحوي كلمات مرور؛ أعد ضبطها من شاشة الواي فاي."})
        if path == "/api/backup":
            devices,blocked,err=merged_devices(); adapter=(STATE.modem or {}).get("adapter"); modem=None
            if adapter:
                try: modem=adapter.read()
                except Exception as e: err=str(e)
            return self.send_json(200,{"ok":True,"backup":{"product":"NetPro","version":VERSION,
                "at":time.strftime("%Y-%m-%dT%H:%M:%S"),"modem":modem,"devices":devices,"blockedMacs":blocked,
                "serviceState":load_service_state(),"speedHistory":read_jsonl(SPEED_QUEUE,90)}})
        if path == "/api/apply":
            action = str(data.get("action") or "")
            if action not in WRITE_ACTIONS:
                return self.send_json(400, {"ok": False, "error": "إجراء غير معروف."})
            if not data.get("confirmed"):
                return self.send_json(428, {"ok": False, "error": "يلزم تأكيد صريح قبل أي إجراء مؤثر."})
            if action == "wifi.rename":
                modem_state = STATE.modem or {}
                adapter = modem_state.get("adapter")
                if not adapter or modem_state.get("familyId") != "huawei-hilink-5g" or "H155" not in str(modem_state.get("modelName") or ""):
                    return self.send_json(409, {"ok": False, "code": "capability_unproven", "error": "تغيير الاسم متاح لمودم H155 المرتبط فقط."})
                try:
                    result = adapter.rename_wifi(data.get("indexes") or data.get("index"), data.get("ssid"))
                except ModemError as e:
                    return self.send_json(getattr(e, "status", 502), {"ok": False, "code": getattr(e, "code", "modem_error"), "error": str(e)})
                return self.send_json(200, {"ok": True, "result": result})
            if action == "guest.update" and not data.get("ssid") and not data.get("password"):
                modem_state = STATE.modem or {}
                adapter = modem_state.get("adapter")
                if not adapter or modem_state.get("familyId") != "huawei-hilink-5g" or "H155" not in str(modem_state.get("modelName") or ""):
                    return self.send_json(409, {"ok": False, "code": "capability_unproven",
                        "error": "تشغيل/إيقاف الضيوف مهيأ لطرازات H155 فقط وقيد الإثبات حيًا؛ لن ندّعي تنفيذه على طرازك."})
                if not isinstance(data.get("enabled"), bool):
                    return self.send_json(400, {"ok": False, "error": "حدد تشغيل شبكة الضيوف أو إيقافها."})
                try:
                    result = adapter.set_guest(data["enabled"])
                except ModemError as e:
                    return self.send_json(getattr(e, "status", 502),
                        {"ok": False, "code": getattr(e, "code", "modem_error"), "error": str(e)})
                log("guest toggle verified enabled=%s" % data["enabled"])
                return self.send_json(200, {"ok": True, "result": result,
                    "message": ("شُغّلت شبكة الضيوف على المودم وتُحقق منها." if data["enabled"]
                                else "أُوقفت شبكة الضيوف على المودم وتُحقق منها.") +
                               " الزر المعاكس يعيدها للحالة السابقة."})

            adapter=(STATE.modem or {}).get("adapter")
            if action=="modem.reboot":
                if not adapter or not hasattr(adapter,"reboot"):
                    return self.send_json(409,{"ok":False,"error":"اربط المودم أولًا؛ لم يُنفذ شيء."})
                try: result=adapter.reboot()
                except Exception as e:
                    return self.send_json(502,{"ok":False,"error":"تعذر إرسال إعادة التشغيل للمودم: "+str(e)})
                return self.send_json(200,{"ok":True,"result":result,
                    "message":"أُرسل طلب إعادة تشغيل المودم؛ سينقطع الاتصال دقائق ثم يعود ويعيد الوسيط الربط تلقائيًا. قيد الإثبات حيًا حتى ترى عودته على شاشتك."})
            if action in ("network.update","wifi.update","guest.update","device.block","device.unblock","wifi.schedule.multi"):
                if not adapter:
                    return self.send_json(409,{"ok":False,"error":"اربط المودم أولًا؛ لم يُنفذ شيء."})
                try:
                    if action in ("network.update","wifi.update"):
                        if not hasattr(adapter,"update_network"):
                            return self.send_json(409,{"ok":False,"code":"capability_unproven","error":"تعديل إعدادات الشبكة قيد الإثبات على هذا الطراز؛ لم يُرسل أي تغيير."})
                        raw_idx=data.get("indexes") if data.get("indexes") is not None else data.get("index")
                        norm_idx=[str(i).strip() for i in (raw_idx if isinstance(raw_idx,list) else str(raw_idx or "").split(",")) if str(i).strip()]
                        result=adapter.update_network(norm_idx,data.get("ssid"),data.get("password") or None,data.get("enabled"))
                    elif action=="guest.update":
                        if data.get("ssid") or data.get("password"):
                            if not hasattr(adapter,"update_network"):
                                return self.send_json(409,{"ok":False,"code":"capability_unproven","error":"تعديل شبكة الضيوف قيد الإثبات على هذا الطراز؛ لم يُرسل أي تغيير."})
                            guests=[n for n in adapter.read()["networks"] if n.get("guest")]
                            if not guests: raise ModemError("لا شبكة ضيوف معرفة في المودم.","no_guest",409)
                            result=adapter.update_network([i for n in guests for i in n["indexes"]],data.get("ssid"),data.get("password") or None,data.get("enabled"))
                        else:
                            if not hasattr(adapter,"set_guest"):
                                return self.send_json(409,{"ok":False,"code":"capability_unproven","error":"تشغيل/إيقاف الضيوف قيد الإثبات على هذا الطراز؛ لم يُرسل أي تغيير."})
                            result=adapter.set_guest(bool(data.get("enabled")))
                    elif action in ("device.block","device.unblock"):
                        if not hasattr(adapter,"set_blocked"):
                            return self.send_json(409,{"ok":False,"code":"capability_unproven","error":"حظر الأجهزة وفك حظرها قيد الإثبات على هذا الطراز؛ لم يُرسل أي تغيير."})
                        macs=data.get("macs") if isinstance(data.get("macs"),list) and data.get("macs") else [data.get("mac")]
                        log("device %s requested agent=%s port=%s macs=%s" % (action,VERSION,STATE.port,",".join(str(m) for m in macs)))
                        try:
                            result=(adapter.set_blocked_many(macs,action=="device.block")
                                    if hasattr(adapter,"set_blocked_many") else adapter.set_blocked(macs[0],action=="device.block"))
                            log("device %s verified agent=%s macs=%s path=%s shape=%s targets=%s deviceGone=%s securityError=%s securityStatus=%s schemaKeys=%s" % (
                                action,VERSION,",".join(str(m) for m in macs),
                                result.get("blockPath") if isinstance(result,dict) else "--",
                                result.get("payloadShape") if isinstance(result,dict) else "--",
                                ",".join(str(i) for i in (result.get("targetIndexes") or [])) if isinstance(result,dict) else "--",
                                result.get("deviceGone") if isinstance(result,dict) else "--",
                                result.get("securityError") if isinstance(result,dict) else "--",
                                result.get("securityStatus") if isinstance(result,dict) else "--",
                                ",".join(result.get("securitySchemaKeys") or []) if isinstance(result,dict) else "--"))
                        except ModemError as e:
                            # Applied-but-unverified is NOT a failure: the write
                            # was sent, only the read-back could not confirm it
                            # (session-token codes 125001/125002/125003 after the
                            # WLAN restart). Report applied, never "تعذر الحظر".
                            log("device %s failed agent=%s macs=%s code=%s wlanCode=%s completedMacs=%s completedRows=%s securityError=%s securityStatus=%s schemaKeys=%s" % (action,VERSION,",".join(str(m) for m in macs),getattr(e,"code","modem_error"),getattr(e,"wlan_code","--"),",".join(getattr(e,"completed_macs",None) or []),",".join(getattr(e,"completed_rows",None) or []),getattr(e,"security_error","--"),getattr(e,"security_status","--"),",".join(getattr(e,"schema_keys",None) or [])))
                            if getattr(e,"code","") in ("verify_pending","modem_125001","modem_125002","modem_125003"):
                                threading.Thread(target=auto_reconnect_modem,daemon=True).start()
                                return self.send_json(200,{"ok":True,"result":{"verified":False,"applied":True,"agentVersion":VERSION,"macs":macs,"code":getattr(e,"code","")},
                                    "message":"لم يثبت "+("الحظر" if action=="device.block" else "فك الحظر")+" بعد بالقراءة الراجعة من المودم، فلا يُعد منفذًا. حدّث الأجهزة بعد قليل؛ إن بقي الجهاز مسموحًا فالحظر لم يصل قائمة المودم."})
                            raise
                        if STATE.modem: STATE.modem["lastVerifiedEpoch"]=int(time.time())
                    else:
                        return self.send_json(400,{"ok":False,"error":"استخدم خدمة الجدولة لحفظ الفترات؛ الوسيط يطبقها في وقتها."})
                except ModemError as e:
                    return self.send_json(getattr(e,"status",502),{"ok":False,"code":getattr(e,"code","modem_error"),"error":str(e)})
                except Exception as e:
                    return self.send_json(502,{"ok":False,"error":"تعذر التنفيذ على المودم: "+str(e)})
                return self.send_json(200,{"ok":True,"result":result,"message":(result.get("note") if isinstance(result,dict) and result.get("note") else "نُفذ على المودم وتُحقق منه فعليًا.")})
            labels={"network.update":"تغيير رقم اتصال الشبكة","wifi.schedule.multi":"جدولة الواي فاي متعددة الفترات","device.block":"حظر الجهاز","device.unblock":"فك حظر الجهاز"}
            return self.send_json(409, {"ok": False, "code": "capability_unproven", "action": action,
                "error": (labels.get(action,"هذا الإجراء")+" قيد الإثبات على H155: الربط مثبت، لكن هذه الكتابة لم تُثبت حيًا بعد، فلن ندّعي تنفيذها. الزر المعاكس جاهز عند إثباتها.")})
        return self.send_json(404, {"ok": False, "error": "غير موجود."})

def pick_port(preferred):
    for port in range(preferred, preferred + 20):
        try:
            srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            return srv, port
        except OSError:
            continue
    return None, None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true", help="default: never open a page")
    ap.add_argument("--open-page", action="store_true", help="explicit opt-in: open local page")
    ap.add_argument("--autopair-nonce", default="")
    args = ap.parse_args()
    srv, port = pick_port(args.port)
    if not srv:
        print("[ERROR] No free local port near %d. Close the old agent window and retry." % args.port)
        return 1
    STATE.port = port
    if args.autopair_nonce:
        STATE.arm_autopair(args.autopair_nonce)
    code = STATE.new_pair_code()
    print("=" * 60)
    print(" NetPro Local Agent v%s is running." % VERSION)
    print(" Agent address: http://127.0.0.1:%d" % port)
    if port != args.port:
        print(" Note: port %d was busy, using %d instead. Nothing was stopped." % (args.port, port))
    print(" One-time pairing code (valid 5 minutes): %s" % code)
    print(" Type it in the NetPro page. Do not share it.")
    print(" Keep this window open. Stop with Ctrl+C or the page button.")
    print("=" * 60)
    log("agent started port=%d" % port)
    threading.Thread(target=monitor_loop, daemon=True).start()
    threading.Thread(target=auto_reconnect_modem, daemon=True).start()
    if args.open_page and not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open("http://127.0.0.1:%d/" % port)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    STATE.wipe_modem()
    print("NetPro agent stopped. Modem session wiped.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
