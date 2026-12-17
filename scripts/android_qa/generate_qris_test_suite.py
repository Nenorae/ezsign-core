#!/usr/bin/env python3
"""
generate_qris_test_suite.py — Pembuat Kartu QRIS Uji Lapangan (E9, E10, E11)

Menghasilkan payload & kode QR EMVCo/QRIS standar (CRC16/CCITT-FALSE) + encoder QR
Model 2 murni (tanpa dependensi eksternal) ke SVG, HTML siap-scan, JSON, dan terminal ANSI:
  - E9  (Static)  : Merchant konsorsium terdaftar (NMID ID1020000003311 - Bali Coffee House)
  - E9b (Dynamic) : Merchant terdaftar dengan nominal terkunci Rp 25.000
  - E10           : Merchant TIDAK terdaftar di konsorsium (NMID ID1020999999999, CRC valid)
  - E11           : QRIS dengan checksum CRC16 dirusak 1 karakter

Pemakaian:
  python3 generate_qris_test_suite.py [--out-dir qris_cards] [--terminal]
"""

from __future__ import annotations

import argparse
import html
import json
from pathlib import Path


# ---------------------------------------------------------------------------
# EMVCo QRIS Builder & CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)
# ---------------------------------------------------------------------------

def crc16_ccitt(payload: str) -> int:
    crc = 0xFFFF
    for b in payload.encode("utf-8"):
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if (crc & 0x8000) else (crc << 1)
            crc &= 0xFFFF
    return crc


def tlv(tag: str, val: str) -> str:
    return f"{tag}{len(val):02d}{val}"


def make_qris(
    *,
    poi: str,
    nmid: str,
    guid: str,
    criteria: str,
    mcc: str,
    name: str,
    city: str,
    postal: str,
    amount: int | None = None,
    bill: str | None = None,
    term: str | None = None,
) -> str:
    ma_val = tlv("00", guid) + tlv("01", nmid) + tlv("02", criteria)
    buf = tlv("00", "01") + tlv("01", poi) + tlv("26", ma_val) + tlv("52", mcc) + tlv("53", "360")
    if amount is not None:
        buf += tlv("54", str(amount))
    buf += tlv("58", "ID") + tlv("59", name) + tlv("60", city) + tlv("61", postal)

    add_data = ""
    if bill:
        add_data += tlv("01", bill)
    if term:
        add_data += tlv("07", term)
    if add_data:
        buf += tlv("62", add_data)

    buf += "6304"
    crc_hex = f"{crc16_ccitt(buf):04X}"
    return buf + crc_hex


def corrupt_last_crc_char(qris_str: str) -> str:
    last = qris_str[-1]
    replacement = "1" if last != "1" else "2"
    return qris_str[:-1] + replacement


# ---------------------------------------------------------------------------
# Pure-Python ISO/IEC 18004 QR Code Model 2 Encoder (Byte Mode, ECC Level L)
# Versions 1..15 (supports up to 520 bytes)
# ---------------------------------------------------------------------------

# (total_codewords, ec_codewords_per_block, g1_blocks, g1_data_cw, g2_blocks, g2_data_cw)
QR_ECC_L_TABLE: dict[int, tuple[int, int, int, int, int, int]] = {
    1: (26, 7, 1, 19, 0, 0),
    2: (44, 10, 1, 34, 0, 0),
    3: (70, 15, 1, 55, 0, 0),
    4: (100, 20, 1, 80, 0, 0),
    5: (134, 26, 1, 108, 0, 0),
    6: (172, 18, 2, 68, 0, 0),
    7: (196, 20, 2, 78, 0, 0),
    8: (242, 24, 2, 97, 0, 0),
    9: (292, 30, 2, 116, 0, 0),
    10: (346, 18, 2, 68, 2, 69),
    11: (404, 20, 4, 81, 0, 0),
    12: (466, 24, 2, 92, 2, 93),
    13: (532, 26, 4, 107, 0, 0),
    14: (581, 30, 3, 115, 1, 116),
    15: (655, 22, 5, 87, 1, 88),
}

ALIGNMENT_POSITIONS: dict[int, list[int]] = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
    11: [6, 30, 54],
    12: [6, 32, 58],
    13: [6, 34, 62],
    14: [6, 26, 46, 66],
    15: [6, 26, 48, 70],
}


def _gf_init() -> tuple[list[int], list[int]]:
    exp = [0] * 512
    log = [0] * 256
    x = 1
    for i in range(255):
        exp[i] = x
        log[x] = i
        x <<= 1
        if x & 0x100:
            x ^= 0x11D
    for i in range(255, 512):
        exp[i] = exp[i - 255]
    return exp, log


_GF_EXP, _GF_LOG = _gf_init()


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        root = _GF_EXP[i]
        nxt = [0] * (len(poly) + 1)
        for j, c in enumerate(poly):
            nxt[j] ^= c
            nxt[j + 1] ^= _gf_mul(c, root)
        poly = nxt
    return poly


def _rs_remainder(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_generator(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def _encode_data_codewords(payload_bytes: bytes) -> tuple[int, list[int]]:
    n_bytes = len(payload_bytes)
    chosen_ver = None
    for ver, (_, _, b1, d1, b2, d2) in QR_ECC_L_TABLE.items():
        cap_bytes = b1 * d1 + b2 * d2
        cc_bits = 8 if ver <= 9 else 16
        needed_bits = 4 + cc_bits + (8 * n_bytes)
        if needed_bits <= cap_bytes * 8:
            chosen_ver = ver
            break
    if chosen_ver is None:
        raise ValueError(f"Payload terlalu panjang ({n_bytes} byte) untuk versi 1..15.")

    total_cw, ec_per_blk, b1, d1, b2, d2 = QR_ECC_L_TABLE[chosen_ver]
    cap_cw = b1 * d1 + b2 * d2
    cc_bits = 8 if chosen_ver <= 9 else 16

    bits: list[int] = []

    def push_bits(val: int, count: int) -> None:
        for shift in range(count - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push_bits(0b0100, 4)  # Byte mode
    push_bits(n_bytes, cc_bits)
    for b in payload_bytes:
        push_bits(b, 8)

    max_bits = cap_cw * 8
    term_len = min(4, max_bits - len(bits))
    push_bits(0, term_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw = []
    for i in range(0, len(bits), 8):
        byte_val = 0
        for j in range(8):
            byte_val = (byte_val << 1) | bits[i + j]
        data_cw.append(byte_val)

    pad_bytes = [0xEC, 0x11]
    pad_idx = 0
    while len(data_cw) < cap_cw:
        data_cw.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    # Split blocks & compute RS ECC
    blocks_data: list[list[int]] = []
    blocks_ec: list[list[int]] = []
    offset = 0
    for count, dlen in ((b1, d1), (b2, d2)):
        for _ in range(count):
            blk = data_cw[offset : offset + dlen]
            offset += dlen
            blocks_data.append(blk)
            blocks_ec.append(_rs_remainder(blk, ec_per_blk))

    interleaved: list[int] = []
    max_d = max(len(b) for b in blocks_data)
    for i in range(max_d):
        for blk in blocks_data:
            if i < len(blk):
                interleaved.append(blk[i])
    for i in range(ec_per_blk):
        for ec in blocks_ec:
            interleaved.append(ec[i])

    assert len(interleaved) == total_cw
    return chosen_ver, interleaved


def _build_qr_matrix(payload_bytes: bytes) -> list[list[bool]]:
    ver, codewords = _encode_data_codewords(payload_bytes)
    size = ver * 4 + 17
    modules: list[list[int | None]] = [[None] * size for _ in range(size)]
    is_func: list[list[bool]] = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: int) -> None:
        modules[r][c] = val
        is_func[r][c] = True

    def place_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < size and 0 <= c < size:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6 and (dr in (0, 6) or dc in (0, 6))
                    in_inner = 2 <= dr <= 4 and 2 <= dc <= 4
                    set_func(r, c, 1 if (in_outer or in_inner) else 0)

    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)

    # Alignment patterns MUST be placed before timing patterns so centers at row/col 6 aren't skipped
    pos = ALIGNMENT_POSITIONS[ver]
    for r_c in pos:
        for c_c in pos:
            if modules[r_c][c_c] is not None:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (max(abs(dr), abs(dc)) in (0, 2)) else 0
                    set_func(r_c + dr, c_c + dc, val)

    # Timing patterns (after alignment patterns)
    for i in range(8, size - 8):
        bit = 1 if i % 2 == 0 else 0
        if modules[6][i] is None:
            set_func(6, i, bit)
        if modules[i][6] is None:
            set_func(i, 6, bit)

    # Dark module
    set_func(size - 8, 8, 1)

    # Reserve format info areas
    for i in range(9):
        if i != 6:
            is_func[8][i] = True
            is_func[i][8] = True
    for i in range(8):
        is_func[8][size - 1 - i] = True
        if i < 7:
            is_func[size - 1 - i][8] = True

    # Version info (ver >= 7) using exact ISO/IEC 18004 BCH(18,6)
    if ver >= 7:
        g18 = 0x1F25
        rem = ver << 12
        while rem.bit_length() >= g18.bit_length():
            rem ^= g18 << (rem.bit_length() - g18.bit_length())
        ver_code = (ver << 12) | rem
        for i in range(18):
            bit = (ver_code >> i) & 1
            r_pos = i // 3
            c_pos = (i % 3) + size - 11
            set_func(r_pos, c_pos, bit)
            set_func(c_pos, r_pos, bit)

    # Place data bits
    bit_stream: list[int] = []
    for cw in codewords:
        for s in range(7, -1, -1):
            bit_stream.append((cw >> s) & 1)

    bit_idx = 0
    upward = True
    col = size - 1
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not is_func[r][c]:
                    b = bit_stream[bit_idx] if bit_idx < len(bit_stream) else 0
                    bit_idx += 1
                    modules[r][c] = b
        upward = not upward
        col -= 2

    def mask_cond(mask_id: int, r: int, c: int) -> bool:
        if mask_id == 0:
            return (r + c) % 2 == 0
        if mask_id == 1:
            return r % 2 == 0
        if mask_id == 2:
            return c % 3 == 0
        if mask_id == 3:
            return (r + c) % 3 == 0
        if mask_id == 4:
            return ((r // 2) + (c // 3)) % 2 == 0
        if mask_id == 5:
            return ((r * c) % 2) + ((r * c) % 3) == 0
        if mask_id == 6:
            return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
        return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0

    def apply_format(grid: list[list[int]], mask_id: int) -> None:
        # ECC Level L = 01
        data = (0b01 << 3) | mask_id
        g15 = 0x537
        rem = data << 10
        while rem.bit_length() >= g15.bit_length():
            rem ^= g15 << (rem.bit_length() - g15.bit_length())
        fmt = ((data << 10) | rem) ^ 0x5412

        # Vertical strip (col 8)
        for i in range(15):
            bit = (fmt >> i) & 1
            if i < 6:
                grid[i][8] = bit
            elif i < 8:
                grid[i + 1][8] = bit
            else:
                grid[size - 15 + i][8] = bit

        # Horizontal strip (row 8)
        for i in range(15):
            bit = (fmt >> i) & 1
            if i < 8:
                grid[8][size - i - 1] = bit
            elif i < 9:
                grid[8][15 - i] = bit
            else:
                grid[8][15 - i - 1] = bit

    def penalty_score(grid: list[list[int]]) -> int:
        pen = 0
        # Rule 1: adjacent modules
        for r in range(size):
            run_col = grid[r][0]
            run_len = 1
            for c in range(1, size):
                if grid[r][c] == run_col:
                    run_len += 1
                else:
                    if run_len >= 5:
                        pen += 3 + (run_len - 5)
                    run_col = grid[r][c]
                    run_len = 1
            if run_len >= 5:
                pen += 3 + (run_len - 5)
        for c in range(size):
            run_col = grid[0][c]
            run_len = 1
            for r in range(1, size):
                if grid[r][c] == run_col:
                    run_len += 1
                else:
                    if run_len >= 5:
                        pen += 3 + (run_len - 5)
                    run_col = grid[r][c]
                    run_len = 1
            if run_len >= 5:
                pen += 3 + (run_len - 5)
        # Rule 2: 2x2 blocks
        for r in range(size - 1):
            for c in range(size - 1):
                s = grid[r][c] + grid[r][c + 1] + grid[r + 1][c] + grid[r + 1][c + 1]
                if s in (0, 4):
                    pen += 3
        # Rule 3: finder-like patterns
        pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
        pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]
        for r in range(size):
            for c in range(size - 10):
                seg = grid[r][c : c + 11]
                if seg == pat1 or seg == pat2:
                    pen += 40
        for c in range(size):
            for r in range(size - 10):
                seg = [grid[r + k][c] for k in range(11)]
                if seg == pat1 or seg == pat2:
                    pen += 40
        # Rule 4: dark ratio
        dark = sum(sum(row) for row in grid)
        pct = (dark * 100) // (size * size)
        pen += min(abs(pct - 50) // 5, abs((pct + 4) - 50) // 5) * 10
        return pen

    best_grid: list[list[int]] | None = None
    best_score = 10**9
    for mask_id in range(8):
        candidate = [[0] * size for _ in range(size)]
        for r in range(size):
            for c in range(size):
                val = modules[r][c] or 0
                if not is_func[r][c] and mask_cond(mask_id, r, c):
                    val ^= 1
                candidate[r][c] = val
        apply_format(candidate, mask_id)
        sc = penalty_score(candidate)
        if sc < best_score:
            best_score = sc
            best_grid = candidate

    assert best_grid is not None
    return [[bool(cell) for cell in row] for row in best_grid]


def matrix_to_svg(matrix: list[list[bool]], quiet: int = 4, module_px: int = 6) -> str:
    n = len(matrix)
    dim = (n + 2 * quiet) * module_px
    paths: list[str] = []
    for r, row in enumerate(matrix):
        for c, dark in enumerate(row):
            if dark:
                x = (c + quiet) * module_px
                y = (r + quiet) * module_px
                paths.append(f"M{x},{y}h{module_px}v{module_px}h-{module_px}z")
    d = "".join(paths)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" '
        f'width="{dim}" height="{dim}" shape-rendering="crispEdges">'
        f'<rect width="100%" height="100%" fill="#ffffff"/>'
        f'<path d="{d}" fill="#000000"/>'
        f"</svg>"
    )


def matrix_to_terminal(matrix: list[list[bool]], quiet: int = 2) -> str:
    n = len(matrix)
    padded: list[list[bool]] = []
    empty_row = [False] * (n + 2 * quiet)
    for _ in range(quiet):
        padded.append(empty_row)
    for row in matrix:
        padded.append([False] * quiet + row + [False] * quiet)
    for _ in range(quiet):
        padded.append(empty_row)

    lines: list[str] = []
    for r in range(0, len(padded), 2):
        top = padded[r]
        bot = padded[r + 1] if r + 1 < len(padded) else empty_row
        chars = []
        for t, b in zip(top, bot):
            if t and b:
                chars.append("█")
            elif t and not b:
                chars.append("▀")
            elif not t and b:
                chars.append("▄")
            else:
                chars.append(" ")
        lines.append("".join(chars))
    return "\n".join(lines)


def build_fixtures() -> list[dict[str, str]]:
    e9_static = make_qris(
        poi="11",
        nmid="ID1020000003311",
        guid="ID.CO.QRIS.WWW",
        criteria="UME",
        mcc="5814",
        name="Bali Coffee House Canggu",
        city="BADUNG",
        postal="80361",
    )
    e9_dynamic = make_qris(
        poi="12",
        nmid="ID1020000003311",
        guid="ID.CO.QRIS.WWW",
        criteria="UME",
        mcc="5814",
        name="Bali Coffee House Canggu",
        city="BADUNG",
        postal="80361",
        amount=25000,
        bill="INV-E9-001",
        term="POS-01",
    )
    e10_unregistered = make_qris(
        poi="11",
        nmid="ID1020999999999",
        guid="ID.CO.QRIS.WWW",
        criteria="UMI",
        mcc="5812",
        name="Warung Non Konsorsium",
        city="DENPASAR",
        postal="80228",
    )
    e11_corrupt_crc = corrupt_last_crc_char(e9_static)

    return [
        {
            "id": "E9_registered_static",
            "scenario": "E9 (Statis — Merchant Terdaftar ID1020000003311)",
            "expected": "Parser EMVCo valid -> resolve 'Bali Coffee House - Canggu' -> user input nominal -> transfer IDRT 0x1",
            "payload": e9_static,
        },
        {
            "id": "E9_registered_dynamic",
            "scenario": "E9 / E19 (Dinamis Rp 25.000 — Merchant Terdaftar ID1020000003311)",
            "expected": "Nominal terkunci Rp 25.000 -> cocok untuk uji E9 & E19 double-tap / 2 tx beruntun cepat",
            "payload": e9_dynamic,
        },
        {
            "id": "E10_unregistered",
            "scenario": "E10 (Negatif — Merchant TIDAK Terdaftar ID1020999999999)",
            "expected": "Parser CRC valid, /merchants/resolve 404 -> UI menolak 'Merchant belum terdaftar', 0 tx on-chain",
            "payload": e10_unregistered,
        },
        {
            "id": "E11_corrupt_crc",
            "scenario": "E11 (Negatif — CRC16 Dirusak 1 Karakter)",
            "expected": "QrisParser menolak langsung sebelum resolve/tx: 'Checksum CRC QRIS tidak valid'",
            "payload": e11_corrupt_crc,
        },
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description="Generator kartu QRIS uji lapangan E9/E10/E11")
    parser.add_argument("--out-dir", default="qris_cards", help="Folder output SVG/HTML/JSON")
    parser.add_argument("--terminal", action="store_true", help="Cetak QR kode ASCII/Unicode di terminal")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    fixtures = build_fixtures()
    cards_html: list[str] = []

    for item in fixtures:
        matrix = _build_qr_matrix(item["payload"].encode("utf-8"))
        svg = matrix_to_svg(matrix)
        svg_path = out_dir / f"{item['id']}.svg"
        svg_path.write_text(svg, encoding="utf-8")
        item["svg_file"] = svg_path.name
        item["matrix_size"] = f"{len(matrix)}x{len(matrix)}"

        cards_html.append(
            f"""
            <article class="card">
              <h2>{html.escape(item['scenario'])}</h2>
              <div class="qr">{svg}</div>
              <p class="exp"><strong>Ekspektasi:</strong> {html.escape(item['expected'])}</p>
              <details>
                <summary>Payload EMVCo ({len(item['payload'])} chars)</summary>
                <code>{html.escape(item['payload'])}</code>
              </details>
            </article>
            """
        )

        if args.terminal:
            print(f"\n=== {item['scenario']} ===")
            print(f"Payload: {item['payload']}")
            print(matrix_to_terminal(matrix))

    (out_dir / "qris_fixtures.json").write_text(
        json.dumps(fixtures, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    html_doc = f"""<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Qrypta Android Field QA — Kartu QRIS E9 / E10 / E11</title>
  <style>
    body {{ font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; margin: 24px; }}
    h1 {{ margin-bottom: 6px; }}
    .sub {{ color: #94a3b8; margin-bottom: 24px; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px; }}
    .card {{ background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 18px; }}
    .card h2 {{ font-size: 16px; margin-top: 0; color: #2dd4bf; }}
    .qr {{ background: #ffffff; padding: 12px; border-radius: 10px; display: flex; justify-content: center; }}
    .qr svg {{ max-width: 280px; height: auto; }}
    .exp {{ font-size: 13px; line-height: 1.45; margin-top: 12px; }}
    details {{ font-size: 12px; color: #cbd5e1; margin-top: 8px; }}
    code {{ display: block; word-break: break-all; background: #020617; padding: 8px; border-radius: 6px; margin-top: 6px; }}
  </style>
</head>
<body>
  <h1>Qrypta Field QA — Kartu Uji QRIS (E9, E10, E11, E19)</h1>
  <p class="sub">Arahkan kamera HP fisik (Tab Pay / Scan QR) ke masing-masing kartu di layar laptop.</p>
  <div class="grid">
    {''.join(cards_html)}
  </div>
</body>
</html>
"""
    html_path = out_dir / "qris_test_cards.html"
    html_path.write_text(html_doc, encoding="utf-8")

    print(f"✅ Kartu QRIS E9/E10/E11 dibuat di: {out_dir.resolve()}")
    print(f"   - HTML siap scan : {html_path}")
    print(f"   - JSON fixtures  : {out_dir / 'qris_fixtures.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
