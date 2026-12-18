import base64, os, re, unittest
ROOT = os.path.join(os.path.dirname(__file__), "..")
class InstallerTest(unittest.TestCase):
    def setUp(self):
        self.bat = open(os.path.join(ROOT, "NetPro-Setup.bat"), "rb").read().decode("ascii")
    def embedded(self, dest_suffix):
        chunks = []
        for line in self.bat.splitlines():
            m = re.match(r'>>? ".*' + re.escape(dest_suffix) + r'\.b64" echo (\S+)$', line)
            if m: chunks.append(m.group(1))
        return base64.b64decode("".join(chunks))
    def test_embeds_agent_launcher_and_local_ui(self):
        for dest, src in [("netpro_agent.py","agent/netpro_agent.py"),
                          ("netpro_launcher.py","agent/netpro_launcher.py"),
                          ("index.html","index.html"),
                          ("app.js","assets/app.js"),
                          ("app.css","assets/app.css"),
                          ("core.js","assets/core.js")]:
            self.assertEqual(self.embedded(dest),
                             open(os.path.join(ROOT, src), "rb").read(), dest)
    def test_installer_verifies_starts_and_opens(self):
        for t in ["certutil -f -decode", "--install-verify", "NetPro-SelfTest.bat",
                  "netpro-diagnostic.log", "pause >nul", "Python 3.",
                  "NetPro-Disable-Autostart.bat", "NetPro-Enable-Autostart.bat",
                  "logon autostart", "restart the PC or sign in"]:
            self.assertIn(t, self.bat)
    def test_crlf_ascii(self):
        raw = open(os.path.join(ROOT, "NetPro-Setup.bat"), "rb").read()
        self.assertTrue(all(b < 128 for b in raw))
        self.assertIn(b"\r\n", raw)
if __name__ == "__main__":
    unittest.main()
