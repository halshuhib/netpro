import base64, io, os, unittest, zipfile
ROOT=os.path.join(os.path.dirname(__file__),"..")
BINARY_EXTS=(".png",".jpg",".jpeg",".webp",".gif",".ico",".woff",".woff2")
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
 def test_crlf_ascii(self):
  self.assertTrue(all(b<128 for b in self.raw)); self.assertIn(b"\r\n",self.raw)
if __name__=="__main__": unittest.main()
