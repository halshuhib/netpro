#!/usr/bin/env python3
"""NetPro protocol launcher: netpro://start?nonce=<one-time>

Installed per-user (HKCU, no admin). When the NetPro page button navigates
to netpro://start?nonce=..., Windows runs this script. It either arms the
already-running agent with the nonce or starts the agent detached with it.
The page then redeems the nonce once from its allowed origin. No modem
password ever travels in the protocol URL.
"""
import json, os, re, subprocess, sys, urllib.request, urllib.error
from urllib.parse import urlparse, parse_qs

NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{16,64}$")
PORTS = range(8765, 8785)
HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = os.path.join(HERE, "netpro_agent.py")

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

def find_running_agent():
    for port in PORTS:
        try:
            j = _request(port, "/api/status", timeout=0.4)
            if j.get("service") == "netpro-agent":
                return port
        except Exception:
            continue
    return None

def arm_running_agent(port, nonce):
    j = _request(port, "/api/arm-autopair", {"nonce": nonce},
                 headers={"X-NetPro-Launcher": "1"})
    return bool(j.get("ok"))

def spawn_agent(nonce):
    log_path = os.path.join(os.path.dirname(HERE), "netpro-agent.log")
    kwargs = {"cwd": os.path.dirname(HERE),
              "stdout": open(log_path, "ab"), "stderr": subprocess.STDOUT,
              "stdin": subprocess.DEVNULL}
    if os.name == "nt":
        kwargs["creationflags"] = 0x00000008 | 0x00000200  # DETACHED | NEW_GROUP
    else:
        kwargs["start_new_session"] = True
    subprocess.Popen([sys.executable, AGENT, "--no-browser",
                      "--autopair-nonce", nonce], **kwargs)

def handle_url(url):
    nonce = parse_protocol_url(url)
    if not nonce:
        return 2
    port = find_running_agent()
    if port and arm_running_agent(port, nonce):
        return 0
    spawn_agent(nonce)
    return 0

def install():
    """Register netpro:// for the current user only (HKCU, no admin)."""
    if os.name != "nt":
        print("Protocol registration is Windows-only.")
        return 1
    import winreg
    pythonw = sys.executable
    if pythonw.lower().endswith("python.exe"):
        cand = pythonw[:-len("python.exe")] + "pythonw.exe"
        if os.path.isfile(cand):
            pythonw = cand
    cmd = '"%s" "%s" "%%1"' % (pythonw, os.path.abspath(__file__))
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, r"Software\Classes\netpro") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "URL:NetPro Protocol")
        winreg.SetValueEx(k, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER,
                          r"Software\Classes\netpro\shell\open\command") as k:
        winreg.SetValueEx(k, "", 0, winreg.REG_SZ, cmd)
    print("NetPro protocol registered for this Windows user (no admin needed).")
    print("Go back to the NetPro page and press the auto-start button.")
    return 0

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
    if arg == "--uninstall":
        sys.exit(uninstall())
    sys.exit(handle_url(arg))
