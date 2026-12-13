# Lucerna

Diseñador visual de iluminación escénica para **Windows, Linux y Android**. Define el tamaño del escenario y la altura del truss, añade luminarias del catálogo de QLC+ y mira en 3D cómo caen los haces sobre el suelo.

![Lucerna](docs/captura.png)

## Qué hace

- **Escenario a medida**: ancho, fondo, alto del espacio y altura del truss con presets rápidos (Sala, Club, Teatro, Festival), campos numéricos y un deslizador para el truss. Incluye rejilla, cotas y estructura 3D.
- **Catálogo QLC+ offline**: 1.781 definiciones de fixtures con fabricante, tipo, canales DMX, pan/tilt, ángulo de haz, lúmenes, potencia, ruedas de color y gobos.
- **Fixtures propios**: importa archivos `.qxf` desde el panel «Añadir»; se guardan en el dispositivo.
- **Proyectos de QLC+**: abre un workspace `.qxw` y Lucerna importa sus luminarias, modos y direcciones DMX. Como QLC+ no guarda posiciones 3D, las coloca automáticamente en filas sobre el escenario.
- **Formato propio `.lmr`**: proyecto JSON legible y autocontenido, con las definiciones de tus fixtures propios incluidas.
- **Colocación flexible**: posición X/Y/Z, apuntado a un punto del suelo o pan/tilt manual, ángulo, intensidad, color y gobo procedural.
- **Visualización aproximada**: haces volumétricos aditivos, mancha de luz en el suelo, niebla ajustable y vistas 3D, planta, frente, lado y público.
- **Datos orientativos**: distancia, huella del haz, lux estimados, lúmenes, peso y potencia.
- **Una sola base**: React + Three.js, empaquetada con Electron (escritorio) y Capacitor (Android), además de PWA offline.

## Inicio rápido

```bash
npm install
npm run dev          # http://localhost:5173
npm run typecheck
npm run build        # genera dist/
```

> Si el binario de Electron no aparece tras instalar, ejecuta `npm install-scripts approve electron esbuild` y `npm rebuild electron`.

## Formatos de proyecto

### `.lmr` (formato propio de Lucerna)

El botón de guardar exporta un archivo `lucerna-<escenario>.lmr`. El contenido es JSON legible:

```json
{
  "format": "lucerna-project",
  "app": "Lucerna",
  "version": 1,
  "savedAt": "2026-12-07T00:00:00.000Z",
  "stage": { "name": "Mi escenario", "width": 12, "depth": 8, "height": 8, "trim": 6 },
  "fixtures": [],
  "haze": 0.55,
  "showLabels": true
}
```

Las medidas están en metros. El formato está documentado en [docs/FORMATO-LMR.md](docs/FORMATO-LMR.md). También se pueden abrir los antiguos `.json` exportados por versiones anteriores.

### Proyectos de QLC+ (`.qxw`)

Lucerna lee directamente un workspace de QLC+ 4/5. De cada luminaria conserva:

- fabricante y modelo (se buscan en el catálogo para recuperar óptica, potencia y colores),
- nombre, modo y universo,
- dirección y número de canales DMX.

Las luminarias que no existen en el catálogo se crean como fichas genéricas y se guardan en el dispositivo. Las direcciones DMX se muestran en el inspector. Si necesitas una ficha completa, importa su `.qxf` desde el panel «Añadir».

QLC+ no almacena posiciones físicas ni alturas, así que la importación reparte las luminarias en filas centradas usando el escenario actual. Después puedes moverlas y apuntarlas como cualquier otra.

## Consola DMX

La consola es un **módulo aparte** para reproducir el espectáculo: abre el `.qxw` diseñado en QLC+ (o el proyecto abierto en Lucerna), reconstruye su **consola virtual** y envía los 512 canales de cada universo por **Art-Net** a un nodo o interfaz DMX. Se abre con el botón de haz de luz de la barra superior y aparece **dentro de la misma ventana**, con un botón para volver al diseño o abrirla en una ventana aparte.

- **Consola virtual**: frames, SoloFrames, botones, faders, escenas, chasers, colecciones y EFX tal como están en el `.qxw`.
- **Parche**: respeta las direcciones de QLC+ (base 0 internamente, base 1 en pantalla), reparte las que faltan y avisa de solapes.
- **Monitor**: 512 canales por universo, salida y entrada, con valor, luminaria y rol de cada canal.
- **Salida Art-Net**: UDP 6454, difusión o IP fija, 25–50 fps, mezcla HTP, grand master, blackout y patrón de prueba.
- **Entrada Art-Net**: escucha lo que envía QLC+ u otra consola para comprobar el parche.
- **Usar diseño**: copia las luminarias del proyecto abierto en el diseñador a la consola.
- **Edición rápida**: intensidad, color, modo y dirección desde el detalle de cada luminaria.

La consola solo envía DMX en la app de escritorio; en el navegador funciona el parche, el monitor y la consola virtual. Los detalles, los roles de canal y los límites están en [docs/CONSOLA.md](docs/CONSOLA.md).

```bash
npm run dmx:selftest      # mapas de canal, parche y paquete Art-Net
npm run dmx:udp-test      # envío y escucha UDP reales en localhost
npm run console:selftest  # consola virtual: escenas, chaser, EFX y salida
npm run fixtures:maps     # regenera los mapas de canal del catálogo
```

## Escritorio (Windows / Linux)

```bash
npm run build:win        # release/Lucerna Setup 0.1.0.exe + versión portable
npm run build:linux      # AppImage y .deb (requiere Linux o WSL)
npm run build:linux:tar  # tar.gz para Linux, también desde Windows
```

En Windows se generan el instalador NSIS (con selección de carpeta y acceso directo) y `Lucerna 0.1.0.exe`, que funciona sin instalar. La configuración está en el campo `build` de `package.json`.

Para Linux se incluye `release/lucerna-0.1.0.tar.gz`:

```bash
tar -xzf lucerna-0.1.0.tar.gz
./lucerna-0.1.0/lucerna
```

El tar ya lleva los permisos correctos. Si tu descompresor no los conserva:

```bash
chmod +x lucerna-0.1.0/lucerna lucerna-0.1.0/chrome_crashpad_handler
sudo chown root:root lucerna-0.1.0/chrome-sandbox && sudo chmod 4755 lucerna-0.1.0/chrome-sandbox
```

Si el sandbox de Chromium no está disponible en tu distribución, arranca con `./lucerna-0.1.0/lucerna --no-sandbox`.

> AppImage y .deb se deben compilar en Linux: electron-builder no puede crear los enlaces simbólicos de los iconos desde Windows sin privilegios. El tar.gz se genera desde Windows y se corrige con `python scripts/fix-linux-tar.py release`.

## Android

```bash
npm run android:apk          # APK debug en android/app/build/outputs/apk/debug/
npm run android:apk:release  # APK release sin firmar
npm run android:open         # abre el proyecto en Android Studio
npm run android:icons        # regenera iconos y splash desde build/icon.svg
```

El script `scripts/build-android.ps1` localiza el JDK 21 (incluido `%LOCALAPPDATA%\jdk21`), define `ANDROID_HOME`, compila la web y lanza Gradle. También puedes abrir `android/` en Android Studio y ejecutar la app en un dispositivo.

Para instalar el APK debug por USB:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Estructura

```text
src/
  App.tsx              Layout, atajos, import/export y hojas móviles
  store.ts             Estado global (Zustand + persistencia)
  catalog.ts           Búsqueda y helpers del catálogo
  customFixtures.ts    Importación .qxf y almacenamiento local
  projectFile.ts       Formato .lmr e importación de proyectos QLC+ .qxw
  optics.ts            Apuntado, huella del haz y lux estimados
  three/               Motor Three.js: escena, modelos y shaders
  components/          Paneles de escena, catálogo, lista e inspector
  console/             Módulo Consola DMX: consola virtual, parche y Art-Net
  data/fixtures.json   Catálogo QLC+ generado
console.html           Página independiente de la consola
electron/main.cjs      Proceso principal de Electron
electron/artnet.cjs    Servicio UDP Art-Net
electron/preload.cjs   Puente `lucerna.dmx` para la consola
scripts/               Catálogo, mapas de canal, pruebas DMX, iconos y builds
android/               Proyecto Capacitor para Android
docs/                  Documentación del formato, la consola y capturas
```

## Atajos

| Tecla | Acción |
| --- | --- |
| `1`–`5` | Vistas 3D, planta, frente, lado, público |
| `L` | Mostrar u ocultar etiquetas |
| `Supr` | Borrar luminaria seleccionada |
| `Ctrl` + `D` | Duplicar luminaria |
| `Ctrl` + `S` | Guardar proyecto `.lmr` |
| `Esc` | Cerrar paneles y diálogos |

## Publicar en GitHub

El repositorio ya incluye `.gitignore`, `.gitattributes`, licencia, aviso de terceros y un workflow de integración continua. Con Git instalado:

```bash
git init
git add .
git commit -m "Lucerna 0.1.0"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/lucerna.git
git push -u origin main
```

Sustituye `TU_USUARIO` por tu cuenta. No subas `release/`, `node_modules/`, `dist/` ni claves de firma: ya están excluidos.

## Licencia y créditos

El código de Lucerna se distribuye bajo licencia MIT (ver [LICENSE](LICENSE)).

El catálogo `src/data/fixtures.json` se genera desde el repositorio [mcallegari/qlcplus](https://github.com/mcallegari/qlcplus) (Apache License 2.0) con `npm run fixtures`. Consulta [NOTICE](NOTICE) para la atribución completa. QLC+ es un proyecto independiente; Lucerna no está afiliada oficialmente.

Los lux mostrados son una estimación orientativa a partir de lúmenes, ángulo y distancia; no sustituyen un cálculo fotométrico ni una medición real.
