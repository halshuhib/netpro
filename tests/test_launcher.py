"""اختبارات ثابتة لملف تشغيل ويندوز: النافذة لا تختفي عند أي خطأ."""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BAT_BYTES = (ROOT / "start_netpro.bat").read_bytes()
BAT = BAT_BYTES.decode("utf-8")
AGENT = (ROOT / "netpro_agent.py").read_text(encoding="utf-8")


class LauncherTests(unittest.TestCase):
    def test_crlf_line_endings(self):
        # ملفات bat بأسطر LF قد تنكسر عند goto والتسميات على ويندوز.
        self.assertIn(b"\r\n", BAT_BYTES)
        self.assertNotIn(b"\n", BAT_BYTES.replace(b"\r\n", b""))

    def test_window_waits_on_failure(self):
        self.assertIn(":fail", BAT)
        fail_block = BAT.split(":fail", 1)[1]
        self.assertIn("pause", fail_block)
        self.assertIn("FAIL_MSG", fail_block)

    def test_agent_runs_in_same_window(self):
        # لا نافذة منفصلة للوسيط تختفي عند فشله.
        self.assertNotIn('start "NetPro', BAT)
        self.assertIn('%PY_CMD% -u "%~dp0netpro_agent.py" --port %PORT% --open-ui', BAT)
        # بعد توقف الوسيط تنتظر النافذة ضغطة أيضا.
        after_agent = BAT.split("--open-ui", 1)[1]
        self.assertIn("pause", after_agent)

    def test_checks_files_python_port(self):
        self.assertIn("call :check_file netpro_agent.py", BAT)
        self.assertIn("call :check_file home_network_system.html", BAT)
        self.assertIn("py -3 --version", BAT)
        self.assertIn("python --version", BAT)
        self.assertIn('findstr /B /C:"Python 3."', BAT)
        self.assertIn("--check-port 8765", BAT)
        self.assertIn("--find-free-port 8766", BAT)
        self.assertIn("--stop-port 8765", BAT)

    def test_no_process_killing(self):
        lowered = BAT.lower()
        self.assertNotIn("taskkill", lowered)
        self.assertNotIn("stop-process", lowered)

    def test_diagnostic_log_without_secrets(self):
        self.assertIn("netpro-diagnostic.log", BAT)
        self.assertIn("python_version=", BAT)
        self.assertIn("port_8765_check=", BAT)
        # مخرجات الوسيط (وفيها رمز الاقتران) لا تُوجه إلى التقرير.
        self.assertNotIn("--open-ui >>", BAT)
        self.assertNotIn("--open-ui >", BAT)

    def test_agent_startup_console_safe(self):
        self.assertIn('reconfigure(encoding="utf-8", errors="replace")', AGENT)
        main_block = AGENT.split("def main(argv=None):", 1)[1]
        for emoji in ("🚀", "🌐", "💻", "🔐", "📡"):
            self.assertNotIn(emoji, main_block)
        self.assertIn("sys.exit(main())", AGENT)



class ConsoleEncodingTests(unittest.TestCase):
    def test_bat_console_echo_is_ascii_arabic_only_in_log(self):
        for line in BAT.splitlines():
            stripped = line.strip()
            if stripped.lower().startswith("echo") and ">>" not in stripped:
                stripped.encode("ascii")  # يرفع استثناء إن ظهرت عربية في وحدة التحكم
        # العربية موجودة في تقرير التشخيص UTF-8.
        self.assertIn("تقرير تشخيص نت برو", BAT)

    def test_bat_offers_stop_reuse_alternate(self):
        self.assertIn("Stop it safely", BAT)
        self.assertIn("Reuse it", BAT)
        self.assertIn("alternate port", BAT)
        self.assertIn("another program (not NetPro)", BAT)

    def test_agent_console_prints_are_ascii(self):
        for line in AGENT.splitlines():
            if "print(" in line:
                line.encode("ascii")


if __name__ == "__main__":
    unittest.main()
