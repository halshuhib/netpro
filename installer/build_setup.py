#!/usr/bin/env python3
"""Build fast NetPro-Setup.bat: one compressed payload, visible stages,
hard timeouts, safe stop of the old agent before replacing files."""
import base64, io, os, zipfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES=["sw.js","manifest.webmanifest","health.json","assets/icons/icon-192.png","assets/icons/icon-512.png","assets/icons/apple-touch-icon.png","agent/netpro_agent.py","agent/huawei_h155.py","agent/modem_registry.py","agent/modem_adapters.py","agent/netpro_launcher.py","index.html","finance.html","assets/app.js","assets/app.css","assets/core.js","assets/insights.js","assets/cloud.js","assets/console.js","assets/console.css","assets/console-data.js","assets/hussein-design.js","assets/services-plus.js","assets/finance-plus.js","assets/finance-pro.js"]
BINARY_EXTS=(".png",".jpg",".jpeg",".webp",".gif",".ico",".woff",".woff2")
INSTALLER=r'''
import base64, concurrent.futures, io, os, subprocess, sys, time, urllib.request, zipfile
for _s in (sys.stdout,sys.stderr):
 try: _s.reconfigure(encoding='utf-8',errors='replace')
 except Exception: pass
START=time.time()
BASE=os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"),"NetPro")
def elapsed(): return int(time.time()-START)
def stage(n,msg): print("[%d/5] %s (elapsed %ds)"%(n,msg,elapsed()),flush=True)
def fail(msg,fix):
 print("[ERROR] "+msg,flush=True); print("الحل: "+fix,flush=True)
 print("سجل التشخيص: "+os.path.join(BASE,"netpro-diagnostic.log"),flush=True)
 input("اضغط Enter للإغلاق."); return 1
def stop_old():
 stage(1,"إيقاف وسيط NetPro القديم بأمان قبل الاستبدال (حتى 8 ثوانٍ)...")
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
 deadline=time.time()+8
 while time.time()<deadline:
  alive=[]
  for port in range(8765,8785):
   try: urllib.request.urlopen("http://127.0.0.1:%d/api/status"%port,timeout=0.15); alive.append(port)
   except Exception: pass
  if not alive: print("      توقف الوسيط القديم.",flush=True); return True
  print("      بانتظار توقف الوسيط القديم... مرت %d ثانية، المهلة %d ثانية"%(elapsed(),max(0,int(deadline-time.time()))),flush=True); time.sleep(0.7)
 raise RuntimeError("old-agent-still-running")
def extract():
 stage(2,"استخراج ملفات NetPro الجديدة...")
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
 stage(3,"كتابة اختصارات الإصلاح وإلغاء التثبيت...")
 py='"%s"'%sys.executable; launcher='"%LOCALAPPDATA%\\NetPro\\agent\\netpro_launcher.py"'
 for name,arg in [("NetPro-Uninstall.bat","--uninstall"),("NetPro-Disable-Autostart.bat","--disable-autostart"),("NetPro-Enable-Autostart.bat","--enable-autostart"),("NetPro-SelfTest.bat","--selftest")]:
  open(os.path.join(BASE,name),"w",newline="\r\n").write("@echo off\r\n%s %s %s\r\npause\r\n"%(py,launcher,arg))
def verify():
 stage(4,"تسجيل البدء التلقائي والتحقق من رد الوسيط الجديد (حتى 45 ثانية)...")
 # Keep netpro-paused.flag: it holds the OLD supervisor back so it cannot
 # restart the old agent or race this installer. The launcher removes it
 # only after the NEW agent version answers and pairing is armed.
 si=subprocess.STARTUPINFO(); si.dwFlags|=subprocess.STARTF_USESHOWWINDOW; si.wShowWindow=0
 env=dict(os.environ,PYTHONIOENCODING="utf-8",PYTHONUTF8="1")
 p=subprocess.Popen([sys.executable,os.path.join(BASE,"agent","netpro_launcher.py"),"--install-verify"],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,creationflags=0x08000000,startupinfo=si)
 deadline=time.time()+45; last=0
 while p.poll() is None:
  if time.time()>deadline:
   p.kill(); return fail("انتهت مهلة التحقق بعد 45 ثانية.","أغلق نوافذ NetPro، أعد تشغيل الكمبيوتر مرة واحدة، ثم شغّل المثبّت من جديد. إن تكرر الأمر أرسل ملف netpro-diagnostic.log.")
  if time.time()-last>=2: print("      جارٍ التحقق... مرت %d ثانية، المهلة %d ثانية"%(elapsed(),max(0,int(deadline-time.time()))),flush=True); last=time.time()
  time.sleep(0.25)
 out=p.stdout.read() if p.stdout else ""
 if out.strip(): print(out.strip(),flush=True)
 if p.returncode: return fail("فشل التحقق الذاتي للمثبّت.","شغّل المثبّت من جديد؛ إن تكرر الأمر أرسل ملف netpro-diagnostic.log (دون أي كلمات مرور).")
 stage(5,"اكتمل. وسيط NetPro الجديد يعمل في الخلفية.")
 print("[OK] نجح التحديث. ستُغلق هذه النافذة ويظهر النجاح في صفحة NetPro.",flush=True); return 0
def main():
 print("مثبّت NetPro (مجاني، للمستخدم الحالي فقط، دون صلاحيات مدير)",flush=True)
 try:
  stop_old(); extract(); helpers(); return verify()
 except Exception as e:
  if str(e)=="old-agent-still-running":
   return fail("الوسيط القديم ما زال يعمل ولم يتوقف، فلم نستبدل الملفات فوقه.","أغلق نوافذ NetPro أو أعد تشغيل الكمبيوتر مرة واحدة، ثم شغّل المثبّت من جديد.")
  return fail("فشل التثبيت: %s"%type(e).__name__,"أغلق نوافذ NetPro، تأكد أن مجلد %LOCALAPPDATA%\\NetPro قابل للكتابة، ثم شغّل المثبّت من جديد.")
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
 lines=['@chcp 65001 >nul & py -3 -x "%~f0" %* 2>nul || python -x "%~f0" %* & exit /b %errorlevel%','# -*- coding: utf-8 -*-']
 lines+=[l.encode("ascii","backslashreplace").decode("ascii") for l in INSTALLER.strip().splitlines()]
 lines.append("# __NETPRO_PAYLOAD__"); lines.append(chr(34)*3)
 lines += [payload[i:i+100] for i in range(0,len(payload),100)]
 lines.append(chr(34)*3); text="\r\n".join(lines)+"\r\n"
 out=os.path.join(ROOT,"NetPro-Setup.bat"); open(out,"wb").write(text.encode("ascii"))
 print("wrote",out,len(text),"bytes")
if __name__=="__main__": build()
