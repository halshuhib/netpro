#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
===========================================================================
نت برو (NetPro) — الوسيط المحلي للتحكم الفعلي بالمودم (Local Agent v1.4.4)
===========================================================================
الهدف: مودمات Huawei المتوافقة بعد اختبار كل طراز على حدة؛ لا وعد بتحكم أو حظر شامل قبل الإثبات الحي.
المميزات:
  - المسح النشط للشبكة واكتشاف الأجهزة والجوالات الحقيقية.
  - قراءة صحة خط الألياف (Optical Power) وحالة المودم (CPU / RAM / Uptime).
  - فحص سرعة منافذ الكيبل (LAN1 - LAN4) للتنبيه من هبوط السرعة إلى 100Mbps.
  - فحص البنق الفعلي للسيرفرات (السعودية / البحرين / أوروبا / جوجل / كلاودفلير).
  - إعادة التشغيل وأوامر الحظر (حسب صلاحية حساب المودم).

طريقة التشغيل:
    python netpro_agent.py
    (أو عبر ملف start_netpro.bat بنقرة مزدوجة)
===========================================================================
"""

import base64
import concurrent.futures
import http.cookiejar
import json
import os
import platform
import secrets
import threading
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AGENT_HOST = "127.0.0.1"
DEFAULT_AGENT_PORT = 8765
try:
    AGENT_PORT = int(os.environ.get("NETPRO_AGENT_PORT", DEFAULT_AGENT_PORT))
except ValueError:
    AGENT_PORT = DEFAULT_AGENT_PORT
AGENT_VERSION = "1.4.4"
SERVICE_ID = "netpro-agent"
PAIRING_TTL_SECONDS = 300
# أصول الواجهة المسموحة فقط. "null" لفتح الملف محليًا، لكن رمز الاقتران يبقى إلزاميًا.
def allowed_origins():
    """أصول الواجهة المسموحة، وتشمل منفذ الوسيط الفعلي عند اختيار منفذ بديل."""
    origins = {
        item.strip()
        for item in os.environ.get(
            "NETPRO_ALLOWED_ORIGINS",
            "https://halshuhib.github.io,null",
        ).split(",")
        if item.strip()
    }
    origins.add(f"http://127.0.0.1:{AGENT_PORT}")
    origins.add(f"http://localhost:{AGENT_PORT}")
    return origins
PAIRING_STATE = {"code": "", "expires_at": 0.0, "attempts": 0}
PAIRED_TOKENS = set()
SECURITY_LOCK = threading.Lock()
LOG_PATH = Path(__file__).with_name("netpro-agent.log") if "__file__" in globals() else None

# وحدة تحكم ويندوز قد تكون بترميز عربي قديم؛ نفرض UTF-8 مع استبدال آمن
# حتى لا ينهار الوسيط وتختفي نافذته عند أول طباعة.
for _stream in (sys.stdout, sys.stderr):
    try:
        if _stream is not None:
            _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

MODEM_SESSION = {
    "connected": False,
    "ip": "192.168.1.1",
    "username": "user",
    "password": "",
    "model": "Huawei LG8245X6-10",
    "cookie_jar": http.cookiejar.CookieJar(),
    "hw_token": "",
    "auth_mode": "arp_only",  # 'huawei_api' أو 'arp_only'
}

OUI_VENDORS = {
    "3C:22:FB": ("Apple (iPhone/Mac)", "💻"),
    "A8:66:7F": ("Apple", "📱"),
    "F0:18:98": ("Apple", "📱"),
    "BC:D7:D4": ("Sony PlayStation", "🎮"),
    "70:9E:29": ("Sony PlayStation", "🎮"),
    "F4:7B:5E": ("Samsung", "📺"),
    "D0:22:BE": ("Samsung", "📱"),
    "00:E0:FC": ("Huawei", "📡"),
    "48:46:FB": ("Huawei", "📡"),
    "E8:48:B8": ("TP-Link", "📡"),
    "50:C7:BF": ("TP-Link", "📡"),
    "DC:A6:32": ("Raspberry Pi", "🖥️"),
    "B8:27:EB": ("Raspberry Pi", "🖥️"),
    "28:C6:3F": ("Intel PC", "💻"),
    "00:1A:11": ("Google / Android", "📱"),
    "70:3E:AC": ("Apple iPad", "📱"),
}



_CONSOLE_EVENTS = (
    ("رُفض طلب من أصل", "Rejected a request from a disallowed origin."),
    ("رُفض طلب حساس", "Rejected a sensitive request without pairing."),
    ("فشلت محاولة اقتران", "A pairing attempt failed."),
    ("نجح اقتران", "UI paired with the local agent."),
    ("اكتملت محاولة اتصال بالمودم", "Modem connection attempt completed."),
    ("فشلت محاولة اتصال بالمودم", "Modem connection attempt failed."),
    ("فُصلت جلسة المودم", "Modem session cleared from agent memory."),
    ("أُرسل أمر إعادة تشغيل", "Modem reboot command sent after confirmation."),
    ("تعذر تنفيذ إعادة تشغيل", "Modem reboot could not be completed."),
    ("أُوقف الوسيط", "Local agent stopped."),
    ("تعذر قراءة جدول ARP", "Could not read the ARP table."),
)


def log_event(message):
    """سجل عربي آمن في الملف، ورسالة ASCII قصيرة في وحدة التحكم حتى لا تنعكس العربية على ويندوز.
    لا يكتب كلمات مرور أو رموز اقتران أو أجسام طلبات."""
    safe = re.sub(r"(?i)(password|pass|token|authorization|code)\s*[:=]\s*\S+", r"\1=[محذوف]", str(message))
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {safe}"
    if sys.stdout:
        console = "Event recorded in netpro-agent.log."
        for needle, english in _CONSOLE_EVENTS:
            if needle in safe:
                console = english
                break
        print(f"[NetPro] {console}", flush=True)
    try:
        if LOG_PATH:
            with LOG_PATH.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
    except OSError:
        pass


def new_pairing_code():
    code = f"{secrets.randbelow(900000) + 100000:06d}"
    with SECURITY_LOCK:
        PAIRING_STATE.update({"code": code, "expires_at": time.time() + PAIRING_TTL_SECONDS, "attempts": 0})
    return code


def pair_with_code(code):
    """رمز لمرة واحدة؛ يستهلك عند النجاح أو بعد 5 محاولات خاطئة."""
    with SECURITY_LOCK:
        if not PAIRING_STATE["code"] or time.time() > PAIRING_STATE["expires_at"]:
            PAIRING_STATE.update({"code": "", "expires_at": 0.0, "attempts": 0})
            return None, "انتهت صلاحية رمز الاقتران. أعد تشغيل الوسيط للحصول على رمز جديد."
        if not secrets.compare_digest(str(code or ""), PAIRING_STATE["code"]):
            PAIRING_STATE["attempts"] += 1
            if PAIRING_STATE["attempts"] >= 5:
                PAIRING_STATE.update({"code": "", "expires_at": 0.0, "attempts": 0})
                return None, "أُلغي رمز الاقتران بعد محاولات خاطئة. أعد تشغيل الوسيط للحصول على رمز جديد."
            return None, "رمز الاقتران غير صحيح."
        PAIRING_STATE.update({"code": "", "expires_at": 0.0, "attempts": 0})
        token = secrets.token_urlsafe(32)
        PAIRED_TOKENS.add(token)
        return token, "تم الاقتران بالوسيط المحلي بنجاح."


def is_authorized(headers):
    auth = headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return False
    token = auth[7:].strip()
    with SECURITY_LOCK:
        return any(secrets.compare_digest(token, known) for known in PAIRED_TOKENS)


def clear_modem_session():
    MODEM_SESSION.update({
        "connected": False,
        "username": "",
        "password": "",
        "cookie_jar": http.cookiejar.CookieJar(),
        "hw_token": "",
        "auth_mode": "none",
    })


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def guess_vendor(mac):
    mac_up = mac.upper()
    prefix = mac_up[:8]
    if prefix in OUI_VENDORS:
        return OUI_VENDORS[prefix]
    if len(mac_up) >= 2 and mac_up[1] in ("2", "6", "A", "E"):
        return ("جوال ذكي (iPhone / Android)", "📱")
    return ("جهاز متصل بالشبكة", "🖥️")


def _probe_single_ip(ip, is_windows):
    for port in (62078, 80):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(0.12)
            sock.connect_ex((ip, port))
            sock.close()
        except Exception:
            pass

    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.08)
        sock.sendto(b"\x00", (ip, 5353))
        sock.close()
    except Exception:
        pass

    try:
        if is_windows:
            cmd = ["ping", "-n", "1", "-w", "200", ip]
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            subprocess.run(
                cmd,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=1.0,
                creationflags=creationflags,
            )
        else:
            cmd = ["ping", "-c", "1", "-W", "1", ip]
            subprocess.run(
                cmd,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=1.0,
            )
    except Exception:
        pass


def active_subnet_sweep(subnet_prefix):
    is_windows = platform.system().lower().startswith("win")
    ips = [f"{subnet_prefix}{i}" for i in range(1, 255)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=80) as executor:
        executor.map(lambda target_ip: _probe_single_ip(target_ip, is_windows), ips)


def build_opener():
    MODEM_SESSION["cookie_jar"] = http.cookiejar.CookieJar()
    return urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(MODEM_SESSION["cookie_jar"])
    )


def _has_valid_huawei_cookie():
    for c in MODEM_SESSION["cookie_jar"]:
        val = (c.value or "").lower()
        if "id=" in val and "id=-1" not in val:
            return True
        if c.name.lower() in ("cookie", "sid", "sessionid") and val and "-1" not in val:
            return True
    return False


def huawei_login(ip, username, password):
    base_url = f"http://{ip}"
    opener = build_opener()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        "Referer": f"{base_url}/",
        "Cookie": "Cookie=body:Language:english:id=-1",
    }

    if not password:
        MODEM_SESSION["connected"] = True
        MODEM_SESSION["ip"] = ip
        MODEM_SESSION["username"] = username
        MODEM_SESSION["password"] = ""
        MODEM_SESSION["auth_mode"] = "arp_only"
        return True, f"تم الاتصال بوضع الفحص المحلي (ARP) على الشبكة ({ip})."

    try:
        try:
            req_home = urllib.request.Request(f"{base_url}/", headers=headers, method="GET")
            with opener.open(req_home, timeout=4) as r_home:
                r_home.read()
        except Exception:
            pass

        token = ""
        for method in ("POST", "GET"):
            try:
                req_token = urllib.request.Request(
                    f"{base_url}/asp/GetRandCount.asp",
                    headers=headers,
                    method=method,
                    data=b"" if method == "POST" else None,
                )
                with opener.open(req_token, timeout=4) as resp:
                    token = resp.read().decode("utf-8", errors="ignore").replace("\ufeff", "").strip()
                if token:
                    break
            except Exception:
                continue

        b64_pass = base64.b64encode(password.encode("utf-8")).decode("utf-8")
        form_data = urllib.parse.urlencode(
            {
                "UserName": username,
                "PassWord": b64_pass,
                "Language": "english",
                "x.X_HW_Token": token,
            }
        ).encode("utf-8")

        req_login = urllib.request.Request(
            f"{base_url}/login.cgi", data=form_data, headers=headers, method="POST"
        )
        with opener.open(req_login, timeout=5) as login_resp:
            body = login_resp.read().decode("utf-8", errors="ignore")

        has_cookie = _has_valid_huawei_cookie()
        if not has_cookie or ("ErrCode" in body and "ErrCode=0" not in body and "errcode=0" not in body.lower()):
            MODEM_SESSION["connected"] = True
            MODEM_SESSION["ip"] = ip
            MODEM_SESSION["auth_mode"] = "arp_only"
            return False, "فشل تسجيل الدخول في مودم Huawei — تأكد من صحة اسم المستخدم وكلمة المرور، وأغلق أي تبويب آخر مفتوح لصفحة المودم."

        MODEM_SESSION["connected"] = True
        MODEM_SESSION["ip"] = ip
        MODEM_SESSION["username"] = username
        MODEM_SESSION["password"] = password
        MODEM_SESSION["hw_token"] = token
        MODEM_SESSION["auth_mode"] = "huawei_api"
        return True, f"تم الاتصال وتسجيل الدخول بنجاح في مودم Huawei ({ip}) ✅"

    except urllib.error.URLError:
        MODEM_SESSION["connected"] = True
        MODEM_SESSION["ip"] = ip
        MODEM_SESSION["username"] = username
        MODEM_SESSION["auth_mode"] = "arp_only"
        return True, f"الوسيط نشط بوضع الفحص المحلي (ARP) على ({ip}). تعذر الوصول لواجهة API المودم."
    except Exception as e:
        MODEM_SESSION["connected"] = True
        MODEM_SESSION["ip"] = ip
        MODEM_SESSION["auth_mode"] = "arp_only"
        return True, "تم تفعيل وضع الفحص المحلي (ARP)؛ تعذر الوصول لواجهة المودم."


def fetch_devices_from_arp(gateway_ip):
    devices = []
    seen_ips = set()
    local_ip = get_local_ip()

    if local_ip and local_ip != "127.0.0.1" and "." in local_ip:
        subnet_prefix = ".".join(local_ip.split(".")[:3]) + "."
    else:
        subnet_prefix = ".".join(gateway_ip.split(".")[:3]) + "."

    active_subnet_sweep(subnet_prefix)

    devices.append(
        {
            "id": "real-local-pc",
            "icon": "💻",
            "name": f"{socket.gethostname()} (جهاز الوسيط الحالي)",
            "room": "متصل الآن (حقيقي)",
            "modemId": "m-main",
            "network": "الشبكة المحلية",
            "band": "LAN",
            "ip": local_ip,
            "mac": "LOCAL-HOST",
            "speedLimit": None,
            "actualSpeed": None,
        }
    )
    seen_ips.add(local_ip)

    try:
        cmd = ["arp", "-a"]
        creationflags = (
            getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            if platform.system().lower().startswith("win")
            else 0
        )
        output = subprocess.check_output(
            cmd,
            text=True,
            errors="ignore",
            timeout=5,
            creationflags=creationflags,
        )

        pattern = re.compile(
            r"(\d{1,3}(?:\.\d{1,3}){3})\s+\)?\s*(?:at\s+)?([0-9a-fA-F]{2}[:-](?:[0-9a-fA-F]{2}[:-]){4}[0-9a-fA-F]{2})"
        )

        for idx, match in enumerate(pattern.finditer(output), start=1):
            ip = match.group(1)
            mac = match.group(2).replace("-", ":").upper()

            if (
                ip in seen_ips
                or ip == gateway_ip
                or ip.endswith(".255")
                or mac == "FF:FF:FF:FF:FF:FF"
                or not ip.startswith(subnet_prefix)
            ):
                continue

            seen_ips.add(ip)
            vendor_name, icon = guess_vendor(mac)

            hostname = vendor_name
            try:
                resolved = socket.getfqdn(ip)
                if resolved and resolved != ip:
                    hostname = f"{resolved.split('.')[0]} ({vendor_name})"
            except Exception:
                pass

            devices.append(
                {
                    "id": f"real-dev-{idx}",
                    "icon": icon,
                    "name": hostname,
                    "room": "مكتشف فعلياً بالمسح النشط",
                    "modemId": "m-main",
                    "network": f"شبكة المودم ({gateway_ip})",
                    "band": "--",
                    "ip": ip,
                    "mac": mac,
                    "speedLimit": None,
                    "actualSpeed": None,
                }
            )
    except Exception as e:
        if sys.stdout:
            log_event("تعذر قراءة جدول ARP.")

    return devices


def _huawei_get_page_and_token(opener, base_url, page_path):
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        "Referer": f"{base_url}/index.asp",
    }
    req = urllib.request.Request(f"{base_url}/{page_path}", headers=headers, method="GET")
    with opener.open(req, timeout=5) as resp:
        html = resp.read().decode("utf-8", errors="ignore")

    m = re.search(r'id=["\']hwonttoken["\'][^>]*value=["\']([^"\']+)["\']', html, re.IGNORECASE)
    if not m:
        m = re.search(r'name=["\']onttoken["\'][^>]*value=["\']([^"\']+)["\']', html, re.IGNORECASE)
    token = m.group(1).strip() if m else MODEM_SESSION.get("hw_token", "")
    return html, token


def fetch_huawei_diagnostics():
    """
    قراءة صحة خط الألياف (Optical Power) وحالة المودم (CPU / RAM / Uptime)
    وسرعة منافذ الكيبل (LAN1 - LAN4) مباشرة من مودم Huawei LG8245X6-10.
    """
    result = {
        "ok": True,
        "live": False,
        "source_note": "لا توجد قراءات حية بعد — اقترن بالوسيط وسجّل الدخول للمودم لقراءة البيانات الفعلية. لا تُعرض قيم افتراضية.",
        "optical": {"rx_power": None, "tx_power": None, "temperature": None, "voltage": None},
        "system": {"model": None, "uptime": None, "cpu_usage": None, "ram_usage": None},
        "lan_ports": [],
    }

    if MODEM_SESSION["auth_mode"] != "huawei_api":
        return result

    base_url = f"http://{MODEM_SESSION['ip']}"
    huawei_login(MODEM_SESSION["ip"], MODEM_SESSION["username"], MODEM_SESSION["password"])
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(MODEM_SESSION["cookie_jar"])
    )

    got_any_live = False

    # 1) قراءة إشارة الألياف الضوئية (Optical Info)
    for opt_path in ("html/amp/opticinfo/opticinfo.asp", "html/amp/opticinfo/opticinfo_simple.asp"):
        try:
            html_opt, _ = _huawei_get_page_and_token(opener, base_url, opt_path)
            # صيغة هواوي الشائعة: stOpticInfo("...","txPower","rxPower","voltage","current","temp",...)
            m_opt = re.search(r'stOpticInfo\s*\(([^)]+)\)', html_opt)
            if m_opt:
                parts = [p.strip().strip('"').strip("'") for p in m_opt.group(1).split(",")]
                nums = []
                for p in parts:
                    try:
                        nums.append(float(p))
                    except Exception:
                        pass
                # البحث عن قيم rx (-35..-5) و tx (-5..8)
                rx_vals = [n for n in nums if -40.0 <= n <= -3.0]
                tx_vals = [n for n in nums if -2.0 <= n <= 10.0]
                temp_vals = [n for n in nums if 20.0 <= n <= 95.0]
                if rx_vals:
                    result["optical"]["rx_power"] = round(rx_vals[0], 2)
                    got_any_live = True
                if tx_vals:
                    result["optical"]["tx_power"] = round(tx_vals[0], 2)
                if temp_vals:
                    result["optical"]["temperature"] = round(temp_vals[0], 1)
                break
        except Exception:
            continue

    # 2) قراءة حالة النظام (CPU / RAM / Uptime)
    try:
        html_dev, _ = _huawei_get_page_and_token(opener, base_url, "html/ssmp/deviceinfo/deviceinfo.asp")
        m_cpu = re.search(r"cpuUsed\s*=\s*['\"]?(\d+)", html_dev, re.IGNORECASE)
        m_mem = re.search(r"memUsed\s*=\s*['\"]?(\d+)", html_dev, re.IGNORECASE)
        m_up = re.search(r"SystemTime\s*=\s*['\"]([^'\"]+)['\"]", html_dev, re.IGNORECASE)
        if m_cpu:
            result["system"]["cpu_usage"] = int(m_cpu.group(1))
            got_any_live = True
        if m_mem:
            result["system"]["ram_usage"] = int(m_mem.group(1))
            got_any_live = True
        if m_up:
            result["system"]["uptime"] = m_up.group(1)
            got_any_live = True
    except Exception:
        pass

    # 3) قراءة سرعة منافذ الكيبل (LAN1 - LAN4)
    try:
        html_eth, _ = _huawei_get_page_and_token(opener, base_url, "html/amp/ethinfo/ethinfo.asp")
        eth_matches = re.findall(
            r'new\s+stUserEthInfo\s*\(([^)]+)\)', html_eth, re.IGNORECASE
        )
        if eth_matches:
            parsed_ports = []
            for idx, raw_args in enumerate(eth_matches[:4], start=1):
                args = [a.strip().strip('"').strip("'") for a in raw_args.split(",")]
                joined = " ".join(args).lower()
                is_up = ("up" in joined or "1" in args) and ("down" not in joined)
                speed = 0
                if "1000" in joined or "1g" in joined:
                    speed = 1000
                elif "100" in joined:
                    speed = 100
                elif "10" in joined and is_up:
                    speed = 10
                parsed_ports.append(
                    {
                        "port": f"LAN{idx}",
                        "status": "Up" if speed > 0 else "Down",
                        "speed": speed,
                        "duplex": "Full" if speed > 0 else "-",
                    }
                )
            if parsed_ports:
                result["lan_ports"] = parsed_ports
                got_any_live = True
    except Exception:
        pass

    if got_any_live:
        result["live"] = True
        result["source_note"] = f"تمت قراءة البيانات الحية مباشرة من مودم {MODEM_SESSION['ip']} ✅"
    else:
        result["source_note"] = "تم الاتصال بالمودم، لكن حساب 'user' قد يقيّد قراءة بعض المؤشرات — يمكنك إدخال القراءات يدوياً للتحليل."

    return result


def fetch_wifi_settings():
    """قراءة اكتشافية لإعدادات Wi-Fi دون إعادة كلمة المرور.

    الكتابة والجدولة غير مثبتتين لأي طراز بعد، فتبقيان False حتى اختبار حي
    على الطراز والبرنامج نفسيهما. لا تُعرض شبكات افتراضية.
    """
    result = {
        "ok": True,
        "live": False,
        "networks": [],
        "capabilities": {"read": False, "write": False, "schedule": False},
        "schedule": {"current": None, "next": None},
        "message": "لم تُقرأ إعدادات Wi-Fi بعد؛ اقترن بالوسيط وسجّل الدخول للمودم. تغيير Wi-Fi وجدولته غير مثبتين لهذا الطراز بعد.",
    }
    if MODEM_SESSION["auth_mode"] != "huawei_api":
        return result
    base_url = f"http://{MODEM_SESSION['ip']}"
    huawei_login(MODEM_SESSION["ip"], MODEM_SESSION["username"], MODEM_SESSION["password"])
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(MODEM_SESSION["cookie_jar"])
    )
    networks = []
    seen = set()
    for page in (
        "html/amp/wlanbasic/wlanbasic.asp",
        "html/amp/wlanadv/wlanadv.asp",
        "html/bbsp/wlan/wlan.asp",
    ):
        try:
            html, _ = _huawei_get_page_and_token(opener, base_url, page)
        except Exception:
            continue
        # صيغ Huawei الشائعة تحمل SSID داخل سجلات stWlanInfo أو حقول SSID.
        candidates = re.findall(r"(?:SSID|ssid)[\"'\s:=,]+[\"']([^\"']{1,32})[\"']", html)
        candidates += re.findall(r"stWlanInfo\s*\(([^)]+)\)", html)
        for raw in candidates:
            ssid = raw.strip().strip('"').strip("'")
            if "," in ssid:
                parts = [x.strip().strip('"').strip("'") for x in ssid.split(",")]
                ssid = next((x for x in parts if x and not x.isdigit() and len(x) <= 32), "")
            if not ssid or ssid in seen or ssid.lower() in {"ssid", "wlan"}:
                continue
            seen.add(ssid)
            band = "5GHz" if "5g" in ssid.lower() else "2.4GHz" if "2.4" in ssid else None
            channel_match = re.search(r"(?:Channel|channel)[\"'\s:=,]+[\"']?(\d{1,3})", html)
            networks.append({
                "ssid": ssid,
                "band": band,
                "channel": int(channel_match.group(1)) if channel_match else None,
                "security": None,
                "enabled": None,
                "password": None,
            })
        if networks:
            break
    if networks:
        result.update({
            "live": True,
            "networks": networks,
            "capabilities": {"read": True, "write": False, "schedule": False},
            "message": "قُرئت شبكات Wi-Fi من المودم دون كلمات مرور. تغيير الاسم أو كلمة المرور أو القناة والجدولة غير مثبتة لهذا الطراز بعد، فلن تُنفذ وهميًا.",
        })
    else:
        result["message"] = "تعذر قراءة شبكات Wi-Fi من هذا الطراز أو حساب المودم يقيّدها؛ لا شبكات افتراضية، وتغيير Wi-Fi وجدولته غير مثبتين بعد."
    return result


def unsupported_modem_action(action):
    return False, (
        f"لم يُنفذ {action}: دعم هذا الطراز وبرنامجه غير مثبت حيًا بعد. "
        "صرّح النظام بذلك بدل ادعاء تنفيذ وهمي؛ جرّب القراءة أولًا، "
        "والبدائل الصادقة هي ضبط المودم يدويًا أو أولوية الشبكة أو جدول Wi-Fi إن دعمه الطراز."
    )


def ping_host_real(host):
    """فحص بنق حقيقي (ICMP Ping) لسيرفر محدد من جهاز الكمبيوتر عبر الوسيط."""
    is_windows = platform.system().lower().startswith("win")
    try:
        if is_windows:
            cmd = ["ping", "-n", "1", "-w", "1500", host]
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            out = subprocess.check_output(
                cmd, text=True, errors="ignore", timeout=2.5, creationflags=creationflags
            )
            m = re.search(r"(?:time|الوقت)[=<]\s*(\d+)\s*ms", out, re.IGNORECASE)
            if m:
                return int(m.group(1))
        else:
            cmd = ["ping", "-c", "1", "-W", "2", host]
            out = subprocess.check_output(cmd, text=True, errors="ignore", timeout=2.5)
            m = re.search(r"time=([\d.]+)\s*ms", out, re.IGNORECASE)
            if m:
                return max(1, round(float(m.group(1))))
    except Exception:
        pass
    return -1


def send_huawei_reboot():
    if MODEM_SESSION["auth_mode"] != "huawei_api":
        return False, "أمر إعادة التشغيل المباشر يتطلب تسجيل الدخول في المودم بكلمة المرور أولاً."

    try:
        base_url = f"http://{MODEM_SESSION['ip']}"
        opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(MODEM_SESSION["cookie_jar"])
        )
        _, token = _huawei_get_page_and_token(opener, base_url, "html/ssmp/reset/reset.asp")
        data = urllib.parse.urlencode({"x.X_HW_Token": token}).encode("utf-8")
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
            "Referer": f"{base_url}/html/ssmp/reset/reset.asp",
        }
        req = urllib.request.Request(
            f"{base_url}/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset.asp",
            data=data,
            headers=headers,
            method="POST",
        )
        opener.open(req, timeout=5)
        return True, "تم إرسال أمر إعادة التشغيل الفعلي إلى مودم Huawei بنجاح!"
    except Exception as e:
        return False, "لم يستجب المودم لأمر إعادة التشغيل المباشر."


class NetProAgentHandler(BaseHTTPRequestHandler):
    server_version = "NetProAgent/1.4.4"

    def _origin_allowed(self):
        origin = self.headers.get("Origin")
        return origin is None or origin in allowed_origins()

    def _send_cors_headers(self):
        origin = self.headers.get("Origin")
        if origin and origin in allowed_origins():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        if origin and origin in allowed_origins():
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")

    def _send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return {}
        if length <= 0 or length > 65536:
            return {}
        raw = self.rfile.read(length).decode("utf-8", errors="ignore")
        try:
            data = json.loads(raw)
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _guard(self):
        if not self._origin_allowed():
            log_event("رُفض طلب من أصل غير مسموح.")
            self._send_json(403, {"ok": False, "message": "أصل الطلب غير مسموح."})
            return False
        if not is_authorized(self.headers):
            log_event("رُفض طلب حساس دون اقتران صالح.")
            self._send_json(401, {"ok": False, "message": "يلزم الاقتران بالوسيط أولًا برمز لمرة واحدة."})
            return False
        return True

    def do_OPTIONS(self):
        if not self._origin_allowed():
            self._send_json(403, {"ok": False, "message": "أصل الطلب غير مسموح."})
            return
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path in ("/", "/index.html", "/home_network_system.html"):
            # الواجهة نفسها عامة؛ البيانات الحساسة خلف الاقتران. ملف واحد ثابت دون تنقل مجلدات.
            ui_path = Path(__file__).with_name("home_network_system.html")
            try:
                body = ui_path.read_bytes()
            except OSError:
                self._send_json(404, {"ok": False, "message": "ملف الواجهة غير موجود بجانب الوسيط."})
                return
            self.send_response(200)
            self._send_cors_headers()
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/api/status":
            if not self._origin_allowed():
                self._send_json(403, {"ok": False, "message": "أصل الطلب غير مسموح."})
                return
            paired = is_authorized(self.headers)
            payload = {"ok": True, "service": SERVICE_ID, "version": AGENT_VERSION, "port": AGENT_PORT, "agent": f"NetPro Local Agent v{AGENT_VERSION}", "paired": paired, "pairing_required": True}
            if paired:
                payload.update({
                    "os": platform.system(),
                    "local_ip": get_local_ip(),
                    "modem_connected": MODEM_SESSION["connected"],
                    "modem_ip": MODEM_SESSION["ip"],
                    "auth_mode": MODEM_SESSION["auth_mode"],
                })
            self._send_json(200, payload)
            return
        if not self._guard():
            return
        if path == "/api/devices":
            devices = fetch_devices_from_arp(MODEM_SESSION["ip"])
            self._send_json(200, {"ok": True, "source": MODEM_SESSION["auth_mode"], "modem_ip": MODEM_SESSION["ip"], "count": len(devices), "devices": devices})
            return
        if path == "/api/modem/wifi":
            self._send_json(200, fetch_wifi_settings())
            return
        if path == "/api/modem/diagnostics":
            self._send_json(200, fetch_huawei_diagnostics())
            return
        if path == "/api/ping":
            qs = urllib.parse.parse_qs(parsed.query)
            host = (qs.get("host", ["1.1.1.1"])[0]).strip()
            if not re.match(r"^[a-zA-Z0-9.\-]+$", host):
                self._send_json(400, {"ok": False, "ms": -1, "message": "عنوان الفحص غير صالح."})
                return
            ms = ping_host_real(host)
            self._send_json(200, {"ok": ms >= 0, "host": host, "ms": ms, "ts": int(time.time() * 1000)})
            return
        self._send_json(404, {"ok": False, "message": "المسار غير موجود."})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path == "/api/pair":
            if not self._origin_allowed():
                self._send_json(403, {"ok": False, "message": "أصل الطلب غير مسموح."})
                return
            data = self._read_json_body()
            token, message = pair_with_code(data.get("code", ""))
            if not token:
                log_event("فشلت محاولة اقتران.")
                self._send_json(401, {"ok": False, "message": message})
                return
            log_event("نجح اقتران واجهة بالوسيط المحلي.")
            self._send_json(200, {"ok": True, "message": message, "token": token})
            return
        if path == "/api/agent/stop-local":
            # إيقاف آمن من مشغّل ويندوز على الجهاز نفسه فقط: ترويسة خاصة لا تستطيع
            # صفحات الويب إرسالها دون فحص CORS مسبق يرفضه الوسيط، ودون أصل ويب غريب.
            origin = self.headers.get("Origin")
            if origin is not None and origin not in allowed_origins():
                self._send_json(403, {"ok": False, "message": "أصل الطلب غير مسموح."})
                return
            if self.headers.get("X-NetPro-Launcher") != "1":
                self._send_json(403, {"ok": False, "message": "هذا المسار لمشغّل الجهاز المحلي فقط."})
                return
            data = self._read_json_body()
            if data.get("confirm") is not True:
                self._send_json(400, {"ok": False, "message": "يلزم تأكيد صريح قبل إيقاف الوسيط."})
                return
            clear_modem_session()
            with SECURITY_LOCK:
                PAIRED_TOKENS.clear()
                PAIRING_STATE.update({"code": "", "expires_at": 0.0, "attempts": 0})
            log_event("أُوقف الوسيط المحلي بأمان من مشغّل الجهاز.")
            self._send_json(200, {"ok": True, "message": "سيتوقف الوسيط المحلي الآن."})
            def _shutdown_server(server=self.server):
                server.shutdown()
                server.server_close()
            threading.Thread(target=_shutdown_server, daemon=True).start()
            return
        if not self._guard():
            return
        data = self._read_json_body()
        if path == "/api/modem/connect":
            ip = str(data.get("ip", "192.168.1.1")).replace("http://", "").replace("https://", "").strip("/")
            if not re.match(r"^(?:\d{1,3}\.){3}\d{1,3}$", ip):
                self._send_json(400, {"ok": False, "message": "عنوان المودم غير صالح."})
                return
            username = str(data.get("username", "user")).strip()
            password = str(data.get("password", ""))
            ok, msg = huawei_login(ip, username, password)
            password = ""
            log_event("اكتملت محاولة اتصال بالمودم." if ok else "فشلت محاولة اتصال بالمودم.")
            self._send_json(200 if ok else 401, {"ok": ok, "message": msg, "auth_mode": MODEM_SESSION["auth_mode"], "modem_ip": ip})
            return
        if path == "/api/modem/disconnect":
            clear_modem_session()
            log_event("فُصلت جلسة المودم ومُسحت كلمة المرور من ذاكرة الوسيط.")
            self._send_json(200, {"ok": True, "message": "تم فصل جلسة المودم ومسح كلمة المرور من ذاكرة الوسيط."})
            return
        if path in ("/api/modem/wifi/update", "/api/modem/wifi/schedule", "/api/devices/speed"):
            if data.get("confirm") is not True:
                self._send_json(400, {"ok": False, "message": "يلزم تحذير وتأكيد صريح قبل أي تغيير في المودم أو سرعة جهاز."})
                return
            if path == "/api/modem/wifi/update":
                target = str(data.get("target_ssid", "")).strip()
                new_ssid = str(data.get("new_ssid", "")).strip()
                new_password = str(data.get("new_password", ""))
                band = str(data.get("band", "")).strip()
                channel = str(data.get("channel", "")).strip()
                if not target or len(new_ssid) > 32 or (new_password and not 8 <= len(new_password) <= 63) or band not in ("", "2.4GHz", "5GHz") or (channel and not channel.isdigit()):
                    self._send_json(400, {"ok": False, "message": "بيانات Wi-Fi غير صالحة؛ تحقق من الشبكة والاسم وكلمة المرور والقناة."})
                    return
                ok, msg = unsupported_modem_action("تغيير إعدادات Wi-Fi")
                self._send_json(409, {"ok": ok, "message": msg, "capabilities": {"write": False}})
                return
            if path == "/api/modem/wifi/schedule":
                target = str(data.get("target_ssid", "")).strip()
                enabled = data.get("enabled") is True
                days = data.get("days") if isinstance(data.get("days"), list) else []
                valid_days = {"sun", "mon", "tue", "wed", "thu", "fri", "sat"}
                time_re = r"^(?:[01]\d|2[0-3]):[0-5]\d$"
                if not target or (enabled and (not days or not set(days).issubset(valid_days) or not re.match(time_re, str(data.get("on_time", ""))) or not re.match(time_re, str(data.get("off_time", ""))))):
                    self._send_json(400, {"ok": False, "message": "بيانات جدولة Wi-Fi غير صالحة؛ اختر الشبكة والأيام ووقتي التشغيل والإيقاف."})
                    return
                ok, msg = unsupported_modem_action("جدولة أوقات عمل Wi-Fi" if enabled else "إيقاف جدولة Wi-Fi")
                self._send_json(409, {"ok": ok, "message": msg, "capabilities": {"schedule": False}})
                return
            scope = str(data.get("scope", "device"))
            priority = str(data.get("priority", "normal"))
            cancel = data.get("cancel_limit") is True
            try:
                download = float(data.get("download_mbps") or 0)
                upload = float(data.get("upload_mbps") or 0)
            except (TypeError, ValueError):
                download = upload = -1
            if scope not in ("device", "group", "ssid") or priority not in ("low", "normal", "high", "gaming") or download < 0 or upload < 0 or download > 10000 or upload > 10000 or (not cancel and not download and not upload):
                self._send_json(400, {"ok": False, "message": "بيانات سرعة الجهاز غير صالحة؛ أدخل حد تنزيل أو رفع صحيحًا دون حظر الجهاز."})
                return
            ok, msg = unsupported_modem_action("ضبط سرعة الجهاز أو المجموعة")
            self._send_json(409, {"ok": ok, "message": msg, "capabilities": {"device_speed": False}, "alternatives": ["أولوية الشبكة من إعدادات المودم", "جدول Wi-Fi إن دعمه الطراز"]})
            return
        if path == "/api/modem/reboot":
            if data.get("confirm") is not True:
                self._send_json(400, {"ok": False, "message": "يلزم تأكيد صريح قبل إعادة تشغيل المودم."})
                return
            ok, msg = send_huawei_reboot()
            log_event("أُرسل أمر إعادة تشغيل المودم بعد تأكيد." if ok else "تعذر تنفيذ إعادة تشغيل المودم.")
            self._send_json(200 if ok else 409, {"ok": ok, "message": msg})
            return
        if path == "/api/agent/stop":
            if data.get("confirm") is not True:
                self._send_json(400, {"ok": False, "message": "يلزم تأكيد صريح قبل إيقاف الوسيط."})
                return
            clear_modem_session()
            with SECURITY_LOCK:
                PAIRED_TOKENS.clear()
            log_event("أُوقف الوسيط المحلي بطلب مؤكد من الواجهة المقترنة.")
            self._send_json(200, {"ok": True, "message": "سيتوقف الوسيط المحلي الآن."})
            def _shutdown_server(server=self.server):
                server.shutdown()
                server.server_close()
            threading.Thread(target=_shutdown_server, daemon=True).start()
            return
        self._send_json(404, {"ok": False, "message": "المسار غير موجود."})

    def log_message(self, format, *args):
        # لا نسجل المسارات أو الترويسات حتى لا تتسرب رموز أو بيانات حساسة.
        pass


def probe_netpro_agent(port, timeout=1.5):
    """فحص آمن: هل يشغل هذا المنفذ وسيط NetPro؟ يعيد بيانات الحالة أو None، دون أي أسرار."""
    try:
        req = urllib.request.Request(f"http://{AGENT_HOST}:{port}/api/status", method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
    except Exception:
        return None
    if isinstance(data, dict) and data.get("ok") and (
        data.get("service") == SERVICE_ID
        or str(data.get("agent", "")).startswith("NetPro Local Agent")
    ):
        return data
    return None


def port_is_free(port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.bind((AGENT_HOST, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def port_listening(port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(0.5)
    try:
        return sock.connect_ex((AGENT_HOST, port)) == 0
    finally:
        sock.close()


def classify_port(port):
    """free | netpro | other — دون قتل أي عملية.
    الاستماع الفعلي أولًا حتى لا تخدعنا حالة TIME_WAIT بعد إيقاف وسيط سابق."""
    if port_listening(port):
        info = probe_netpro_agent(port)
        if info:
            return "netpro", info
        return "other", None
    if port_is_free(port):
        return "free", None
    return "other", None


def find_free_port(start=DEFAULT_AGENT_PORT + 1, end=DEFAULT_AGENT_PORT + 20):
    for candidate in range(start, end + 1):
        if port_is_free(candidate):
            return candidate
    return None


def stop_previous_agent(port, timeout=6.0):
    """إيقاف وسيط NetPro سابق عبر نقطة الإيقاف المحلية الآمنة، ثم انتظار تحرر المنفذ."""
    if not probe_netpro_agent(port):
        return False
    body = json.dumps({"confirm": True}).encode("utf-8")
    req = urllib.request.Request(
        f"http://{AGENT_HOST}:{port}/api/agent/stop-local",
        data=body,
        headers={"Content-Type": "application/json", "X-NetPro-Launcher": "1"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
        if not data.get("ok"):
            return False
    except Exception:
        return False
    deadline = time.time() + timeout
    while time.time() < deadline:
        if not port_listening(port):
            return True
        time.sleep(0.2)
    return not port_listening(port)


def _parse_port(value, fallback=DEFAULT_AGENT_PORT):
    try:
        port = int(value)
    except (TypeError, ValueError):
        return fallback
    return port if 1024 <= port <= 65535 else fallback


def main(argv=None):
    global AGENT_PORT
    argv = list(sys.argv[1:] if argv is None else argv)

    # أوضاع مساعدة لمشغّل ويندوز: مخرجات ASCII قصيرة فقط.
    if argv[:1] == ["--check-port"]:
        port = _parse_port(argv[1] if len(argv) > 1 else None)
        kind, info = classify_port(port)
        if kind == "free":
            print(f"FREE {port}")
            return 0
        if kind == "netpro":
            print(f"NETPRO {port} {info.get('version', 'unknown')}")
            return 2
        print(f"OTHER {port}")
        return 3
    if argv[:1] == ["--find-free-port"]:
        start = _parse_port(argv[1] if len(argv) > 1 else None, DEFAULT_AGENT_PORT + 1)
        found = find_free_port(start, min(start + 19, 65535))
        if found is None:
            print("NONE")
            return 1
        print(found)
        return 0
    if argv[:1] == ["--stop-port"]:
        port = _parse_port(argv[1] if len(argv) > 1 else None)
        if stop_previous_agent(port):
            print(f"STOPPED {port}")
            return 0
        print(f"NOT_STOPPED {port}")
        return 1

    open_ui = "--open-ui" in argv
    explicit_port = None
    if "--port" in argv:
        idx = argv.index("--port")
        explicit_port = _parse_port(argv[idx + 1] if idx + 1 < len(argv) else None)
    AGENT_PORT = explicit_port or AGENT_PORT

    try:
        server = ThreadingHTTPServer((AGENT_HOST, AGENT_PORT), NetProAgentHandler)
    except OSError:
        kind, info = classify_port(AGENT_PORT)
        if explicit_port is None and kind == "other":
            alternate = find_free_port()
            if alternate is not None:
                print(f"[NetPro] Port {AGENT_PORT} is used by another program; using port {alternate} instead. No process was stopped.", flush=True)
                AGENT_PORT = alternate
                server = ThreadingHTTPServer((AGENT_HOST, AGENT_PORT), NetProAgentHandler)
            else:
                print("[NetPro] No free alternate port found. Close the other program and try again.", flush=True)
                return 1
        elif kind == "netpro":
            print(f"[NetPro] A previous NetPro agent (v{info.get('version', 'unknown')}) is already running on port {AGENT_PORT}. Use start_netpro.bat to stop it safely or reuse it.", flush=True)
            return 2
        else:
            print(f"[NetPro] Port {AGENT_PORT} is busy. No process was stopped.", flush=True)
            return 1

    # رسائل وحدة التحكم ASCII إنجليزية قصيرة: العربية تنعكس في وحدة تحكم ويندوز،
    # والعربية الكاملة في الواجهة وسجل netpro-agent.log بترميز UTF-8.
    print("=" * 65, flush=True)
    print(f"  NetPro Local Agent v{AGENT_VERSION} is running.", flush=True)
    print(f"  Agent address: http://{AGENT_HOST}:{AGENT_PORT}", flush=True)
    print(f"  This PC on the network: {get_local_ip()}", flush=True)
    print(f"  One-time pairing code (valid 5 minutes): {new_pairing_code()}", flush=True)
    print("  Enter the code in the NetPro page. Do not share it.", flush=True)
    print("  Keep this window open. Stop with the UI button or Ctrl+C.", flush=True)
    print("=" * 65, flush=True)
    if open_ui:
        ui_url = f"http://{AGENT_HOST}:{AGENT_PORT}/?agentPort={AGENT_PORT}"
        print(f"  Opening the NetPro page: {ui_url}", flush=True)
        threading.Timer(0.5, lambda: webbrowser.open(ui_url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[NetPro] Local agent stopped.", flush=True)
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
