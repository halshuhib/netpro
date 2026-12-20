#!/usr/bin/env python3
"""NetPro launcher + background supervisor.

Installed per-user (HKCU, no admin). First install registers both the
netpro:// protocol and a Windows logon autostart entry (HKCU Run) that
starts this script with --background: a hidden supervisor keeps the local
agent running in the background from logon, restarts it if it crashes,
and respects an explicit pause (stop now) or disable (no autostart).
The page then discovers the already-running agent and pairs automatically
from its allowed origin only; no manual start button or copied code.
No modem password is stored at agent start or travels in any URL/log.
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
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_NAME = "NetProAgent"
PAUSE_FLAG = os.path.join(ROOT, "netpro-paused.flag")
DISABLED_FLAG = os.path.join(ROOT, "netpro-autostart-disabled.flag")
LOCK_PATH = os.path.join(ROOT, "netpro-supervisor.lock")

def diag(msg):
    try:
        os.makedirs(ROOT, exist_ok=True)
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write("%s launcher: %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg))
    except OSError:
        pass

# ---- registry backend (real HKCU on Windows; JSON file simulation in tests)
def _fake_registry_path():
    return os.environ.get("NETPRO_REGISTRY_FILE") or None

def _fake_registry():
    path = _fake_registry_path()
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}

def _fake_registry_save(data):
    with open(_fake_registry_path(), "w", encoding="utf-8") as f:
        json.dump(data, f)

def reg_get(key, name=""):
    if _fake_registry_path():
        return _fake_registry().get(key + "|" + name)
    if os.name != "nt":
        return None
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as k:
            return winreg.QueryValueEx(k, name)[0]
    except OSError:
        return None

def reg_set(key, name, value):
    if _fake_registry_path():
        data = _fake_registry(); data[key + "|" + name] = value
        _fake_registry_save(data); return True
    if os.name != "nt":
        return False
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as k:
        winreg.SetValueEx(k, name, 0, winreg.REG_SZ, value)
    return reg_get(key, name) == value

def reg_delete(key, name=""):
    if _fake_registry_path():
        data = _fake_registry(); data.pop(key + "|" + name, None)
        _fake_registry_save(data); return True
    if os.name != "nt":
        return False
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key, 0, winreg.KEY_SET_VALUE) as k:
            winreg.DeleteValue(k, name)
    except OSError:
        pass
    return reg_get(key, name) is None

def pythonw_executable():
    """Prefer pythonw.exe so background work never flashes a CMD window."""
    exe = sys.executable or ""
    if exe.lower().endswith("pythonw.exe"):
        return exe
    candidates = []
    if exe.lower().endswith("python.exe"):
        candidates.append(exe[:-len("python.exe")] + "pythonw.exe")
    for base in (os.path.dirname(exe), getattr(sys, "base_prefix", ""), sys.prefix):
        if base:
            candidates.append(os.path.join(base, "pythonw.exe"))
    import shutil
    found = shutil.which("pythonw") or shutil.which("pyw")
    if found:
        candidates.append(found)
    for cand in candidates:
        if cand and os.path.isfile(cand):
            return cand
    return exe

def hidden_startupinfo():
    if os.name != "nt":
        return None
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = 0  # SW_HIDE: no console flash, ever
    return si

def autostart_command():
    # pythonw = no console window at logon; supervisor keeps agent alive.
    return '"%s" "%s" --background' % (pythonw_executable(), os.path.abspath(__file__))

def autostart_enabled():
    return reg_get(RUN_KEY, RUN_NAME) == autostart_command()

def set_flag(path, on):
    try:
        if on:
            with open(path, "w", encoding="utf-8") as f:
                f.write(time.strftime("%Y-%m-%d %H:%M:%S"))
        elif os.path.exists(path):
            os.remove(path)
    except OSError:
        pass

def enable_autostart(spawn_supervisor=True, keep_paused=False):
    """Register logon autostart (HKCU Run, no admin) and start supervisor.

    keep_paused holds any already-running (old) supervisor in its wait
    state during an update, so it cannot restart the old agent or race
    the installer for the port before the new agent is verified.
    """
    set_flag(DISABLED_FLAG, False)
    set_flag(PAUSE_FLAG, True if keep_paused else False)
    ok = reg_set(RUN_KEY, RUN_NAME, autostart_command())
    diag("autostart enable ok=%s command=%s" % (ok, autostart_command()))
    if ok and spawn_supervisor:
        spawn_supervisor_process()
    return ok

def disable_autostart(stop_agent=True):
    """Remove logon autostart; supervisor exits, agent stops, modem wiped."""
    set_flag(DISABLED_FLAG, True)
    set_flag(PAUSE_FLAG, True)
    ok = reg_delete(RUN_KEY, RUN_NAME)
    diag("autostart disabled ok=%s" % ok)
    if stop_agent:
        port = find_running_agent()
        if port:
            try:
                _request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})
            except Exception:
                pass
    return ok

def pause_agent():
    """Stop now; supervisor will not restart until manual start/next logon."""
    set_flag(PAUSE_FLAG, True)
    port = find_running_agent()
    if port:
        try:
            _request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})
        except Exception:
            pass
    diag("agent paused by user")
    return True

def spawn_supervisor_process():
    kwargs = {"cwd": ROOT, "stdout": subprocess.DEVNULL,
              "stderr": subprocess.DEVNULL, "stdin": subprocess.DEVNULL}
    if os.name == "nt":
        # CREATE_NO_WINDOW | DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
        kwargs["creationflags"] = 0x08000000 | 0x00000008 | 0x00000200
        kwargs["startupinfo"] = hidden_startupinfo()
    else:
        kwargs["start_new_session"] = True
    try:
        return subprocess.Popen([pythonw_executable(), os.path.abspath(__file__),
                                 "--background"], **kwargs)
    except OSError as e:
        diag("supervisor spawn failed err=%s" % type(e).__name__)
        return None

def supervisor_decision(agent_running, paused, disabled):
    if disabled:
        return "exit"
    if paused:
        return "wait"
    return "monitor" if agent_running else "start"

def _acquire_supervisor_lock():
    """Single supervisor instance; returns lock handle or None."""
    try:
        os.makedirs(ROOT, exist_ok=True)
        fh = open(LOCK_PATH, "a+")
    except OSError:
        return None
    try:
        if os.name == "nt":
            import msvcrt
            fh.seek(0); msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        fh.close(); return None
    return fh

def background_supervisor(max_rounds=None):
    """Logon entry: hidden, keeps agent running, restarts it on crash."""
    lock = _acquire_supervisor_lock()
    if lock is None:
        diag("supervisor already running; exiting duplicate")
        return 0
    # A fresh logon/manual background start clears an old pause, unless
    # autostart was explicitly disabled.
    if not os.path.exists(DISABLED_FLAG):
        set_flag(PAUSE_FLAG, False)
    diag("supervisor started pid=%d" % os.getpid())
    backoff, stable_since, rounds = 2, None, 0
    try:
        while max_rounds is None or rounds < max_rounds:
            rounds += 1
            if not os.path.exists(PAUSE_FLAG) and not os.path.exists(DISABLED_FLAG):
                for _port, _st in find_running_agents():
                    if _st.get("version") != expected_version():
                        diag("supervisor stopping mismatched agent port=%d version=%s expected=%s"
                             % (_port, _st.get("version"), expected_version()))
                        stop_agent_port(_port)
            decision = supervisor_decision(
                bool(find_running_agent()),
                os.path.exists(PAUSE_FLAG),
                os.path.exists(DISABLED_FLAG))
            if decision == "exit":
                diag("supervisor exiting: autostart disabled")
                return 0
            if decision == "wait":
                stable_since = None
                time.sleep(2); continue
            if decision == "monitor":
                if stable_since is None:
                    stable_since = time.time()
                elif time.time() - stable_since > 60:
                    backoff = 2
                time.sleep(5); continue
            # start / restart after crash
            stable_since = None
            port = pick_free_port()
            if not port or not os.path.isfile(AGENT):
                diag("supervisor cannot start agent port=%s agent=%s" % (port, os.path.isfile(AGENT)))
                time.sleep(backoff); backoff = min(backoff * 2, 30); continue
            diag("supervisor starting agent port=%d" % port)
            try:
                proc = spawn_agent("", port)
            except OSError as e:
                diag("supervisor spawn failed err=%s" % type(e).__name__)
                time.sleep(backoff); backoff = min(backoff * 2, 30); continue
            if not wait_agent(port, 10):
                diag("supervisor agent did not answer port=%d exit=%s" % (port, proc.poll()))
                time.sleep(backoff); backoff = min(backoff * 2, 30); continue
            diag("supervisor agent answering port=%d" % port)
            # Monitor this child; if it crashes, loop restarts it.
            while proc.poll() is None:
                if os.path.exists(DISABLED_FLAG):
                    diag("supervisor stopping agent: autostart disabled")
                    try:
                        _request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})
                    except Exception:
                        proc.terminate()
                    return 0
                if os.path.exists(PAUSE_FLAG):
                    break  # agent stop endpoint ends it; outer loop waits
                if max_rounds is not None:
                    return 0
                time.sleep(2)
            diag("supervisor agent exited code=%s; will restart" % proc.poll())
            time.sleep(backoff); backoff = min(backoff * 2, 30)
    finally:
        try: lock.close()
        except Exception: pass
    return 0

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

def find_running_agents():
    found = []
    for port in PORTS:
        st = agent_status(port)
        if st:
            found.append((port, st))
    return found

def expected_version():
    """Version of the agent file on disk (the one setup just installed)."""
    try:
        with open(AGENT, encoding="utf-8") as f:
            m = re.search(r'^VERSION\s*=\s*"([^"]+)"', f.read(), re.M)
            return m.group(1) if m else None
    except OSError:
        return None

def stop_agent_port(port, seconds=6):
    """Stop one agent via its local endpoint and wait until it is gone."""
    try:
        _request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})
    except Exception:
        pass
    deadline = time.time() + seconds
    while time.time() < deadline:
        if not agent_status(port, timeout=0.3):
            return True
        time.sleep(0.3)
    return not agent_status(port, timeout=0.3)

def wait_expected_agent(seconds=12):
    """Wait for an agent whose version matches the installed file, on any
    port (the agent falls back to the next port when its first is busy)."""
    expected = expected_version()
    deadline = time.time() + seconds
    while time.time() < deadline:
        for port, st in find_running_agents():
            if not expected or st.get("version") == expected:
                return port, st
        time.sleep(0.3)
    return None, None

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
        # CREATE_NO_WINDOW | DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
        kwargs["creationflags"] = 0x08000000 | 0x00000008 | 0x00000200
        kwargs["startupinfo"] = hidden_startupinfo()
    else:
        kwargs["start_new_session"] = True
    cmd = [pythonw_executable(), AGENT, "--no-browser", "--port", str(port)]
    if nonce:
        cmd += ["--autopair-nonce", nonce]
    return subprocess.Popen(cmd, **kwargs)

def wait_agent(port, seconds=10):
    deadline = time.time() + seconds
    while time.time() < deadline:
        st = agent_status(port, timeout=0.6)
        if st:
            return st
        time.sleep(0.3)
    return None

def ensure_agent(nonce, keep_paused=False):
    """Return (port, status) with autopair armed, or (None, reason).

    An agent whose version differs from the installed file is stopped and
    replaced first: pairing with a stale agent is what broke step 2 of
    the modem wizard after an update. keep_paused holds the old
    supervisor back until the new agent is verified (installer path).
    """
    if not keep_paused:
        set_flag(PAUSE_FLAG, False)  # explicit manual start clears pause
    expected = expected_version()
    running = find_running_agents()
    for port, st in running:
        if not expected or st.get("version") == expected:
            diag("running agent found port=%d version=%s; arming autopair"
                 % (port, st.get("version")))
            try:
                if arm_running_agent(port, nonce):
                    return port, agent_status(port)
            except Exception as e:
                diag("arm failed port=%d err=%s" % (port, type(e).__name__))
            return None, "الوسيط يعمل لكنه رفض تسليح الاقتران؛ أوقفه من صفحته ثم أعد المحاولة."
    for port, st in running:
        diag("stopping stale agent port=%d version=%s expected=%s"
             % (port, st.get("version"), expected))
        if not stop_agent_port(port):
            return None, ("الوسيط القديم (إصدار %s) لم يتوقف؛ أغلق نوافذ NetPro "
                          "ثم أعد تشغيل المثبّت." % st.get("version"))
    if not os.path.isfile(AGENT):
        diag("agent file missing: %s" % AGENT)
        return None, "ملف الوسيط غير موجود في مجلد التثبيت؛ أعد تشغيل المثبّت للإصلاح."
    last_exit = None
    for attempt in range(1, 4):
        port = pick_free_port()
        if not port:
            diag("no free port in 8765-8784")
            return None, "كل المنافذ المحلية 8765-8784 مشغولة؛ أغلق الوسيط القديم أو البرنامج الشاغل ثم أعد المحاولة."
        diag("spawning agent attempt=%d port=%d python=%s" % (attempt, port, sys.executable))
        try:
            proc = spawn_agent(nonce, port)
        except OSError as e:
            diag("spawn failed err=%s" % type(e).__name__)
            return None, "تعذر بدء الوسيط على هذا الجهاز؛ أعد تشغيل المثبّت وراجع تقرير التشخيص."
        found_port, st = wait_expected_agent(12)
        if found_port:
            try:
                arm_running_agent(found_port, nonce)
            except Exception:
                pass  # spawn already armed it via --autopair-nonce
            diag("agent answering port=%d version=%s" % (found_port, st.get("version")))
            return found_port, st
        last_exit = proc.poll()
        diag("agent did not answer attempt=%d port=%d exit=%s" % (attempt, port, last_exit))
        # A half-started agent may still hold a port; stop whatever answers
        # with a wrong version before retrying, never leave duplicates.
        for p2, st2 in find_running_agents():
            if expected and st2.get("version") != expected:
                stop_agent_port(p2)
        time.sleep(1)
    return None, ("بدأ الوسيط لكنه لم يرد بالإصدار الجديد خلال المهلة؛ "
                  "راجع netpro-agent.log في مجلد NetPro ثم أعد التثبيت.")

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
    port, result = ensure_agent(nonce, keep_paused=True)
    if not port:
        message_box("تعذر تشغيل وسيط نت برو.\n%s\nالتقرير: %s" % (result, LOG_PATH))
        return 1
    return 0

def protocol_command():
    return '"%s" "%s" "%%1"' % (pythonw_executable(), os.path.abspath(__file__))

def read_registered_command():
    return reg_get(REG_KEY, "")

def install(spawn_supervisor=True, keep_paused=False):
    """Register protocol + logon autostart (HKCU only, no admin), verify."""
    if os.name != "nt" and not _fake_registry_path():
        print("Protocol/autostart registration is Windows-only.")
        return 1
    cmd = protocol_command()
    reg_set(r"Software\Classes\netpro", "", "URL:NetPro Protocol")
    reg_set(r"Software\Classes\netpro", "URL Protocol", "")
    ok_proto = reg_set(REG_KEY, "", cmd)
    ok_auto = enable_autostart(spawn_supervisor=spawn_supervisor, keep_paused=keep_paused)
    diag("install protocol_ok=%s autostart_ok=%s" % (ok_proto, ok_auto))
    if not ok_proto or not ok_auto:
        print("[ERROR] Registration did not verify in HKCU.")
        print("Protocol value:", read_registered_command())
        print("Autostart value:", reg_get(RUN_KEY, RUN_NAME))
        return 1
    print("[OK] netpro:// protocol registered and verified for this Windows user.")
    print("[OK] Background autostart registered: the agent will start by")
    print("     itself at every Windows logon, hidden, and restart on crash.")
    return 0

def install_and_open(open_page=False):
    """Installer finish: register, verify, start agent. By default it does
    NOT open any new page/tab: the user returns to the original NetPro page,
    whose live status polling discovers and pairs with the agent in place.
    Opening the local page is explicit opt-in only (--open-local)."""
    print("Step 1/3: registering netpro:// protocol + logon autostart ...")
    # Hold the old supervisor paused and do not spawn a new one yet:
    # ensure_agent first replaces any stale agent and verifies the new
    # version answers; only then is the supervisor released.
    rc = install(spawn_supervisor=False, keep_paused=True)
    if rc:
        return rc
    print("Step 2/3: starting the local agent and waiting for its reply ...")
    nonce = secrets.token_urlsafe(24)
    port, result = ensure_agent(nonce, keep_paused=True)
    if not port:
        print("[ERROR]", result)
        print("Diagnostic log:", LOG_PATH)
        return 1
    print("[OK] Agent is answering on http://127.0.0.1:%d (version %s)."
          % (port, result.get("version")))
    set_flag(PAUSE_FLAG, False)
    spawn_supervisor_process()
    if open_page:
        print("Step 3/3: opening the local NetPro page (explicit opt-in) ...")
        url = "http://127.0.0.1:%d/#autopair=%s" % (port, nonce)
        try:
            webbrowser.open(url)
        except Exception:
            print("Open this address in your browser: http://127.0.0.1:%d/" % port)
        diag("installer opened local paired UI by explicit opt-in port=%d" % port)
    else:
        print("Step 3/3: no new page will be opened.")
        print("Return to your original NetPro page; its live status will")
        print("update in place and pair automatically. Stay on that page.")
        diag("installer verified agent without opening a page port=%d" % port)
    print("[OK] Setup finished. Your original NetPro page will show the agent working.")
    print("From now on the agent starts by itself in the background at every")
    print("Windows logon - no button, no BAT, no code to copy. Just open the")
    print("NetPro page; it discovers the running agent and pairs automatically.")
    print("To stop it now or disable autostart, use the buttons on the page.")
    return 0

def selftest():
    checks = []
    checks.append(("python", sys.executable))
    checks.append(("agent file exists", os.path.isfile(AGENT)))
    checks.append(("launcher file exists", os.path.isfile(os.path.abspath(__file__))))
    checks.append(("local UI exists", os.path.isfile(os.path.join(ROOT, "index.html"))))
    win = os.name == "nt" or bool(_fake_registry_path())
    reg = read_registered_command() if win else "windows-only"
    checks.append(("protocol registered command", reg))
    checks.append(("protocol command matches this install",
                   reg == protocol_command() if win else "windows-only"))
    checks.append(("logon autostart registered command",
                   reg_get(RUN_KEY, RUN_NAME) if win else "windows-only"))
    checks.append(("logon autostart enabled",
                   autostart_enabled() if win else "windows-only"))
    checks.append(("autostart paused", os.path.exists(PAUSE_FLAG)))
    checks.append(("autostart disabled flag", os.path.exists(DISABLED_FLAG)))
    port = find_running_agent()
    checks.append(("agent answering port", port))
    if port:
        checks.append(("agent status", agent_status(port)))
    for name, value in checks:
        print("%s: %s" % (name, value))
        diag("selftest %s=%s" % (name, value))
    ok = os.path.isfile(AGENT) and (not win or
         (reg == protocol_command() and autostart_enabled()))
    return 0 if ok else 1

def uninstall():
    """Remove protocol + autostart, stop supervisor/agent, wipe modem session."""
    disable_autostart(stop_agent=True)
    if os.name == "nt":
        import winreg
        for sub in (r"Software\Classes\netpro\shell\open\command",
                    r"Software\Classes\netpro\shell\open",
                    r"Software\Classes\netpro\shell",
                    r"Software\Classes\netpro"):
            try:
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, sub)
            except OSError:
                pass
    elif _fake_registry_path():
        for key, name in [(REG_KEY, ""), (r"Software\Classes\netpro", ""),
                          (r"Software\Classes\netpro", "URL Protocol")]:
            reg_delete(key, name)
    diag("uninstalled protocol+autostart")
    print("NetPro protocol and logon autostart removed; agent stopped.")
    print("You may delete the NetPro folder.")
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if arg == "--install":
        sys.exit(install())
    if arg in ("--install-open", "--install-verify"):
        sys.exit(install_and_open(open_page=False))
    if arg == "--open-local":
        sys.exit(install_and_open(open_page=True))
    if arg == "--background":
        sys.exit(background_supervisor())
    if arg == "--enable-autostart":
        ok = enable_autostart()
        print("[OK] Background autostart enabled." if ok else "[ERROR] Could not enable autostart.")
        sys.exit(0 if ok else 1)
    if arg == "--disable-autostart":
        ok = disable_autostart(stop_agent="--no-stop" not in sys.argv)
        print("[OK] Background autostart disabled and agent stopped." if ok
              else "[ERROR] Could not disable autostart.")
        sys.exit(0 if ok else 1)
    if arg == "--pause":
        sys.exit(0 if pause_agent() else 1)
    if arg == "--autostart-status":
        print(json.dumps({"enabled": autostart_enabled(),
                          "paused": os.path.exists(PAUSE_FLAG),
                          "disabled": os.path.exists(DISABLED_FLAG),
                          "agentPort": find_running_agent()}))
        sys.exit(0)
    if arg == "--selftest":
        sys.exit(selftest())
    if arg == "--uninstall":
        sys.exit(uninstall())
    sys.exit(handle_url(arg))
