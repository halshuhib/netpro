import os, sys, threading, unittest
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
        self.assertEqual(st["version"], "2.3.0")
        j = launcher._request(port, "/api/autopair", {"nonce": nonce},
                              headers={"Origin": "https://halshuhib.github.io"})
        self.assertTrue(j["ok"] and j["token"])
        launcher._request(port, "/api/stop", {}, headers={"X-NetPro-Launcher": "1"})

    def test_pick_free_port_and_selftest(self):
        self.assertIn(launcher.pick_free_port(), range(8765, 8785))
        self.assertEqual(launcher.selftest(), 0)

if __name__ == "__main__":
    unittest.main()
