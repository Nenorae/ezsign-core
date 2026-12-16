# Rangkuman Teknis: Pengujian Aplikasi Flutter Ringan (Offload ke VM & HP via USB)

Dokumen ini merangkum seluruh diskusi teknis mengenai strategi pengujian aplikasi Flutter (studi kasus: **Qrypta** dengan fitur kamera MRZ, NFC e-Passport/DG2, dan integrasi backend di VM) tanpa membebani spesifikasi laptop.

---

## 1. Ringkasan Pertanyaan & Masalah Utama

1. **Masalah Beban Laptop saat `flutter run`:**
   - *Pertanyaan:* Laptop tidak kuat menjalankan `flutter run` karena dianggap berat merender aplikasi. Bisakah build dilakukan di VM, lalu aplikasi dijalankan langsung secara native di HP fisik (prod stage) lewat kabel USB sambil laptop hanya mencatat seluruh log perilaku aplikasi?
2. **Evaluasi Penggunaan Maestro untuk Otomasi UI:**
   - *Pertanyaan:* Muncul rekomendasi untuk memakai **Maestro** (CLI) agar bisa mengotomatisasi pengujian UI di HP via USB tanpa compile di laptop. Apakah Maestro layak dipakai pada fase pengujian saat ini?
3. **Alur Kerja Final yang Paling Ringan:**
   - *Pertanyaan:* Bagaimana arsitektur dan langkah eksekusi terbaik agar beban laptop seminimal mungkin dan fokus murni pada pengambilan data aplikasi?
4. **Analisa Video Rekaman & Validasi Fitur:**
   - *Pertanyaan:* Bagaimana cara Flutter atau kode melakukan analisa terhadap video rekaman layar (`screenrecord`)? Mengingat sebelumnya fitur sudah dicoba dan berhasil mengambil foto diri (DG2) dari chip paspor memakai hasil decode pita MRZ.

---

## 2. Koreksi Asumsi Teknis Penting

Sebelum masuk ke eksekusi, ada beberapa asumsi keliru yang diluruskan:

1. **Laptop tidak pernah "merender" aplikasi Flutter untuk HP fisik:**
   - Rendering UI 100% berjalan native di CPU/GPU HP. Penyebab laptop berat saat `flutter run` adalah proses **kompilasi** (Gradle, daemon JVM, Dart/Kotlin compiler) dan/atau Emulator Android.
   - Laptop tidak butuh Flutter SDK, Android Studio, maupun Gradle—cukup `adb` (`android-platform-tools`, ~15–20 MB) dengan beban CPU < 2% dan RAM < 50 MB.
2. **Perbedaan `--release` vs `--profile`:**
   - Build `--release` mematikan *debug symbols*, `assert`, Flutter DevTools/VM Service, serta banyak *logging package* yang memakai filter debug default.
   - Jika butuh performa mendekati prod *sekaligus* profiling CPU/memori Dart lebih dalam, gunakan `--profile`. Untuk validasi final sebelum serah terima, tetap uji menggunakan `--release`.
3. **Koreksi Teknis `dart:developer` `log()` pada Build Release:**
   - `dart:developer` `log()` mengirim output ke Dart VM Service (DevTools) yang **mati total** pada build `--release`, sehingga tidak otomatis muncul di `adb logcat`.
   - Output yang pasti tembus ke `adb logcat` pada mode `--release` (dengan tag `flutter`) adalah `print()` atau `debugPrint()` yang tidak dibungkus `kDebugMode`.
4. **Video Rekaman Bukan untuk Dianalisa oleh Kode:**
   - Menganalisa piksel video *screen recording* memakai kode/OCR/CV untuk aplikasi yang *source code*-nya kita miliki sendiri adalah pendekatan terbalik.
   - **Prinsip benar:** Biarkan kode menganalisa **log terstruktur (JSON)** dan metrik sistem (`dumpsys`). Video (`rekaman.mp4`) dipakai murni oleh **manusia** sebagai bukti visual audit dan referensi jika ada cacat UI.
5. **Berhasil di *Happy Path* ≠ Siap Produksi:**
   - Berhasil decode MRZ dan mengambil foto wajah (DG2) di kondisi ideal baru membuktikan fiturnya eksis. Pengujian sesungguhnya harus mengincar *edge cases* dan skenario perusak.

---

## 3. Arsitektur Pengujian Final (Zero-Load di Laptop)

| Perangkat | Tugas Mutlak | Beban yang Dihilangkan dari Laptop |
| :--- | :--- | :--- |
| **VM (`ganen-vm`)** | `flutter test` (unit/widget), kompilasi APK `--release`, simpan log backend (`middleware.log`, `tx-worker.log`) | Kompilasi Gradle, Dart compiler, daemon JVM |
| **HP Fisik (USB)** | Eksekusi aplikasi native, kamera MRZ, sensor NFC, *encoding* video via `screenrecord` internal | Rendering UI, emulasi, *video decoding* |
| **Laptop** | Tarik APK via `scp`, install via `adb`, rekam `logcat` & `dumpsys`, tarik video setelah selesai | 0% build, 0% render, 0% GUI berat |

### Aturan Keras di Laptop Selama Testing
- **Dilarang buka:** Android Studio, Emulator, `flutter run`, Maestro (JVM), dan `scrcpy` (karena `scrcpy` melakukan *video decoding* H.264 di laptop).
- **Cukup buka:** 1 terminal untuk skrip perekam `adb`, 1 tab SSH teks ke VM (jika perlu cek log server), dan daftar skenario pengujian.

---

## 4. Evaluasi Maestro: Kenapa Tidak Direkomendasikan Sekarang

Maestro **tidak disarankan** untuk fase pengujian brutal/validasi saat ini karena 4 alasan:
1. **Tidak bisa menguji fitur paling kritis di Qrypta:** UI Automator tidak bisa mengarahkan kamera ke paspor (MRZ), menempelkan chip fisik ke sensor NFC (`IsoDep`), atau melewati prompt biometrik OS pada build release.
2. **Bukan binary native ringan:** Maestro berjalan di atas **JVM (Java/Kotlin)**, mewajibkan instalasi JDK dan memakan RAM ratusan MB hingga ~1 GB di laptop.
3. **Overhead di kode Flutter (`Semantics`):** Flutter menggambar UI di atas kanvas. Agar Maestro tidak *flaky*, banyak widget harus ditambah `Semantics(identifier: ...)` atau `tooltip`, yang memaksa *rebuild* APK berulang di VM.
4. **Opportunity Cost (*Productive Procrastination*):** Menghabiskan 1–3 hari mengurus setup alat tes dibanding langsung mengeksekusi pengujian dan menemukan bug nyata hari ini.

*Kapan Maestro baru layak dipakai?* Jika nanti ada **15+ alur UI murni** (non-kamera/non-NFC) yang harus diregresi berulang kali setiap hari atau *stress test* 20–50 repetisi di banyak perangkat sekaligus.

---

## 5. Implementasi & Kumpulan Kode Siap Pakai

### A. Build & Automated Test di VM
Gunakan `--split-per-abi` agar ukuran APK turun drastis (~30 MB per arsitektur) dan transfer ke laptop lebih cepat.

```bash
# Jalankan di VM (folder project Flutter)
flutter test

# Build release dengan telemetry QA aktif (lihat bagian D)
flutter build apk --release --split-per-abi --dart-define=QA_TELEMETRY=true
```

### B. Transfer & Install APK ke HP dari Laptop via USB
```bash
# Jalankan di laptop
scp user@ganen-vm:/path/ke/qrypta/build/app/outputs/flutter-apk/app-arm64-v8a-release.apk /tmp/qrypta-release.apk
adb devices
adb install -r /tmp/qrypta-release.apk
```

*(Opsional: Alternatif SSH Reverse Tunnel ADB jika ingin menjalankan `flutter install --release` langsung dari VM tanpa `scp` manual—namun tetap jalankan `adb logcat` langsung di terminal laptop agar log tidak putus saat SSH goyang.)*
```bash
# Di laptop:
adb start-server
ssh -R 5037:localhost:5037 user@ganen-vm
```

### C. Skrip Otomasi Pengambilan Bukti di Laptop (`rekap_uji.sh`)
Simpan di laptop, beri izin eksekusi (`chmod +x rekap_uji.sh`), lalu jalankan per skenario:
`./rekap_uji.sh id.qrypta.app 01_scan_mrz_dan_nfc`

```bash
#!/usr/bin/env bash
set -u

PKG="${1:?Pakai: ./rekap_uji.sh nama.paket.app nama_skenario}"
SCENARIO="${2:?Pakai: ./rekap_uji.sh nama.paket.app nama_skenario}"
TS=$(date +%Y%m%d_%H%M%S)
OUT_DIR="bukti_uji/${TS}_${SCENARIO}"
REMOTE_MP4="/sdcard/uji_${TS}.mp4"

mkdir -p "$OUT_DIR"

echo "[1/4] Mengambil baseline memori & reset statistik frame..."
adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL PSS|Native Heap|Dalvik Heap|Graphics" > "$OUT_DIR/meminfo_before.txt" || true
adb shell dumpsys gfxinfo "$PKG" reset > /dev/null 2>&1 || true
adb logcat -c

echo "[2/4] Mulai rekam full logcat & layar (encode di HP)..."
adb logcat -v threadtime > "$OUT_DIR/full_logcat.txt" &
LOG_PID=$!

adb shell screenrecord --time-limit 180 "$REMOTE_MP4" > /dev/null 2>&1 &
REC_PID=$!

cleanup() {
  trap - INT TERM
  echo ""
  echo "[3/4] Menyelesaikan rekaman video & mengambil metrik akhir..."
  adb shell "pkill -2 screenrecord || killall -2 screenrecord" 2>/dev/null || true
  sleep 2
  kill "$LOG_PID" "$REC_PID" 2>/dev/null || true
  wait "$LOG_PID" "$REC_PID" 2>/dev/null || true

  adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL PSS|Native Heap|Dalvik Heap|Graphics" > "$OUT_DIR/meminfo_after.txt" || true
  adb shell dumpsys gfxinfo "$PKG" | grep -E "Total frames rendered|Janky frames|90th|95th|99th" > "$OUT_DIR/gfxinfo_after.txt" || true

  echo "[4/4] Menarik video rekaman ke laptop..."
  adb pull "$REMOTE_MP4" "$OUT_DIR/rekaman.mp4" > /dev/null 2>&1 && adb shell rm "$REMOTE_MP4"

  echo "=== SELESAI ==="
  echo "Folder bukti : $OUT_DIR"
  echo "Baris error  : $(grep -iEc 'FATAL|AndroidRuntime|ANR in|Exception' "$OUT_DIR/full_logcat.txt" || true)"
}

trap cleanup INT TERM

echo "=== TESTING AKTIF: Jalankan skenario di HP, tekan Ctrl+C jika selesai ==="
adb logcat -v time | grep -iE --line-buffered "flutter|AndroidRuntime|FATAL|ANR|Nfc|IsoDep|SSL|OkHttp|$PKG"
```

*Catatan:*
- Skrip menyimpan **full `logcat` (`threadtime`)** ke file agar crash saat *cold start*, perubahan PID setelah restart, dan error level OS (`NfcService`, `IsoDep`, `SSL`) tetap terekam utuh.
- Sinyal `SIGINT` (`pkill -2 screenrecord`) dikirim sebelum menarik video agar header MP4 tertutup bersih dan tidak korup.

### D. Telemetry JSON Ringan di Kode Flutter (untuk Analisa by Kode)
Tanamkan helper ini di project Flutter agar setiap tahapan kritis mencetak log terstruktur yang hanya aktif saat `--dart-define=QA_TELEMETRY=true` diberikan.

```dart
import 'dart:convert';

const bool _qaTelemetry = bool.fromEnvironment('QA_TELEMETRY', defaultValue: false);

void qaLog(String stage, String status, {int? ms, Map<String, dynamic>? meta}) {
  if (!_qaTelemetry) return;
  final payload = {
    'ts': DateTime.now().toIso8601String(),
    'stage': stage,
    'status': status,
    if (ms != null) 'ms': ms,
    if (meta != null) 'meta': meta,
  };
  // Pakai print() agar tembus ke adb logcat pada build --release
  print('[QA_EVENT] ${jsonEncode(payload)}');
}
```

Contoh pemanggilan di titik kritis (gunakan `Stopwatch`):
```dart
qaLog('mrz_scan', 'ok', ms: sw.elapsedMilliseconds);
qaLog('nfc_handshake', 'ok', ms: sw.elapsedMilliseconds);
qaLog('dg2_decode', 'ok', ms: sw.elapsedMilliseconds, meta: {'bytes': photoBytes.length});
qaLog('nfc_read', 'error', meta: {'code': e.toString()});
```

*Tips tambahan di `main()` Flutter:*
- Pasang global error handler pada `FlutterError.onError` dan `PlatformDispatcher.instance.onError` agar *silent crash* / *uncaught async exception* tercetak lengkap dengan *stack trace*.
- Jika butuh log payload HTTP/API saat QA, aktifkan interceptor HTTP client (mis. Dio `LogInterceptor`) lewat flag `--dart-define` yang sama.

### E. Skrip Analisa Otomatis Folder Bukti (`analisa_uji.py`)
Jalankan di laptop atau VM setelah skenario selesai:
`python3 analisa_uji.py bukti_uji/20261216_220000_01_scan_mrz_dan_nfc`

```python
import json, re, sys
from pathlib import Path

folder = Path(sys.argv[1])
log_text = (folder / "full_logcat.txt").read_text(errors="ignore")

events = []
for m in re.finditer(r"\[QA_EVENT\]\s+(\{.*\})", log_text):
    try:
        events.append(json.loads(m.group(1)))
    except json.JSONDecodeError:
        pass

crashes = re.findall(r"(FATAL EXCEPTION|AndroidRuntime:.*Exception|ANR in .*)", log_text)
mem_before = (folder / "meminfo_before.txt").read_text(errors="ignore").strip()
mem_after = (folder / "meminfo_after.txt").read_text(errors="ignore").strip()
gfx = (folder / "gfxinfo_after.txt").read_text(errors="ignore").strip()

print(f"=== LAPORAN ANALISA: {folder.name} ===")
print(f"Total QA Events : {len(events)}")
print(f"Crash / ANR     : {len(crashes)}")
for e in events:
    ms = f"{e['ms']} ms" if "ms" in e else "-"
    print(f"  - {e['stage']:<16} | {e['status']:<6} | {ms:<8} | {e.get('meta', '')}")

print("\n--- MEMORI SEBELUM ---\n" + (mem_before or "(kosong)"))
print("\n--- MEMORI SESUDAH ---\n" + (mem_after or "(kosong)"))
print("\n--- FRAME / JANK ---\n" + (gfx or "(kosong)"))
```

---

## 6. Daftar Skenario Pengujian Destruktif (Prioritas Eksekusi)

Jangan berhenti di skenario normal (*happy path*). Uji 4 skenario perusak ini menggunakan `rekap_uji.sh` lalu analisa hasilnya dengan `analisa_uji.py`:

1. **Uji Kebocoran Memori (*Memory Leak*):**
   - Lakukan scan MRZ + baca chip NFC + decode foto wajah (DG2 / JPEG2000) sebanyak **5–10 kali berturut-turut** tanpa menutup aplikasi.
   - Bandingkan `TOTAL PSS` dan `Native Heap` antara `meminfo_before.txt` dan `meminfo_after.txt`. Pastikan memori turun kembali setelah layar scan ditutup, bukan terus menumpuk menuju *Out of Memory*.
2. **Interupsi Fisik NFC di Tengah Transaksi:**
   - Tarik paspor menjauh secara paksa saat proses pembacaan `IsoDep` sedang berlangsung (memicu `TagLostException`).
   - Pastikan aplikasi pulih bersih ke state siap scan ulang tanpa *hang* atau mengunci sesi NFC.
3. **Kegagalan / Noise OCR MRZ:**
   - Pindai pita MRZ dalam kondisi redup, miring, atau terkena pantulan cahaya pada laminasi (memicu salah baca `O`/`0` atau `1`/`I`).
   - Pastikan validasi *checksum* MRZ langsung menolak input buruk sebelum membuang waktu mencoba *handshake* BAC/PACE.
4. **Putus Jaringan & Sinkronisasi Log Backend:**
   - Matikan koneksi internet tepat sebelum pengiriman data hasil baca ke backend. Pastikan *error handling* dan *retry* aman.
   - Cocokkan timestamp `threadtime` dari `full_logcat.txt` di HP dengan log server di VM (`middleware.log`, `tx-worker.log`) dan monitor QrypScan.