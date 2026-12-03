# FireGuard IoT — Sistem Deteksi Kebakaran & Kontrol Sprinkler Otomatis

Proyek Ujian Akhir Semester (UAS) Mata Kuliah **Internet of Things**  
Program Studi Teknologi Informasi, Fakultas Teknik, Universitas Teuku Umar (Semester Ganjil 2026/2027)

## Identitas Kelompok
- **Kelompok:** [4]
- **Perangkat / Device ID:** `FG-UTU-01`
- **Anggota Kelompok & Pembagian Tugas:**
  1. **Riza Juwanda** (2505903040063) — Integrasi Sistem, Pemrograman Arduino & NodeMCU, Web Dashboard, Sensor Perception Layer, Konfigurasi Cloud Blynk
  2. **Ella Selpira** (2505903040052) — Perakitan Maket Rumah,Pengujian
  3. **Nuvia Asra** (2505903040067) — Penyusunan Laporan & Perakitan Maket Rumah
  4. **Tasya Aulidia** (2505903040068) — Dokumentasi,Pengujian,Video Demo & Perakitan Maket Rumah
  5. **Nadia Umayra** (2505903040032) — Pengujian,Alat Pembanding & Perakitan Maket Rumah

## Arsitektur Empat Lapisan IoT
1. **Perception Layer:** Arduino UNO membaca **Flame Sensor** (digital), **DHT11** (suhu ruangan), dan **Water Level Sensor** (analog ADC `0–650` $\rightarrow$ `0–100%`), serta menggerakkan **Relay + Mini Water Pump**, **Active Buzzer**, **LED Merah**, dan **4-Digit 7-Segment**.
2. **Network Layer:** Komunikasi Serial UART (`9600 baud`) antara Arduino UNO dan **NodeMCU ESP8266** (dilengkapi pembagi tegangan $3 \times 1\text{ k}\Omega$ untuk level shifting $5\text{V} \rightarrow 3,3\text{V}$), lalu dikirim via Wi-Fi menggunakan protokol **HTTPS REST API** dan format **JSON** bermuatan `device_id`.
3. **Processing Layer:** Pemrosesan *edge* di Arduino UNO (tetap aktif tanpa internet), mencakup *moving average* 5 sampel pada pembacaan air, validasi data sensor tidak valid (`ERR`), histeresis suhu ($\ge 45^\circ\text{C}$ aktif, $\le 42^\circ\text{C}$ mati), serta pembatasan laju notifikasi darurat (*rate limit* 60 detik).
4. **Application Layer:** Pemantauan jarak jauh melalui aplikasi **Blynk IoT** (notifikasi *push* darurat & tombol kontrol) serta **Web Dashboard Monochrome Glassmorphism** yang mendukung grafik *real-time*, log aktivitas, sirine audio, dan *override* 2 arah.

## Penggunaan Pin Perangkat Keras

### Arduino UNO R3
| Pin Arduino | Komponen | Keterangan |
| :--- | :--- | :--- |
| `D0` (RX) | Pin `D5` (TX) NodeMCU | Menerima perintah kontrol manual/override (`P,1/0`, `A,1/0`) |
| `D2` | Flame Sensor (`DO`) | Input digital deteksi api (`LOW` = api terdeteksi) |
| `D3` | Sensor DHT11 (`DATA`) | Input suhu ruangan ($^\circ\text{C}$) |
| `D4` | Modul Relay (`IN`) | Kontrol pompa air mini 5V (*Active-LOW*) |
| `D5` | LED Merah (+ Resistor $1\text{ k}\Omega$) | Indikator visual bahaya |
| `D6` | Active Buzzer (`I/O`) | Alarm suara berdenyut (*Active-LOW*) |
| `D7` (TX) | Pembagi Tegangan $\rightarrow$ `D6` NodeMCU | Kirim data telemetri serial ke NodeMCU |
| `A0` | Water Level Sensor (`S`) | Input analog persentase sisa air tangki |
| `A1` | 7-Segment (Segmen `G`) | Pin segmen tengah layar |
| `A2` – `A5` | 7-Segment (`D1` – `D4`) | Kontrol digit 1 sampai 4 (*Common Anode*) |
| `D8` – `D13` | 7-Segment (`A`, `B`, `C`, `D`, `E`, `F`) | Jalur segmen tampilan lokal |

### NodeMCU ESP8266
| Pin NodeMCU | Koneksi | Keterangan |
| :--- | :--- | :--- |
| `D6` (RX) | Output Pembagi Tegangan dari `D7` UNO | Menerima data sensor pada level aman $3,3\text{V}$ |
| `D5` (TX) | Pin `D0` (RX) Arduino UNO | Mengirim perintah tombol dari Blynk/Web |
| `G` (GND) | Jalur `GND` Breadboard | Ground bersama Arduino UNO & catu daya |

## Library & Atribusi
- **SevSeg** oleh Dean Reading (kontrol 4-digit 7-Segment)
- **DHT sensor library** oleh Adafruit (pembacaan sensor DHT11)
- **Blynk** oleh Volodymyr Shymanskyy (konektivitas IoT Cloud & notifikasi)
- **SoftwareSerial** & **ESP8266WiFi** (bawaan Arduino IDE / ESP8266 Community)

## Cara Menjalankan
1. Salin `nodemcu-gateway/secrets.example.h` menjadi `nodemcu-gateway/secrets.h`, lalu isi `BLYNK_TEMPLATE_ID`, `BLYNK_AUTH_TOKEN`, `WIFI_SSID`, dan `WIFI_PASS`.
2. Salin `web-dashboard/config.example.js` menjadi `web-dashboard/config.js`, lalu isi `BLYNK_TOKEN`.
3. Unggah `arduino-uno/arduino-uno.ino` ke **Arduino UNO** (cabut sementara kabel di pin `D0` saat proses *upload*).
4. Unggah `nodemcu-gateway/nodemcu-gateway.ino` ke **NodeMCU 1.0 (ESP-12E Module)**.
5. Nyalakan kedua papan secara bersamaan dan buka `web-dashboard/index.html` melalui browser atau VS Code Live Server.
