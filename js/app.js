// ============================================================
// OBD Scan Pro — Aplicación principal
// ============================================================
'use strict';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const App = {
  elm: null, transport: null,
  polling: false, pollTimer: null, rotIdx: 0, busy: false,
  gauges: [], chart: null, chartPids: [...DEFAULT_CHART_PIDS],
  liveValues: new Map(), // pid -> valor actual (para la tabla)
  termLog: [],
};

// ---------------------------------------------------------------- Log
function logTerm(dir, text) {
  App.termLog.push({ dir, text, t: new Date() });
  if (App.termLog.length > 400) App.termLog.shift();
  const el = $('#term-log');
  if (el) {
    const d = document.createElement('div');
    d.className = 'term-line term-' + dir;
    d.textContent = (dir === 'tx' ? '→ ' : dir === 'rx' ? '← ' : '· ') + text;
    el.appendChild(d);
    while (el.childNodes.length > 400) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }
}
function setStatus(text, kind = 'info') {
  $('#status-text').textContent = text;
  logTerm('info', text);
}

// ---------------------------------------------------------------- Perfil de vehículo
function setVehicleProfile(key) {
  const p = VEHICLE_PROFILES[key] || VEHICLE_PROFILES.generic;
  App.profileKey = key;
  BRAND_DTC_DB = p.dtcDb;
  BRAND_MODULES = p.modules;
  localStorage.setItem('obd.profile', key);
  const sel = $('#veh-profile'); if (sel && sel.value !== key) sel.value = key;
  const brand = $('#mod-brand'); if (brand) brand.textContent = p.brand === 'Genérico' ? 'tu vehículo (elige marca en Inicio)' : p.brand;
  const hint = $('#fc-mod-hint');
  if (hint) hint.textContent = p.modules.length
    ? `${p.brand}: ${p.modules.map(m => m.name.replace(/\s*\(.*\)/, '')).slice(1, 5).join(', ')}…`
    : 'Elige Hyundai o Toyota para habilitar el escaneo por módulos';
}

// ---------------------------------------------------------------- Conexión
function setConnectedUI(connected) {
  $('#btn-connect').style.display = connected ? 'none' : '';
  $('#btn-disconnect').style.display = connected ? '' : 'none';
  const pill = $('#conn-pill');
  pill.className = 'pill ' + (connected ? 'pill-on' : 'pill-off');
  pill.textContent = connected ? '● CONECTADO' : '○ SIN CONEXIÓN';
  $('#adapter-info').textContent = connected ? `${App.transport.name} · ${App.elm.protocol || '—'} · ${App.elm.voltage || ''}` : '';
  $$('.needs-conn').forEach(b => b.disabled = !connected);
  const ha = $('#home-adapter');
  if (ha) ha.textContent = connected
    ? `Adaptador: ${App.transport.name} · ${App.elm.protocol || 'protocolo pendiente'}`
    : 'Adaptador: sin conexión';
  const hb = $('#btn-connect-home');
  if (hb) hb.textContent = connected ? '✖ Desconectar' : '🔗 Conectar adaptador';
}

// Diagnóstico previo: explica con claridad por qué no se puede conectar,
// en vez de fallar en silencio.
async function preflightBluetooth() {
  if (!window.isSecureContext)
    return 'El Bluetooth del navegador solo funciona en https o en localhost.\n\nAbre la app con "Iniciar OBD Scan Pro.bat" (PC) o desde la dirección https publicada (teléfono), no como archivo suelto.';
  if (!navigator.bluetooth)
    return 'Este navegador no tiene Web Bluetooth.\n\n• En PC: usa Google Chrome o Microsoft Edge.\n• En iPhone: Safari/Chrome no sirven — instala el navegador "Bluefy" (App Store) y abre la app ahí.\n• En Android: usa Chrome normal.';
  // En iPhone/iPad (Bluefy) getAvailability a veces devuelve false aunque el
  // Bluetooth esté encendido: ahí NO se bloquea, se deja intentar igualmente.
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (!isIos) {
    try {
      if (navigator.bluetooth.getAvailability && !(await navigator.bluetooth.getAvailability()))
        return 'Este equipo no tiene Bluetooth disponible.\n\nSi es una PC de escritorio quizá no tenga antena Bluetooth (se soluciona con un adaptador USB Bluetooth). Si es laptop, revisa que el Bluetooth esté encendido en Windows.';
    } catch {}
  }
  return null;
}

async function connect() {
  try {
    const problem = await preflightBluetooth();
    if (problem) { setStatus('No se puede conectar todavía.'); alert('⚠ ' + problem); return; }
    App.transport = new BleTransport();
    App.transport.onDisconnect = () => { stopPolling(); setConnectedUI(false); setStatus('Adaptador desconectado.'); };
    setStatus('Selecciona tu adaptador OBD en la ventana de Bluetooth (suele llamarse "OBDII", "IOS-Vlink" o "vLinker")…');
    await App.transport.connect();
    App.elm = new Elm327(App.transport, logTerm);
    setStatus('Conectado al adaptador. Inicializando…');
    await App.elm.init(s => setStatus(s));
    setConnectedUI(true);
    setStatus(`Listo — ${App.elm.supported.size} sensores (PIDs) soportados por el vehículo.`);
    buildChartPidList();
    startPolling();
    refreshStatusTab();
  } catch (err) {
    try { App.transport?.disconnect(); } catch {}
    setConnectedUI(false);
    const msg = String(err && err.message || err);
    logTerm('info', `Error de conexión [${err && err.name || '?'}]: ${msg}`);
    if (/cancel|user gesture|chooser/i.test(msg) || (err && err.name === 'NotFoundError')) {
      setStatus('Conexión cancelada — no se eligió ningún dispositivo.');
      return;
    }
    setStatus('Error: ' + msg);
    if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError') || /permission|permiso/i.test(msg)) {
      alert('⚠ El navegador no tiene permiso para usar Bluetooth.\n\nEn iPhone: abre Ajustes de iOS → Bluefy → activa "Bluetooth".\nEn Android/PC: acepta el permiso de Bluetooth cuando Chrome lo pida.');
      return;
    }
    if (/^\d+$/.test(msg.trim()) || /unknown|internal/i.test(msg)) {
      // Errores crípticos tipo "2" (típicos de Bluefy en iPhone)
      alert('⚠ No se pudo iniciar la búsqueda Bluetooth (código ' + msg.trim() + ').\n\nLa app ya probó 3 modos de escaneo. Haz esto en orden:\n\n1. CIERRA Bluefy por completo (desliza hacia arriba para matarla) y vuelve a abrirla. Este error suele quedarse "pegado" hasta reiniciar la app.\n2. Ajustes de iOS → Apps → Bluefy → permiso "Bluetooth" activado.\n3. Ajustes de iOS → Bluetooth: apágalo 5 segundos y enciéndelo.\n4. Cierra YMOBD por completo — el adaptador solo acepta UNA conexión a la vez.\n5. Adaptador enchufado al carro, switch en ON, y a menos de 2 metros del teléfono.\n\nSi tras reiniciar Bluefy sigue igual, reinicia el teléfono: el Bluetooth de iOS a veces queda bloqueado.');
      return;
    }
    alert('⚠ No se pudo conectar:\n\n' + msg + '\n\nRevisa que el adaptador esté enchufado al carro y con el switch encendido, y que ninguna otra app (YMOBD) esté conectada a él en ese momento.');
  }
}

function disconnect() {
  stopPolling();
  try { App.transport?.disconnect(); } catch {}
  setConnectedUI(false);
  setStatus('Desconectado.');
}

// ---------------------------------------------------------------- Panel (gauges)
const GAUGE_DEFS = [
  { pid: 0x0C, label: 'RPM', unit: 'rpm', min: 0, max: 8000, danger: 6500 },
  { pid: 0x0D, label: 'Velocidad', unit: 'km/h', min: 0, max: 240 },
  { pid: 0x05, label: 'Temp. refrigerante', unit: '°C', min: -40, max: 140, danger: 110 },
  { pid: 0x04, label: 'Carga motor', unit: '%', min: 0, max: 100 },
  { pid: 0x11, label: 'Acelerador', unit: '%', min: 0, max: 100 },
  { pid: 0x42, label: 'Voltaje', unit: 'V', min: 8, max: 16, decimals: 1 },
  { pid: 0x0F, label: 'Temp. admisión', unit: '°C', min: -40, max: 120 },
  { pid: 0x10, label: 'Flujo aire (MAF)', unit: 'g/s', min: 0, max: 300, decimals: 1 },
];

function buildGauges() {
  const grid = $('#gauge-grid');
  grid.innerHTML = '';
  App.gauges = [];
  for (const def of GAUGE_DEFS) {
    const cell = document.createElement('div');
    cell.className = 'gauge-cell';
    const cv = document.createElement('canvas');
    cell.appendChild(cv); grid.appendChild(cell);
    App.gauges.push({ pid: def.pid, g: new Gauge(cv, def) });
  }
}

// ---------------------------------------------------------------- Sondeo en vivo
function activePollPids() {
  const sup = App.elm ? App.elm.supported : new Set();
  const has = (p) => sup.size === 0 || sup.has(p);
  const tab = $('.tab-btn.active')?.dataset.tab;
  let pids = [];
  if (tab === 'panel') pids = GAUGE_DEFS.map(d => d.pid).filter(has);
  else if (tab === 'live') pids = App.chartPids.filter(has);
  else if (tab === 'home') pids = [0x0C, 0x0D, 0x05, 0x42].filter(has);
  else pids = [0x0C, 0x05].filter(has);
  return pids.length ? pids : [0x0C];
}

function startPolling() {
  if (App.polling) return;
  App.polling = true;
  (async function loop() {
    while (App.polling && App.transport?.connected) {
      // Pausa mientras otra operación usa cabeceras CAN propias (escaneo de módulos)
      if (App.busy) { await new Promise(r => setTimeout(r, 250)); continue; }
      const pids = activePollPids();
      for (const pid of pids) {
        if (!App.polling) return;
        const r = await App.elm.readPid(pid);
        if (r != null) {
          App.liveValues.set(pid, r.value);
          const gauge = App.gauges.find(g => g.pid === pid);
          if (gauge) gauge.g.set(r.value);
          App.chart?.push(pid, r.value);
        }
      }
      // En "Datos en vivo", además de las señales graficadas se sondea un
      // sensor extra por ciclo (rotando) para llenar la tabla completa.
      if (App.polling && $('.tab-btn.active')?.dataset.tab === 'live' && App.elm.supported.size) {
        const rest = [...App.elm.supported].filter(p => PIDS[p] && !App.chartPids.includes(p)).sort((a, b) => a - b);
        if (rest.length) {
          const pid = rest[App.rotIdx++ % rest.length];
          const r = await App.elm.readPid(pid);
          if (r != null) App.liveValues.set(pid, r.value);
        }
      }
      updateLiveTable();
      updateHomeStats();
      await new Promise(r => setTimeout(r, 30));
    }
  })();
  // bucle de dibujo separado (60 fps aprox, independiente del sondeo)
  (function drawLoop() {
    if (!App.polling) return;
    const tab = $('.tab-btn.active')?.dataset.tab;
    if (tab === 'panel') App.gauges.forEach(x => x.g.draw());
    if (tab === 'live') App.chart?.draw();
    requestAnimationFrame(drawLoop);
  })();
}
function stopPolling() { App.polling = false; }

// ---------------------------------------------------------------- Inicio (mini dashboard)
function updateHomeStats() {
  if ($('.tab-btn.active')?.dataset.tab !== 'home') return;
  const set = (id, pid, dec = 0, suffix = '') => {
    const el = $(id); if (!el) return;
    const v = App.liveValues.get(pid);
    el.innerHTML = (v == null ? '—' : v.toFixed(dec)) + (suffix ? `<small>${suffix}</small>` : '');
  };
  set('#mt-rpm', 0x0C, 0);
  set('#mt-speed', 0x0D, 0, 'km/h');
  set('#mt-coolant', 0x05, 0, '°C');
  set('#mt-volt', 0x42, 1, 'V');
}

function gotoTab(name) {
  const btn = $(`.tab-btn[data-tab="${name}"]`);
  if (btn) btn.click();
}

// Detección completa con un clic: corre todos los escaneos en secuencia
async function runFullScan() {
  if (!App.elm) { alert('Conéctate primero al adaptador OBD.'); return; }
  setStatus('Detección completa: leyendo códigos…');
  await readAllDtcs();
  setStatus('Detección completa: freeze frame…');
  await readFreeze();
  setStatus('Detección completa: monitores…');
  await refreshStatusTab();
  setStatus('Detección completa: información del vehículo…');
  await readVehicle();
  if (BRAND_MODULES.length) {
    setStatus('Detección completa: escaneando módulos…');
    await scanModules();
  }
  const stored = $$('#dtc-stored .dtc-item').length;
  const pending = $$('#dtc-pending .dtc-item').length;
  const modDtcs = $$('#mod-content .dtc-item b').length;
  setStatus(`Detección completa terminada: ${stored} código(s) de motor, ${pending} pendiente(s), ${modDtcs} en el escaneo de módulos (incluye los del motor). Revisa cada pestaña.`);
  gotoTab('dtc');
}

// ---------------------------------------------------------------- Datos en vivo
function buildChartPidList() {
  const box = $('#pid-select');
  box.innerHTML = '';
  const sup = App.elm && App.elm.supported.size ? [...App.elm.supported].filter(p => PIDS[p]) : Object.keys(PIDS).map(Number);
  sup.sort((a, b) => a - b);
  for (const pid of sup) {
    const def = PIDS[pid];
    const lbl = document.createElement('label');
    lbl.className = 'pid-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = pid;
    cb.checked = App.chartPids.includes(pid);
    cb.addEventListener('change', () => {
      if (cb.checked) {
        if (App.chartPids.length >= 8) { cb.checked = false; setStatus('Máximo 8 señales a la vez en la gráfica.'); return; }
        App.chartPids.push(pid);
      } else App.chartPids = App.chartPids.filter(p => p !== pid);
      syncChartSeries();
    });
    lbl.appendChild(cb);
    lbl.appendChild(document.createTextNode(` ${def.name}`));
    box.appendChild(lbl);
  }
  syncChartSeries();
}

function syncChartSeries() {
  App.chartPids = App.chartPids.filter(p => PIDS[p]);
  App.chart.setSeries(App.chartPids.map((pid, i) => ({ pid, name: PIDS[pid].name, unit: PIDS[pid].unit, slot: i })));
  const leg = $('#chart-legend');
  leg.innerHTML = '';
  App.chartPids.forEach((pid, i) => {
    const chip = document.createElement('span');
    chip.className = 'legend-item';
    chip.innerHTML = `<span class="tt-chip" style="background:${THEME.series[i % THEME.series.length]}"></span>${PIDS[pid].name}`;
    leg.appendChild(chip);
  });
}

function updateLiveTable() {
  const tbody = $('#live-table tbody');
  if (!tbody || $('.tab-btn.active')?.dataset.tab !== 'live') return;
  const rows = [];
  const sup = App.elm && App.elm.supported.size ? [...App.elm.supported].filter(p => PIDS[p]) : [];
  sup.sort((a, b) => a - b);
  for (const pid of sup) {
    const def = PIDS[pid];
    const v = App.liveValues.get(pid);
    const val = v == null ? '—' : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
    rows.push(`<tr><td class="mono">0x${pid.toString(16).toUpperCase().padStart(2, '0')}</td><td>${def.name}</td><td class="num">${val}</td><td class="unit">${def.unit}</td></tr>`);
  }
  tbody.innerHTML = rows.join('');
}

// ---------------------------------------------------------------- DTCs
async function readAllDtcs() {
  if (!App.elm) return;
  const btn = $('#btn-read-dtc'); btn.disabled = true;
  setStatus('Leyendo códigos de error…');
  try {
    const [stored, pending, permanent, status] = [
      await App.elm.readDtcs('03'),
      await App.elm.readDtcs('07'),
      await App.elm.readDtcs('0A'),
      await App.elm.readStatus(),
    ];
    renderDtcs('#dtc-stored', stored, 'No hay códigos almacenados. ✔');
    renderDtcs('#dtc-pending', pending, 'No hay códigos pendientes. ✔');
    renderDtcs('#dtc-permanent', permanent, 'No hay códigos permanentes. ✔');
    const mil = $('#mil-status');
    if (status) {
      mil.className = 'mil ' + (status.mil ? 'mil-on' : 'mil-off');
      mil.innerHTML = status.mil
        ? `⚠ <b>Testigo de motor (check engine) ENCENDIDO</b> — ${status.dtcCount} código(s) activo(s)`
        : `✔ Testigo de motor apagado — sin fallas activas`;
    } else mil.textContent = '';
    setStatus(`Lectura completa: ${stored.length} almacenados, ${pending.length} pendientes, ${permanent.length} permanentes.`);
  } catch (err) { setStatus('Error leyendo códigos: ' + err.message); }
  btn.disabled = false;
}

function renderDtcs(sel, list, emptyMsg) {
  const el = $(sel);
  if (!list.length) { el.innerHTML = `<div class="dtc-empty">${emptyMsg}</div>`; return; }
  el.innerHTML = list.map(d =>
    `<div class="dtc-item"><span class="dtc-code">${d.code}</span><span class="dtc-desc">${d.desc}</span></div>`
  ).join('');
}

async function clearDtcs() {
  if (!App.elm) return;
  const ok = confirm('⚠ Esto borra los códigos de error y reinicia los monitores de emisiones del vehículo.\n\nHazlo solo después de reparar la causa. ¿Borrar códigos?');
  if (!ok) return;
  setStatus('Borrando códigos…');
  try {
    const done = await App.elm.clearDtcs();
    setStatus(done ? 'Códigos borrados. El testigo debería apagarse.' : 'El vehículo no confirmó el borrado.');
    await readAllDtcs();
  } catch (err) { setStatus('Error al borrar: ' + err.message); }
}

// ---------------------------------------------------------------- Freeze frame
async function readFreeze() {
  if (!App.elm) return;
  const btn = $('#btn-read-ff'); btn.disabled = true;
  setStatus('Leyendo freeze frame…');
  const box = $('#ff-content');
  try {
    const ff = await App.elm.readFreezeFrame();
    if (!ff) box.innerHTML = '<div class="dtc-empty">No hay freeze frame guardado (no se ha registrado ninguna falla).</div>';
    else {
      box.innerHTML = `
        <div class="dtc-item"><span class="dtc-code">${ff.dtc}</span><span class="dtc-desc">${ff.desc}</span></div>
        <p class="hint">Condiciones del motor en el momento exacto en que se registró la falla:</p>
        <table class="data-table"><tbody>${ff.values.map(v =>
          `<tr><td>${v.name}</td><td class="num">${Math.abs(v.value) >= 100 ? v.value.toFixed(0) : v.value.toFixed(1)}</td><td class="unit">${v.unit}</td></tr>`).join('')}
        </tbody></table>`;
    }
    setStatus('Freeze frame leído.');
  } catch (err) { setStatus('Error: ' + err.message); }
  btn.disabled = false;
}

// ---------------------------------------------------------------- Módulos (Hyundai/Kia)
async function scanModules() {
  if (!App.elm) return;
  if (!BRAND_MODULES.length) {
    $('#mod-content').innerHTML = '<div class="dtc-empty" style="color:var(--warning)">Elige tu vehículo (Hyundai o Toyota) en la pestaña Inicio para habilitar el escaneo por módulos.</div>';
    return;
  }
  const btn = $('#btn-scan-mod'); btn.disabled = true;
  App.busy = true;
  const box = $('#mod-content');
  box.innerHTML = '';
  setStatus('Escaneando módulos del vehículo…');
  try {
    // deja terminar los comandos de sondeo ya encolados
    await new Promise(r => setTimeout(r, 600));
    let found = 0, totalDtcs = 0;
    for (const mod of BRAND_MODULES) {
      const row = document.createElement('div');
      row.className = 'dtc-item';
      row.innerHTML = `<span class="dtc-code" style="color:var(--ink)">${mod.name}</span><span class="dtc-desc mon-na">consultando…</span>`;
      box.appendChild(row);
      setStatus(`Consultando ${mod.name}…`);
      const r = await App.elm.readModuleDtcs(mod);
      const addr = `0x${mod.req.toString(16).toUpperCase()}`;
      if (!r.present) {
        row.innerHTML = `<span class="dtc-code" style="color:var(--muted)">${mod.name}</span><span class="dtc-desc mon-na">— No responde (${addr}) · no instalado o dirección distinta</span>`;
        continue;
      }
      found++;
      totalDtcs += r.dtcs.length;
      const head = `<span class="dtc-code" style="color:var(--ink)">${mod.name}</span>`;
      if (!r.dtcs.length) {
        row.innerHTML = `${head}<span class="dtc-desc"><span class="mon-ok">✔ Sin códigos de falla</span> · ${r.proto} · ${addr}</span>`;
      } else {
        row.innerHTML = `${head}<span class="dtc-desc">${r.dtcs.map(d =>
          `<div><b style="color:var(--serious)">${d.code}</b> — ${d.desc}</div>`).join('')}
          <div class="mon-na" style="font-size:12px">${r.proto} · ${addr}</div></span>`;
      }
    }
    setStatus(`Escaneo completo: ${found} módulos respondieron, ${totalDtcs} código(s) de falla en total.`);
  } catch (err) { setStatus('Error en el escaneo: ' + err.message); }
  App.busy = false;
  btn.disabled = false;
}

// ---------------------------------------------------------------- Monitores
async function refreshStatusTab() {
  if (!App.elm) return;
  const box = $('#mon-content');
  try {
    const st = await App.elm.readStatus();
    if (!st) { box.innerHTML = '<div class="dtc-empty">El vehículo no reportó estado de monitores.</div>'; return; }
    const rows = st.monitors.map(m => {
      const state = !m.available
        ? '<span class="mon-na">— No disponible</span>'
        : m.complete
          ? '<span class="mon-ok">✔ Completado</span>'
          : '<span class="mon-inc">⏳ Incompleto</span>';
      return `<tr><td>${m.name}</td><td>${state}</td></tr>`;
    }).join('');
    box.innerHTML = `
      <p class="hint">Tipo de motor: ${st.isDiesel ? 'diésel (compresión)' : 'gasolina (chispa)'} ·
      Los monitores "incompletos" terminan sus pruebas tras varios ciclos normales de manejo.
      Para pasar una verificación de emisiones normalmente deben estar completados.</p>
      <table class="data-table"><tbody>${rows}</tbody></table>`;
  } catch (err) { box.innerHTML = `<div class="dtc-empty">Error: ${err.message}</div>`; }
}

// ---------------------------------------------------------------- Vehículo
async function readVehicle() {
  if (!App.elm) return;
  const btn = $('#btn-read-veh'); btn.disabled = true;
  setStatus('Leyendo información del vehículo…');
  try {
    const info = await App.elm.readVehicleInfo();
    const volts = await App.elm.readVoltage();
    const vi = vinInfo(info.vin);
    $('#veh-content').innerHTML = `
      <table class="data-table"><tbody>
        <tr><td>VIN (número de serie)</td><td class="mono">${info.vin || '— no reportado'}</td></tr>
        ${vi ? `<tr><td>Año de modelo (según VIN)</td><td>${vi.year || '—'}</td></tr>
        <tr><td>Región de fabricación</td><td>${vi.region}</td></tr>
        <tr><td>Fabricante (código WMI)</td><td class="mono">${vi.wmi}</td></tr>` : ''}
        <tr><td>Calibración ECU (CAL ID)</td><td class="mono">${info.calId || '—'}</td></tr>
        <tr><td>Nombre del módulo (ECU)</td><td class="mono">${info.ecuName || '—'}</td></tr>
        <tr><td>Protocolo OBD</td><td>${App.elm.protocol || '—'}</td></tr>
        <tr><td>Voltaje de batería</td><td>${volts || '—'}</td></tr>
        <tr><td>Adaptador</td><td>${App.transport.name} · ${App.elm.version}</td></tr>
      </tbody></table>`;
    setStatus('Información del vehículo leída.');
  } catch (err) { setStatus('Error: ' + err.message); }
  btn.disabled = false;
}

// ---------------------------------------------------------------- Terminal
async function termSend() {
  const inp = $('#term-input');
  const cmd = inp.value.trim();
  if (!cmd || !App.elm) return;
  inp.value = '';
  try { await App.elm.cmd(cmd, 10000); } catch (err) { logTerm('info', 'Error: ' + err.message); }
}

// ---------------------------------------------------------------- Tabs + init
function initTabs() {
  $$('.tab-btn').forEach(btn => btn.addEventListener('click', () => {
    $$('.tab-btn').forEach(b => b.classList.remove('active'));
    $$('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $('#tab-' + btn.dataset.tab).classList.add('active');
  }));
}

window.addEventListener('load', () => {
  initTabs();
  buildGauges();
  App.chart = new LineChart($('#live-chart'), $('#chart-tooltip'));
  buildChartPidList();
  // Perfil de vehículo
  const sel = $('#veh-profile');
  for (const [key, p] of Object.entries(VEHICLE_PROFILES)) {
    const opt = document.createElement('option');
    opt.value = key; opt.textContent = '🚗 ' + p.label;
    sel.appendChild(opt);
  }
  setVehicleProfile(localStorage.getItem('obd.profile') || 'hyundai_genesis_2012');
  sel.addEventListener('change', () => setVehicleProfile(sel.value));
  // Tarjetas de inicio
  $$('.feature-card').forEach(c => c.addEventListener('click', () => {
    if (c.dataset.goto === 'full') runFullScan();
    else gotoTab(c.dataset.goto);
  }));
  $('#btn-connect-home').addEventListener('click', () => {
    if (App.transport?.connected) disconnect(); else connect();
  });
  $('#btn-connect').addEventListener('click', () => connect());
  $('#btn-disconnect').addEventListener('click', disconnect);
  $('#btn-read-dtc').addEventListener('click', readAllDtcs);
  $('#btn-clear-dtc').addEventListener('click', clearDtcs);
  $('#btn-read-ff').addEventListener('click', readFreeze);
  $('#btn-refresh-mon').addEventListener('click', refreshStatusTab);
  $('#btn-scan-mod').addEventListener('click', scanModules);
  $('#btn-read-veh').addEventListener('click', readVehicle);
  $('#term-send').addEventListener('click', termSend);
  $('#term-input').addEventListener('keydown', e => { if (e.key === 'Enter') termSend(); });
  setConnectedUI(false);
  App.gauges.forEach(x => x.g.draw());
  if (!navigator.bluetooth) setStatus('Aviso: este navegador no tiene Web Bluetooth — en PC usa Chrome/Edge, en iPhone usa Bluefy.');
  else setStatus('Listo. Conecta tu adaptador OBD.');
});
