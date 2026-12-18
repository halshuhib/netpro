#!/usr/bin/env python3
"""Build NetPro-Setup.bat: one free file, run ONCE. It installs the local
agent and UI, registers netpro:// and a hidden logon autostart supervisor
for the current Windows user (HKCU Run, no admin), verifies both, starts
the agent in the background, waits for its reply, and opens the local
NetPro page already paired. After that the agent starts by itself at
every logon and restarts on crash. Sources are embedded
base64 and decoded with certutil. The window never closes on error: it
prints the reason, the fix step, and the diagnostic log path."""
import base64, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def b64_lines(rel):
    data = open(os.path.join(ROOT, rel), "rb").read()
    s = base64.b64encode(data).decode()
    return [s[i:i + 76] for i in range(0, len(s), 76)]

def emit(lines, rel, dest_expr, dest_name):
    lines.append('> %s echo %s' % (dest_expr + ".b64\"", b64_lines(rel)[0]))
    for chunk in b64_lines(rel)[1:]:
        lines.append('>> %s echo %s' % (dest_expr + ".b64\"", chunk))
    lines.append('certutil -f -decode %s %s >nul' % (dest_expr + ".b64\"", dest_expr + "\""))
    lines.append('if errorlevel 1 goto decode_failed')
    lines.append('del %s' % (dest_expr + ".b64\""))
    lines.append('if not exist %s goto decode_failed' % (dest_expr + "\""))

def build():
    L = []
    L += ["@echo off", "setlocal", "title NetPro Setup",
          "echo ============================================================",
          "echo  NetPro setup (free, current user only, no admin)",
          "echo  Run ONCE: installs the local agent + local page, registers",
          "echo  netpro:// and hidden logon autostart (background, no window),",
          "echo  starts the agent and verifies it replies. No new page is opened:",
          "echo  and explains any error with its fix step.",
          "echo ============================================================",
          'set "BASE=%LOCALAPPDATA%\\NetPro"',
          'set "DEST=%BASE%\\agent"',
          'if not exist "%DEST%" mkdir "%DEST%"',
          'if not exist "%BASE%\\assets" mkdir "%BASE%\\assets"',
          "py -3 --version >nul 2>nul",
          "if not errorlevel 1 goto have_py",
          'python --version 2>nul | findstr /C:"Python 3." >nul',
          "if not errorlevel 1 goto have_python",
          "echo [ERROR] Python 3 was not found on this PC.",
          'echo Fix: install Python 3 from python.org, tick "Add python.exe to PATH", then run this setup again.',
          "goto end",
          ":have_py", 'set "PY=py -3"', "goto install",
          ":have_python", 'set "PY=python"', "goto install",
          ":install",
          "echo Installing NetPro to %BASE% ..."]
    emit(L, "agent/netpro_agent.py", '"%DEST%\\netpro_agent.py', "netpro_agent.py")
    emit(L, "agent/netpro_launcher.py", '"%DEST%\\netpro_launcher.py', "netpro_launcher.py")
    emit(L, "index.html", '"%BASE%\\index.html', "index.html")
    emit(L, "assets/app.js", '"%BASE%\\assets\\app.js', "app.js")
    emit(L, "assets/app.css", '"%BASE%\\assets\\app.css', "app.css")
    emit(L, "assets/core.js", '"%BASE%\\assets\\core.js', "core.js")
    emit(L, "assets/cloud.js", '"%BASE%\\assets\\cloud.js', "cloud.js")
    L += ['> "%BASE%\\NetPro-Uninstall.bat" echo @echo off',
          '>> "%BASE%\\NetPro-Uninstall.bat" echo %PY% "%%LOCALAPPDATA%%\\NetPro\\agent\\netpro_launcher.py" --uninstall',
          '>> "%BASE%\\NetPro-Uninstall.bat" echo pause',
          '> "%BASE%\\NetPro-Disable-Autostart.bat" echo @echo off',
          '>> "%BASE%\\NetPro-Disable-Autostart.bat" echo %PY% "%%LOCALAPPDATA%%\\NetPro\\agent\\netpro_launcher.py" --disable-autostart',
          '>> "%BASE%\\NetPro-Disable-Autostart.bat" echo pause',
          '> "%BASE%\\NetPro-Enable-Autostart.bat" echo @echo off',
          '>> "%BASE%\\NetPro-Enable-Autostart.bat" echo %PY% "%%LOCALAPPDATA%%\\NetPro\\agent\\netpro_launcher.py" --enable-autostart',
          '>> "%BASE%\\NetPro-Enable-Autostart.bat" echo pause',
          '> "%BASE%\\NetPro-SelfTest.bat" echo @echo off',
          '>> "%BASE%\\NetPro-SelfTest.bat" echo %PY% "%%LOCALAPPDATA%%\\NetPro\\agent\\netpro_launcher.py" --selftest',
          '>> "%BASE%\\NetPro-SelfTest.bat" echo pause',
          '%PY% "%DEST%\\netpro_launcher.py" --install-verify',
          "if errorlevel 1 goto failed",
          "echo.",
          "echo [OK] Setup finished AND verified: protocol + logon autostart",
          "echo      registered, agent running in the background and replied,",
          "echo      return to your original NetPro page; it updates in place.",
          "echo      From now on: restart the PC or sign in, open the NetPro",
          "echo      page, and it finds the running agent and pairs by itself.",
          "echo      No button, no BAT, no code. Allow Chrome local-network",
          "echo      access once if asked. Stop/disable buttons are on the page.",
          "goto end",
          ":decode_failed",
          "echo [ERROR] A setup file could not be written or decoded.",
          "echo Fix: close any NetPro window, run this setup again, and",
          "echo      check that %BASE% is writable by your Windows user.",
          "goto end",
          ":failed",
          "echo [ERROR] Setup self-check failed - see the reason above.",
          "echo Fix: run this setup again; if it repeats, send the file",
          "echo      %BASE%\\netpro-diagnostic.log (it has no passwords).",
          ":end",
          "echo.",
          "echo Diagnostic log: %BASE%\\netpro-diagnostic.log",
          "echo Press any key to close.",
          "pause >nul",
          "endlocal"]
    text = "\r\n".join(L) + "\r\n"
    assert all(ord(c) < 128 for c in text), "setup bat must stay ASCII"
    out = os.path.join(ROOT, "NetPro-Setup.bat")
    with open(out, "wb") as f:
        f.write(text.encode("ascii"))
    print("wrote", out, len(text), "bytes")

if __name__ == "__main__":
    build()
