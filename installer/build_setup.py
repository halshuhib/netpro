#!/usr/bin/env python3
"""Build NetPro-Setup.bat: one free file that installs the local agent and
registers netpro:// for the current Windows user (HKCU, no admin).
Agent + launcher sources are embedded base64 and decoded with certutil."""
import base64, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def b64_lines(rel):
    data = open(os.path.join(ROOT, rel), "rb").read()
    s = base64.b64encode(data).decode()
    return [s[i:i + 76] for i in range(0, len(s), 76)]

def emit(lines, rel, dest_name):
    lines.append('> "%%DEST%%\\%s.b64" echo %s' % (dest_name, b64_lines(rel)[0]))
    for chunk in b64_lines(rel)[1:]:
        lines.append('>> "%%DEST%%\\%s.b64" echo %s' % (dest_name, chunk))
    lines.append('certutil -decode -f "%%DEST%%\\%s.b64" "%%DEST%%\\%s" >nul' % (dest_name, dest_name))
    lines.append('del "%%DEST%%\\%s.b64"' % dest_name)

def build():
    L = []
    L += ["@echo off", "setlocal", "title NetPro Setup",
          "echo ============================================================",
          "echo  NetPro one-time setup (free, current user only, no admin)",
          "echo  Installs the local agent and registers the netpro:// button.",
          "echo  After this, the NetPro page button starts the agent for you.",
          "echo ============================================================",
          'set "DEST=%LOCALAPPDATA%\\NetPro\\agent"',
          'if not exist "%DEST%" mkdir "%DEST%"',
          "py -3 --version >nul 2>nul",
          "if not errorlevel 1 goto have_py",
          "python --version >nul 2>nul",
          "if not errorlevel 1 goto have_python",
          "echo [ERROR] Python 3 was not found on this PC.",
          'echo Install Python 3 from python.org, tick "Add python.exe to PATH", then run this setup again.',
          "goto end",
          ":have_py", 'set "PY=py -3"', "goto install",
          ":have_python", 'set "PY=python"', "goto install",
          ":install",
          "echo Installing NetPro agent to %DEST% ..."]
    emit(L, "agent/netpro_agent.py", "netpro_agent.py")
    emit(L, "agent/netpro_launcher.py", "netpro_launcher.py")
    L += ['%PY% "%DEST%\\netpro_launcher.py" --install',
          "if errorlevel 1 goto failed",
          '> "%LOCALAPPDATA%\\NetPro\\NetPro-Uninstall.bat" echo @echo off',
          '>> "%LOCALAPPDATA%\\NetPro\\NetPro-Uninstall.bat" echo %PY% "%%LOCALAPPDATA%%\\NetPro\\agent\\netpro_launcher.py" --uninstall',
          '>> "%LOCALAPPDATA%\\NetPro\\NetPro-Uninstall.bat" echo pause',
          "echo.",
          "echo [OK] Setup finished. Go back to the NetPro page and press:",
          "echo      the auto-start button. Windows or your browser may ask",
          "echo      once to confirm opening NetPro - that is a security",
          "echo      prompt nobody can bypass. Allow it, and pairing is",
          "echo      automatic after that. No codes to copy, no BAT to run.",
          "goto end",
          ":failed",
          "echo [ERROR] Setup failed. Nothing was registered. Try running it again.",
          ":end",
          "echo.",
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
