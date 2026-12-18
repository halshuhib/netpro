"""اختبارات حية لمعالجة انشغال المنفذ 8765 دون قتل أي عملية."""
import importlib.util
import io
import json
import socket
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("netpro_agent", ROOT / "netpro_agent.py")
agent = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(agent)


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


class PortHandlingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        agent.LOG_PATH = Path(self.tmp.name) / "agent.log"
        self.servers = []

    def tearDown(self):
        for server in self.servers:
            try:
                server.shutdown()
                server.server_close()
            except Exception:
                pass
        self.tmp.cleanup()

    def start_agent(self, port):
        agent.AGENT_PORT = port
        server = ThreadingHTTPServer(("127.0.0.1", port), agent.NetProAgentHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.servers.append(server)
        return server

    def test_free_port_classified_free(self):
        kind, info = agent.classify_port(free_port())
        self.assertEqual(kind, "free")
        self.assertIsNone(info)

    def test_previous_netpro_detected_and_stopped_safely(self):
        port = free_port()
        self.start_agent(port)
        kind, info = agent.classify_port(port)
        self.assertEqual(kind, "netpro")
        self.assertEqual(info["service"], "netpro-agent")
        self.assertEqual(info["version"], "1.4.4")
        self.assertNotIn("modem_ip", info)
        self.assertTrue(agent.stop_previous_agent(port))
        self.assertFalse(agent.port_listening(port))  # تحرر المنفذ فعليًا (قد تبقى TIME_WAIT لحظات)
        self.servers.clear()

    def test_other_program_detected_and_alternate_chosen(self):
        class Other(BaseHTTPRequestHandler):
            def do_GET(self):
                body = b'{"ok": true, "service": "something-else"}'
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        port = free_port()
        server = ThreadingHTTPServer(("127.0.0.1", port), Other)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.servers.append(server)
        kind, _ = agent.classify_port(port)
        self.assertEqual(kind, "other")
        self.assertFalse(agent.stop_previous_agent(port))  # لا يوقف برنامجًا غريبًا
        alternate = agent.find_free_port(port + 1, port + 20)
        self.assertIsNotNone(alternate)
        self.assertNotEqual(alternate, port)
        # البرنامج الآخر ما زال يعمل.
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3) as resp:
            self.assertEqual(resp.status, 200)

    def test_stop_local_requires_launcher_header_and_safe_origin(self):
        port = free_port()
        self.start_agent(port)
        for headers in ({}, {"X-NetPro-Launcher": "1", "Origin": "https://evil.example"}):
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/agent/stop-local",
                data=json.dumps({"confirm": True}).encode(),
                headers={"Content-Type": "application/json", **headers},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=3)
            self.assertEqual(ctx.exception.code, 403)
        self.assertEqual(agent.classify_port(port)[0], "netpro")  # ما زال يعمل

    def test_ui_served_and_status_minimal(self):
        port = free_port()
        self.start_agent(port)
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3) as resp:
            html = resp.read().decode("utf-8")
        self.assertIn("رمز الاقتران لمرة واحدة", html)
        self.assertIn("agentPort", html)

    def test_ui_takes_agent_port_from_page_and_pairs_on_alternate_8766(self):
        html = (ROOT / "home_network_system.html").read_text(encoding="utf-8")
        self.assertIn("location.port", html)
        self.assertIn("pageAgentPort || agentPortParam || 8765", html)
        self.assertIn("input.readOnly = agentUrlLocked", html)
        self.assertIn("المنفذ الصحيح", html)
        self.assertIn("الخطوة التالية", html)
        try:
            self.start_agent(8766)
        except OSError:
            self.skipTest("port 8766 is busy in this test environment")
        with urllib.request.urlopen("http://127.0.0.1:8766/?agentPort=8766", timeout=3) as resp:
            served = resp.read().decode("utf-8")
        self.assertIn("detectedAgentPort", served)
        code = agent.new_pairing_code()
        req = urllib.request.Request(
            "http://127.0.0.1:8766/api/pair",
            data=json.dumps({"code": code}).encode(),
            headers={"Content-Type": "application/json", "Origin": "http://127.0.0.1:8766"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        self.assertTrue(payload["ok"])
        self.assertTrue(payload["token"])

    def test_console_log_ascii_file_arabic(self):
        out = io.StringIO()
        with redirect_stdout(out):
            agent.log_event("نجح اقتران واجهة بالوسيط المحلي.")
        out.getvalue().encode("ascii")
        self.assertIn("UI paired", out.getvalue())
        self.assertIn("نجح اقتران", agent.LOG_PATH.read_text(encoding="utf-8"))

    def test_check_port_cli_tokens(self):
        out = io.StringIO()
        with redirect_stdout(out):
            code = agent.main(["--check-port", str(free_port())])
        self.assertEqual(code, 0)
        self.assertTrue(out.getvalue().startswith("FREE "))
        out.getvalue().encode("ascii")


if __name__ == "__main__":
    unittest.main()
