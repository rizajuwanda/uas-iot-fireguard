#include <SevSeg.h>
#include <DHT.h>
#include <SoftwareSerial.h>

#define FLAME_PIN      2
#define DHT_PIN        3
#define RELAY_PIN      4    // Active-LOW (LOW = pompa menyala)
#define LED_PIN        5    // LED Merah
#define BUZZER_PIN     6    // Active Buzzer (Active-LOW)
#define TX_NODEMCU_PIN 7    // Kirim data ke pin D6 NodeMCU
#define WATER_PIN      A0   // Pin S Water Level Sensor

#define DHTTYPE DHT11
DHT dht(DHT_PIN, DHTTYPE);
SevSeg sevseg;
SoftwareSerial espSerial(-1, TX_NODEMCU_PIN);

// Ambang suhu dengan histeresis (nyala >= 45.0 C, mati <= 42.0 C)
const float SUHU_ON  = 45.0;
const float SUHU_OFF = 42.0;

// Filter rata-rata bergerak (Moving Average) 5 sampel untuk Water Level
const int JUMLAH_SAMPEL = 5;
int bufferAir[JUMLAH_SAMPEL];
int indeksAir = 0;
bool bufferPenuh = false;

unsigned long waktuSensorTerakhir = 0;
float suhu = 28.0;
bool suhuTinggi = false;
bool adaApi = false;
int persenAir = 0;
bool tampilkanLevelAir = false;

// Penanganan gangguan sensor tidak valid
int gagalBacaDht = 0;
bool sensorError = false;

// Status & Override 2 Arah
bool bahayaSebelumnya = false;
bool pompaAktif = false;
bool alarmAktif = false;
bool paksaNyalaPompa = false;
bool paksaNyalaAlarm = false;
bool paksaMatiPompa = false;
bool paksaMatiAlarm = false;

String bufferPerintah = "";

int hitungRataRataAir(int nilaiBaru) {
  bufferAir[indeksAir] = nilaiBaru;
  indeksAir = (indeksAir + 1) % JUMLAH_SAMPEL;
  if (indeksAir == 0) bufferPenuh = true;

  int total = 0;
  int pembagi = bufferPenuh ? JUMLAH_SAMPEL : indeksAir;
  for (int i = 0; i < pembagi; i++) {
    total += bufferAir[i];
  }
  return total / pembagi;
}

void setup() {
  Serial.begin(9600);    // Pin D0 (RX) terima perintah dari D5 NodeMCU
  espSerial.begin(9600); // Pin D7 (TX) kirim data ke D6 NodeMCU
  dht.begin();

  pinMode(FLAME_PIN, INPUT);
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  digitalWrite(RELAY_PIN, HIGH);
  digitalWrite(LED_PIN, LOW);
  digitalWrite(BUZZER_PIN, HIGH);

  byte numDigits = 4;
  byte digitPins[] = {A2, A3, A4, A5};
  byte segmentPins[] = {8, 9, 10, 11, 12, 13, A1, 255};
  sevseg.begin(COMMON_ANODE, numDigits, digitPins, segmentPins, false);
  sevseg.setBrightness(90);
}

void kirimDataKeNodeMCU() {
  // Format CSV: "suhu,api,air,pompa,alarm,sensorError"
  espSerial.print(suhu, 1);
  espSerial.print(',');
  espSerial.print(adaApi ? 1 : 0);
  espSerial.print(',');
  espSerial.print(persenAir);
  espSerial.print(',');
  espSerial.print(pompaAktif ? 1 : 0);
  espSerial.print(',');
  espSerial.print(alarmAktif ? 1 : 0);
  espSerial.print(',');
  espSerial.println(sensorError ? 1 : 0);
}

void terapkanRelay() {
  digitalWrite(RELAY_PIN, pompaAktif ? LOW : HIGH);
}

void updateSirineDanLED() {
  if (!alarmAktif) {
    digitalWrite(BUZZER_PIN, HIGH);
    digitalWrite(LED_PIN, LOW);
    return;
  }
  unsigned long fase = millis() % 1300;
  bool bunyi = (fase < 850);
  digitalWrite(BUZZER_PIN, bunyi ? LOW : HIGH);
  digitalWrite(LED_PIN, bunyi ? HIGH : LOW);
}

void prosesPerintah(String cmd) {
  cmd.trim();
  bool kondisiBahaya = (adaApi || suhuTinggi);

  if (cmd == "P,1") {
    paksaMatiPompa = false;
    if (!kondisiBahaya) paksaNyalaPompa = true;
    pompaAktif = true;
    terapkanRelay();
    kirimDataKeNodeMCU();
  } else if (cmd == "P,0") {
    paksaNyalaPompa = false;
    if (kondisiBahaya) paksaMatiPompa = true;
    pompaAktif = false;
    terapkanRelay();
    kirimDataKeNodeMCU();
  } else if (cmd == "A,1") {
    paksaMatiAlarm = false;
    if (!kondisiBahaya) paksaNyalaAlarm = true;
    alarmAktif = true;
    kirimDataKeNodeMCU();
  } else if (cmd == "A,0") {
    paksaNyalaAlarm = false;
    if (kondisiBahaya) paksaMatiAlarm = true;
    alarmAktif = false;
    kirimDataKeNodeMCU();
  }
}

void bacaSerialNonBlocking() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n') {
      prosesPerintah(bufferPerintah);
      bufferPerintah = "";
    } else if (c != '\r') {
      bufferPerintah += c;
      if (bufferPerintah.length() > 20) bufferPerintah = "";
    }
  }
}

void loop() {
  bacaSerialNonBlocking();
  updateSirineDanLED();

  if (millis() - waktuSensorTerakhir >= 1500) {
    waktuSensorTerakhir = millis();

    // 1. Validasi & Filter DHT11 (buang nilai NaN atau di luar rentang 0-85 C)
    float bacaSuhu = dht.readTemperature();
    if (isnan(bacaSuhu) || bacaSuhu < 0.0 || bacaSuhu > 85.0) {
      gagalBacaDht++;
      if (gagalBacaDht >= 3) {
        sensorError = true;
      }
    } else {
      gagalBacaDht = 0;
      sensorError = false;
      suhu = bacaSuhu;
    }

    // Evaluasi Histeresis Suhu
    if (suhu >= SUHU_ON) {
      suhuTinggi = true;
    } else if (suhu <= SUHU_OFF) {
      suhuTinggi = false;
    }

    // 2. Baca Flame Sensor (LOW = ada api)
    adaApi = (digitalRead(FLAME_PIN) == LOW);

    // 3. Baca Water Level Sensor dengan Moving Average 5 sampel
    int nilaiMentahAir = analogRead(WATER_PIN);
    int nilaiTersaring = hitungRataRataAir(nilaiMentahAir);
    persenAir = map(nilaiTersaring, 0, 650, 0, 100);
    persenAir = constrain(persenAir, 0, 100);

    bool kondisiBahaya = (adaApi || suhuTinggi);

    if (kondisiBahaya && !bahayaSebelumnya) {
      paksaMatiPompa = false;
      paksaMatiAlarm = false;
      pompaAktif = true;
      alarmAktif = true;
    } else if (!kondisiBahaya && bahayaSebelumnya) {
      paksaMatiPompa = false;
      paksaMatiAlarm = false;
      pompaAktif = paksaNyalaPompa;
      alarmAktif = paksaNyalaAlarm;
    } else if (kondisiBahaya) {
      pompaAktif = !paksaMatiPompa;
      alarmAktif = !paksaMatiAlarm;
    } else {
      pompaAktif = paksaNyalaPompa;
      alarmAktif = paksaNyalaAlarm;
    }

    bahayaSebelumnya = kondisiBahaya;
    terapkanRelay();

    // Tampilan Lokal 7-Segment (Prioritas: FIRE -> ERR -> MAN -> Suhu/Air)
    if (kondisiBahaya && (pompaAktif || alarmAktif)) {
      sevseg.setChars("FIRE");
    } else if (sensorError) {
      sevseg.setChars("ERR ");
    } else if (paksaNyalaPompa || paksaNyalaAlarm) {
      sevseg.setChars("MAN ");
    } else {
      char tampilan[5];
      if (tampilkanLevelAir) {
        snprintf(tampilan, sizeof(tampilan), "L%3d", persenAir);
      } else {
        snprintf(tampilan, sizeof(tampilan), "%2d C", (int)suhu);
      }
      sevseg.setChars(tampilan);
      tampilkanLevelAir = !tampilkanLevelAir;
    }

    kirimDataKeNodeMCU();
  }

  sevseg.refreshDisplay();
}