// ============================================================
// OBD Scan Pro — Base de datos: PIDs modo 01, códigos DTC,
// monitores de emisiones. Todo en español.
// ============================================================
'use strict';

// --- Definiciones de PIDs (Servicio/Modo 01) ---------------------------------
// bytes: cuántos bytes de datos usa la fórmula
// fmt:   función (bytes[]) -> valor numérico
// unit:  unidad para mostrar
// min/max: rango típico para gráficas y gauges
const PIDS = {
  0x04: { name: 'Carga calculada del motor', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x05: { name: 'Temperatura del refrigerante', unit: '°C', bytes: 1, min: -40, max: 140, fmt: b => b[0] - 40 },
  0x06: { name: 'Ajuste combustible corto plazo (B1)', unit: '%', bytes: 1, min: -100, max: 100, fmt: b => (b[0] - 128) * 100 / 128 },
  0x07: { name: 'Ajuste combustible largo plazo (B1)', unit: '%', bytes: 1, min: -100, max: 100, fmt: b => (b[0] - 128) * 100 / 128 },
  0x08: { name: 'Ajuste combustible corto plazo (B2)', unit: '%', bytes: 1, min: -100, max: 100, fmt: b => (b[0] - 128) * 100 / 128 },
  0x09: { name: 'Ajuste combustible largo plazo (B2)', unit: '%', bytes: 1, min: -100, max: 100, fmt: b => (b[0] - 128) * 100 / 128 },
  0x0A: { name: 'Presión de combustible', unit: 'kPa', bytes: 1, min: 0, max: 765, fmt: b => b[0] * 3 },
  0x0B: { name: 'Presión absoluta admisión (MAP)', unit: 'kPa', bytes: 1, min: 0, max: 255, fmt: b => b[0] },
  0x0C: { name: 'Revoluciones del motor (RPM)', unit: 'rpm', bytes: 2, min: 0, max: 8000, fmt: b => (b[0] * 256 + b[1]) / 4 },
  0x0D: { name: 'Velocidad del vehículo', unit: 'km/h', bytes: 1, min: 0, max: 255, fmt: b => b[0] },
  0x0E: { name: 'Avance de encendido', unit: '°', bytes: 1, min: -64, max: 64, fmt: b => b[0] / 2 - 64 },
  0x0F: { name: 'Temperatura aire de admisión', unit: '°C', bytes: 1, min: -40, max: 120, fmt: b => b[0] - 40 },
  0x10: { name: 'Flujo de aire (MAF)', unit: 'g/s', bytes: 2, min: 0, max: 300, fmt: b => (b[0] * 256 + b[1]) / 100 },
  0x11: { name: 'Posición del acelerador', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x14: { name: 'Sensor O2 B1S1 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x15: { name: 'Sensor O2 B1S2 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x16: { name: 'Sensor O2 B1S3 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x17: { name: 'Sensor O2 B1S4 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x18: { name: 'Sensor O2 B2S1 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x19: { name: 'Sensor O2 B2S2 — voltaje', unit: 'V', bytes: 2, min: 0, max: 1.275, fmt: b => b[0] / 200 },
  0x1F: { name: 'Tiempo desde arranque del motor', unit: 's', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
  0x21: { name: 'Distancia recorrida con testigo (MIL)', unit: 'km', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
  0x22: { name: 'Presión riel combustible (rel. vacío)', unit: 'kPa', bytes: 2, min: 0, max: 5178, fmt: b => (b[0] * 256 + b[1]) * 0.079 },
  0x23: { name: 'Presión riel combustible (directa)', unit: 'kPa', bytes: 2, min: 0, max: 655350, fmt: b => (b[0] * 256 + b[1]) * 10 },
  0x24: { name: 'Sensor O2 S1 — lambda', unit: 'λ', bytes: 4, min: 0, max: 2, fmt: b => (b[0] * 256 + b[1]) * 2 / 65536 },
  0x25: { name: 'Sensor O2 S2 — lambda', unit: 'λ', bytes: 4, min: 0, max: 2, fmt: b => (b[0] * 256 + b[1]) * 2 / 65536 },
  0x2C: { name: 'EGR comandado', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x2D: { name: 'Error de EGR', unit: '%', bytes: 1, min: -100, max: 100, fmt: b => (b[0] - 128) * 100 / 128 },
  0x2E: { name: 'Purga EVAP comandada', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x2F: { name: 'Nivel de combustible', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x30: { name: 'Calentamientos desde borrado de códigos', unit: '', bytes: 1, min: 0, max: 255, fmt: b => b[0] },
  0x31: { name: 'Distancia desde borrado de códigos', unit: 'km', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
  0x32: { name: 'Presión de vapor EVAP', unit: 'Pa', bytes: 2, min: -8192, max: 8191, fmt: b => { let v = b[0] * 256 + b[1]; if (v > 32767) v -= 65536; return v / 4; } },
  0x33: { name: 'Presión barométrica', unit: 'kPa', bytes: 1, min: 0, max: 255, fmt: b => b[0] },
  0x3C: { name: 'Temperatura catalizador B1S1', unit: '°C', bytes: 2, min: -40, max: 1000, fmt: b => (b[0] * 256 + b[1]) / 10 - 40 },
  0x3D: { name: 'Temperatura catalizador B2S1', unit: '°C', bytes: 2, min: -40, max: 1000, fmt: b => (b[0] * 256 + b[1]) / 10 - 40 },
  0x3E: { name: 'Temperatura catalizador B1S2', unit: '°C', bytes: 2, min: -40, max: 1000, fmt: b => (b[0] * 256 + b[1]) / 10 - 40 },
  0x3F: { name: 'Temperatura catalizador B2S2', unit: '°C', bytes: 2, min: -40, max: 1000, fmt: b => (b[0] * 256 + b[1]) / 10 - 40 },
  0x42: { name: 'Voltaje del módulo de control', unit: 'V', bytes: 2, min: 0, max: 20, fmt: b => (b[0] * 256 + b[1]) / 1000 },
  0x43: { name: 'Carga absoluta del motor', unit: '%', bytes: 2, min: 0, max: 100, fmt: b => (b[0] * 256 + b[1]) * 100 / 255 },
  0x44: { name: 'Lambda comandado', unit: 'λ', bytes: 2, min: 0, max: 2, fmt: b => (b[0] * 256 + b[1]) / 32768 },
  0x45: { name: 'Posición relativa del acelerador', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x46: { name: 'Temperatura ambiente', unit: '°C', bytes: 1, min: -40, max: 60, fmt: b => b[0] - 40 },
  0x47: { name: 'Posición acelerador B', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x49: { name: 'Posición pedal acelerador D', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x4A: { name: 'Posición pedal acelerador E', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x4C: { name: 'Acelerador comandado (ECU)', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x4D: { name: 'Tiempo de motor con testigo (MIL)', unit: 'min', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
  0x4E: { name: 'Tiempo desde borrado de códigos', unit: 'min', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
  0x52: { name: 'Porcentaje de etanol', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x5A: { name: 'Posición relativa pedal acelerador', unit: '%', bytes: 1, min: 0, max: 100, fmt: b => b[0] * 100 / 255 },
  0x5C: { name: 'Temperatura del aceite', unit: '°C', bytes: 1, min: -40, max: 160, fmt: b => b[0] - 40 },
  0x5E: { name: 'Consumo de combustible', unit: 'L/h', bytes: 2, min: 0, max: 100, fmt: b => (b[0] * 256 + b[1]) / 20 },
  0x61: { name: 'Par motor demandado', unit: '%', bytes: 1, min: -125, max: 130, fmt: b => b[0] - 125 },
  0x62: { name: 'Par motor actual', unit: '%', bytes: 1, min: -125, max: 130, fmt: b => b[0] - 125 },
  0x63: { name: 'Par motor de referencia', unit: 'Nm', bytes: 2, min: 0, max: 65535, fmt: b => b[0] * 256 + b[1] },
};

// PIDs preferidos para el panel de gauges (si el carro los soporta)
const DASH_PIDS = [0x0C, 0x0D, 0x05, 0x04, 0x11, 0x42, 0x0F, 0x10];

// PIDs por defecto para gráficas en vivo
const DEFAULT_CHART_PIDS = [0x0C, 0x0D, 0x05, 0x04];

// PIDs consultados en freeze frame (modo 02), si están disponibles
const FREEZE_PIDS = [0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x2F, 0x33, 0x42];

// --- Monitores de emisiones (PID 01, bytes B-D) ------------------------------
const MONITORS_COMMON = [
  { bitA: 0, bitC: 4, name: 'Fallos de encendido (misfire)' },
  { bitA: 1, bitC: 5, name: 'Sistema de combustible' },
  { bitA: 2, bitC: 6, name: 'Componentes integrales (CCM)' },
];
const MONITORS_SPARK = [ // encendido por chispa (gasolina)
  { bit: 0, name: 'Catalizador' },
  { bit: 1, name: 'Catalizador calentado' },
  { bit: 2, name: 'Sistema EVAP' },
  { bit: 3, name: 'Sistema de aire secundario' },
  { bit: 4, name: 'Refrigerante A/C' },
  { bit: 5, name: 'Sensores de oxígeno (O2)' },
  { bit: 6, name: 'Calentador sensores O2' },
  { bit: 7, name: 'Sistema EGR / VVT' },
];
const MONITORS_DIESEL = [ // encendido por compresión (diésel)
  { bit: 0, name: 'Catalizador NMHC' },
  { bit: 1, name: 'Tratamiento de NOx/SCR' },
  { bit: 3, name: 'Presión de sobrealimentación' },
  { bit: 5, name: 'Sensor de gases de escape' },
  { bit: 6, name: 'Filtro de partículas (DPF)' },
  { bit: 7, name: 'Sistema EGR / VVT' },
];

// --- Base de datos de códigos DTC (español) ----------------------------------
const DTC_DB = {
  P0010: 'Actuador posición árbol de levas "A" (Banco 1) — circuito',
  P0011: 'Posición árbol de levas "A" (Banco 1) — sincronización sobreavanzada',
  P0012: 'Posición árbol de levas "A" (Banco 1) — sincronización retardada',
  P0013: 'Actuador posición árbol de levas "B" (Banco 1) — circuito',
  P0014: 'Posición árbol de levas "B" (Banco 1) — sincronización sobreavanzada',
  P0016: 'Correlación posición cigüeñal / árbol de levas (Banco 1, Sensor A)',
  P0017: 'Correlación posición cigüeñal / árbol de levas (Banco 1, Sensor B)',
  P0018: 'Correlación posición cigüeñal / árbol de levas (Banco 2, Sensor A)',
  P0020: 'Actuador posición árbol de levas "A" (Banco 2) — circuito',
  P0021: 'Posición árbol de levas "A" (Banco 2) — sincronización sobreavanzada',
  P0030: 'Calentador sensor O2 (B1S1) — circuito',
  P0031: 'Calentador sensor O2 (B1S1) — circuito bajo',
  P0032: 'Calentador sensor O2 (B1S1) — circuito alto',
  P0036: 'Calentador sensor O2 (B1S2) — circuito',
  P0037: 'Calentador sensor O2 (B1S2) — circuito bajo',
  P0038: 'Calentador sensor O2 (B1S2) — circuito alto',
  P0087: 'Presión de riel/sistema de combustible demasiado baja',
  P0088: 'Presión de riel/sistema de combustible demasiado alta',
  P0089: 'Regulador de presión de combustible — rendimiento',
  P0100: 'Sensor de flujo de aire (MAF) — circuito',
  P0101: 'Sensor de flujo de aire (MAF) — rango/rendimiento',
  P0102: 'Sensor de flujo de aire (MAF) — entrada baja',
  P0103: 'Sensor de flujo de aire (MAF) — entrada alta',
  P0105: 'Sensor de presión de admisión (MAP) — circuito',
  P0106: 'Sensor de presión de admisión (MAP) — rango/rendimiento',
  P0107: 'Sensor de presión de admisión (MAP) — entrada baja',
  P0108: 'Sensor de presión de admisión (MAP) — entrada alta',
  P0110: 'Sensor temperatura aire admisión (IAT) — circuito',
  P0111: 'Sensor temperatura aire admisión (IAT) — rango/rendimiento',
  P0112: 'Sensor temperatura aire admisión (IAT) — entrada baja',
  P0113: 'Sensor temperatura aire admisión (IAT) — entrada alta',
  P0115: 'Sensor temperatura refrigerante (ECT) — circuito',
  P0116: 'Sensor temperatura refrigerante (ECT) — rango/rendimiento',
  P0117: 'Sensor temperatura refrigerante (ECT) — entrada baja',
  P0118: 'Sensor temperatura refrigerante (ECT) — entrada alta',
  P0120: 'Sensor posición acelerador (TPS) "A" — circuito',
  P0121: 'Sensor posición acelerador (TPS) "A" — rango/rendimiento',
  P0122: 'Sensor posición acelerador (TPS) "A" — entrada baja',
  P0123: 'Sensor posición acelerador (TPS) "A" — entrada alta',
  P0125: 'Temperatura de refrigerante insuficiente para control en lazo cerrado',
  P0128: 'Termostato — temperatura de refrigerante por debajo de la regulada',
  P0130: 'Sensor O2 (B1S1) — circuito',
  P0131: 'Sensor O2 (B1S1) — voltaje bajo',
  P0132: 'Sensor O2 (B1S1) — voltaje alto',
  P0133: 'Sensor O2 (B1S1) — respuesta lenta',
  P0134: 'Sensor O2 (B1S1) — sin actividad detectada',
  P0135: 'Calentador sensor O2 (B1S1) — mal funcionamiento',
  P0136: 'Sensor O2 (B1S2) — circuito',
  P0137: 'Sensor O2 (B1S2) — voltaje bajo',
  P0138: 'Sensor O2 (B1S2) — voltaje alto',
  P0140: 'Sensor O2 (B1S2) — sin actividad detectada',
  P0141: 'Calentador sensor O2 (B1S2) — mal funcionamiento',
  P0150: 'Sensor O2 (B2S1) — circuito',
  P0151: 'Sensor O2 (B2S1) — voltaje bajo',
  P0152: 'Sensor O2 (B2S1) — voltaje alto',
  P0155: 'Calentador sensor O2 (B2S1) — mal funcionamiento',
  P0156: 'Sensor O2 (B2S2) — circuito',
  P0161: 'Calentador sensor O2 (B2S2) — mal funcionamiento',
  P0171: 'Mezcla demasiado pobre (Banco 1)',
  P0172: 'Mezcla demasiado rica (Banco 1)',
  P0174: 'Mezcla demasiado pobre (Banco 2)',
  P0175: 'Mezcla demasiado rica (Banco 2)',
  P0201: 'Inyector cilindro 1 — circuito',
  P0202: 'Inyector cilindro 2 — circuito',
  P0203: 'Inyector cilindro 3 — circuito',
  P0204: 'Inyector cilindro 4 — circuito',
  P0205: 'Inyector cilindro 5 — circuito',
  P0206: 'Inyector cilindro 6 — circuito',
  P0217: 'Sobretemperatura del motor',
  P0218: 'Sobretemperatura de la transmisión',
  P0230: 'Bomba de combustible — circuito primario',
  P0234: 'Turbo/supercargador — sobrepresión (overboost)',
  P0299: 'Turbo/supercargador — presión insuficiente (underboost)',
  P0300: 'Fallo de encendido aleatorio / múltiples cilindros (misfire)',
  P0301: 'Fallo de encendido en cilindro 1 (misfire)',
  P0302: 'Fallo de encendido en cilindro 2 (misfire)',
  P0303: 'Fallo de encendido en cilindro 3 (misfire)',
  P0304: 'Fallo de encendido en cilindro 4 (misfire)',
  P0305: 'Fallo de encendido en cilindro 5 (misfire)',
  P0306: 'Fallo de encendido en cilindro 6 (misfire)',
  P0307: 'Fallo de encendido en cilindro 7 (misfire)',
  P0308: 'Fallo de encendido en cilindro 8 (misfire)',
  P0325: 'Sensor de detonación 1 (Banco 1) — circuito',
  P0327: 'Sensor de detonación 1 (Banco 1) — entrada baja',
  P0328: 'Sensor de detonación 1 (Banco 1) — entrada alta',
  P0330: 'Sensor de detonación 2 (Banco 2) — circuito',
  P0335: 'Sensor posición cigüeñal (CKP) "A" — circuito',
  P0336: 'Sensor posición cigüeñal (CKP) "A" — rango/rendimiento',
  P0340: 'Sensor posición árbol de levas (CMP) "A" — circuito',
  P0341: 'Sensor posición árbol de levas (CMP) "A" — rango/rendimiento',
  P0345: 'Sensor posición árbol de levas (CMP) "A" (Banco 2) — circuito',
  P0350: 'Bobina de encendido — circuito primario/secundario',
  P0351: 'Bobina de encendido "A" — circuito',
  P0352: 'Bobina de encendido "B" — circuito',
  P0353: 'Bobina de encendido "C" — circuito',
  P0354: 'Bobina de encendido "D" — circuito',
  P0400: 'Recirculación de gases (EGR) — flujo incorrecto',
  P0401: 'Recirculación de gases (EGR) — flujo insuficiente',
  P0402: 'Recirculación de gases (EGR) — flujo excesivo',
  P0403: 'Recirculación de gases (EGR) — circuito',
  P0404: 'Recirculación de gases (EGR) — rango/rendimiento',
  P0410: 'Sistema de aire secundario — mal funcionamiento',
  P0411: 'Sistema de aire secundario — flujo incorrecto',
  P0420: 'Eficiencia del catalizador por debajo del umbral (Banco 1)',
  P0430: 'Eficiencia del catalizador por debajo del umbral (Banco 2)',
  P0440: 'Sistema de emisiones evaporativas (EVAP) — mal funcionamiento',
  P0441: 'Sistema EVAP — flujo de purga incorrecto',
  P0442: 'Sistema EVAP — fuga detectada (pequeña)',
  P0443: 'Válvula de purga EVAP — circuito',
  P0446: 'Ventilación EVAP — circuito',
  P0455: 'Sistema EVAP — fuga detectada (grande) — revisar tapa de gasolina',
  P0456: 'Sistema EVAP — fuga detectada (muy pequeña)',
  P0457: 'Sistema EVAP — fuga detectada (tapa de gasolina suelta o mal puesta)',
  P0460: 'Sensor nivel de combustible — circuito',
  P0461: 'Sensor nivel de combustible — rango/rendimiento',
  P0462: 'Sensor nivel de combustible — entrada baja',
  P0463: 'Sensor nivel de combustible — entrada alta',
  P0480: 'Ventilador de refrigeración 1 — circuito de control',
  P0500: 'Sensor velocidad del vehículo (VSS) — mal funcionamiento',
  P0501: 'Sensor velocidad del vehículo (VSS) — rango/rendimiento',
  P0505: 'Sistema de control de ralentí — mal funcionamiento',
  P0506: 'Control de ralentí — RPM más bajas de lo esperado',
  P0507: 'Control de ralentí — RPM más altas de lo esperado',
  P0520: 'Sensor presión de aceite — circuito',
  P0562: 'Voltaje del sistema bajo (batería/alternador)',
  P0563: 'Voltaje del sistema alto',
  P2101: 'Actuador del acelerador electrónico — rango/rendimiento',
  P2103: 'Motor del acelerador electrónico — corriente alta',
  P2111: 'Acelerador electrónico — atascado abierto',
  P2112: 'Acelerador electrónico — atascado cerrado',
  P2118: 'Motor del acelerador — corriente fuera de rango',
  P2119: 'Cuerpo de aceleración — rango/rendimiento',
  P2195: 'Sensor O2 (B1S1) — señal atascada en mezcla pobre',
  P2196: 'Sensor O2 (B1S1) — señal atascada en mezcla rica',
  P0600: 'Enlace de comunicación serial — mal funcionamiento',
  P0601: 'Módulo de control (ECU) — error de memoria interna (checksum)',
  P0602: 'Módulo de control (ECU) — error de programación',
  P0603: 'Módulo de control (ECU) — error de memoria KAM',
  P0604: 'Módulo de control (ECU) — error de memoria RAM',
  P0605: 'Módulo de control (ECU) — error de memoria ROM',
  P0606: 'Módulo de control (ECU) — fallo del procesador',
  P0700: 'Sistema de control de transmisión — solicitud de testigo (ver códigos de transmisión)',
  P0705: 'Sensor de rango de transmisión (PRNDL) — circuito',
  P0706: 'Sensor de rango de transmisión — rango/rendimiento',
  P0715: 'Sensor velocidad turbina (entrada transmisión) — circuito',
  P0720: 'Sensor velocidad de salida de transmisión — circuito',
  P0730: 'Relación de cambios incorrecta (transmisión)',
  P0731: 'Relación incorrecta en 1ª marcha',
  P0732: 'Relación incorrecta en 2ª marcha',
  P0733: 'Relación incorrecta en 3ª marcha',
  P0734: 'Relación incorrecta en 4ª marcha',
  P0740: 'Embrague del convertidor de par — circuito',
  P0741: 'Embrague del convertidor de par — atascado abierto / rendimiento',
  P0750: 'Solenoide de cambio "A" — mal funcionamiento',
  P0755: 'Solenoide de cambio "B" — mal funcionamiento',
  P0841: 'Sensor presión fluido de transmisión — rango/rendimiento',
  P1000: 'Código de fabricante: monitores OBD no completados (típico Ford)',
  U0100: 'Pérdida de comunicación con la ECU del motor',
  U0101: 'Pérdida de comunicación con el módulo de transmisión (TCM)',
  U0121: 'Pérdida de comunicación con el módulo de frenos ABS',
  U0140: 'Pérdida de comunicación con el módulo de carrocería (BCM)',
  U0155: 'Pérdida de comunicación con el tablero de instrumentos',
  B0001: 'Módulo de airbag/SRS — fallo en etapa de despliegue',
  C0035: 'Sensor de velocidad rueda delantera izquierda — circuito',
  C0040: 'Sensor de velocidad rueda delantera derecha — circuito',
};

// Descripción genérica por familia cuando el código no está en la base
function dtcGenericDesc(code) {
  const sys = { P: 'Tren motriz (motor/transmisión)', C: 'Chasis (frenos/suspensión/dirección)', B: 'Carrocería (airbag/cierres/clima)', U: 'Red de comunicación (CAN)' }[code[0]] || 'Sistema desconocido';
  const origin = code[1] === '0' ? 'código estándar SAE' : 'código específico del fabricante';
  let area = '';
  if (code[0] === 'P' && code[1] === '0') {
    const d = code[2];
    area = {
      '0': ' — medición aire/combustible y controles auxiliares de emisiones',
      '1': ' — medición de aire y combustible',
      '2': ' — circuito de inyectores',
      '3': ' — sistema de encendido / fallos de encendido',
      '4': ' — controles auxiliares de emisiones (EGR, EVAP, catalizador)',
      '5': ' — control de velocidad y ralentí',
      '6': ' — módulo de control y salidas',
      '7': ' — transmisión',
      '8': ' — transmisión',
      '9': ' — transmisión',
    }[d] || '';
  }
  return `${sys} (${origin})${area}. Consulta el manual del fabricante para el detalle exacto.`;
}

// La base específica de marca activa se elige con el perfil de vehículo
// (setVehicleProfile en app.js). Los códigos B/C/U chocan entre marcas
// (p. ej. C1201 significa cosas distintas en Hyundai y Toyota).
let BRAND_DTC_DB = {};
let BRAND_MODULES = [];

function dtcDescribe(code) {
  return DTC_DB[code] || BRAND_DTC_DB[code] || dtcGenericDesc(code);
}

// --- Diagnóstico específico Hyundai/Kia (Genesis BH 2012 3.8L) ---------------
// Direcciones CAN de módulos usadas por Hyundai/Kia (11 bits, 500 kbps).
// Documentadas por la comunidad (GDS/Torque/openpilot). Solo LECTURA.
const HYUNDAI_MODULES = [
  { id: 'ENG',  name: 'Motor (ECM)',                req: 0x7E0, resp: 0x7E8 },
  { id: 'TCU',  name: 'Transmisión automática (TCM)', req: 0x7E1, resp: 0x7E9 },
  { id: 'ABS',  name: 'Frenos ABS / ESP',           req: 0x7D1, resp: 0x7D9 },
  { id: 'SRS',  name: 'Airbag (SRS)',               req: 0x7D2, resp: 0x7DA },
  { id: 'EPS',  name: 'Dirección asistida (MDPS)',  req: 0x7D4, resp: 0x7DC },
  { id: 'CLU',  name: 'Tablero de instrumentos',    req: 0x7C6, resp: 0x7CE },
  { id: 'AC',   name: 'Clima (A/C)',                req: 0x7B3, resp: 0x7BB },
  { id: 'TPMS', name: 'Presión de llantas (TPMS)',  req: 0x7A0, resp: 0x7A8 },
];

// Códigos específicos Hyundai/Kia más comunes (los que no cubre el estándar SAE)
const HYUNDAI_DTC_DB = {
  P1326: 'Hyundai: sensor de detonación — señal anormal / vibración del motor detectada',
  P1505: 'Hyundai: actuador de ralentí — circuito abierto (banco de apertura)',
  P1506: 'Hyundai: actuador de ralentí — corto a tierra (apertura)',
  P1507: 'Hyundai: actuador de ralentí — circuito abierto (cierre)',
  P1508: 'Hyundai: actuador de ralentí — corto a tierra (cierre)',
  P1690: 'Hyundai: inmovilizador SMARTRA — sin respuesta / mal funcionamiento',
  P1691: 'Hyundai: inmovilizador — error de antena',
  P1692: 'Hyundai: inmovilizador — error de lámpara indicadora',
  P1693: 'Hyundai: inmovilizador — error de transponder (chip de la llave)',
  P1694: 'Hyundai: inmovilizador — error de mensaje de la ECU',
  P1695: 'Hyundai: inmovilizador — error de memoria EEPROM',
  C1101: 'Hyundai: voltaje de batería fuera de rango (módulo ABS/ESP)',
  C1102: 'Hyundai: voltaje de alimentación anormal',
  C1200: 'Hyundai: sensor de velocidad rueda delantera izquierda — circuito abierto/corto',
  C1201: 'Hyundai: sensor de velocidad rueda delantera izquierda — señal anormal',
  C1202: 'Hyundai: sensor de velocidad rueda delantera derecha — circuito abierto/corto',
  C1203: 'Hyundai: sensor de velocidad rueda delantera derecha — señal anormal',
  C1204: 'Hyundai: sensor de velocidad rueda trasera izquierda — circuito abierto/corto',
  C1205: 'Hyundai: sensor de velocidad rueda trasera izquierda — señal anormal',
  C1206: 'Hyundai: sensor de velocidad rueda trasera derecha — circuito abierto/corto',
  C1207: 'Hyundai: sensor de velocidad rueda trasera derecha — señal anormal',
  C1611: 'Hyundai: sin comunicación CAN con la ECU del motor (tiempo agotado)',
  C1612: 'Hyundai: sin comunicación CAN con el módulo de transmisión',
  C1616: 'Hyundai: bus CAN fuera de servicio (bus off)',
  B1101: 'Hyundai: voltaje de batería demasiado alto (módulo airbag)',
  B1102: 'Hyundai: voltaje de batería demasiado bajo (módulo airbag)',
};

// --- Diagnóstico específico Toyota (Corolla 2013 1.8L 2ZR-FE) ----------------
// Direcciones CAN de módulos Toyota (11 bits, documentadas por la comunidad
// Techstream/carloop). Solo LECTURA.
const TOYOTA_MODULES = [
  { id: 'ENG',  name: 'Motor (ECM)',                 req: 0x7E0, resp: 0x7E8 },
  { id: 'ABS',  name: 'Frenos ABS / VSC',            req: 0x7B0, resp: 0x7B8 },
  { id: 'SRS',  name: 'Airbag (SRS)',                req: 0x780, resp: 0x788 },
  { id: 'EPS',  name: 'Dirección asistida (EPS)',    req: 0x7A1, resp: 0x7A9 },
  { id: 'CLU',  name: 'Tablero de instrumentos',     req: 0x7C0, resp: 0x7C8 },
  { id: 'AC',   name: 'Clima (A/C)',                 req: 0x7C4, resp: 0x7CC },
];

const TOYOTA_DTC_DB = {
  P1300: 'Toyota: circuito del ignitor — mal funcionamiento (cilindro 1)',
  P1305: 'Toyota: circuito del ignitor — mal funcionamiento (cilindro 2)',
  P1310: 'Toyota: circuito del ignitor — mal funcionamiento (cilindro 3)',
  P1315: 'Toyota: circuito del ignitor — mal funcionamiento (cilindro 4)',
  P1335: 'Toyota: sin señal del sensor de cigüeñal con el motor girando',
  P1349: 'Toyota: sistema VVT — mal funcionamiento (Banco 1)',
  P1520: 'Toyota: interruptor de luz de freno — señal anormal',
  P1605: 'Toyota: CPU de control de detonación — fallo interno',
  P1656: 'Toyota: válvula OCV del VVT — circuito abierto/corto (Banco 1)',
  C0200: 'Toyota: sensor de velocidad rueda delantera derecha — señal anormal',
  C0205: 'Toyota: sensor de velocidad rueda delantera izquierda — señal anormal',
  C0210: 'Toyota: sensor de velocidad rueda trasera derecha — señal anormal',
  C0215: 'Toyota: sensor de velocidad rueda trasera izquierda — señal anormal',
  C1201: 'Toyota: falla en el control del motor — VSC/TRAC deshabilitados (revisa primero los códigos P del motor)',
  C1241: 'Toyota: voltaje de alimentación bajo o anormal (módulo ABS/VSC)',
  C1249: 'Toyota: circuito del interruptor de luz de freno — abierto',
};

// --- Perfiles de vehículo ----------------------------------------------------
const VEHICLE_PROFILES = {
  hyundai_genesis_2012: {
    label: 'Hyundai Genesis 2012 · 3.8L V6',
    brand: 'Hyundai/Kia',
    modules: HYUNDAI_MODULES,
    dtcDb: HYUNDAI_DTC_DB,
  },
  toyota_corolla_2013: {
    label: 'Toyota Corolla 2013 · 1.8L',
    brand: 'Toyota',
    modules: TOYOTA_MODULES,
    dtcDb: TOYOTA_DTC_DB,
  },
  generic: {
    label: 'Otro vehículo (OBD-II genérico)',
    brand: 'Genérico',
    modules: [],
    dtcDb: {},
  },
};

// --- Decodificación básica de VIN --------------------------------------------
const VIN_WMI_REGION = { 1: 'EE. UU.', 4: 'EE. UU.', 5: 'EE. UU.', 2: 'Canadá', 3: 'México', J: 'Japón', K: 'Corea del Sur', L: 'China', S: 'Reino Unido', V: 'Francia/España', W: 'Alemania', Y: 'Suecia/Finlandia', Z: 'Italia', 9: 'Brasil' };
const VIN_YEAR = { A: 2010, B: 2011, C: 2012, D: 2013, E: 2014, F: 2015, G: 2016, H: 2017, J: 2018, K: 2019, L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025, T: 2026, V: 1997, W: 1998, X: 1999, Y: 2000, 1: 2001, 2: 2002, 3: 2003, 4: 2004, 5: 2005, 6: 2006, 7: 2007, 8: 2008, 9: 2009 };
function vinInfo(vin) {
  if (!vin || vin.length !== 17) return null;
  return {
    region: VIN_WMI_REGION[vin[0]] || 'Desconocida',
    year: VIN_YEAR[vin[9]] || null,
    wmi: vin.slice(0, 3), vds: vin.slice(3, 9), serial: vin.slice(9),
  };
}
