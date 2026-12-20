import base64, io, os, unittest, zipfile
ROOT=os.path.join(os.path.dirname(__file__),"..")
class InstallerTest(unittest.TestCase):
 def setUp(self): self.raw=open(os.path.join(ROOT,"NetPro-Setup.bat"),"rb").read(); self.bat=self.raw.decode("ascii")
 def test_fast_single_payload(self):
  payload=self.raw.rsplit(b"__NETPRO_PAYLOAD__",1)[1]
  data=base64.b64decode(b"".join(payload.split()))
  with zipfile.ZipFile(io.BytesIO(data)) as z:
   for name in z.namelist():
    with open(os.path.join(ROOT,name),"rb") as f: expected=f.read().replace(b"\r\n",b"\n")
    self.assertEqual(z.read(name).replace(b"\r\n",b"\n"),expected,name)
  self.assertLess(len(self.raw),250000)  # Includes the new console assets.
 def test_stages_timeouts_stop_old(self):
  for t in ["[%d/5]","max 6 seconds","max 20 seconds","Stopping old","verifying...","timed out","Fix:","netpro-diagnostic.log","--install-verify"]:
   self.assertIn(t,self.bat)
 def test_crlf_ascii(self):
  self.assertTrue(all(b<128 for b in self.raw)); self.assertIn(b"\r\n",self.raw)
if __name__=="__main__": unittest.main()
