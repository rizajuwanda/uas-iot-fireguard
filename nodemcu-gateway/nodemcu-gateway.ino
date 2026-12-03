#include "secrets.h"

#define BLYNK_PRINT Serial

#include <ESP8266WiFi.h>
#include <BlynkSimpleEsp8266.h>
#include <SoftwareSerial.h>

SoftwareSerial unoSerial(D6, D5); // RX = D6 (dari D7 UNO), TX = D5 (ke D0 UNO)

unsigned long waktuPerintahTerakhir = 0;
unsigned long waktuNotifApiTerakhir = 0;
unsigned long waktuNotifAirTerakhir = 0;
const unsigned long JEDA_NOTIF_MS = 60000; // Batas laju notifikasi (maks 1x per 60 detik)

int terakhirV4 = -1;
int terakhirV5 = -1;

BLYNK_CONNECTED() {
  Blynk.virtualWrite(V4, 0);
  Blynk.virtualWrite(V5, 0);
}

BLYNK_WRITE(V4) {
  int val = param.asInt();
  terakhirV4 = val;
  waktuPerintahTerakhir = millis();
  unoSerial.print("P,");
  unoSerial.println(val);
}

BLYNK_WRITE(V5) {
  int val = param.asInt();
  terakhirV5 = val;
  waktuPerintahTerakhir = millis();
  unoSerial.print("A,");
  unoSerial.println(val);
}

void setup() {
  Serial.begin(9600);
  unoSerial.begin(9600);
  unoSerial.setTimeout(50);

  Blynk.begin(BLYNK_AUTH_TOKEN, WIFI_SSID, WIFI_PASS);
}

void loop() {
  Blynk.run();

  if (unoSerial.available() > 0) {
    String data = unoSerial.readStringUntil('\n');
    data.trim();

    int k1 = data.indexOf(',');
    int k2 = data.indexOf(',', k1 + 1);
    int k3 = data.indexOf(',', k2 + 1);
    int k4 = data.indexOf(',', k3 + 1);
    int k5 = data.indexOf(',', k4 + 1);

    if (k1 > 0 && k2 > k1 && k3 > k2 && k4 > k3 && k5 > k4) {
      float suhu     = data.substring(0, k1).toFloat();
      int api        = data.substring(k1 + 1, k2).toInt();
      int air        = data.substring(k2 + 1, k3).toInt();
      int pompa      = data.substring(k3 + 1, k4).toInt();
      int alarm      = data.substring(k4 + 1, k5).toInt();
      int sensorErr  = data.substring(k5 + 1).toInt();

      // Bentuk paket JSON dengan identitas perangkat (Network Layer)
      char jsonPayload[160];
      snprintf(
        jsonPayload,
        sizeof(jsonPayload),
        "{\"device_id\":\"%s\",\"suhu\":%.1f,\"air\":%d,\"api\":%d,\"pompa\":%d,\"alarm\":%d,\"sensor_err\":%d}",
        DEVICE_ID, suhu, air, api, pompa, alarm, sensorErr
      );
      Serial.println(jsonPayload);

      // Kirim telemetri ke Blynk Cloud
      Blynk.virtualWrite(V0, suhu);
      Blynk.virtualWrite(V1, air);
      Blynk.virtualWrite(V2, api);
      Blynk.virtualWrite(V3, pompa);

      if (millis() - waktuPerintahTerakhir > 2000) {
        if (pompa != terakhirV4) {
          Blynk.virtualWrite(V4, pompa);
          terakhirV4 = pompa;
        }
        if (alarm != terakhirV5) {
          Blynk.virtualWrite(V5, alarm);
          terakhirV5 = alarm;
        }
      }

      // Notifikasi Darurat Kebakaran dengan Batas Laju (Rate Limit)
      if (api == 1 && (millis() - waktuNotifApiTerakhir > JEDA_NOTIF_MS || waktuNotifApiTerakhir == 0)) {
        Blynk.logEvent("kebakaran", "BAHAYA! Api terdeteksi pada perangkat " DEVICE_ID);
        waktuNotifApiTerakhir = millis();
      }

      // Notifikasi Air Tangki Menipis (< 15%) dengan Batas Laju
      if (air < 15 && (millis() - waktuNotifAirTerakhir > JEDA_NOTIF_MS || waktuNotifAirTerakhir == 0)) {
        Blynk.logEvent("air_habis", "Peringatan: Sisa air tandon kurang dari 15%!");
        waktuNotifAirTerakhir = millis();
      }
    }
  }
}