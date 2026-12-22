import json, os, sys, tempfile, threading, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "agent"))
import netpro_agent as agent
import netpro_launcher as launcher

class LauncherTest(unittest.TestCase):
    def test_parse_valid_url(self):
        n = "a" * 32
        self.assertEqual(launcher.parse_protocol_url("netpro://start?nonce=" + n), n)
    def test_parse_rejects_other_actions_and_bad_nonce(self):
        self.assertIsNone(launcher.parse_protocol_url("netpro://stop?nonce=" + "a" * 32))
        self.assertIsNone(launcher.parse_protocol_url("netpro://start?nonce=short"))
        self.assertIsNone(launcher.parse_protocol_url("https://example.com/?nonce=" + "a" * 32))
        self.assertIsNone(launcher.parse_protocol_url("netpro://start?nonce=" + "a" * 31 + "!"))
        self.assertIsNone(launcher.parse_protocol_url(""))
    def test_arm_running_agent_simulation(self):
        srv, port = agent.pick_port(18790)
        agent.STATE.port = port
        t = threading.Thread(target=srv.serve_forever, daemon=True); t.start()
        try:
            nonce = "e" * 32
            self.assertTrue(launcher.arm_running_agent(port, nonce))
            token, err = agent.STATE.autopair(nonce)
            self.assertIsNone(err); self.assertTrue(token)
            # Replay fails: nonce is one-time.
            token2, err2 = agent.STATE.autopair(nonce)
            self.assertIsNone(token2); self.assertTrue(err2)
        finally:
            srv.shutdown()

    def test_ensure_agent_spawns_and_answers(self):
        # Real spawn path: launcher picks a free port, starts the agent
        # detached, waits for /api/status, arms autopair exactly once.
        nonce = "f" * 32
        port, st = launcher.ensure_agent(nonce)
        self.assertIsNotNone(port, st)
        self.assertEqual(st["service"], "netpro-agent")
        self.assertEqual(st["version"], launcher.expected_version())
        j = launcher._request(port, "/api/autopair", {"nonce": nonce},
                              headers={"Origin": "https://halshuhib.github.io"})
        self.assertTrue(j["ok"] and j["token"])
        launcher._request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})

    def test_pick_free_port_and_selftest(self):
        self.assertIn(launcher.pick_free_port(), range(8765, 8785))
        self.assertEqual(launcher.selftest(), 0)

if __name__ == "__main__":
    unittest.main()


class AutostartTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.old_env = os.environ.get("NETPRO_REGISTRY_FILE")
        os.environ["NETPRO_REGISTRY_FILE"] = os.path.join(self.tmp, "reg.json")
        self.old = (launcher.PAUSE_FLAG, launcher.DISABLED_FLAG, launcher.LOCK_PATH)
        launcher.PAUSE_FLAG = os.path.join(self.tmp, "paused.flag")
        launcher.DISABLED_FLAG = os.path.join(self.tmp, "disabled.flag")
        launcher.LOCK_PATH = os.path.join(self.tmp, "supervisor.lock")
    def tearDown(self):
        launcher.PAUSE_FLAG, launcher.DISABLED_FLAG, launcher.LOCK_PATH = self.old
        if self.old_env is None:
            os.environ.pop("NETPRO_REGISTRY_FILE", None)
        else:
            os.environ["NETPRO_REGISTRY_FILE"] = self.old_env
    def test_enable_registers_logon_autostart_and_disable_removes_it(self):
        self.assertFalse(launcher.autostart_enabled())
        self.assertTrue(launcher.enable_autostart(spawn_supervisor=False))
        self.assertTrue(launcher.autostart_enabled())
        cmd = launcher.reg_get(launcher.RUN_KEY, launcher.RUN_NAME)
        self.assertIn("--background", cmd)
        self.assertIn("netpro_launcher.py", cmd)
        self.assertTrue(launcher.disable_autostart(stop_agent=False))
        self.assertFalse(launcher.autostart_enabled())
        self.assertTrue(os.path.exists(launcher.DISABLED_FLAG))
    def test_supervisor_decisions(self):
        self.assertEqual(launcher.supervisor_decision(True, False, False), "monitor")
        self.assertEqual(launcher.supervisor_decision(False, False, False), "start")
        self.assertEqual(launcher.supervisor_decision(False, True, False), "wait")
        self.assertEqual(launcher.supervisor_decision(True, False, True), "exit")
    def test_background_supervisor_starts_agent_and_it_answers(self):
        launcher.enable_autostart(spawn_supervisor=False)
        self.assertEqual(launcher.background_supervisor(max_rounds=1), 0)
        port = launcher.find_running_agent()
        self.assertIsNotNone(port)
        st = launcher.agent_status(port)
        self.assertEqual(st["version"], launcher.expected_version())
        self.assertIn("startedAtEpoch", st)
        # Stop now: pause flag prevents supervisor restart.
        self.assertTrue(launcher.pause_agent())
        self.assertTrue(os.path.exists(launcher.PAUSE_FLAG))
    def test_install_registers_protocol_and_autostart_simulated(self):
        self.assertEqual(launcher.install(), 0)
        self.assertEqual(launcher.read_registered_command(), launcher.protocol_command())
        self.assertTrue(launcher.autostart_enabled())
        self.assertEqual(launcher.uninstall(), 0)
        self.assertFalse(launcher.autostart_enabled())
        self.assertIsNone(launcher.read_registered_command())

class SamePageTest(unittest.TestCase):
    def test_install_verify_opens_no_page_by_default(self):
        opened = []
        old_open, old_install, old_ensure = launcher.webbrowser.open, launcher.install, launcher.ensure_agent
        launcher.webbrowser.open = lambda url: opened.append(url)
        launcher.install = lambda **kw: 0
        launcher.ensure_agent = lambda nonce, **kw: (8765, {"version": "3.25.0"})
        try:
            self.assertEqual(launcher.install_and_open(), 0)
            self.assertEqual(opened, [], "installer must not open a new page by default")
            self.assertEqual(launcher.install_and_open(open_page=True), 0)
            self.assertEqual(len(opened), 1, "explicit opt-in opens local page once")
        finally:
            launcher.webbrowser.open, launcher.install, launcher.ensure_agent = old_open, old_install, old_ensure

class NoConsoleFlashTest(unittest.TestCase):
    def test_supervisor_and_agent_spawn_hidden_simulation(self):
        # Simulate Windows spawn for start + restart: pythonw, CREATE_NO_WINDOW,
        # SW_HIDE startupinfo, DEVNULL/log stdin — never a CMD flash.
        src = open(os.path.join(launcher.ROOT, "agent", "netpro_launcher.py"), encoding="utf-8").read()
        agent_src = open(os.path.join(launcher.ROOT, "agent", "netpro_agent.py"), encoding="utf-8").read()
        for token in ["pythonw_executable()", "hidden_startupinfo", "SW_HIDE",
                      "0x08000000", "STARTF_USESHOWWINDOW"]:
            self.assertIn(token, src)
        for token in ["hidden_subprocess_kwargs", "CREATE_NO_WINDOW", "SW_HIDE"]:
            self.assertIn(token, agent_src)
        # Every child process in agent (ping/arp/launcher) is hidden.
        self.assertEqual(agent_src.count("hidden_subprocess_kwargs()"), 6)
        calls = []
        class FakeSI:
            dwFlags = 0
            wShowWindow = 1
        old_name = launcher.os.name
        old_popen = launcher.subprocess.Popen
        old_si = getattr(launcher.subprocess, "STARTUPINFO", None)
        old_flag = getattr(launcher.subprocess, "STARTF_USESHOWWINDOW", None)
        try:
            launcher.os.name = "nt"
            launcher.subprocess.STARTUPINFO = FakeSI
            launcher.subprocess.STARTF_USESHOWWINDOW = 1
            launcher.subprocess.Popen = lambda cmd, **kw: calls.append((cmd, kw)) or object()
            launcher.spawn_supervisor_process()   # start
            launcher.spawn_agent("", 8765)        # restart path
        finally:
            launcher.os.name = old_name
            launcher.subprocess.Popen = old_popen
            if old_si is None:
                del launcher.subprocess.STARTUPINFO
            else:
                launcher.subprocess.STARTUPINFO = old_si
            if old_flag is None:
                del launcher.subprocess.STARTF_USESHOWWINDOW
            else:
                launcher.subprocess.STARTF_USESHOWWINDOW = old_flag
        self.assertEqual(len(calls), 2)
        for cmd, kw in calls:
            self.assertTrue(kw["creationflags"] & 0x08000000)
            self.assertEqual(kw["startupinfo"].wShowWindow, 0)
            self.assertEqual(kw["stdin"], launcher.subprocess.DEVNULL)
