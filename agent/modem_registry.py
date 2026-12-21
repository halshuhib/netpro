#!/usr/bin/env python3
"""Sanitized Saudi modem database for NetPro.

Source: owner-supplied Saudi modem list (2026-12-20), deliberately stripped
of every default password and super-admin account.  Only the login *shape*
(username+password vs password-only), a non-secret username hint the client
can edit, gateways, family and honest adapter state are kept.  The client
always types their own current modem password; nothing here can log in.
"""
REGISTRY_VERSION = "2026-12-20.1"

# adapter: implemented = login+read code exists (still unproven live until a
# real device confirms it); fingerprint = detection only, login refused
# explicitly instead of pretending.
FAMILIES = {
    "huawei-hilink-5g": {
        "label": "Huawei/Brovi HiLink 5G", "authType": "password-only",
        "adapter": "implemented", "fingerprint": "/api/webserver/SesTokInfo",
        "implementedServices": ["login", "read"],
        "note": "دخول بكلمة المرور فقط عبر HiLink؛ تشغيل/إيقاف الضيوف مهيأ لطرازات H155 فقط وقيد الإثبات حيًا.",
    },
    "huawei-ont-ftth": {
        "label": "Huawei ONT ألياف", "authType": "username-password",
        "adapter": "implemented", "fingerprint": "/asp/GetRandCount.asp",
        "implementedServices": ["login", "read"],
        "note": "دخول باسم مستخدم وكلمة مرور العميل؛ القراءة أساسية والكتابة قيد الإثبات حيًا.",
    },
    "zte-cpe-ont": {
        "label": "ZTE CPE/ONT", "authType": None,  # per-entry: CPE password-only, ONT username+password
        "adapter": "implemented", "fingerprint": "/goform/goform_get_cmd_process?cmd=LD",
        "implementedServices": ["login", "read"],
        "note": "دخول ZTE عبر goform؛ الحقول حسب نوع الجهاز في القاعدة، والكتابة قيد الإثبات حيًا.",
    },
    "nokia-ont-ftth": {
        "label": "Nokia/Alcatel ONT ألياف", "authType": "username-password",
        "adapter": "fingerprint", "fingerprint": "/login.cgi",
        "implementedServices": ["detect"],
        "note": "مدرج للكشف والتعرف؛ محوّل الدخول لم يُبنَ بعد فلا ندّعي التحكم.",
    },
    "tplink-archer-5g": {
        "label": "TP-Link Archer/Deco 5G", "authType": "password-only",
        "adapter": "fingerprint", "fingerprint": "/cgi-bin/luci/;stok=/locale?form=lang",
        "implementedServices": ["detect"],
        "note": "مدرج للكشف والتعرف؛ دخوله المشفر لم يُبنَ بعد فلا ندّعي التحكم.",
    },
    "generic-web-ui": {
        "label": "واجهة ويب عامة", "authType": "username-password",
        "adapter": "fingerprint", "fingerprint": "/",
        "implementedServices": ["detect"],
        "note": "مدرج للكشف والتعرف؛ محوّل الدخول لم يُبنَ بعد فلا ندّعي التحكم.",
    },
}

# id, isp, category, manufacturer, models, family, gateways, authType, usernameHint
_ROWS = [
    ("stc_huawei_hg8245q", ["STC", "Mobily"], "FTTH_ONT", "Huawei",
     ["HG8245Q", "HG8245W5", "HG8245H5"], "huawei-ont-ftth",
     ["192.168.100.1", "192.168.1.1"], "username-password", "admin"),
    ("stc_huawei_hg8145x6", ["STC", "Mobily", "Zain", "Salam"], "FTTH_ONT_WIFI6", "Huawei",
     ["OptiXstar HG8145X6", "OptiXstar EG8145X6", "OptiXstar LG8245X6-10"], "huawei-ont-ftth",
     ["192.168.100.1", "192.168.1.1"], "username-password", "user"),
    ("stc_nokia_ont", ["STC", "Salam", "Dawiyat (ضوئيات)"], "FTTH_ONT", "Nokia",
     ["G-240W-C", "G-2425G-A", "G-140W-F", "G-2426G-A"], "nokia-ont-ftth",
     ["192.168.1.254", "192.168.1.1"], "username-password", "AdminGPON"),
    ("stc_alcatel_ont", ["STC"], "FTTH_ONT", "Alcatel-Lucent",
     ["I-240W-A", "I-240W-Q"], "nokia-ont-ftth",
     ["192.168.1.254"], "username-password", "admin"),
    ("mobily_zte_ont", ["Mobily", "Dawiyat (ضوئيات)"], "FTTH_ONT", "ZTE",
     ["ZXHN F660", "ZXHN F670L", "ZXHN F680"], "zte-cpe-ont",
     ["192.168.1.1"], "username-password", "admin"),
    ("mobily_calix_ont", ["Mobily"], "FTTH_ONT", "Calix",
     ["GigaCenter 844G-1", "GigaCenter 844E-1"], "generic-web-ui",
     ["192.168.1.1"], "username-password", "admin"),
    ("ksa_huawei_brovi_5g_cpe", ["STC", "Zain", "Mobily", "Salam", "Unlocked"], "5G_CPE", "Huawei / Brovi",
     ["5G CPE Pro (H112-370)", "5G CPE Pro 2 (H122-373)", "5G CPE Pro 3 (H138-380)",
      "5G CPE 5 (H155-381)", "5G CPE 5 Ultra (H158-381)"], "huawei-hilink-5g",
     ["192.168.8.1"], "password-only", None),
    ("ksa_zte_5g_cpe", ["STC", "Mobily", "Zain", "Salam", "Unlocked"], "5G_CPE", "ZTE",
     ["MC801A", "MC801A1", "MC8020", "MC888", "MC888 Pro", "MC888 Ultra"], "zte-cpe-ont",
     ["192.168.0.1", "192.168.1.1"], "password-only", None),
    ("zain_oppo_5g_cpe", ["Zain", "Unlocked"], "5G_CPE", "OPPO",
     ["5G CPE T1a", "5G CPE T2"], "generic-web-ui",
     ["192.168.1.1", "192.168.8.1"], "username-password", "admin"),
    ("mobily_fiberhome_5g_cpe", ["Mobily"], "5G_CPE", "FiberHome",
     ["5G CPE LG6121F"], "generic-web-ui",
     ["192.168.8.1", "192.168.1.1"], "username-password", "admin"),
    ("unlocked_tplink_5g_cpe", ["Unlocked"], "5G_CPE", "TP-Link",
     ["Archer NX200", "Archer NX600", "Deco X50-5G"], "tplink-archer-5g",
     ["192.168.1.1", "192.168.68.1"], "password-only", None),
    ("ksa_zte_5g_mifi", ["STC", "Zain", "Mobily", "Unlocked"], "5G_MIFI_PORTABLE", "ZTE",
     ["MU5001A", "U30 Pro", "U60 Pro (MU5250)"], "zte-cpe-ont",
     ["192.168.0.1"], "password-only", None),
]

ENTRIES = []
for _id, _isp, _cat, _mfr, _models, _fam, _gw, _auth, _hint in _ROWS:
    ENTRIES.append({
        "id": _id, "isp": _isp, "category": _cat, "manufacturer": _mfr,
        "models": _models, "familyId": _fam, "gateways": _gw,
        "authType": _auth, "usernameHint": _hint,
        "passwordHint": "كلمة مرور المودم الحالية التي غيّرتها أو المطبوعة على ملصقه؛ تدخلها أنت ولا تُحفظ في القاعدة.",
        "adapter": FAMILIES[_fam]["adapter"],
        "implementedServices": list(FAMILIES[_fam]["implementedServices"]),
        "provenServices": [],  # nothing is claimed live-proven until a real device confirms it
    })

LEGACY_IDS = {
    "huawei-h155": ("ksa_huawei_brovi_5g_cpe", "5G CPE 5 (H155-381)"),
    "huawei-lg8245x6": ("stc_huawei_hg8145x6", "OptiXstar LG8245X6-10"),
    "huawei-hg8245": ("stc_huawei_hg8245q", "HG8245Q"),
    "nokia-g240": ("stc_nokia_ont", "G-240W-C"),
}

def entry_by_id(entry_id):
    for e in ENTRIES:
        if e["id"] == entry_id:
            return e
    return None

def resolve(selection, model_name=""):
    """Resolve entryId, 'entryId::model', or a legacy id -> (entry, model)."""
    sel = str(selection or "").strip()
    if "::" in sel:
        entry_id, _, model = sel.partition("::")
        entry = entry_by_id(entry_id)
        if entry:
            return entry, (model_name or model or entry["models"][0])
    if sel in LEGACY_IDS:
        entry_id, model = LEGACY_IDS[sel]
        return entry_by_id(entry_id), (model_name or model)
    entry = entry_by_id(sel)
    if entry:
        return entry, (model_name or entry["models"][0])
    return None, model_name

def candidate_gateways():
    seen = []
    for e in ENTRIES:
        for gw in e["gateways"]:
            if gw not in seen:
                seen.append(gw)
    return seen

def entries_for_family(family_id, address=""):
    rows = [e for e in ENTRIES if e["familyId"] == family_id]
    if address:
        at_gateway = [e for e in rows if address in e["gateways"]]
        if at_gateway:
            return at_gateway
    return rows

def public_summary():
    return {"version": REGISTRY_VERSION, "entries": len(ENTRIES),
            "models": sum(len(e["models"]) for e in ENTRIES),
            "families": len(FAMILIES)}
