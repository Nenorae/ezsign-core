#!/usr/bin/env python3
"""
analisa_uji.py — Analisa Otomatis Folder Bukti Uji Perangkat Fisik Android (Zero-PII)

Pemakaian:
  python3 analisa_uji.py bukti_uji/<folder_skenario>
  python3 analisa_uji.py --all bukti_uji
  python3 analisa_uji.py bukti_uji/<folder_skenario> --json-out hasil.json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any


ERROR_PATTERN = re.compile(
    r"(FATAL EXCEPTION.*|AndroidRuntime:.*Exception.*|ANR in .*|"
    r"NfcBacFailed.*|NfcTagLost.*|NfcDataMismatch.*|TagLostException.*|"
    r"SSLHandshakeException.*|NetworkUnreachable.*|InsufficientBalance.*|"
    r"Cleartext HTTP traffic.*)"
)

PII_LEAK_PATTERNS = [
    ("MRZ_LINE", re.compile(r"P<[A-Z]{3}[A-Z<]{5,}")),
    ("PEM_PRIVATE_KEY", re.compile(r"-----BEGIN ([A-Z0-9 ]+ )?PRIVATE KEY-----")),
]

FORBIDDEN_QA_META_KEYS = {
    "mrz",
    "rawmrz",
    "line1",
    "line2",
    "passportnumber",
    "docnumber",
    "documentnumber",
    "fullname",
    "rawdg2",
    "facephoto",
    "privatekey",
    "mnemonic",
    "pin",
}


def parse_kv_file(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    if not path.exists():
        return data
    for line in path.read_text(errors="ignore").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            data[k.strip()] = v.strip()
    return data


def extract_kb_metric(text: str, patterns: list[str]) -> int | None:
    for pat in patterns:
        m = re.search(pat, text)
        if m:
            try:
                return int(m.group(1).replace(",", ""))
            except ValueError:
                pass
    return None


def analyze_session(folder: Path) -> dict[str, Any]:
    log_path = folder / "full_logcat.txt"
    if not log_path.exists():
        raise FileNotFoundError(f"full_logcat.txt tidak ditemukan di {folder}")

    log_text = log_path.read_text(errors="ignore")
    window = parse_kv_file(folder / "session_window.txt")
    device_info = parse_kv_file(folder / "device_info.txt")

    events: list[dict[str, Any]] = []
    pii_alerts: list[str] = []

    for m in re.finditer(r"\[QA_EVENT\]\s+(\{.*\})", log_text):
        try:
            ev = json.loads(m.group(1))
            events.append(ev)
            meta = ev.get("meta")
            if isinstance(meta, dict):
                for k, v in meta.items():
                    nk = re.sub(r"[^a-z0-9]", "", k.lower())
                    if nk in FORBIDDEN_QA_META_KEYS and v not in ("[REDACTED_PII]", None, ""):
                        pii_alerts.append(f"QA_EVENT key={k} pada stage={ev.get('stage')}")
        except json.JSONDecodeError:
            pass

    for label, pat in PII_LEAK_PATTERNS:
        hits = pat.findall(log_text)
        if hits:
            pii_alerts.append(f"{label} terdeteksi ({len(hits)}x)")

    error_hits = [m.group(0).strip() for m in ERROR_PATTERN.finditer(log_text)]

    mem_before = (folder / "meminfo_before.txt").read_text(errors="ignore").strip() if (folder / "meminfo_before.txt").exists() else ""
    mem_after = (folder / "meminfo_after.txt").read_text(errors="ignore").strip() if (folder / "meminfo_after.txt").exists() else ""
    gfx = (folder / "gfxinfo_after.txt").read_text(errors="ignore").strip() if (folder / "gfxinfo_after.txt").exists() else ""

    pss_patterns = [
        r"TOTAL PSS:\s+([\d,]+)",
        r"TOTAL:\s+([\d,]+)",
        r"(?m)^\s*TOTAL\s+([\d,]+)",
    ]
    native_patterns = [
        r"Native Heap\s+([\d,]+)",
    ]
    dalvik_patterns = [
        r"Dalvik Heap\s+([\d,]+)",
    ]

    pss_b = extract_kb_metric(mem_before, pss_patterns)
    pss_a = extract_kb_metric(mem_after, pss_patterns)
    nat_b = extract_kb_metric(mem_before, native_patterns)
    nat_a = extract_kb_metric(mem_after, native_patterns)
    dal_b = extract_kb_metric(mem_before, dalvik_patterns)
    dal_a = extract_kb_metric(mem_after, dalvik_patterns)

    delta_pss = (pss_a - pss_b) if (pss_b is not None and pss_a is not None) else None
    delta_native = (nat_a - nat_b) if (nat_b is not None and nat_a is not None) else None
    delta_dalvik = (dal_a - dal_b) if (dal_b is not None and dal_a is not None) else None

    videos = [
        {"name": p.name, "size_bytes": p.stat().st_size}
        for p in sorted(folder.glob("*.mp4"))
    ]

    tx_hashes: list[str] = []
    btids: list[str] = []
    wallets: list[str] = []
    for ev in events:
        meta = ev.get("meta")
        if not isinstance(meta, dict):
            continue
        txh = meta.get("txHash")
        if isinstance(txh, str) and txh.startswith("0x") and txh not in tx_hashes:
            tx_hashes.append(txh)
        bt = meta.get("btid")
        if isinstance(bt, str) and bt.startswith("BTID-") and bt not in btids:
            btids.append(bt)
        w = meta.get("wallet")
        if isinstance(w, str) and w.startswith("0x") and w not in wallets:
            wallets.append(w)

    stage_stats: dict[str, dict[str, Any]] = {}
    for ev in events:
        st = str(ev.get("stage", "?"))
        slot = stage_stats.setdefault(st, {"count": 0, "statuses": {}, "ms": []})
        slot["count"] += 1
        status = str(ev.get("status", "?"))
        slot["statuses"][status] = slot["statuses"].get(status, 0) + 1
        if isinstance(ev.get("ms"), (int, float)):
            slot["ms"].append(float(ev["ms"]))

    leak_warning = delta_pss is not None and delta_pss > 51200

    return {
        "folder": folder.name,
        "scenario": window.get("scenario", folder.name),
        "window": window,
        "device_info": device_info,
        "videos": videos,
        "qa_event_count": len(events),
        "qa_events": events,
        "stage_stats": stage_stats,
        "error_hits": error_hits,
        "pii_r9_pass": len(pii_alerts) == 0,
        "pii_alerts": pii_alerts,
        "tx_hashes": tx_hashes,
        "btids": btids,
        "wallets": wallets,
        "memory": {
            "before_raw": mem_before,
            "after_raw": mem_after,
            "pss_before_kb": pss_b,
            "pss_after_kb": pss_a,
            "delta_pss_kb": delta_pss,
            "native_before_kb": nat_b,
            "native_after_kb": nat_a,
            "delta_native_kb": delta_native,
            "dalvik_before_kb": dal_b,
            "dalvik_after_kb": dal_a,
            "delta_dalvik_kb": delta_dalvik,
            "leak_warning": leak_warning,
        },
        "gfxinfo": gfx,
    }


def print_single_report(res: dict[str, Any]) -> None:
    print(f"=== LAPORAN ANALISA: {res['folder']} ===")
    for k, v in res["window"].items():
        print(f"  {k:<14}: {v}")
    vid_str = ", ".join(f"{v['name']} ({v['size_bytes'] / (1024*1024):.1f} MB)" for v in res["videos"])
    print(f"Video Bukti     : {vid_str or 'tidak ada'}")
    print(f"Total QA Events : {res['qa_event_count']}")
    print(f"Error/Crash/NFC : {len(res['error_hits'])}")
    print(f"Zero-PII (R9)   : {'PASS (0 kebocoran)' if res['pii_r9_pass'] else 'ALERT: ' + '; '.join(res['pii_alerts'])}")
    if res["tx_hashes"]:
        print(f"TX Hashes       : {', '.join(res['tx_hashes'])}")
    if res["btids"]:
        print(f"BTIDs           : {', '.join(res['btids'])}")
    if res["wallets"]:
        print(f"Wallets         : {', '.join(res['wallets'])}")

    if res["error_hits"]:
        print("\n--- TEMUAN ERROR / CRASH / NFC ---")
        for h in res["error_hits"][:15]:
            print(f"  [!] {h}")

    if res["qa_events"]:
        print("\n--- KRONOLOGI QA EVENTS ---")
        for e in res["qa_events"]:
            ms = f"{e['ms']} ms" if "ms" in e else "-"
            print(f"  - {e.get('stage', '?'):<22} | {e.get('status', '?'):<18} | {ms:<9} | {e.get('meta', '')}")

    mem = res["memory"]
    print("\n--- MEMORI SEBELUM ---\n" + (mem["before_raw"] or "(kosong)"))
    print("\n--- MEMORI SESUDAH ---\n" + (mem["after_raw"] or "(kosong)"))
    if mem["delta_pss_kb"] is not None:
        flag = " [PERINGATAN LEAK >50MB]" if mem["leak_warning"] else ""
        print(f"Delta TOTAL PSS : {mem['delta_pss_kb']:+} KB{flag}")
    if mem["delta_native_kb"] is not None:
        print(f"Delta NativeHeap: {mem['delta_native_kb']:+} KB")
    if mem["delta_dalvik_kb"] is not None:
        print(f"Delta DalvikHeap: {mem['delta_dalvik_kb']:+} KB")

    print("\n--- FRAME / JANK ---\n" + (res["gfxinfo"] or "(kosong)"))


def print_summary_all(root: Path) -> list[dict[str, Any]]:
    folders = sorted(
        p for p in root.iterdir() if p.is_dir() and (p / "full_logcat.txt").exists()
    )
    results: list[dict[str, Any]] = []
    for folder in folders:
        results.append(analyze_session(folder))

    print(f"=== RINGKASAN SELURUH SESI UJI ({len(results)} folder di {root}) ===")
    print(f"{'Folder':<34} | {'Events':>6} | {'Err':>4} | {'R9 PII':<6} | {'Delta PSS':>10} | {'Video':>5} | {'TX'}")
    print("-" * 96)
    for r in results:
        dpss = r["memory"]["delta_pss_kb"]
        dpss_str = f"{dpss:+} KB" if dpss is not None else "n/a"
        pii_str = "PASS" if r["pii_r9_pass"] else "FAIL"
        print(
            f"{r['folder'][:34]:<34} | {r['qa_event_count']:>6} | {len(r['error_hits']):>4} | "
            f"{pii_str:<6} | {dpss_str:>10} | {len(r['videos']):>5} | {len(r['tx_hashes'])}"
        )
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Analisa folder bukti uji Android Qrypta")
    parser.add_argument("target", help="Folder skenario (bukti_uji/<ts>_<skenario>) atau root bukti_uji saat --all")
    parser.add_argument("--all", action="store_true", help="Rekap seluruh subfolder bukti_uji")
    parser.add_argument("--json-out", help="Simpan hasil analisa terstruktur ke file JSON")
    args = parser.parse_args()

    target = Path(args.target)
    if not target.exists():
        print(f"[ERROR] Path tidak ditemukan: {target}", file=sys.stderr)
        return 1

    if args.all:
        payload: Any = print_summary_all(target)
    else:
        res = analyze_session(target)
        print_single_report(res)
        payload = res

    if args.json_out:
        out_path = Path(args.json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False))
        print(f"\n[OK] Hasil JSON tersimpan di {out_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
