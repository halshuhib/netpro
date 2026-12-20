#!/usr/bin/env python3
"""Build fast NetPro-Setup.bat: one compressed payload, visible stages,
hard timeouts, safe stop of the old agent before replacing files."""
import base64, io, os, zipfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES=["sw.js","manifest.webmanifest","assets/icons/icon-192.png","assets/icons/icon-512.png","agent/netpro_agent.py","agent/huawei_h155.py","agent/modem_registry.py","agent/modem_adapters.py","agent/netpro_launcher.py","index.html","assets/app.js","assets/app.css","assets/core.js","assets/insights.js","assets/cloud.js","assets/console.js","assets/console.css","assets/console-data.js"]
INSTALLER=r'''
import base64, concurrent.futures, io, os, subprocess, sys, time, urllib.request, zipfile
START=time.time()
BASE=os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"),"NetPro")
def elapsed(): return int(time.time()-START)
def stage(n,msg): print("[%d/5] %s (elapsed %ds)"%(n,msg,elapsed()),flush=True)
def fail(msg,fix):
 print("[ERROR] "+msg,flush=True); print("Fix: "+fix,flush=True)
 print("Diagnostic log: "+os.path.join(BASE,"netpro-diagnostic.log"),flush=True)
 input("Press Enter to close."); return 1
def stop_old():
 stage(1,"Stopping old NetPro agent safely (max 6 seconds)...")
 os.makedirs(BASE,exist_ok=True)
 try: open(os.path.join(BASE,"netpro-paused.flag"),"w").write("update")
 except OSError: pass
 def stop(port):
  try:
   req=urllib.request.Request("http://127.0.0.1:%d/api/stop"%port,data=b"{}",headers={"Content-Type":"application/json","X-NetPro-Launcher":"1"},method="POST")
   urllib.request.urlopen(req,timeout=0.7).read(); return port
  except Exception: return None
 with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
  list(ex.map(stop,range(8765,8785)))
 deadline=time.time()+5
 while time.time()<deadline:
  alive=[]
  for port in range(8765,8785):
   try: urllib.request.urlopen("http://127.0.0.1:%d/api/status"%port,timeout=0.15); alive.append(port)
   except Exception: pass
  if not alive: print("      old agent stopped.",flush=True); return True
  print("      waiting for old agent to stop... elapsed %ds, timeout in %ds"%(elapsed(),max(0,int(deadline-time.time()))),flush=True); time.sleep(0.7)
 print("      old agent did not answer stop; continuing with safe replace.",flush=True); return False
def extract():
 stage(2,"Extracting NetPro files (fast, one package)...")
 raw=open(os.path.abspath(__file__),"rb").read().rsplit(b"__NETPRO_PAYLOAD__",1)[1]
 data=base64.b64decode(b"".join(raw.split()))
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  names=z.namelist(); total=len(names)
  for i,name in enumerate(names,1):
   dest=os.path.join(BASE,name); os.makedirs(os.path.dirname(dest),exist_ok=True)
   tmp=dest+".new"; open(tmp,"wb").write(z.read(name))
   deadline=time.time()+5
   while True:
    try: os.replace(tmp,dest); break
    except OSError:
     if time.time()>deadline: raise
     time.sleep(0.4)
   print("      [%d/%d] %s"%(i,total,name),flush=True)
def helpers():
 stage(3,"Writing repair and uninstall shortcuts...")
 py='"%s"'%sys.executable; launcher='"%LOCALAPPDATA%\\NetPro\\agent\\netpro_launcher.py"'
 for name,arg in [("NetPro-Uninstall.bat","--uninstall"),("NetPro-Disable-Autostart.bat","--disable-autostart"),("NetPro-Enable-Autostart.bat","--enable-autostart"),("NetPro-SelfTest.bat","--selftest")]:
  open(os.path.join(BASE,name),"w",newline="\r\n").write("@echo off\r\n%s %s %s\r\npause\r\n"%(py,launcher,arg))
def verify():
 stage(4,"Registering autostart and verifying agent reply (max 20 seconds)...")
 try: os.remove(os.path.join(BASE,"netpro-paused.flag"))
 except OSError: pass
 si=subprocess.STARTUPINFO(); si.dwFlags|=subprocess.STARTF_USESHOWWINDOW; si.wShowWindow=0
 p=subprocess.Popen([sys.executable,os.path.join(BASE,"agent","netpro_launcher.py"),"--install-verify"],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,creationflags=0x08000000,startupinfo=si)
 deadline=time.time()+20; last=0
 while p.poll() is None:
  if time.time()>deadline:
   p.kill(); return fail("Verification timed out after 20 seconds.","Close NetPro windows, restart the PC once, then run setup again. If it repeats, send netpro-diagnostic.log.")
  if time.time()-last>=2: print("      verifying... elapsed %ds, timeout in %ds"%(elapsed(),max(0,int(deadline-time.time()))),flush=True); last=time.time()
  time.sleep(0.25)
 out=p.stdout.read() if p.stdout else ""
 if out.strip(): print(out.strip(),flush=True)
 if p.returncode: return fail("Setup self-check failed.","Run setup again; if it repeats, send netpro-diagnostic.log (no passwords).")
 stage(5,"Done. NetPro agent is running in the background.")
 print("[OK] Update succeeded. Closing this window; success shows on the NetPro page.",flush=True); return 0
def main():
 print("NetPro setup (free, current user only, no admin)",flush=True)
 try:
  stop_old(); extract(); helpers(); return verify()
 except Exception as e:
  return fail("Install failed: %s"%type(e).__name__,"Close NetPro windows, check %LOCALAPPDATA%\\NetPro is writable, then run setup again.")
if __name__=="__main__": sys.exit(main())
'''
def build():
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,"w",zipfile.ZIP_LZMA,compresslevel=9) as z:
  for rel in FILES:
   # All packaged files are text. Keep payloads identical across checkout line endings.
   with open(os.path.join(ROOT,rel),"rb") as f: data=f.read().replace(b"\r\n",b"\n")
   z.writestr(rel,data)
 payload=base64.b64encode(buf.getvalue()).decode()
 lines=['@py -3 -x "%~f0" %* 2>nul || python -x "%~f0" %* & exit /b %errorlevel%']
 lines+=INSTALLER.strip().splitlines()
 lines.append("# __NETPRO_PAYLOAD__"); lines.append(chr(34)*3)
 lines += [payload[i:i+100] for i in range(0,len(payload),100)]
 lines.append(chr(34)*3); text="\r\n".join(lines)+"\r\n"
 assert all(ord(c)<128 for c in text)
 out=os.path.join(ROOT,"NetPro-Setup.bat"); open(out,"wb").write(text.encode())
 print("wrote",out,len(text),"bytes")
if __name__=="__main__": build()
