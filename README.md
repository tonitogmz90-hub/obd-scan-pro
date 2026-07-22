# OBD Scan Pro 🚗

Escáner de diagnóstico OBD-II profesional que corre en Google Chrome y se conecta
por **Bluetooth LE** directo a tu adaptador OBD (Vgate iCar Pro BLE, Kingbolen,
OBDLink CX, clones ELM327 BLE, etc.). Sin instalar nada en el carro, sin apps de
la tienda. Funciona en cualquier vehículo con OBD-II (1996 en adelante).

## Qué hace

- **Panel** — gauges en tiempo real: RPM, velocidad, temperatura de refrigerante, carga del motor, acelerador, voltaje, temperatura de admisión y MAF.
- **Códigos de error (DTC)** — almacenados, pendientes y permanentes, con descripción en español (base de datos de +180 códigos y decodificador genérico para el resto). Borrado de códigos con confirmación.
- **Datos en vivo** — gráficas en tiempo real de hasta 8 sensores a la vez + tabla con todos los sensores que soporta tu carro.
- **Freeze frame** — la "foto" del motor en el instante en que se registró la falla.
- **Módulos (Hyundai/Kia)** — escaneo estilo GDS de las computadoras del carro: ABS/ESP, airbag (SRS), transmisión, dirección (MDPS), tablero, clima y TPMS, con lectura de códigos por UDS o KWP2000 según responda cada módulo. Solo lectura. Afinado para el Hyundai Genesis BH 2012 3.8L; funciona en la mayoría de Hyundai/Kia por CAN (2008+).
- **Monitores de emisiones** — estado de las autopruebas (catalizador, EVAP, O2…), útil para verificación vehicular.
- **Vehículo** — VIN con decodificación (año/región), calibración de la ECU, protocolo, voltaje de batería.
- **Terminal** — comandos AT/OBD directos al adaptador, para usuarios avanzados.
- **Modo demo** — motor simulado con códigos de error de ejemplo para probar la app sin el carro.

## Cómo usarla en la PC (Windows)

1. Doble clic a **`Iniciar OBD Scan Pro.bat`** — abre `http://localhost:8347` en tu navegador.
   (Si se abre en un navegador que no es Chrome/Edge, copia esa dirección en Chrome.)
2. Enchufa el adaptador al puerto OBD del carro (bajo el volante) y pon el switch en ON (o motor encendido).
3. Pulsa **Conectar adaptador** y elige tu OBD en la lista de Bluetooth.
   ⚠ Los adaptadores BLE **no** se emparejan en Ajustes de Windows — la app se conecta directo.
4. Espera la detección de protocolo y listo.

## Cómo usarla en el teléfono (Android)

La misma app funciona en Chrome de Android, pero Chrome solo permite Bluetooth en
páginas **https**. La forma fácil: subir esta carpeta a un hosting https gratuito
(GitHub Pages, Netlify, Cloudflare Pages) y abrir esa URL en el teléfono.
Pídeme ayuda y te lo dejo publicado en 5 minutos.

## Notas técnicas

- Protocolo: ELM327 sobre GATT BLE (perfiles FFF0/FFE0/18F0/Nordic UART, con autodetección de características notify/write).
- Servicios OBD implementados: 01 (datos en vivo + estado), 02 (freeze frame), 03/07/0A (DTC), 04 (borrado), 09 (VIN/CAL ID/ECU).
- Detección automática de PIDs soportados (bloques 0x00–0xC0).
- Sin dependencias externas: HTML + JS puro.

## Limitaciones honestas

- Lee el estándar OBD-II completo (lo que exige la ley a todos los carros). Los sistemas propietarios del fabricante (ABS, airbag, transmisión avanzada, TPMS) usan protocolos cerrados que requieren equipo de marca — igual que YMOBD y la mayoría de escáneres genéricos.
- Adaptadores Bluetooth *clásico* (no BLE) no son visibles para Chrome; para esos se necesita otra vía (puerto COM). Si tu adaptador no aparece, dímelo y hacemos la versión COM.
