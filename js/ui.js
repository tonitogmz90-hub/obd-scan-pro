// ============================================================
// OBD Scan Pro — Componentes visuales: gauge de arco y gráfica
// de líneas en tiempo real (canvas puro, sin librerías).
// ============================================================
'use strict';

const THEME = {
  surface: '#1a1a19', page: '#0d0d0d',
  ink: '#ffffff', ink2: '#c3c2b7', muted: '#898781',
  grid: '#2c2c2a', baseline: '#383835', border: 'rgba(255,255,255,0.10)',
  series: ['#3987e5', '#008300', '#d55181', '#c98500', '#199e70', '#d95926', '#9085e9', '#e66767'],
  good: '#0ca30c', warning: '#fab219', serious: '#ec835a', critical: '#d03b3b',
};

function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return null;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: rect.width, h: rect.height };
}

// ---------------------------------------------------------------- Gauge
// Arco de 240° con zona de peligro opcional, valor grande al centro.
class Gauge {
  constructor(canvas, { label, unit, min, max, danger = null, decimals = 0 }) {
    this.canvas = canvas; this.label = label; this.unit = unit;
    this.min = min; this.max = max; this.danger = danger; this.decimals = decimals;
    this.value = null; this.display = min;
  }
  set(v) { this.value = v; }
  draw() {
    const s = setupCanvas(this.canvas); if (!s) return;
    const { ctx, w, h } = s;
    // animación suave hacia el valor real
    if (this.value != null) this.display += (this.value - this.display) * 0.25;
    const v = Math.max(this.min, Math.min(this.max, this.display));
    const frac = (v - this.min) / (this.max - this.min);
    const cx = w / 2, cy = h * 0.56, r = Math.min(w, h * 1.15) / 2 - 10;
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25; // 240°
    ctx.clearRect(0, 0, w, h);
    // pista
    ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.strokeStyle = THEME.grid;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
    // zona de peligro (marca en la pista, no en el dato)
    if (this.danger != null && this.danger < this.max) {
      const df = (this.danger - this.min) / (this.max - this.min);
      ctx.strokeStyle = 'rgba(208,59,59,0.45)';
      ctx.beginPath(); ctx.arc(cx, cy, r, a0 + (a1 - a0) * df, a1); ctx.stroke();
    }
    // arco de valor
    if (this.value != null) {
      const inDanger = this.danger != null && v >= this.danger;
      ctx.strokeStyle = inDanger ? THEME.critical : THEME.series[0];
      ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * Math.max(0.001, frac)); ctx.stroke();
    }
    // texto
    ctx.fillStyle = this.value == null ? THEME.muted : THEME.ink;
    ctx.font = `600 ${Math.round(r * 0.52)}px system-ui, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.value == null ? '—' : v.toFixed(this.decimals), cx, cy - r * 0.05);
    ctx.fillStyle = THEME.muted;
    ctx.font = `500 ${Math.max(10, Math.round(r * 0.17))}px system-ui, "Segoe UI", sans-serif`;
    ctx.fillText(this.unit, cx, cy + r * 0.33);
    ctx.fillStyle = THEME.ink2;
    ctx.font = `500 ${Math.max(10, Math.round(r * 0.15))}px system-ui, "Segoe UI", sans-serif`;
    ctx.fillText(this.label, cx, h - 8, w - 8);
  }
}

// ---------------------------------------------------------------- LineChart
// Gráfica de líneas con ventana móvil, crosshair + tooltip, etiquetas
// directas al final de cada línea. Una serie por PID, color por slot fijo.
class LineChart {
  constructor(canvas, tooltipEl, windowSec = 60) {
    this.canvas = canvas; this.tooltip = tooltipEl; this.windowSec = windowSec;
    this.series = new Map(); // pid -> {name, unit, color, data:[{t,v}]}
    this.cursor = null;
    canvas.addEventListener('mousemove', e => { const r = canvas.getBoundingClientRect(); this.cursor = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    canvas.addEventListener('mouseleave', () => { this.cursor = null; if (this.tooltip) this.tooltip.style.display = 'none'; });
  }
  setSeries(pids) { // pids: [{pid, name, unit, slot}]
    const keep = new Set(pids.map(p => p.pid));
    for (const k of [...this.series.keys()]) if (!keep.has(k)) this.series.delete(k);
    for (const p of pids) {
      if (!this.series.has(p.pid)) this.series.set(p.pid, { name: p.name, unit: p.unit, color: THEME.series[p.slot % THEME.series.length], data: [] });
      else this.series.get(p.pid).color = THEME.series[p.slot % THEME.series.length];
    }
  }
  push(pid, value) {
    const s = this.series.get(pid); if (!s) return;
    const t = performance.now() / 1000;
    s.data.push({ t, v: value });
    const cut = t - this.windowSec - 2;
    while (s.data.length && s.data[0].t < cut) s.data.shift();
  }
  draw() {
    const st = setupCanvas(this.canvas); if (!st) return;
    const { ctx, w, h } = st;
    ctx.clearRect(0, 0, w, h);
    const padL = 46, padR = 86, padT = 10, padB = 22;
    const iw = w - padL - padR, ih = h - padT - padB;
    const now = performance.now() / 1000, t0 = now - this.windowSec;
    const all = [...this.series.values()].filter(s => s.data.length);
    // eje X (tiempo) + rejilla
    ctx.strokeStyle = THEME.grid; ctx.lineWidth = 1;
    ctx.fillStyle = THEME.muted; ctx.font = '11px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let s = 0; s <= this.windowSec; s += this.windowSec / 4) {
      const x = padL + (s / this.windowSec) * iw;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ih); ctx.stroke();
      ctx.fillText(`-${Math.round(this.windowSec - s)}s`, x, padT + ih + 6);
    }
    // escala Y común normalizada 0-100% del rango de cada PID (cada serie se
    // normaliza a su propio min/max para poder convivir en un solo eje)
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let g = 0; g <= 4; g++) {
      const y = padT + ih - (g / 4) * ih;
      ctx.strokeStyle = g === 0 ? THEME.baseline : THEME.grid;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + iw, y); ctx.stroke();
      ctx.fillStyle = THEME.muted; ctx.fillText(`${g * 25}%`, padL - 6, y);
    }
    // series
    let li = 0;
    for (const [pid, s] of this.series) {
      const def = PIDS[pid]; if (!def || !s.data.length) { li++; continue; }
      const range = def.max - def.min || 1;
      ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.beginPath();
      let started = false;
      for (const p of s.data) {
        const x = padL + ((p.t - t0) / this.windowSec) * iw;
        if (x < padL - 4) continue;
        const y = padT + ih - Math.max(0, Math.min(1, (p.v - def.min) / range)) * ih;
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // etiqueta directa al final de la línea (texto en tinta, chip de color)
      const last = s.data[s.data.length - 1];
      const ly = padT + ih - Math.max(0, Math.min(1, (last.v - def.min) / range)) * ih;
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(padL + iw + 8, ly, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = THEME.ink2; ctx.textAlign = 'left'; ctx.font = '11px system-ui, "Segoe UI", sans-serif';
      const val = Math.abs(last.v) >= 100 ? last.v.toFixed(0) : last.v.toFixed(1);
      ctx.fillText(`${val}${s.unit ? ' ' + s.unit : ''}`, padL + iw + 16, ly);
      li++;
    }
    // crosshair + tooltip
    if (this.cursor && this.cursor.x >= padL && this.cursor.x <= padL + iw && all.length) {
      const cx = this.cursor.x;
      ctx.strokeStyle = THEME.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + ih); ctx.stroke();
      ctx.setLineDash([]);
      const tc = t0 + ((cx - padL) / iw) * this.windowSec;
      if (this.tooltip) {
        let html = `<div class="tt-time">hace ${(now - tc).toFixed(1)} s</div>`;
        for (const [pid, s] of this.series) {
          if (!s.data.length) continue;
          let best = s.data[0];
          for (const p of s.data) if (Math.abs(p.t - tc) < Math.abs(best.t - tc)) best = p;
          const val = Math.abs(best.v) >= 100 ? best.v.toFixed(0) : best.v.toFixed(1);
          html += `<div class="tt-row"><span class="tt-chip" style="background:${s.color}"></span>${s.name}: <b>${val}${s.unit ? ' ' + s.unit : ''}</b></div>`;
        }
        this.tooltip.innerHTML = html;
        this.tooltip.style.display = 'block';
        const rect = this.canvas.getBoundingClientRect();
        const tx = cx + 14 + this.tooltip.offsetWidth > rect.width ? cx - this.tooltip.offsetWidth - 14 : cx + 14;
        this.tooltip.style.left = tx + 'px';
        this.tooltip.style.top = Math.min(this.cursor.y + 10, rect.height - this.tooltip.offsetHeight - 6) + 'px';
      }
    } else if (this.tooltip) this.tooltip.style.display = 'none';
  }
}
