#!/usr/bin/env python3
"""NetPro local agent v2.6.0 - stdlib only, binds 127.0.0.1.

Security model:
- One-time pairing code (5 min) printed in this window -> session token.
- Background autostart: installer registers a hidden logon supervisor;
  the agent starts by itself with no modem password stored. The page
  discovers it and pairs automatically from an allowed origin only
  (custom header forces CORS preflight; foreign origins are refused).
  The one-time nonce protocol path remains as a manual fallback.
- CORS restricted to the NetPro Pages origin and localhost pages.
- Modem password lives only in this process memory; disconnect wipes it.
- Write actions return 409 until a modem capability is proven live.
- No device blocking exists in this product.
"""
import argparse, http.client, json, os, re, secrets, socket, subprocess, sys, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

VERSION = "2.6.0"
NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{16,64}$")
ALLOWED_ORIGINS = {"https://halshuhib.github.io"}
LOCAL_ORIGIN = re.compile(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$")
HOST_RE = re.compile(r"^[A-Za-z0-9.\-]{1,253}$")
IP_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")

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
        with self.lock:
            self.modem = None

STATE = State()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG_PATH = os.path.join(ROOT, "netpro-diagnostic.log")
STARTED_AT = time.strftime("%Y-%m-%d %H:%M:%S")
STARTED_EPOCH = int(time.time())

def device_id():
    """Stable 48-bit id for Chrome Private Network Access; not a secret."""
    path = os.path.join(ROOT, "netpro-device-id.txt")
    try:
        v = open(path).read().strip()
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

def parse_arp(text):
    devices = []
    for line in text.splitlines():
        m = re.search(r"(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})", line)
        if m and not m.group(1).endswith(".255"):
            devices.append({"ip": m.group(1), "mac": m.group(2).replace("-", ":").upper(), "name": "--"})
    return devices

def run_ping(host):
    if not HOST_RE.match(host or ""):
        return None, "عنوان غير صالح للبنق."
    flag = "-n" if os.name == "nt" else "-c"
    try:
        out = subprocess.run(["ping", flag, "3", host], capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.TimeoutExpired):
        return None, "تعذر تنفيذ البنق."
    times = [float(x) for x in re.findall(r"time[=<]([\d.]+)\s*ms", out.stdout)]
    if not times:
        return None, "لا رد من العنوان."
    return round(sum(times) / len(times), 1), None

def probe_modem(address):
    if not IP_RE.match(address or ""):
        return None, "عنوان مودم غير صالح."
    result = {"address": address, "reachable": False, "ports": []}
    for port in (80, 443):
        try:
            with socket.create_connection((address, port), timeout=2):
                result["ports"].append(port)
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
    """Technical fingerprint only: ports, HTTP server/title hints.
    Never sends or stores modem/wifi passwords or family device names."""
    if not IP_RE.match(address or ""):
        return None, "عنوان مودم غير صالح."
    caps, title, server = [], "", ""
    for port in (80, 443, 8080):
        try:
            with socket.create_connection((address, port), timeout=1.5):
                caps.append("منفذ %d مفتوح" % port)
        except OSError:
            pass
    if 80 in [int(c.split()[1]) for c in caps] or caps:
        try:
            conn = http.client.HTTPConnection(address, 80, timeout=2)
            conn.request("GET", "/", headers={"User-Agent": "NetPro-SupportCheck"})
            r = conn.getresponse(); server = r.getheader("Server") or ""
            body = r.read(65536).decode("utf-8", "ignore"); conn.close()
            m = re.search(r"<title[^>]*>([^<]{1,120})</title>", body, re.I)
            title = m.group(1).strip() if m else ""
            caps.append("واجهة ويب للمودم تستجيب")
        except OSError:
            pass
    text = (title + " " + server)
    brand = next((b for b in ("Huawei", "Nokia", "ZTE", "TP-Link", "D-Link", "Netgear",
                              "Asus", "Linksys", "FiberHome", "Ericsson") if b.lower() in text.lower()), "--")
    model_m = re.search(r"\b([A-Z]{1,4}[- ]?\d{3,4}[A-Z0-9\-]{0,8})\b", text)
    fw_m = re.search(r"\b(V\d+R\d+[A-Z0-9]*)\b", text)
    return {"brand": brand, "model": model_m.group(1) if model_m else "--",
            "firmware": fw_m.group(1) if fw_m else "--", "provider": "--",
            "connectionType": "--", "capabilities": caps,
            "reachable": bool(caps), "status": UNSUPPORTED_LABEL}, None

WRITE_ACTIONS = {"wifi.update", "wifi.schedule", "dns.update", "qos.update", "modem.reboot",
                 "device.update", "device.schedule", "device.sites", "device.reset"}  # never device.block

def run_launcher(arg, extra=None):
    launcher = os.path.join(os.path.dirname(os.path.abspath(__file__)), "netpro_launcher.py")
    try:
        r = subprocess.run([sys.executable, launcher, arg] + list(extra or []),
                           capture_output=True, text=True, timeout=20)
        return r.returncode
    except (OSError, subprocess.TimeoutExpired):
        return 1

def autostart_status():
    launcher = os.path.join(os.path.dirname(os.path.abspath(__file__)), "netpro_launcher.py")
    try:
        r = subprocess.run([sys.executable, launcher, "--autostart-status"],
                           capture_output=True, text=True, timeout=10)
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return {"enabled": False, "paused": False, "disabled": False, "agentPort": STATE.port}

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
            return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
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
        if path == "/api/autostart":
            if not self.require_auth(): return
            return self.send_json(200, {"ok": True, "autostart": autostart_status(),
                                        "startedAt": STARTED_AT, "startedAtEpoch": STARTED_EPOCH})
        if path == "/api/support-requests":
            if not self.require_auth(): return
            items = []
            try:
                for line in open(SUPPORT_QUEUE, encoding="utf-8"):
                    try: items.append(sanitize_support(json.loads(line)) | {"at": json.loads(line).get("at")})
                    except ValueError: pass
            except OSError:
                pass
            return self.send_json(200, {"ok": True, "requests": items})
        if path == "/api/devices":
            if not self.require_auth(): return
            try:
                out = subprocess.run(["arp", "-a"], capture_output=True, text=True, timeout=10)
                return self.send_json(200, {"ok": True, "devices": parse_arp(out.stdout)})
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
        if path == "/api/ping":
            ms, err = run_ping(str(data.get("host") or "192.168.1.1"))
            if err: return self.send_json(502, {"ok": False, "error": err})
            return self.send_json(200, {"ok": True, "avgMs": ms})
        if path == "/api/modem/connect":
            address = str(data.get("address") or "")
            probe, err = probe_modem(address)
            if err: return self.send_json(400, {"ok": False, "error": err})
            with STATE.lock:
                STATE.modem = {"address": address, "username": str(data.get("username") or ""),
                               "password": str(data.get("password") or "")}
            log("modem session stored in memory only; reachable=%s" % probe["reachable"])
            return self.send_json(200, {"ok": True, "probe": probe,
                "message": "حُفظت جلسة المودم في ذاكرة الوسيط فقط. التحكم بالكتابة ينتظر إثبات دعم الطراز."})
        if path == "/api/modem/disconnect":
            STATE.wipe_modem()
            return self.send_json(200, {"ok": True, "message": "مُسحت جلسة المودم وكلمة مروره من الذاكرة."})
        if path == "/api/apply":
            action = str(data.get("action") or "")
            if action not in WRITE_ACTIONS:
                return self.send_json(400, {"ok": False, "error": "إجراء غير معروف."})
            if not data.get("confirmed"):
                return self.send_json(428, {"ok": False, "error": "يلزم تأكيد صريح قبل أي إجراء مؤثر."})
            # Honest gate: no modem write capability is proven live yet.
            return self.send_json(409, {"ok": False, "code": "capability_unproven",
                "error": "هذا الإجراء لم يثبت على طراز مودمك حيًا بعد، فلن ندّعي تنفيذه. جرّبه في الشبكة التجريبية أو اطلب فحص دعم الطراز."})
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
    ap.add_argument("--no-browser", action="store_true")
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
    if not args.no_browser:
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
