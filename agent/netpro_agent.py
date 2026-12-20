#!/usr/bin/env python3
"""NetPro local agent v3.13.12 - stdlib only, binds 127.0.0.1.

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
- No device blocking exists in this product.
"""
import argparse, http.client, json, os, re, secrets, socket, subprocess, sys, threading, time, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from huawei_h155 import HuaweiH155, ModemError
except Exception:  # old partial installs fail explicitly, never fake control
    HuaweiH155 = None
    class ModemError(Exception):
        code="adapter_missing"; status=502

VERSION = "3.13.12"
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
        out = subprocess.run(["ping", flag, "3", host], capture_output=True, text=True, timeout=15, **hidden_subprocess_kwargs())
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


# ---- v2.7 services: alerts, real speed test, dashboard, support tickets ----
SPEED_QUEUE = os.path.join(ROOT, "netpro-speed-history.jsonl")
ALERT_QUEUE = os.path.join(ROOT, "netpro-alerts.jsonl")
TICKET_QUEUE = os.path.join(ROOT, "netpro-support-tickets.jsonl")
KNOWN_DEVICES = os.path.join(ROOT, "netpro-known-devices.json")
MONITOR_STATE = {"internet": None, "deviceMacs": None}

def read_jsonl(path, limit=200):
    items=[]
    try:
        for line in open(path, encoding="utf-8"):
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

def internet_up(timeout=2):
    try:
        with socket.create_connection(("1.1.1.1", 443), timeout=timeout):
            return True
    except OSError:
        return False

def arp_devices():
    try:
        out = subprocess.run(["arp", "-a"], capture_output=True, text=True, timeout=10, **hidden_subprocess_kwargs())
        return parse_arp(out.stdout)
    except (OSError, subprocess.TimeoutExpired):
        return []

def check_alerts(now=None):
    """Real checks only: internet reachability + new ARP devices.
    Signal/temperature stay null until a modem proves them."""
    now = now or time.strftime("%Y-%m-%dT%H:%M:%S")
    cur_internet = internet_up()
    macs = sorted({d["mac"] for d in arp_devices()})
    known = MONITOR_STATE["deviceMacs"]
    if known is None:
        try: known = json.load(open(KNOWN_DEVICES, encoding="utf-8"))
        except Exception: known = None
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
    MONITOR_STATE["internet"] = cur_internet
    MONITOR_STATE["deviceMacs"] = macs
    try:
        with open(KNOWN_DEVICES, "w", encoding="utf-8") as f: json.dump(macs, f)
    except OSError: pass
    return {"internet": cur_internet, "deviceMacs": macs, "newAlerts": alerts,
            "signalDbm": None, "temperatureC": None}

def monitor_loop():
    while True:
        try: check_alerts()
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

def dashboard_data():
    modem = STATE.modem or {}
    address = modem.get("address") or "192.168.1.1"
    probe, _ = probe_modem(address)
    devices = arp_devices()
    return {"ok": True, "version": VERSION, "agentRunning": True,
            "startedAt": STARTED_AT, "uptimeSeconds": int(time.time()) - STARTED_EPOCH,
            "internet": internet_up(), "modemAddress": address,
            "modemReachable": bool(probe and probe["reachable"]),
            "modemSession": bool(STATE.modem),
            "devicesActive": len(devices), "devices": devices,
            "alerts": read_jsonl(ALERT_QUEUE, 50),
            "speedHistory": read_jsonl(SPEED_QUEUE, 90),
            "signalDbm": None, "temperatureC": None,
            "note": "الإشارة والحرارة -- حتى يثبتها المودم حيًا."}

WRITE_ACTIONS = {"wifi.update", "wifi.schedule", "dns.update", "qos.update", "modem.reboot",
                 "device.update", "device.schedule", "device.sites", "device.reset",
                 "mode.apply", "guest.update", "modem.backup", "modem.restore", "modem.reboot.schedule"}  # never device.block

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
        if path in ("/health", "/api/health"):
            return self.send_json(200, {"ok": True, "service": "netpro-agent", "version": VERSION,
                                        "uptimeSeconds": int(time.time()) - STARTED_EPOCH})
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
        if path == "/api/dashboard":
            if not self.require_auth(): return
            return self.send_json(200, dashboard_data())
        if path == "/api/alerts":
            if not self.require_auth(): return
            return self.send_json(200, {"ok": True, "alerts": read_jsonl(ALERT_QUEUE, 50),
                                        "speedHistory": read_jsonl(SPEED_QUEUE, 90)})
        if path == "/api/devices":
            if not self.require_auth(): return
            try:
                out = subprocess.run(["arp", "-a"], capture_output=True, text=True, timeout=10, **hidden_subprocess_kwargs())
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
            address = str(data.get("address") or "")
            model = str(data.get("model") or "")
            if not model and address.strip() == "192.168.8.1":
                model = "huawei-h155"  # password-only login; no username field
            probe, err = probe_modem(address)
            if err: return self.send_json(400, {"ok": False, "error": err})
            if model == "huawei-h155":
                if HuaweiH155 is None:
                    return self.send_json(502, {"ok": False, "error": "محوّل H155 غير موجود في هذه النسخة؛ حدّث الوسيط بملف التحديث والربط."})
                try:
                    adapter = HuaweiH155(address, str(data.get("username") or "admin"),
                                         str(data.get("password") or ""))
                    login = adapter.login(); read = adapter.read()
                except ModemError as e:
                    return self.send_json(getattr(e, "status", 502),
                        {"ok": False, "code": getattr(e, "code", "modem_error"), "error": str(e) +
                         " الخطوة التالية: تأكد أن الكمبيوتر على شبكة المودم، وأن العنوان 192.168.8.1 وكلمة المرور هي الجديدة التي غيّرتها؛ هذا المودم يدخل بكلمة المرور فقط."})
                STATE.wipe_modem()
                with STATE.lock:
                    STATE.modem = {"address": address, "username": adapter.username,
                                   "model": model, "adapter": adapter, "authenticated": True}
                log("H155 direct login verified; session memory only")
                return self.send_json(200, {"ok": True, "probe": probe, "login": login, "modem": read,
                    "message": "دخل NetPro إلى مودم H155 مباشرة وتُحقق من الجلسة. كلمة المرور في ذاكرة الوسيط فقط."})
            with STATE.lock:
                STATE.modem = {"address": address, "username": str(data.get("username") or ""),
                               "password": str(data.get("password") or "")}
            log("modem session stored in memory only; reachable=%s" % probe["reachable"])
            return self.send_json(200, {"ok": True, "probe": probe,
                "message": "حُفظت جلسة المودم في ذاكرة الوسيط فقط. التحكم بالكتابة ينتظر إثبات دعم الطراز."})
        if path == "/api/modem/read":
            adapter = (STATE.modem or {}).get("adapter")
            if not adapter:
                return self.send_json(409, {"ok": False, "error": "اربط مودم H155 أولًا من معالج الربط."})
            try: return self.send_json(200, {"ok": True, "modem": adapter.read()})
            except ModemError as e:
                return self.send_json(getattr(e, "status", 502), {"ok": False, "error": str(e)})
        if path == "/api/modem/disconnect":
            STATE.wipe_modem()
            return self.send_json(200, {"ok": True, "message": "مُسحت جلسة المودم وكلمة مروره من الذاكرة."})
        if path == "/api/apply":
            action = str(data.get("action") or "")
            if action not in WRITE_ACTIONS:
                return self.send_json(400, {"ok": False, "error": "إجراء غير معروف."})
            if not data.get("confirmed"):
                return self.send_json(428, {"ok": False, "error": "يلزم تأكيد صريح قبل أي إجراء مؤثر."})
            if action == "guest.update":
                adapter = (STATE.modem or {}).get("adapter")
                if not adapter:
                    return self.send_json(409, {"ok": False, "code": "modem_not_connected",
                        "error": "اربط مودم H155 أولًا؛ لن ندّعي تنفيذ شبكة الضيوف دون دخول مباشر مُتحقق."})
                if not isinstance(data.get("enabled"), bool):
                    return self.send_json(400, {"ok": False, "error": "حدد تشغيل شبكة الضيوف أو إيقافها."})
                try:
                    result = adapter.set_guest(data["enabled"])
                except ModemError as e:
                    return self.send_json(getattr(e, "status", 502),
                        {"ok": False, "code": getattr(e, "code", "modem_error"), "error": str(e)})
                log("H155 guest toggle verified enabled=%s" % data["enabled"])
                return self.send_json(200, {"ok": True, "result": result,
                    "message": ("شُغّلت شبكة الضيوف على المودم وتُحقق منها." if data["enabled"]
                                else "أُوقفت شبكة الضيوف على المودم وتُحقق منها.") +
                               " الزر المعاكس يعيدها للحالة السابقة."})
            # Honest gate: other modem writes are not proven live yet.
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
