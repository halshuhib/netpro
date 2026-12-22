#!/usr/bin/env python3
"""Build fast NetPro-Setup.bat: one compressed payload, visible stages,
hard timeouts, safe stop of the old agent before replacing files."""
import base64, io, os, zipfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES=["sw.js","manifest.webmanifest","health.json","assets/icons/icon-192.png","assets/icons/icon-512.png","assets/icons/apple-touch-icon.png","agent/netpro_agent.py","agent/huawei_h155.py","agent/modem_registry.py","agent/modem_adapters.py","agent/netpro_launcher.py","index.html","finance.html","assets/app.js","assets/app.css","assets/core.js","assets/insights.js","assets/cloud.js","assets/console.js","assets/console.css","assets/console-data.js","assets/hussein-design.js","assets/services-plus.js","assets/finance-plus.js","assets/finance-pro.js"]
BINARY_EXTS=(".png",".jpg",".jpeg",".webp",".gif",".ico",".woff",".woff2")
INSTALLER=r'''
import base64, concurrent.futures, io, json, os, subprocess, sys, time, urllib.request, zipfile
for _s in (sys.stdout,sys.stderr):
 try: _s.reconfigure(encoding='utf-8',errors='replace')
 except Exception: pass
START=time.monotonic()
BASE=os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"),"NetPro")
PORTS=range(8765,8785)
STOP_DEADLINE_SECONDS=12
STOP_GRACE_SECONDS=3
VERIFY_DEADLINE_SECONDS=45
def elapsed(): return int(time.monotonic()-START)
def remaining(deadline): return max(0.0,deadline-time.monotonic())
def stage(n,msg): print("[%d/5] %s (elapsed %ds)"%(n,msg,elapsed()),flush=True)
def close_after(seconds):
 if os.environ.get("NETPRO_INSTALLER_NO_DELAY")=="1": return
 print("This window will close automatically in %d seconds."%seconds,flush=True)
 time.sleep(seconds)
def fail(msg,fix):
 print("[ERROR] "+msg,flush=True)
 print("Next step: "+fix,flush=True)
 print("Diagnostic log: "+os.path.join(BASE,"netpro-diagnostic.log"),flush=True)
 close_after(8); return 1
def parallel(fn,items,deadline):
 items=list(items); wait=remaining(deadline)
 if not items or wait<=0: return []
 ex=concurrent.futures.ThreadPoolExecutor(max_workers=min(20,len(items)))
 futures=[ex.submit(fn,item,deadline) for item in items]
 done,_pending=concurrent.futures.wait(futures,timeout=wait)
 results=[]
 for fut in futures:
  if fut in done:
   try: results.append(fut.result())
   except Exception: results.append(None)
  else:
   fut.cancel(); results.append(None)
 ex.shutdown(wait=False)
 return results
def status_port(port,deadline):
 timeout=min(0.25,remaining(deadline))
 if timeout<=0: return None
 try:
  with urllib.request.urlopen("http://127.0.0.1:%d/api/status"%port,timeout=timeout) as r:
   data=json.loads(r.read().decode("utf-8","replace"))
  return port if data.get("service")=="netpro-agent" else None
 except Exception: return None
def live_ports(deadline):
 return [p for p in parallel(status_port,PORTS,deadline) if p]
def stop_port(port,deadline):
 timeout=min(0.7,remaining(deadline))
 if timeout<=0: return None
 try:
  req=urllib.request.Request("http://127.0.0.1:%d/api/stop"%port,data=b"{}",headers={"Content-Type":"application/json","X-NetPro-Launcher":"1"},method="POST")
  with urllib.request.urlopen(req,timeout=timeout) as r: r.read()
  return port
 except Exception: return None
def force_stop_processes(ports,deadline):
 """Terminate only this install's NetPro agent/supervisor processes.

 A graceful /api/stop can leave the listening socket visible while a
 long request thread finishes. The fallback therefore matches the exact
 installed agent/launcher paths. A listening process is also matched
 only when its port just identified itself as netpro-agent and its
 command line names netpro_agent.py. It never kills Python generally.
 """
 if os.name!="nt": return []
 wait=remaining(deadline)
 if wait<=0: return []
 script=r"""
$ErrorActionPreference='SilentlyContinue'
$base=[IO.Path]::GetFullPath($env:NETPRO_INSTALL_BASE).TrimEnd('\')
$targets=@((Join-Path $base 'agent\netpro_agent.py'),(Join-Path $base 'agent\netpro_launcher.py'))
$live=@()
if($env:NETPRO_LIVE_PORTS){$live=@($env:NETPRO_LIVE_PORTS -split ',' | ForEach-Object {[int]$_})}
$owners=@()
if($live.Count -gt 0){$owners=@(Get-NetTCPConnection -State Listen -LocalPort $live | Select-Object -ExpandProperty OwningProcess -Unique)}
$matched=@()
foreach($proc in @(Get-CimInstance Win32_Process)){
 if($proc.ProcessId -eq $PID -or $proc.Name -notmatch '^(python|pythonw|py|pyw)(\.exe)?$' -or -not $proc.CommandLine){continue}
 $cmd=[string]$proc.CommandLine
 $exact=$false
 foreach($target in $targets){if($cmd.IndexOf($target,[StringComparison]::OrdinalIgnoreCase) -ge 0){$exact=$true;break}}
 $owner=($owners -contains [int]$proc.ProcessId) -and ($cmd -match '(?i)(^|[\s"])([^\s"]*\\)?netpro_agent\.py([\s"]|$)')
 if($exact -or $owner){
  $rank=1
  if($cmd.IndexOf($targets[1],[StringComparison]::OrdinalIgnoreCase) -ge 0){$rank=0}
  $matched += [pscustomobject]@{Id=[int]$proc.ProcessId;Rank=$rank}
 }
}
foreach($item in @($matched | Sort-Object Rank,Id)){
 Stop-Process -Id $item.Id -Force -ErrorAction SilentlyContinue
 Write-Output $item.Id
}
"""
 env=dict(os.environ,NETPRO_INSTALL_BASE=BASE,NETPRO_LIVE_PORTS=",".join(str(p) for p in ports))
 encoded=base64.b64encode(script.encode("utf-16le")).decode("ascii")
 try:
  done=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-EncodedCommand",encoded],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,timeout=wait,env=env,creationflags=0x08000000)
 except Exception:
  return []
 return [line.strip() for line in done.stdout.splitlines() if line.strip().isdigit()]
def stop_old():
 stage(1,"Stopping the old NetPro agent safely (hard limit %d seconds)..."%STOP_DEADLINE_SECONDS)
 os.makedirs(BASE,exist_ok=True)
 try:
  with open(os.path.join(BASE,"netpro-paused.flag"),"w",encoding="utf-8") as f: f.write("update")
 except OSError: pass
 deadline=time.monotonic()+STOP_DEADLINE_SECONDS
 live=live_ports(deadline)
 if live:
  print("      Found the old agent on port(s): %s"%", ".join(str(p) for p in live),flush=True)
  parallel(stop_port,live,deadline)
 grace_deadline=min(deadline,time.monotonic()+STOP_GRACE_SECONDS)
 while live and time.monotonic()<grace_deadline:
  time.sleep(min(0.35,remaining(grace_deadline)))
  live=live_ports(deadline)
 if live:
  print("      Graceful stop did not finish; stopping only the matched NetPro process...",flush=True)
 # Also clear an exact-path supervisor even if HTTP is already gone, so
 # it cannot restart the old agent while files are replaced. Reserve the
 # final second for a parallel status check inside the hard deadline.
 force_deadline=max(time.monotonic(),deadline-1)
 stopped=force_stop_processes(live,force_deadline)
 if stopped: print("      Stopped matched NetPro process ID(s): %s"%", ".join(stopped),flush=True)
 while time.monotonic()<deadline:
  live=live_ports(deadline)
  if not live:
   print("      Old agent stopped.",flush=True); return True
  print("      Waiting for the old agent to stop... %d seconds left"%int(remaining(deadline)),flush=True)
  time.sleep(min(0.35,remaining(deadline)))
 raise RuntimeError("old-agent-still-running")
def extract():
 stage(2,"Extracting the new NetPro files...")
 raw=open(os.path.abspath(__file__),"rb").read().rsplit(b"__NETPRO_PAYLOAD__",1)[1]
 data=base64.b64decode(b"".join(raw.split()))
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  names=z.namelist(); total=len(names)
  for i,name in enumerate(names,1):
   dest=os.path.join(BASE,name); os.makedirs(os.path.dirname(dest),exist_ok=True)
   tmp=dest+".new"
   with open(tmp,"wb") as f: f.write(z.read(name))
   deadline=time.monotonic()+5
   while True:
    try: os.replace(tmp,dest); break
    except OSError:
     if time.monotonic()>deadline: raise
     time.sleep(0.4)
   print("      [%d/%d] %s"%(i,total,name),flush=True)
def helpers():
 stage(3,"Writing repair and uninstall shortcuts...")
 py='"%s"'%sys.executable; launcher='"%LOCALAPPDATA%\\NetPro\\agent\\netpro_launcher.py"'
 for name,arg in [("NetPro-Uninstall.bat","--uninstall"),("NetPro-Disable-Autostart.bat","--disable-autostart"),("NetPro-Enable-Autostart.bat","--enable-autostart"),("NetPro-SelfTest.bat","--selftest")]:
  with open(os.path.join(BASE,name),"w",newline="\r\n") as f:
   f.write("@echo off\r\n%s %s %s\r\necho Done. This window will close automatically.\r\ntimeout /t 5 /nobreak >nul\r\n"%(py,launcher,arg))
def ascii_lines(text):
 return "\n".join(line for line in text.splitlines() if line.strip() and all(ord(ch)<128 for ch in line))
def verify():
 stage(4,"Registering autostart and checking the new agent (hard limit %d seconds)..."%VERIFY_DEADLINE_SECONDS)
 # Keep netpro-paused.flag: it holds the OLD supervisor back so it cannot
 # restart the old agent or race this installer. The launcher removes it
 # only after the NEW agent version answers and pairing is armed.
 si=subprocess.STARTUPINFO(); si.dwFlags|=subprocess.STARTF_USESHOWWINDOW; si.wShowWindow=0
 env=dict(os.environ,PYTHONIOENCODING="utf-8",PYTHONUTF8="1")
 p=subprocess.Popen([sys.executable,os.path.join(BASE,"agent","netpro_launcher.py"),"--install-verify"],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,creationflags=0x08000000,startupinfo=si)
 deadline=time.monotonic()+VERIFY_DEADLINE_SECONDS; last=0
 while p.poll() is None:
  if time.monotonic()>deadline:
   p.kill()
   try: p.wait(timeout=2)
   except Exception: pass
   return fail("Verification timed out after %d seconds."%VERIFY_DEADLINE_SECONDS,"Close NetPro windows, restart Windows once, then run this installer again. If it repeats, send netpro-diagnostic.log to support.")
  if time.monotonic()-last>=2: print("      Checking... %d seconds left"%int(remaining(deadline)),flush=True); last=time.monotonic()
  time.sleep(0.25)
 out=p.stdout.read() if p.stdout else ""
 shown=ascii_lines(out)
 if shown: print(shown,flush=True)
 if p.returncode: return fail("The installer self-check failed.","Run this installer again. If it repeats, send netpro-diagnostic.log to support. Do not send any password.")
 stage(5,"Done. The new NetPro agent is running in the background.")
 print("[OK] Update succeeded. Return to the NetPro page; it will show the agent working.",flush=True)
 close_after(3); return 0
def main():
 print("NetPro installer (free, current Windows user only, no admin rights)",flush=True)
 print("Arabic guidance is shown on the NetPro page. This window closes by itself.",flush=True)
 try:
  stop_old(); extract(); helpers(); return verify()
 except Exception as e:
  if str(e)=="old-agent-still-running":
   return fail("The old agent is still running, so files were not replaced over it.","Close NetPro windows or restart Windows once, then run this installer again.")
  return fail("Installation failed (%s)."%type(e).__name__,"Close NetPro windows, make sure the NetPro folder in LocalAppData is writable, then run this installer again.")
if __name__=="__main__": sys.exit(main())
'''
def build():
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,"w",zipfile.ZIP_LZMA,compresslevel=9) as z:
  for rel in FILES:
   with open(os.path.join(ROOT,rel),"rb") as f: data=f.read()
   if not rel.lower().endswith(BINARY_EXTS):
    data=data.replace(b"\r\n",b"\n")
   z.writestr(rel,data)
 payload=base64.b64encode(buf.getvalue()).decode()
 # Choose py/python once. The old "py ... || python ..." form reran the
 # whole installer with python whenever the installer itself returned 1.
 lines=['@echo off & where py >nul 2>nul & if not errorlevel 1 (py -3 -x "%~f0" %*) else (python -x "%~f0" %*) & exit /b','# -*- coding: utf-8 -*-']
 lines+=[l.encode("ascii","backslashreplace").decode("ascii") for l in INSTALLER.strip().splitlines()]
 lines.append("# __NETPRO_PAYLOAD__"); lines.append(chr(34)*3)
 lines += [payload[i:i+100] for i in range(0,len(payload),100)]
 lines.append(chr(34)*3); text="\r\n".join(lines)+"\r\n"
 out=os.path.join(ROOT,"NetPro-Setup.bat"); open(out,"wb").write(text.encode("ascii"))
 print("wrote",out,len(text),"bytes")
if __name__=="__main__": build()
