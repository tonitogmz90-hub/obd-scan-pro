// ============================================================
// OBD Scan Pro — Transporte BLE (Web Bluetooth), protocolo
// ELM327 y transporte de demostración (motor simulado).
// ============================================================
'use strict';

// UUIDs conocidos de adaptadores OBD BLE (Vgate iCar Pro, Kingbolen,
// OBDLink CX, clones ELM327 BLE, etc.)
const BLE_PROFILES = [
  { service: 0xFFF0, notify: 0xFFF1, write: 0xFFF2 },
  { service: 0xFFE0, notify: 0xFFE1, write: 0xFFE1 },
  { service: 0x18F0, notify: 0x2AF0, write: 0x2AF1 },
  { service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e', notify: '6e400003-b5a3-f393-e0a9-e50e24dcca9e', write: '6e400002-b5a3-f393-e0a9-e50e24dcca9e' },
  { service: '0000fff0-0000-1000-8000-00805f9b34fb', notify: '0000fff1-0000-1000-8000-00805f9b34fb', write: '0000fff2-0000-1000-8000-00805f9b34fb' },
];

// ---------------------------------------------------------------- BLE
class BleTransport {
  constructor() { this.device = null; this.writeChar = null; this.onData = null; this.onDisconnect = null; this.name = ''; }

  async connect() {
    if (!navigator.bluetooth) throw new Error('Este navegador no soporta Web Bluetooth. Usa Google Chrome o Edge (en https o localhost).');
    const optionalServices = [...new Set(BLE_PROFILES.map(p => p.service))];
    this.device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
    this.name = this.device.name || '(sin nombre)';
    this.device.addEventListener('gattserverdisconnected', () => { if (this.onDisconnect) this.onDisconnect(); });
    const server = await this.device.gatt.connect();

    // Busca un perfil conocido; si no, explora todos los servicios buscando
    // una característica notify + una write.
    let pair = await this._findKnownProfile(server);
    if (!pair) pair = await this._probeAllServices(server);
    if (!pair) { this.device.gatt.disconnect(); throw new Error('No encontré características serial (notify/write) en este dispositivo BLE. ¿Es realmente el adaptador OBD?'); }

    const [notifyChar, writeChar] = pair;
    this.writeChar = writeChar;
    await notifyChar.startNotifications();
    const decoder = new TextDecoder();
    notifyChar.addEventListener('characteristicvaluechanged', (e) => {
      if (this.onData) this.onData(decoder.decode(e.target.value));
    });
  }

  async _findKnownProfile(server) {
    for (const p of BLE_PROFILES) {
      try {
        const svc = await server.getPrimaryService(p.service);
        const notify = await svc.getCharacteristic(p.notify);
        const write = await svc.getCharacteristic(p.write);
        if (notify.properties.notify && (write.properties.write || write.properties.writeWithoutResponse)) return [notify, write];
      } catch { /* este perfil no está; probamos el siguiente */ }
    }
    return null;
  }

  async _probeAllServices(server) {
    let services = [];
    try { services = await server.getPrimaryServices(); } catch { return null; }
    for (const svc of services) {
      try {
        const chars = await svc.getCharacteristics();
        const notify = chars.find(c => c.properties.notify || c.properties.indicate);
        const write = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
        if (notify && write) return [notify, write];
      } catch { /* seguir */ }
    }
    return null;
  }

  async send(text) {
    const data = new TextEncoder().encode(text);
    // Los adaptadores BLE suelen aceptar máx. 20 bytes por escritura (MTU)
    for (let i = 0; i < data.length; i += 20) {
      const chunk = data.slice(i, i + 20);
      if (this.writeChar.properties.writeWithoutResponse) await this.writeChar.writeValueWithoutResponse(chunk);
      else await this.writeChar.writeValue(chunk);
    }
  }

  disconnect() { try { if (this.device?.gatt?.connected) this.device.gatt.disconnect(); } catch {} }
  get connected() { return !!this.device?.gatt?.connected; }
}

// ---------------------------------------------------------------- Demo
// Simula un ELM327 + motor de 4 cilindros con ciclo ralentí/aceleración,
// 3 códigos de error y freeze frame, para probar toda la app sin el carro.
class DemoTransport {
  constructor() { this.onData = null; this.onDisconnect = null; this.name = 'DEMO ELM327 v1.5'; this._connected = false; this.t0 = performance.now(); this.dtcCleared = false; this.header = '7DF'; }
  async connect() { this._connected = true; }
  disconnect() { this._connected = false; if (this.onDisconnect) this.onDisconnect(); }
  get connected() { return this._connected; }

  _engine() {
    const t = (performance.now() - this.t0) / 1000;
    const cycle = (Math.sin(t / 6) + 1) / 2;               // 0..1 lento
    const blip = Math.max(0, Math.sin(t * 1.3)) * 0.25;    // aceleritas
    const load = Math.min(1, cycle * 0.7 + blip);
    return {
      rpm: 800 + load * 3400 + Math.sin(t * 5) * 40,
      speed: load * 92,
      coolant: Math.min(92, 20 + t * 1.4) + load * 3,
      engLoad: 18 + load * 60,
      throttle: 12 + load * 55,
      iat: 31 + load * 6,
      maf: 3 + load * 42,
      map: 30 + load * 65,
      volts: 14.1 - load * 0.3,
      timing: 12 + load * 18,
      stft: Math.sin(t * 2.1) * 4,
      ltft: 3.9,
      o2: 0.45 + Math.sin(t * 3.7) * 0.35,
      fuel: 62 - t * 0.01,
      baro: 101, cat: 380 + load * 240, oil: Math.min(105, 18 + t * 1.2),
      dist: 1240, runtime: Math.floor(t),
    };
  }

  async send(text) {
    const cmd = text.trim().toUpperCase().replace(/\s+/g, '');
    await new Promise(r => setTimeout(r, 45 + Math.random() * 40));
    const reply = (s) => { if (this.onData) this.onData(s + '\r\r>'); };

    if (cmd.startsWith('AT')) {
      if (cmd === 'ATZ') { this.header = '7DF'; return reply('ELM327 v1.5 (DEMO)'); }
      if (cmd === 'ATRV') return reply(this._engine().volts.toFixed(1) + 'V');
      if (cmd === 'ATDP') return reply('ISO 15765-4 (CAN 11/500)');
      if (cmd === 'ATDPN') return reply('A6');
      if (cmd.startsWith('ATSH')) { this.header = cmd.slice(4); return reply('OK'); }
      return reply('OK');
    }

    // Módulos Hyundai simulados (según cabecera activa)
    if (this.header !== '7DF') {
      const mod = {
        '7E0': { uds: this.dtcCleared ? '5902AF' : '5902AF030100280171002804200028' }, // ECM: mismos 3 DTC
        '7E1': { uds: '5902AF' },                    // TCM: sin códigos
        '7D1': { uds: '5902AF52000928' },            // ABS: C1200 activo
        '7D2': { uds: null, kwp: '5800' },           // SRS: KWP2000, sin códigos
        '7D4': { uds: '5902AF' },                    // MDPS: sin códigos
        '7C6': { uds: '5902AF' },                    // Tablero: sin códigos
        // Módulos Toyota simulados
        '7B0': { uds: '5902AF5201002C' },            // ABS/VSC: C1201 activo
        '780': { uds: null, kwp: '5800' },           // SRS Toyota: KWP, sin códigos
        '7A1': { uds: '5902AF' },                    // EPS: sin códigos
        '7C0': { uds: '5902AF' },                    // Tablero Toyota: sin códigos
        '7C4': { uds: '5902AF' },                    // A/C Toyota: sin códigos
      }[this.header];
      if (!mod) return reply('NO DATA');             // A/C y TPMS: no responden
      if (cmd === '1902AF') return reply(mod.uds ? mod.uds : '7F1911');
      if (cmd === '1802FF00' || cmd === '1800FF00') return reply(mod.kwp || '7F1811');
      if (cmd === '2101' && this.header === '7E1') return reply('017\r0: 61 01 00 5A 0C 4B 21\r1: 03 E8 00 64 12 34 56 78\r2: 9A BC DE F0 11 22 33 44');
      return reply('NO DATA');
    }
    const e = this._engine();
    const h = (v, n = 2) => Math.round(Math.max(0, v)).toString(16).toUpperCase().padStart(n, '0');
    const w = (v) => h(v, 4);
    const pid1 = {
      '00': 'BE3FA813', '20': '90057B11', '40': 'FED08400',
      '01': this.dtcCleared ? '0007E500' : '8307E500', // MIL ON + 3 DTC / apagado
      '04': h(e.engLoad * 255 / 100), '05': h(e.coolant + 40),
      '06': h(e.stft * 128 / 100 + 128), '07': h(e.ltft * 128 / 100 + 128),
      '0B': h(e.map), '0C': w(e.rpm * 4), '0D': h(e.speed), '0E': h((e.timing + 64) * 2),
      '0F': h(e.iat + 40), '10': w(e.maf * 100), '11': h(e.throttle * 255 / 100),
      '14': h(e.o2 * 200) + h(e.stft * 128 / 100 + 128), '15': h((0.7 + Math.sin(performance.now() / 900) * 0.05) * 200) + 'FF',
      '1F': w(e.runtime), '21': this.dtcCleared ? '0000' : w(87),
      '2E': h(e.engLoad * 255 / 200), '2F': h(e.fuel * 255 / 100),
      '30': h(12), '31': w(e.dist), '33': h(e.baro),
      '3C': w((e.cat + 40) * 10), '42': w(e.volts * 1000),
      '43': w(e.engLoad * 255 / 100), '44': w(0.99 * 32768 / 32768 * 32768),
      '45': h(e.throttle * 255 / 100), '46': h(27 + 40), '49': h(e.throttle * 255 / 100),
      '4C': h(e.throttle * 255 / 100), '4D': this.dtcCleared ? '0000' : w(112), '4E': w(340),
      '5C': h(e.oil + 40), '5E': w((1 + e.engLoad / 8) * 20),
      '61': h(e.engLoad + 125), '62': h(e.engLoad * 0.9 + 125), '63': w(320),
    };
    if (cmd.startsWith('01')) {
      const pid = cmd.slice(2, 4);
      if (pid1[pid] !== undefined) return reply('41' + pid + pid1[pid].match(/../g).join(''));
      return reply('NO DATA');
    }
    if (cmd.startsWith('02')) { // freeze frame
      if (this.dtcCleared) return reply('NO DATA');
      const pid = cmd.slice(2, 4);
      const ff = { '02': '0301', '04': '52', '05': '5F', '06': '86', '07': '84', '0B': '63', '0C': w(3150 * 4), '0D': '4B', '0E': '9C', '0F': '43', '10': w(28.4 * 100), '11': '58', '2F': '9E', '33': '65', '42': w(13950) };
      if (ff[pid]) return reply('42' + pid + '00' + ff[pid]);
      return reply('NO DATA');
    }
    if (cmd === '03') return reply(this.dtcCleared ? '43 00' : '43 03 03 01 01 71 04 20');
    if (cmd === '07') return reply(this.dtcCleared ? '47 00' : '47 01 01 30');
    if (cmd === '0A') return reply(this.dtcCleared ? '4A 00' : '4A 01 03 01');
    if (cmd === '04') { this.dtcCleared = true; return reply('44'); }
    if (cmd === '0900') return reply('49 00 55 40 00 00');
    if (cmd === '0902') return reply('014\r0: 49 02 01 33 46 41\r1: 44 50 34 46 4A 32 42\r2: 4D 31 31 34 35 36 37');
    if (cmd === '0904') return reply('49 04 01 44 45 4D 4F 2D 43 41 4C 2D 31 32 33 34 00 00 00 00');
    if (cmd === '090A') return reply('49 0A 01 45 43 4D 00 2D 4D 6F 74 6F 72 43 74 72 6C 00 00 00 00 00 00');
    return reply('NO DATA');
  }
}

// ---------------------------------------------------------------- ELM327
class Elm327 {
  constructor(transport, logFn) {
    this.tp = transport;
    this.log = logFn || (() => {});
    this.buf = '';
    this.pending = null; // {resolve, reject, timer, response}
    this.queue = Promise.resolve();
    this.tp.onData = (chunk) => this._onChunk(chunk);
    this.protocol = ''; this.voltage = ''; this.version = '';
    this.supported = new Set();
  }

  _onChunk(chunk) {
    if (!this.pending) return;
    this.buf += chunk;
    if (this.buf.includes('>')) {
      const raw = this.buf.replace(/>/g, '');
      this.buf = '';
      const p = this.pending; this.pending = null;
      clearTimeout(p.timer);
      this.log('rx', raw.trim());
      p.resolve(raw);
    }
  }

  // Encola un comando; responde con el texto crudo hasta el prompt '>'
  cmd(command, timeoutMs = 6000) {
    const run = () => new Promise((resolve, reject) => {
      this.buf = '';
      this.pending = { resolve, reject, timer: setTimeout(() => { this.pending = null; reject(new Error(`Tiempo de espera agotado: ${command}`)); }, timeoutMs) };
      this.log('tx', command);
      this.tp.send(command + '\r').catch(err => { const p = this.pending; this.pending = null; if (p) { clearTimeout(p.timer); } reject(err); });
    });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  // Limpia una respuesta: quita ecos, SEARCHING, espacios
  static clean(raw) {
    return raw.split(/[\r\n]+/).map(l => l.trim()).filter(l =>
      l && !/^SEARCHING/i.test(l) && !/^BUS INIT/i.test(l) && l !== 'OK'
    );
  }

  static isError(raw) {
    return /UNABLE TO CONNECT|CAN ERROR|BUS ERROR|NO DATA|STOPPED|ERROR|\?/i.test(raw);
  }

  async init(onStatus) {
    const s = onStatus || (() => {});
    s('Reiniciando adaptador…');
    await this.cmd('ATZ', 9000);
    const id = await this.cmd('ATI'); this.version = Elm327.clean(id).pop() || 'ELM327';
    await this.cmd('ATE0');   // eco off
    await this.cmd('ATL0');   // sin saltos de línea extra
    await this.cmd('ATS0');   // sin espacios (respuestas compactas)
    await this.cmd('ATH0');   // sin cabeceras
    await this.cmd('ATSP0');  // autodetectar protocolo
    s('Buscando protocolo del vehículo… (enciende el switch del carro)');
    const r = await this.cmd('0100', 15000); // fuerza la búsqueda de protocolo
    if (/UNABLE TO CONNECT/i.test(r)) throw new Error('El adaptador no logró comunicarse con el carro. Verifica que el switch/motor esté encendido.');
    const dp = await this.cmd('ATDP'); this.protocol = Elm327.clean(dp).pop() || '';
    const rv = await this.cmd('ATRV'); this.voltage = Elm327.clean(rv).pop() || '';
    s('Detectando sensores soportados…');
    await this.scanSupported();
  }

  // Junta las líneas hex de una respuesta y devuelve bytes.
  // Maneja respuestas multitrama CAN ("014", "0:...", "1:...").
  static parseHex(raw, expectPrefix) {
    const lines = Elm327.clean(raw);
    if (!lines.length) return null;
    let hex = '';
    const multi = lines.some(l => /^[0-9A-F]+:/i.test(l));
    if (multi) {
      for (const l of lines) {
        const m = l.match(/^[0-9A-F]+:\s*(.*)$/i);
        if (m) hex += m[1].replace(/[^0-9A-Fa-f]/g, '');
      }
    } else {
      // puede venir en varias líneas (varias ECUs) — usa la primera que
      // coincida con el prefijo esperado
      for (const l of lines) {
        const c = l.replace(/[^0-9A-Fa-f]/g, '');
        if (!expectPrefix || c.toUpperCase().startsWith(expectPrefix)) { hex = c; break; }
      }
      if (!hex) hex = lines[0].replace(/[^0-9A-Fa-f]/g, '');
    }
    if (expectPrefix) {
      const i = hex.toUpperCase().indexOf(expectPrefix);
      if (i < 0) return null;
      hex = hex.slice(i);
    }
    const bytes = [];
    for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
    return bytes.some(isNaN) ? null : bytes;
  }

  // --- Servicio 01: soporte de PIDs ---
  async scanSupported() {
    this.supported = new Set();
    for (let base = 0x00; base <= 0xC0; base += 0x20) {
      const pidHex = base.toString(16).toUpperCase().padStart(2, '0');
      let raw;
      try { raw = await this.cmd('01' + pidHex); } catch { break; }
      if (/NO DATA|UNABLE|ERROR|STOPPED/i.test(raw)) break;
      const bytes = Elm327.parseHex(raw, '41' + pidHex);
      if (!bytes || bytes.length < 6) break;
      const mask = (bytes[2] << 24) | (bytes[3] << 16) | (bytes[4] << 8) | bytes[5];
      for (let bit = 0; bit < 32; bit++) {
        if (mask & (1 << (31 - bit))) this.supported.add(base + bit + 1);
      }
      if (!this.supported.has(base + 0x20)) break; // el siguiente bloque no está soportado
    }
  }

  // Lee un PID del servicio 01. Devuelve {value, raw} o null.
  async readPid(pid) {
    const pidHex = pid.toString(16).toUpperCase().padStart(2, '0');
    const def = PIDS[pid];
    let raw;
    try { raw = await this.cmd('01' + pidHex, 4000); } catch { return null; }
    if (/NO DATA|UNABLE|ERROR|STOPPED/i.test(raw)) return null;
    const bytes = Elm327.parseHex(raw, '41' + pidHex);
    if (!bytes || bytes.length < 2 + (def ? def.bytes : 1)) return null;
    const data = bytes.slice(2);
    return { value: def ? def.fmt(data) : data[0], bytes: data };
  }

  // --- DTCs (servicios 03, 07, 0A) ---
  static decodeDtcBytes(bytes) {
    const out = [];
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const a = bytes[i], b = bytes[i + 1];
      if (a === 0 && b === 0) continue;
      const sys = ['P', 'C', 'B', 'U'][(a >> 6) & 3];
      const code = sys + ((a >> 4) & 3).toString() + (a & 15).toString(16).toUpperCase() + (b >> 4).toString(16).toUpperCase() + (b & 15).toString(16).toUpperCase();
      out.push(code);
    }
    return out;
  }

  async readDtcs(service) { // '03' | '07' | '0A'
    const prefix = { '03': '43', '07': '47', '0A': '4A' }[service];
    let raw;
    try { raw = await this.cmd(service, 8000); } catch { return []; }
    if (/NO DATA/i.test(raw)) return [];
    if (Elm327.isError(raw) && !/43|47|4A/i.test(raw)) return [];
    const bytes = Elm327.parseHex(raw, prefix);
    if (!bytes || bytes.length < 1) return [];
    let data = bytes.slice(1);
    // En CAN el primer byte tras el prefijo es el número de códigos
    if (data.length % 2 === 1) data = data.slice(1);
    return Elm327.decodeDtcBytes(data).map(code => ({ code, desc: dtcDescribe(code) }));
  }

  async clearDtcs() {
    const raw = await this.cmd('04', 8000);
    return /44/.test(raw.replace(/\s/g, ''));
  }

  // --- Estado MIL + monitores (PID 01) ---
  async readStatus() {
    let raw;
    try { raw = await this.cmd('0101', 6000); } catch { return null; }
    const bytes = Elm327.parseHex(raw, '4101');
    if (!bytes || bytes.length < 6) return null;
    const [A, B, C, D] = bytes.slice(2);
    const isDiesel = !!(B & 0x08);
    const common = MONITORS_COMMON.map(m => ({
      name: m.name,
      available: !!(B & (1 << m.bitA)),
      complete: !((B >> 4) & (1 << m.bitA)),
    }));
    const specific = (isDiesel ? MONITORS_DIESEL : MONITORS_SPARK).map(m => ({
      name: m.name,
      available: !!(C & (1 << m.bit)),
      complete: !(D & (1 << m.bit)),
    }));
    return { mil: !!(A & 0x80), dtcCount: A & 0x7F, isDiesel, monitors: [...common, ...specific] };
  }

  // --- Freeze frame (servicio 02) ---
  async readFreezeFrame() {
    let raw;
    try { raw = await this.cmd('020200', 6000); } catch { return null; }
    if (/NO DATA/i.test(raw)) return null;
    const bytes = Elm327.parseHex(raw, '4202');
    if (!bytes || bytes.length < 5) return null;
    const dtc = Elm327.decodeDtcBytes(bytes.slice(3, 5))[0] || null;
    if (!dtc) return null;
    const values = [];
    for (const pid of FREEZE_PIDS) {
      const pidHex = pid.toString(16).toUpperCase().padStart(2, '0');
      let r;
      try { r = await this.cmd('02' + pidHex + '00', 4000); } catch { continue; }
      if (/NO DATA/i.test(r)) continue;
      const b = Elm327.parseHex(r, '42' + pidHex);
      const def = PIDS[pid];
      if (!b || !def || b.length < 3 + def.bytes) continue;
      values.push({ pid, name: def.name, unit: def.unit, value: def.fmt(b.slice(3)) });
    }
    return { dtc, desc: dtcDescribe(dtc), values };
  }

  // --- Servicio 09: información del vehículo ---
  async readVehicleInfo() {
    const out = { vin: null, calId: null, ecuName: null };
    const ascii = (bytes) => bytes.filter(b => b >= 32 && b < 127).map(b => String.fromCharCode(b)).join('').trim();
    try {
      const raw = await this.cmd('0902', 8000);
      const b = Elm327.parseHex(raw, '4902');
      if (b && b.length > 3) out.vin = ascii(b.slice(3)).replace(/[^A-Z0-9]/gi, '');
    } catch {}
    try {
      const raw = await this.cmd('0904', 8000);
      const b = Elm327.parseHex(raw, '4904');
      if (b && b.length > 3) out.calId = ascii(b.slice(3));
    } catch {}
    try {
      const raw = await this.cmd('090A', 8000);
      const b = Elm327.parseHex(raw, '490A');
      if (b && b.length > 3) out.ecuName = ascii(b.slice(3));
    } catch {}
    return out;
  }

  async readVoltage() {
    try { const raw = await this.cmd('ATRV', 4000); return Elm327.clean(raw).pop() || ''; } catch { return ''; }
  }

  // --- Diagnóstico por módulo (Hyundai/Kia, solo lectura) --------------------
  // Apunta el ELM327 a un módulo concreto fijando cabecera CAN de petición,
  // filtro de respuesta y control de flujo ISO-TP.
  async _enterModule(m) {
    const hex3 = (v) => v.toString(16).toUpperCase().padStart(3, '0');
    await this.cmd('ATSH' + hex3(m.req));
    await this.cmd('ATCRA' + hex3(m.resp));
    await this.cmd('ATFCSH' + hex3(m.req));
    await this.cmd('ATFCSD300000');
    await this.cmd('ATFCSM1');
  }
  async _exitModule() {
    try { await this.cmd('ATFCSM0'); } catch {}
    try { await this.cmd('ATAR'); } catch {}
    try { await this.cmd('ATSH7DF'); } catch {}
  }

  // Decodifica DTCs UDS (grupos de 4: 2 bytes código + byte de tipo de fallo + estado)
  static decodeUdsDtcs(data) {
    const out = [];
    for (let i = 0; i + 3 < data.length; i += 4) {
      const code = Elm327.decodeDtcBytes([data[i], data[i + 1]])[0];
      if (!code) continue;
      const ft = data[i + 2];
      out.push({ code, ft, status: data[i + 3] });
    }
    return out;
  }

  // Lee los DTC de un módulo. Intenta UDS (19 02) y si el módulo es KWP2000
  // sobre CAN (típico en Hyundai 2008-2013) usa el servicio 18.
  // Devuelve { present, proto, dtcs } — present=true si el módulo respondió algo.
  async readModuleDtcs(mod) {
    const result = { present: false, proto: '', dtcs: [] };
    try {
      await this._enterModule(mod);
      // Intento 1: UDS 19 02 (reportDTCByStatusMask, máscara AF)
      let raw = await this.cmd('1902AF', 5000).catch(() => '');
      let hex = raw.replace(/[\s\r\n>]/g, '').toUpperCase();
      if (/^[0-9A-F:]*59/.test(hex) || hex.includes('5902')) {
        const bytes = Elm327.parseHex(raw, '5902');
        result.present = true; result.proto = 'UDS';
        if (bytes && bytes.length > 3) {
          for (const d of Elm327.decodeUdsDtcs(bytes.slice(3)))
            result.dtcs.push({ code: d.code, desc: dtcDescribe(d.code), status: d.status });
        }
        return result;
      }
      if (hex.includes('7F19')) { result.present = true; } // respondió negativo: existe, pero no habla UDS
      // Intento 2: KWP2000 18 02 FF 00 (readDTCByStatus)
      for (const req of ['1802FF00', '1800FF00']) {
        raw = await this.cmd(req, 5000).catch(() => '');
        hex = raw.replace(/[\s\r\n>]/g, '').toUpperCase();
        if (/NO DATA|CAN ERROR|TIMEOUT/i.test(raw) && !hex.includes('58') && !hex.includes('7F')) continue;
        if (hex.includes('7F18')) { result.present = true; continue; }
        const bytes = Elm327.parseHex(raw, '58');
        if (bytes && bytes.length >= 2) {
          result.present = true; result.proto = 'KWP2000';
          const data = bytes.slice(2); // 58 + nº de códigos
          for (let i = 0; i + 1 < data.length; i += 3) {
            const code = Elm327.decodeDtcBytes([data[i], data[i + 1]])[0];
            if (code) result.dtcs.push({ code, desc: dtcDescribe(code), status: data[i + 2] ?? 0 });
          }
          return result;
        }
      }
      return result;
    } finally {
      await this._exitModule();
    }
  }

  // Lectura cruda de un bloque de datos del módulo (KWP 21 xx / UDS 22 xxxx),
  // para exploración avanzada. Devuelve el hex crudo.
  async readModuleRaw(mod, request) {
    try {
      await this._enterModule(mod);
      const raw = await this.cmd(request, 6000);
      return Elm327.clean(raw).join(' ');
    } finally {
      await this._exitModule();
    }
  }
}
