const BASE_URL = "https://blynk.cloud/external/api";

// Elemen UI
const tempValue = document.getElementById("tempValue");
const tempBar = document.getElementById("tempBar");
const tempState = document.getElementById("tempState");
const waterValue = document.getElementById("waterValue");
const waterBar = document.getElementById("waterBar");
const waterHint = document.getElementById("waterHint");
const fireStatus = document.getElementById("fireStatus");
const fireSub = document.getElementById("fireSub");
const pumpStatus = document.getElementById("pumpStatus");
const alarmSub = document.getElementById("alarmSub");
const alertBanner = document.getElementById("alertBanner");
const alertTime = document.getElementById("alertTime");
const connDot = document.getElementById("connDot");
const connText = document.getElementById("connText");
const lastUpdate = document.getElementById("lastUpdate");
const logList = document.getElementById("logList");

// Sakelar & Audio
const togglePump = document.getElementById("togglePump");
const toggleAlarm = document.getElementById("toggleAlarm");
const rowPump = document.getElementById("rowPump");
const rowAlarm = document.getElementById("rowAlarm");
const pumpModeDesc = document.getElementById("pumpModeDesc");
const alarmModeDesc = document.getElementById("alarmModeDesc");
const audioToggleBtn = document.getElementById("audioToggleBtn");
const audioBtnText = document.getElementById("audioBtnText");
const sirenAudio = document.getElementById("sirenAudio");

// Canvas Grafik Real-Time
const canvas = document.getElementById("liveChart");
const ctx = canvas.getContext("2d");
const MAX_POINTS = 30;
const historyTemp = [];
const historyWater = [];

// State Sinkronisasi & Audio
let lockSyncUntil = 0;
let audioDiizinkan = false;
let fallbackInterval = null;
let audioCtx = null;

let prevApi = null;
let prevPompa = null;
let prevAlarm = null;

function jamSekarang() {
  return new Date().toLocaleTimeString("id-ID", { hour12: false });
}

function tambahLog(pesan) {
  const li = document.createElement("li");
  li.innerHTML = `<span>${pesan}</span><span class="log-time">${jamSekarang()}</span>`;
  logList.prepend(li);
  while (logList.children.length > 20) {
    logList.removeChild(logList.lastChild);
  }
}

/* ====== AUDIO SIRINE (MP3 ASLI + FALLBACK KLAKSON WEB AUDIO) ====== */
function bunyiKlaksonSintetis() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  const now = audioCtx.currentTime;
  const osc1 = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc1.type = "sawtooth";
  osc2.type = "triangle";

  osc1.frequency.setValueAtTime(140, now);
  osc1.frequency.exponentialRampToValueAtTime(215, now + 0.35);
  osc1.frequency.exponentialRampToValueAtTime(165, now + 0.85);

  osc2.frequency.setValueAtTime(280, now);
  osc2.frequency.exponentialRampToValueAtTime(430, now + 0.35);
  osc2.frequency.exponentialRampToValueAtTime(330, now + 0.85);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
  gain.gain.setValueAtTime(0.18, now + 0.72);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);

  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(audioCtx.destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 0.9);
  osc2.stop(now + 0.9);
}

function mulaiSirineWeb() {
  if (!audioDiizinkan) return;
  if (sirenAudio.paused) {
    sirenAudio.play().catch(() => {
      // Jika file sirine.mp3 belum ditaruh di folder, pakai klakson sintetis
      if (!fallbackInterval) {
        bunyiKlaksonSintetis();
        fallbackInterval = setInterval(bunyiKlaksonSintetis, 1300);
      }
    });
  }
}

function hentikanSirineWeb() {
  if (!sirenAudio.paused) {
    sirenAudio.pause();
    sirenAudio.currentTime = 0;
  }
  if (fallbackInterval) {
    clearInterval(fallbackInterval);
    fallbackInterval = null;
  }
}

audioToggleBtn.addEventListener("click", () => {
  audioDiizinkan = !audioDiizinkan;
  audioToggleBtn.classList.toggle("active", audioDiizinkan);
  audioBtnText.textContent = audioDiizinkan ? "Sirine Web: ON" : "Sirine Web: OFF";

  if (audioDiizinkan) {
    tambahLog("Audio sirine web diaktifkan.");
    if (prevAlarm === 1) mulaiSirineWeb();
  } else {
    hentikanSirineWeb();
    tambahLog("Audio sirine web dinonaktifkan.");
  }
});

/* ====== GRAFIK MONOKROM REAL-TIME (CANVAS) ====== */
function gambarGrafik() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;

  ctx.clearRect(0, 0, w, h);

  // Garis grid horizontal (0, 25, 50, 75, 100)
  ctx.font = "11px ui-monospace, monospace";
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;

  for (let v = 0; v <= 100; v += 25) {
    const y = padT + chartH - (v / 100) * chartH;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(String(v), 4, y + 4);
  }

  function gambarGaris(dataArr, dashed, fillAlpha) {
    if (dataArr.length < 2) return;
    const stepX = chartW / (MAX_POINTS - 1);
    const startOffset = (MAX_POINTS - dataArr.length) * stepX;

    ctx.save();
    ctx.beginPath();
    dataArr.forEach((val, i) => {
      const clamped = Math.min(Math.max(val, 0), 100);
      const x = padL + startOffset + i * stepX;
      const y = padT + chartH - (clamped / 100) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    ctx.strokeStyle = dashed ? "rgba(255,255,255,0.55)" : "#ffffff";
    ctx.lineWidth = dashed ? 1.8 : 2.4;
    if (dashed) ctx.setLineDash([6, 5]);
    ctx.stroke();

    if (fillAlpha > 0) {
      ctx.setLineDash([]);
      const lastX = padL + startOffset + (dataArr.length - 1) * stepX;
      const firstX = padL + startOffset;
      ctx.lineTo(lastX, padT + chartH);
      ctx.lineTo(firstX, padT + chartH);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
      grad.addColorStop(0, `rgba(255,255,255,${fillAlpha})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  gambarGaris(historyWater, true, 0.05);
  gambarGaris(historyTemp, false, 0.16);
}

/* ====== SINKRONISASI DATA BLYNK CLOUD ====== */
async function ambilDataBlynk() {
  try {
    const [dataRes, onlineRes] = await Promise.all([
      fetch(`${BASE_URL}/get?token=${BLYNK_TOKEN}&V0&V1&V2&V3&V4&V5`),
      fetch(`${BASE_URL}/isHardwareConnected?token=${BLYNK_TOKEN}`)
    ]);

    const data = await dataRes.json();
    const isOnline = await onlineRes.json();

    connDot.className = isOnline ? "pulse-dot online" : "pulse-dot offline";
    connText.textContent = isOnline ? "NodeMCU Online" : "NodeMCU Offline";

    const suhu = Number(data.V0 ?? 0);
    const air = Number(data.V1 ?? 0);
    const api = Number(data.V2 ?? 0);
    const pompa = Number(data.V3 ?? 0);
    const swPompa = Number(data.V4 ?? 0);
    const swAlarm = Number(data.V5 ?? 0);

    // Update Suhu
    tempValue.innerHTML = `${suhu.toFixed(1)}<span class="unit">°C</span>`;
    tempBar.style.width = `${Math.min(Math.max(suhu, 0), 100)}%`;
    tempState.textContent = suhu >= 45 ? "OVERHEAT" : "Normal";

    // Update Air Tangki
    waterValue.innerHTML = `${air}<span class="unit">%</span>`;
    waterBar.style.width = `${Math.min(Math.max(air, 0), 100)}%`;
    waterHint.textContent = air < 15 ? "KRITIS (<15%)" : "Cukup";

    // Update Sensor Api
    if (api === 1) {
      fireStatus.textContent = "API TERDETEKSI";
      fireStatus.className = "state-box active-solid";
      fireSub.textContent = "Bahaya Aktif";
      alertBanner.classList.add("active");
      alertTime.textContent = jamSekarang();
    } else {
      fireStatus.textContent = "AMAN";
      fireStatus.className = "state-box";
      fireSub.textContent = "Standby";
      alertBanner.classList.remove("active");
    }

    // Update Status Pompa & Alarm
    if (pompa === 1) {
      pumpStatus.textContent = "POMPA MENYALA";
      pumpStatus.className = "state-box active-solid";
    } else {
      pumpStatus.textContent = "POMPA MATI";
      pumpStatus.className = "state-box";
    }

    alarmSub.textContent = swAlarm === 1 ? "Sirine Aktif" : "Diam";

    // Sinkronkan posisi sakelar Web jika sedang tidak dalam masa cooldown klik
    if (Date.now() > lockSyncUntil) {
      togglePump.checked = swPompa === 1;
      toggleAlarm.checked = swAlarm === 1;
      rowPump.classList.toggle("is-on", swPompa === 1);
      rowAlarm.classList.toggle("is-on", swAlarm === 1);
      pumpModeDesc.textContent = swPompa === 1 ? "AKTIF — Geser OFF untuk mematikan" : "MATI — Siaga";
      alarmModeDesc.textContent = swAlarm === 1 ? "BERBUNYI — Geser OFF untuk membungkam" : "DIAM — Siaga";
    }

    // Kontrol Sirine MP3 di Web mengikuti status Alarm nyata
    if (swAlarm === 1) {
      mulaiSirineWeb();
    } else {
      hentikanSirineWeb();
    }

    // Catat perubahan ke Log Aktivitas
    if (prevApi !== null && api !== prevApi) {
      tambahLog(api === 1 ? "DARURAT: Sensor mendeteksi nyala api!" : "Sensor api kembali ke kondisi aman.");
    }
    if (prevPompa !== null && pompa !== prevPompa) {
      tambahLog(pompa === 1 ? "Pompa sprinkler MENYALA." : "Pompa sprinkler DIMATIKAN.");
    }
    if (prevAlarm !== null && swAlarm !== prevAlarm) {
      tambahLog(swAlarm === 1 ? "Alarm sirine & LED darurat AKTIF." : "Alarm sirine & LED darurat DIAM.");
    }
    prevApi = api;
    prevPompa = pompa;
    prevAlarm = swAlarm;

    // Push ke Grafik Real-Time
    historyTemp.push(suhu);
    historyWater.push(air);
    if (historyTemp.length > MAX_POINTS) historyTemp.shift();
    if (historyWater.length > MAX_POINTS) historyWater.shift();
    gambarGrafik();

    lastUpdate.textContent = `Sinkronisasi: ${jamSekarang()}`;
  } catch (err) {
    connDot.className = "pulse-dot offline";
    connText.textContent = "API Error";
  }
}

async function kirimSwitch(pin, nilai, namaLabel) {
  lockSyncUntil = Date.now() + 2600;
  try {
    await fetch(`${BASE_URL}/update?token=${BLYNK_TOKEN}&${pin}=${nilai}`);
    tambahLog(`Perintah Web: ${namaLabel} diatur ke ${nilai === 1 ? "ON" : "OFF"}.`);
  } catch (err) {
    tambahLog(`Gagal mengirim perintah ${namaLabel}.`);
  }
}

togglePump.addEventListener("change", (e) => {
  const val = e.target.checked ? 1 : 0;
  rowPump.classList.toggle("is-on", val === 1);
  pumpModeDesc.textContent = val === 1 ? "Mengaktifkan pompa..." : "Mematikan pompa...";
  kirimSwitch("V4", val, "Pompa Sprinkler");
});

toggleAlarm.addEventListener("change", (e) => {
  const val = e.target.checked ? 1 : 0;
  rowAlarm.classList.toggle("is-on", val === 1);
  alarmModeDesc.textContent = val === 1 ? "Mengaktifkan sirine..." : "Membungkam sirine...";
  kirimSwitch("V5", val, "Alarm Darurat");
});

window.addEventListener("resize", gambarGrafik);

tambahLog("Dashboard FireGuard siap. Menghubungkan ke Blynk Cloud...");
ambilDataBlynk();
setInterval(ambilDataBlynk, 1500);