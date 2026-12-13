# Consola DMX

La consola es un **módulo aparte** de Lucerna. Diseñas el espectáculo en QLC+, abres el workspace `.qxw` (o un `.lmr` guardado desde Lucerna) y Lucerna reconstruye la **consola virtual** de QLC+ —frames, botones, faders y funciones— para reproducir el show. Calcula el parche, muestra los 512 canales de cada universo y los envía por **Art-Net** a un nodo o interfaz DMX.

No sustituye al diseñador 3D: es un módulo con su propio estado y estilos que puede abrirse dentro de la app de diseño, en una ventana aparte o como página propia (`console.html`).

## Cómo abrirla

- **Dentro del diseñador**: botón de haz de luz en la barra superior. La consola ocupa la ventana principal y el botón **Diseño** (o `Esc`) vuelve al escenario.
- **Ventana aparte**: desde la propia consola, botón **Ventana**. Es útil para dejar el diseño en un monitor y la consola en otro.
- **Página independiente**: `console.html` junto a `index.html`. Incluye la consola virtual, el parche y el monitor; la salida Art-Net solo funciona en Electron porque un navegador no puede enviar UDP.

Al abrirla por primera vez hereda el proyecto del diseñador si la consola todavía no tenía ninguno. Si ya había un proyecto cargado, no se pisa: usa **Usar diseño** para copiar el proyecto actual del diseñador.

## Flujo de trabajo

1. Diseña y parchea en QLC+ (fixtures, modos, direcciones y consola virtual).
2. Guarda el workspace `.qxw`.
3. Ábrelo en la consola (botón **Abrir** o arrastrándolo sobre la ventana).
4. Reproduce el show desde la **Consola virtual**: pulsa botones, mueve faders y lanza chasers o EFX.
5. Revisa el parche y el monitor si algo no responde.
6. Elige destino Art-Net (IP del nodo o difusión) y activa **Art-Net**.

La consola conserva el proyecto en `localStorage` (`lucerna-console-v1`), incluidos los ajustes de salida, así que al reabrirla sigue donde lo dejaste. Es una copia independiente: los cambios que hagas en la consola no modifican el proyecto abierto en el diseñador.

## Consola virtual

La vista **Consola virtual** reconstruye el `<VirtualConsole>` del `.qxw`: posición, tamaño, colores, fuentes, frames y cabeceras. Los widgets se dibujan con su geometría original y se escalan para caber en la ventana; si no caben, la zona de la consola se desplaza.

- **Frames y SoloFrame**: agrupan widgets y heredan los colores del `.qxw`. En un SoloFrame solo puede quedar una función activa; al pulsar otra se detienen las demás del grupo.
- **Botones**: `Toggle` activa y desactiva, `Flash` solo mientras se mantiene pulsado y `StopAll` detiene todo. Los botones sin función o con una función no soportada aparecen desactivados y se explica el motivo al pasar el ratón.
- **Faders**: los sliders en modo `Playback` controlan la intensidad de su función. El resto de modos (`Level`, `Submaster`, `GrandMaster`…) todavía no se reproducen.
- **Escenas**: aplican los valores de canal guardados por QLC+ (`FixtureVal`), con mezcla HTP entre funciones activas.
- **Chasers**: recorren sus pasos con la duración y los fundidos del workspace y repiten en bucle.
- **Colecciones**: lanzan a la vez las funciones que contienen.
- **EFX**: aproximación de `Circle`, `Eight`, `Line` y `Diamond`, con ancho, alto, rotación, offset, frecuencia y fase.

La barra superior de la consola virtual añade el **grand master**, la salida **ON/OFF**, **Detener todo** y el aviso de funciones sin soporte.

Cuando hay una consola virtual cargada, la salida deja de enviar la pose estática del diseñador: solo se envían las funciones activas. El grand master y el blackout se aplican después, sobre los valores ya mezclados. Al volver al diseñador, el proyecto y su escenario siguen intactos.

## Integración con el programa principal

El diseñador (`src/App.tsx`) carga la consola con `React.lazy` solo al pulsar el botón de haz:

```tsx
const ConsoleApp = lazy(() => import('./console/ConsoleApp'))

<ConsoleApp onExit={exitConsole} onUseDesign={useDesignInConsole} />
```

- `onExit` muestra el botón **Diseño** y hace que `Esc` vuelva al escenario.
- `onUseDesign` copia el proyecto actual del diseñador a la consola.
- Si la consola aún no tiene proyecto, se hereda el diseño automáticamente.

La consola sigue siendo un módulo: su código y su CSS van en un chunk aparte, y los estilos están aislados bajo `.console-app` para no tocar el diseñador. Si añades reglas nuevas a `console.css` sin prefijo, ejecuta:

```bash
node scripts/scope-console-css.mjs
```

## Parche

- Las direcciones del `.qxw` se respetan tal cual. QLC+ guarda `<Address>` en base 0; la interfaz muestra base 1 (`U1.001`).
- Las luminarias sin dirección reciben la primera dirección libre de su universo (`Repartir` vuelve a asignarlas todas).
- Los solapes entre direcciones explícitas se avisan en el panel; no se corrigen solos.
- Si un universo se llena, las luminarias automáticas pasan al siguiente.

## Mapas de canal

Cada modo del catálogo guarda una cadena `roles` con un carácter por canal. Se genera desde los `.qxf` de QLC+ con `npm run fixtures:maps`.

| Rol | Canal | Rol | Canal |
| --- | --- | --- | --- |
| `d` / `D` | dimmer / dimmer fino | `p` / `P` | pan / pan fino |
| `r` `g` `b` `w` | rojo, verde, azul, blanco | `t` / `T` | tilt / tilt fino |
| `a` `u` | ámbar, UV | `z` | zoom |
| `c` `m` `y` | cian, magenta, amarillo | `f` | foco |
| `G` | gobo | `s` | estrobo |
| `h` | rueda de color | `S` | velocidad |
| `o` | otro / auxiliar | | |

La codificación es aproximada en los canales que no son color ni dimmer: pan/tilt de 16 bits, zoom, gobo y rueda de color usan convenciones estándar y se pueden calibrar más adelante. Si un fixture no tiene mapa de QLC+, la consola deduce un orden por capacidades y lo marca como **mapa aproximado**.

## Salida Art-Net

- Un datagrama **ArtDMX** por universo y refresco, puerto UDP **6454**.
- Cabecera de 18 bytes, 512 canales, secuencia incremental y versión de protocolo 14.
- Destino por defecto `255.255.255.255` con difusión; se puede fijar la IP de un nodo.
- Refresco configurable entre 25 y 50 fps (40 por defecto). El bucle usa `setInterval`, no `requestAnimationFrame`.
- Mezcla **HTP** por universo: si dos luminarias comparten canal, gana el valor más alto.
- **Grand master** multiplica intensidad y color (no posición, zoom, foco ni gobo); **blackout** deja todos los canales a 0; el **patrón de prueba** recorre las luminarias sin tocar el proyecto.

## Entrada Art-Net

Con **Escuchar Art-Net** activo, la consola abre el puerto 6454 y muestra en el monitor de **Entrada** lo que envía QLC+ u otra consola. Sirve para comprobar el parche antes de cambiar el control. En esta fase la entrada solo alimenta el monitor; no mueve el escenario 3D.

## Pruebas

```bash
npm run dmx:selftest      # mapas de canal, parche, HTP y paquete ArtDMX
npm run dmx:udp-test      # envío y escucha UDP reales en localhost
npm run console:selftest  # lectura del .qxw, escenas, chaser, EFX y salida
```

Las pruebas compilan los módulos TypeScript con esbuild y los ejecutan en Node, sin abrir Electron.

## Límites de esta fase

- **RGB Matrix** y **Show** aparecen desactivados: sus botones no se reproducen todavía.
- **Audio**, **Vídeo**, **Sequence** y **Script** tampoco se ejecutan.
- El **XYPad** y los sliders que no son `Playback` se muestran, pero aún no mueven nada.
- El EFX es una aproximación: no clona al píxel los algoritmos ni la calibración de QLC+.
- Sin MIDI todavía (fase 2).
- Sin 3D en vivo: el escenario sigue siendo exclusivo del diseñador.
- La calibración fina de pan/tilt/gobo depende de cada luminaria.

## Estructura del módulo

```text
console.html               Página independiente
src/console/
  ConsoleApp.tsx           Layout de la consola (carga su propio CSS)
  main.tsx                 Punto de entrada de la página independiente
  store.ts                 Proyecto, workspace y ajustes (lucerna-console-v1)
  console.css              Estilos aislados bajo `.console-app`
  components/              Parche, monitor, detalle y salida
  components/VirtualConsole.tsx  Frames, botones, faders y barra del show
  qlc/workspace.ts         Lector del Virtual Console y funciones del .qxw
  qlc/engine.ts            Motor de reproducción (escenas, chasers, EFX)
  dmx/roles.ts             Modos, roles y codificación fixture → DMX
  dmx/patch.ts             Parche automático, HTP y patrón de prueba
  dmx/artnet.ts            ArtDMX/ArtPoll y lectura de paquetes
  dmx/useDmx.ts            Bucles de salida, entrada y monitor
  dmx/bridge.ts            Puente con Electron
electron/artnet.cjs        Servicio UDP del proceso principal
electron/preload.cjs       API `lucerna.dmx` y `lucerna.openConsole`
scripts/console-selftest.mjs    Prueba del workspace y del motor
scripts/scope-console-css.mjs  Aísla los estilos de la consola
```
