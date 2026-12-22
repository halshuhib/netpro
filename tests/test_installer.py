import base64, importlib.util, io, os, tempfile, unittest, zipfile
ROOT=os.path.join(os.path.dirname(__file__),"..")
BINARY_EXTS=(".png",".jpg",".jpeg",".webp",".gif",".ico",".woff",".woff2")
SPEC=importlib.util.spec_from_file_location("build_setup",os.path.join(ROOT,"installer","build_setup.py"))
BUILD=importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(BUILD)
class InstallerTest(unittest.TestCase):
 def setUp(self): self.raw=open(os.path.join(ROOT,"NetPro-Setup.bat"),"rb").read(); self.bat=self.raw.decode("ascii")
 def test_fast_single_payload(self):
  payload=self.raw.rsplit(b"__NETPRO_PAYLOAD__",1)[1]
  data=base64.b64decode(b"".join(payload.split()))
  with zipfile.ZipFile(io.BytesIO(data)) as z:
   for name in z.namelist():
    with open(os.path.join(ROOT,name),"rb") as f: expected=f.read()
    actual=z.read(name)
    if name.lower().endswith(BINARY_EXTS):
     self.assertEqual(actual,expected,name)
     if name.lower().endswith(".png"):
      self.assertTrue(actual.startswith(b"\x89PNG\r\n\x1a\n"),name)
    else:
     self.assertEqual(actual.replace(b"\r\n",b"\n"),expected.replace(b"\r\n",b"\n"),name)
  self.assertLess(len(self.raw),600000)
 def test_stages_timeouts_stop_old(self):
  for t in ["[%d/5]","--install-verify","netpro-diagnostic.log","netpro-paused.flag","old-agent-still-running","elapsed %ds"]:
   self.assertIn(t,self.bat)
 def test_cmd_english_auto_close_no_rerun(self):
  self.assertTrue(all(ord(ch)<128 for ch in BUILD.INSTALLER))
  self.assertNotIn("input(",BUILD.INSTALLER)
  self.assertNotIn("pause\\r\\n",BUILD.INSTALLER)
  self.assertIn("This window will close automatically",BUILD.INSTALLER)
  self.assertIn("Next step:",BUILD.INSTALLER)
  first=self.bat.splitlines()[0]
  self.assertIn("if not errorlevel 1 (py -3 -x",first)
  self.assertIn("else (python -x",first)
  self.assertNotIn("|| python",first)
 def test_hard_deadline_parallel_and_matched_force_stop(self):
  for t in ["STOP_DEADLINE_SECONDS=12","ThreadPoolExecutor","force_stop_processes","Win32_Process","netpro_agent.py","netpro_launcher.py","Get-NetTCPConnection"]:
   self.assertIn(t,BUILD.INSTALLER)
  self.assertNotIn("taskkill /IM python",BUILD.INSTALLER)
 def test_stop_old_simulation_forces_after_grace(self):
  ns={"__name__":"installer_simulation"}
  exec(BUILD.INSTALLER,ns)
  clock=[100.0]; calls={"force":0}; live=[True]
  class FakeTime:
   @staticmethod
   def monotonic(): return clock[0]
   @staticmethod
   def sleep(seconds): clock[0]+=seconds
  ns["time"]=FakeTime; ns["START"]=100.0
  ns["BASE"]=tempfile.mkdtemp()
  ns["live_ports"]=lambda deadline: [8765] if live[0] else []
  ns["stop_port"]=lambda port,deadline: port
  def force(ports,deadline):
   calls["force"]+=1; live[0]=False; return ["1234"]
  ns["force_stop_processes"]=force
  self.assertTrue(ns["stop_old"]())
  self.assertEqual(calls["force"],1)
  self.assertLessEqual(clock[0]-100.0,ns["STOP_DEADLINE_SECONDS"])
 def test_crlf_ascii(self):
  self.assertTrue(all(b<128 for b in self.raw)); self.assertIn(b"\r\n",self.raw)
if __name__=="__main__": unittest.main()
