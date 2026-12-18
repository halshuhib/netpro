#!/usr/bin/env python3
"""NetPro protocol launcher: netpro://start?nonce=<one-time>

Installed per-user (HKCU, no admin). When the NetPro page button navigates
to netpro://start?nonce=..., Windows runs this script. It either arms the
already-running agent with the nonce or starts the agent detached with it,
waits until the agent actually answers, and logs every step (no secrets).
The installer path (--install-open) also verifies the registry readback,
starts the agent, and opens the local NetPro page already paired, so a
public page blocked from loopback discovery by Chrome Local Network Access
still ends in a working, paired local UI. No modem password ever travels
in the protocol URL or the log.
"""
import json, os, re, secrets, socket, subprocess, sys, time
import urllib.request, urllib.error, webbrowser
from urllib.parse import urlparse, parse_qs

NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{16,64}$")
PORTS = range(8765, 8785)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
AGENT = os.path.join(HERE, "netpro_agent.py")
LOG_PATH = os.path.join(ROOT, "netpro-diagnostic.log")
REG_KEY = r"Software\Classes\netpro\shell\open\command"

def diag(msg):
    try:
        os.makedirs(ROOT, exist_ok=True)
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write("%s launcher: %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg))
    except OSError:
        pass

def parse_protocol_url(url):
    """Return nonce for netpro://start?nonce=..., else None."""
    try:
        u = urlparse(str(url or ""))
    except ValueError:
        return None
    if u.scheme != "netpro" or (u.netloc or u.path.strip("/")) != "start":
        return None
    nonce = (parse_qs(u.query).get("nonce") or [""])[0]
    return nonce if NONCE_RE.match(nonce) else None

def _request(port, path, data=None, headers=None, timeout=1.5):
    req = urllib.request.Request(
        "http://127.0.0.1:%d%s" % (port, path),
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))

def agent_status(port, timeout=0.4):
    try:
        j = _request(port, "/api/status", timeout=timeout)
        return j if j.get("service") == "netpro-agent" else None
    except Exception:
        return None

def find_running_agent():
    for port in PORTS:
        if agent_status(port):
            return port
    return None

def pick_free_port():
    for port in PORTS:
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", port))
            return port
        except OSError:
            continue
        finally:
            s.close()
    return None

def arm_running_agent(port, nonce):
    j = _request(port, "/api/arm-autopair", {"nonce": nonce},
                 headers={"X-NetPro-Launcher": "1"})
    return bool(j.get("ok"))

def spawn_agent(nonce, port):
    log_path = os.path.join(ROOT, "netpro-agent.log")
    kwargs = {"cwd": ROOT,
              "stdout": open(log_path, "ab"), "stderr": subprocess.STDOUT,
              "stdin": subprocess.DEVNULL}
    if os.name == "nt":
        kwargs["creationflags"] = 0x00000008 | 0x00000200  # DETACHED | NEW_GROUP
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen([sys.executable, AGENT, "--no-browser",
                             "--port", str(port),
                             "--autopair-nonce", nonce], **kwargs)

def wait_agent(port, seconds=10):
    deadline = time.time() + seconds
    while time.time() < deadline:
        st = agent_status(port, timeout=0.6)
        if st:
            return st
        time.sleep(0.3)
    return None

def ensure_agent(nonce):
    """Return (port, status) with autopair armed, or (None, reason)."""
    port = find_running_agent()
    if port:
        diag("running agent found port=%d; arming autopair" % port)
        try:
            if arm_running_agent(port, nonce):
                return port, agent_status(port)
        except Exception as e:
            diag("arm failed port=%d err=%s" % (port, type(e).__name__))
        return None, "الوسيط يعمل لكنه رفض تسليح الاقتران؛ أوقفه من صفحته ثم أعد المحاولة."
    port = pick_free_port()
    if not port:
        diag("no free port in 8765-8784")
        return None, "كل المنافذ المحلية 8765-8784 مشغولة؛ أغلق الوسيط القديم أو البرنامج الشاغل ثم أعد المحاولة."
    if not os.path.isfile(AGENT):
        diag("agent file missing: %s" % AGENT)
        return None, "ملف الوسيط غير موجود في مجلد التثبيت؛ أعد تشغيل المثبّت للإصلاح."
    diag("spawning agent port=%d python=%s" % (port, sys.executable))
    try:
        proc = spawn_agent(nonce, port)
    except OSError as e:
        diag("spawn failed err=%s" % type(e).__name__)
        return None, "تعذر بدء الوسيط على هذا الجهاز؛ أعد تشغيل المثبّت وراجع تقرير التشخيص."
    st = wait_agent(port, 10)
    if not st:
        diag("agent did not answer port=%d exit=%s" % (port, proc.poll()))
        return None, "بدأ الوسيط لكنه لم يرد خلال 10 ثوانٍ؛ راجع netpro-agent.log في مجلد NetPro ثم أعد التثبيت."
    diag("agent answering port=%d version=%s" % (port, st.get("version")))
    return port, st

def message_box(text):
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, text, "NetPro", 0x40)
        except Exception:
            pass

def handle_url(url):
    nonce = parse_protocol_url(url)
    if not nonce:
        diag("protocol invoked with invalid url/nonce")
        return 2
    diag("protocol invoked; ensuring agent")
    port, result = ensure_agent(nonce)
    if not port:
        message_box("تعذر تشغيل وسيط نت برو.\n%s\nالتقرير: %s" % (result, LOG_PATH))
        return 1
    return 0

def protocol_command():
    pythonw = sys.executable
    if pythonw.lower().endswith("python.exe"):
        cand = pythonw[:-len("python.exe")] + "pythonw.exe"
        if os.path.isfile(cand):
            pythonw = cand
    return '"%s" "%s" "%%1"' % (pythonw, os.path.abspath(__file__))

def read_registered_command():
    if os.name != "nt":
        return None
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_KEY) as k:
            return winreg.QueryValueEx(k, "")[0]
    except OSError:
        return None

def install():
    """Register netpro:// for the current user only (HKCU, no admin)."""
    if os.name != "nt":
        print("Protocol registration is Windows-only.")
        return 1
    import winreg
    cmd = protocol_command()
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, r"Software\Classes\netpro") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "URL:NetPro Protocol")
        winreg.SetValueEx(k, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REG_KEY) as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, cmd)
    back = read_registered_command()
    diag("protocol registered readback_ok=%s command=%s" % (back == cmd, cmd))
    if back != cmd:
        print("[ERROR] Protocol registration did not verify in HKCU.")
        print("Registered value:", back)
        return 1
    print("[OK] netpro:// protocol registered and verified for this Windows user.")
    return 0

def install_and_open():
    """Installer finish: register, verify, start agent, open paired local UI."""
    print("Step 1/3: registering netpro:// protocol ...")
    rc = install()
    if rc:
        return rc
    print("Step 2/3: starting the local agent and waiting for its reply ...")
    nonce = secrets.token_urlsafe(24)
    port, result = ensure_agent(nonce)
    if not port:
        print("[ERROR]", result)
        print("Diagnostic log:", LOG_PATH)
        return 1
    print("[OK] Agent is answering on http://127.0.0.1:%d (version %s)."
          % (port, result.get("version")))
    print("Step 3/3: opening the local NetPro page, already paired ...")
    url = "http://127.0.0.1:%d/#autopair=%s" % (port, nonce)
    try:
        webbrowser.open(url)
    except Exception:
        print("Open this address in your browser: http://127.0.0.1:%d/" % port)
    diag("installer opened local paired UI port=%d" % port)
    print("[OK] Setup finished. The NetPro page should now show the agent working.")
    print("After this, the auto-start button on the public page also works;")
    print("if Chrome blocks that page from finding the agent, use the local")
    print("page that just opened - it is the same NetPro, paired automatically.")
    return 0

def selftest():
    checks = []
    checks.append(("python", sys.executable))
    checks.append(("agent file exists", os.path.isfile(AGENT)))
    checks.append(("launcher file exists", os.path.isfile(os.path.abspath(__file__))))
    checks.append(("local UI exists", os.path.isfile(os.path.join(ROOT, "index.html"))))
    reg = read_registered_command() if os.name == "nt" else "windows-only"
    checks.append(("protocol registered command", reg))
    checks.append(("protocol command matches this install",
                   reg == protocol_command() if os.name == "nt" else "windows-only"))
    port = find_running_agent()
    checks.append(("agent answering port", port))
    if port:
        checks.append(("agent status", agent_status(port)))
    for name, value in checks:
        print("%s: %s" % (name, value))
        diag("selftest %s=%s" % (name, value))
    ok = os.path.isfile(AGENT) and (os.name != "nt" or reg == protocol_command())
    return 0 if ok else 1

def uninstall():
    if os.name != "nt":
        return 1
    import winreg
    for sub in (r"Software\Classes\netpro\shell\open\command",
                r"Software\Classes\netpro\shell\open",
                r"Software\Classes\netpro\shell",
                r"Software\Classes\netpro"):
        try:
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, sub)
        except OSError:
            pass
    print("NetPro protocol unregistered. You may delete the NetPro folder.")
    return 0

if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if arg == "--install":
        sys.exit(install())
    if arg == "--install-open":
        sys.exit(install_and_open())
    if arg == "--selftest":
        sys.exit(selftest())
    if arg == "--uninstall":
        sys.exit(uninstall())
    sys.exit(handle_url(arg))
