// ---------------------------------------------------------------------
// Hearing Tracker frontend
// ---------------------------------------------------------------------

const FREQUENCIES = [250, 500, 1000, 2000, 4000, 8000]; // standard audiometric bands
const DB_MIN = -80; // slider = 0  -> quietest testable level
const DB_MAX = 0;   // slider = 100 -> loudest testable level
const NO_RESPONSE_DB = 5; // sentinel: couldn't hear it even at max output

let audioCtx = null;
let osc = null, gainNode = null, pannerNode = null;

let queue = [];          // [{ear, freq}, ...]
let stepIndex = 0;
let results = [];        // [{ear, frequency_hz, threshold_db}, ...]
let sessionMeta = {};    // notes + symptom ratings, captured at test start

// ---------------------------------------------------------------------
// Tab switching
// ---------------------------------------------------------------------
document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => { t.classList.remove("active"); t.setAttribute("aria-selected", "false"); });
    tab.classList.add("active");
    tab.setAttribute("aria-selected", "true");
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    document.getElementById(`view-${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "history") loadHistory();
  });
});

// ---------------------------------------------------------------------
// Symptom sliders live readout
// ---------------------------------------------------------------------
["tinnitus", "vertigo", "fullness"].forEach(key => {
  const input = document.getElementById(`sym-${key}`);
  const out = document.getElementById(`sym-${key}-out`);
  input.addEventListener("input", () => out.textContent = input.value);
});

// ---------------------------------------------------------------------
// Audio helpers
// ---------------------------------------------------------------------
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function dbFromSlider(sliderVal) {
  return DB_MIN + (sliderVal / 100) * (DB_MAX - DB_MIN);
}

function gainFromDb(db) {
  return Math.pow(10, db / 20);
}

function stopTone() {
  if (osc) {
    try { osc.stop(); } catch (e) {}
    osc.disconnect();
    osc = null;
  }
  if (gainNode) { gainNode.disconnect(); gainNode = null; }
  if (pannerNode) { pannerNode.disconnect(); pannerNode = null; }
}

function playTone(freq, ear, db) {
  stopTone();
  const ctx = ensureAudio();
  osc = ctx.createOscillator();
  gainNode = ctx.createGain();
  pannerNode = ctx.createStereoPanner();

  osc.type = "sine";
  osc.frequency.value = freq;
  pannerNode.pan.value = ear === "left" ? -1 : 1;
  gainNode.gain.value = gainFromDb(db);

  osc.connect(gainNode).connect(pannerNode).connect(ctx.destination);
  osc.start();
}

function updateToneGain(db) {
  if (gainNode) {
    gainNode.gain.setTargetAtTime(gainFromDb(db), audioCtx.currentTime, 0.01);
  }
}

// Sanity-check tone, both ears, fixed comfortable level
document.getElementById("test-tone-btn").addEventListener("click", () => {
  const ctx = ensureAudio();
  stopTone();
  osc = ctx.createOscillator();
  gainNode = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = 1000;
  gainNode.gain.value = gainFromDb(-20);
  osc.connect(gainNode).connect(ctx.destination);
  osc.start();
  setTimeout(stopTone, 1200);
});

// ---------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------
document.getElementById("start-test-btn").addEventListener("click", () => {
  sessionMeta = {
    notes: document.getElementById("session-notes").value.trim() || null,
    symptom_tinnitus: parseInt(document.getElementById("sym-tinnitus").value, 10),
    symptom_vertigo: parseInt(document.getElementById("sym-vertigo").value, 10),
    symptom_fullness: parseInt(document.getElementById("sym-fullness").value, 10),
  };

  queue = [];
  ["left", "right"].forEach(ear => FREQUENCIES.forEach(freq => queue.push({ ear, freq })));
  stepIndex = 0;
  results = [];

  document.getElementById("setup").classList.add("hidden");
  document.getElementById("complete").classList.add("hidden");
  document.getElementById("runner").classList.remove("hidden");

  ensureAudio();
  loadStep();
});

function loadStep() {
  const step = queue[stepIndex];
  const slider = document.getElementById("level-slider");
  slider.value = 70;

  document.getElementById("ear-label").textContent = step.ear === "left" ? "LEFT EAR" : "RIGHT EAR";
  const dot = document.getElementById("ear-dot");
  dot.className = "ear-dot " + step.ear;
  document.getElementById("freq-value").textContent = step.freq;
  document.getElementById("progress-text").textContent = `${stepIndex + 1} / ${queue.length}`;
  document.getElementById("progress-fill").style.width = `${(stepIndex / queue.length) * 100}%`;

  const db = dbFromSlider(slider.value);
  document.getElementById("db-value").textContent = db.toFixed(1);
  playTone(step.freq, step.ear, db);
}

document.getElementById("level-slider").addEventListener("input", (e) => {
  const db = dbFromSlider(e.target.value);
  document.getElementById("db-value").textContent = db.toFixed(1);
  updateToneGain(db);
});

document.getElementById("replay-btn").addEventListener("click", () => {
  const step = queue[stepIndex];
  const db = dbFromSlider(document.getElementById("level-slider").value);
  playTone(step.freq, step.ear, db);
});

document.getElementById("lock-btn").addEventListener("click", () => {
  const step = queue[stepIndex];
  const db = dbFromSlider(document.getElementById("level-slider").value);
  results.push({ ear: step.ear, frequency_hz: step.freq, threshold_db: db });
  advanceStep();
});

document.getElementById("cant-hear-btn").addEventListener("click", () => {
  const step = queue[stepIndex];
  results.push({ ear: step.ear, frequency_hz: step.freq, threshold_db: NO_RESPONSE_DB });
  advanceStep();
});

function advanceStep() {
  stepIndex += 1;
  if (stepIndex >= queue.length) {
    stopTone();
    document.getElementById("runner").classList.add("hidden");
    showComplete();
  } else {
    loadStep();
  }
}

function showComplete() {
  document.getElementById("progress-fill").style.width = "100%";
  const grid = document.getElementById("complete-summary");
  grid.innerHTML = "";
  results.forEach(r => {
    const cell = document.createElement("div");
    cell.className = `summary-cell ${r.ear}`;
    const label = r.threshold_db === NO_RESPONSE_DB ? "no response" : `${r.threshold_db.toFixed(1)} dB`;
    cell.innerHTML = `<span class="freq">${r.ear[0].toUpperCase()} · ${r.frequency_hz}Hz</span><span class="val">${label}</span>`;
    grid.appendChild(cell);
  });
  document.getElementById("complete").classList.remove("hidden");
}

document.getElementById("discard-btn").addEventListener("click", () => {
  document.getElementById("complete").classList.add("hidden");
  document.getElementById("setup").classList.remove("hidden");
  document.getElementById("session-notes").value = "";
});

document.getElementById("save-btn").addEventListener("click", async () => {
  const payload = { ...sessionMeta, results };
  const btn = document.getElementById("save-btn");
  btn.textContent = "Saving…";
  btn.disabled = true;
  try {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await res.text());
    document.getElementById("complete").classList.add("hidden");
    document.getElementById("setup").classList.remove("hidden");
    document.getElementById("session-notes").value = "";
    ["tinnitus", "vertigo", "fullness"].forEach(key => {
      document.getElementById(`sym-${key}`).value = 0;
      document.getElementById(`sym-${key}-out`).textContent = "0";
    });
    // jump to history so the save is visible
    document.querySelector('.tab[data-tab="history"]').click();
  } catch (err) {
    alert("Couldn't save session: " + err.message);
  } finally {
    btn.textContent = "Save session";
    btn.disabled = false;
  }
});

// ---------------------------------------------------------------------
// History view
// ---------------------------------------------------------------------
let chart = null;
let sessionsCache = [];

async function loadHistory() {
  const res = await fetch("/api/sessions");
  sessionsCache = await res.json();
  populateFreqFilter();
  renderChart();
  renderSessionList();
}

function populateFreqFilter() {
  const select = document.getElementById("freq-filter");
  if (select.dataset.populated) return;
  FREQUENCIES.forEach(f => {
    const opt = document.createElement("option");
    opt.value = f;
    opt.textContent = `${f} Hz`;
    select.appendChild(opt);
  });
  select.value = "1000";
  select.dataset.populated = "true";
  select.addEventListener("change", renderChart);
}

function renderChart() {
  const freq = parseInt(document.getElementById("freq-filter").value || "1000", 10);
  const sorted = [...sessionsCache].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const labels = [];
  const leftData = [];
  const rightData = [];

  sorted.forEach(s => {
    const l = s.results.find(r => r.ear === "left" && r.frequency_hz === freq);
    const r = s.results.find(r => r.ear === "right" && r.frequency_hz === freq);
    if (!l && !r) return;
    labels.push(new Date(s.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
    leftData.push(l ? l.threshold_db : null);
    rightData.push(r ? r.threshold_db : null);
  });

  const ctx = document.getElementById("trend-chart").getContext("2d");
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Left ear",
          data: leftData,
          borderColor: "#4FC3E0",
          backgroundColor: "#4FC3E0",
          spanGaps: true,
          tension: 0.25,
        },
        {
          label: "Right ear",
          data: rightData,
          borderColor: "#EA6E56",
          backgroundColor: "#EA6E56",
          spanGaps: true,
          tension: 0.25,
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          reverse: false,
          // Fixed to the test's actual range (-60 to 0 dB, plus the
          // +5 "no response" sentinel) so the axis doesn't rescale
          // between sessions and small changes don't look exaggerated.
          min: DB_MIN - 5,
          max: NO_RESPONSE_DB + 5,
          title: { display: true, text: "Threshold (dB, lower = better)", color: "#8C9BA5" },
          ticks: { color: "#8C9BA5" },
          grid: { color: "#2A353D" },
        },
        x: {
          ticks: { color: "#8C9BA5" },
          grid: { color: "#2A353D" },
        },
      },
      plugins: {
        legend: { labels: { color: "#E9EEF1" } },
      },
    },
  });
}

function renderSessionList() {
  const list = document.getElementById("session-list");
  list.innerHTML = "";
  if (sessionsCache.length === 0) {
    list.innerHTML = '<p class="hint">No sessions yet — run your first test.</p>';
    return;
  }
  sessionsCache.forEach(s => {
    const div = document.createElement("div");
    div.className = "session-item";
    const date = new Date(s.timestamp).toLocaleString(undefined, {
      month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
    });
    const leftAvg = avg(s.results.filter(r => r.ear === "left").map(r => r.threshold_db));
    const rightAvg = avg(s.results.filter(r => r.ear === "right").map(r => r.threshold_db));
    div.innerHTML = `
      <div class="session-top">
        <span class="session-date">${date}</span>
        <button class="session-del" data-id="${s.id}">delete</button>
      </div>
      ${s.notes ? `<div class="session-notes">${escapeHtml(s.notes)}</div>` : ""}
      <div class="session-meta">
        <span class="left-tag">L avg ${leftAvg}</span>
        <span class="right-tag">R avg ${rightAvg}</span>
        ${s.symptom_vertigo != null ? `<span>vertigo ${s.symptom_vertigo}/10</span>` : ""}
        ${s.symptom_tinnitus != null ? `<span>tinnitus ${s.symptom_tinnitus}/10</span>` : ""}
        ${s.symptom_fullness != null ? `<span>fullness ${s.symptom_fullness}/10</span>` : ""}
      </div>
    `;
    list.appendChild(div);
  });

  document.querySelectorAll(".session-del").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this session? This can't be undone.")) return;
      await fetch(`/api/sessions/${btn.dataset.id}`, { method: "DELETE" });
      loadHistory();
    });
  });
}

function avg(arr) {
  if (arr.length === 0) return "–";
  return (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
