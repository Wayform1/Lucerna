# Formato de proyecto `.lmr`

`.lmr` es el formato propio de Lucerna. Es un archivo **JSON UTF-8** con extensión `.lmr`, pensado para ser legible y fácil de versionar. Contiene el escenario, las luminarias y los ajustes visuales, además de las definiciones de los fixtures propios que use el proyecto.

## Ejemplo completo

```json
{
  "format": "lucerna-project",
  "app": "Lucerna",
  "version": 1,
  "savedAt": "2026-12-07T00:00:00.000Z",
  "stage": {
    "name": "Mi escenario",
    "width": 12,
    "depth": 8,
    "height": 8,
    "trim": 6
  },
  "fixtures": [
    {
      "id": "fx_m1a2b3c",
      "catalogId": "Stairville::LED PAR56",
      "label": "PAR 1",
      "group": "Barra 1",
      "x": -3,
      "y": 6,
      "z": 2.3,
      "aimMode": "target",
      "targetX": 0,
      "targetZ": 0,
      "pan": 0,
      "tilt": 0,
      "angle": 25,
      "color": "#ffffff",
      "intensity": 85,
      "gobo": 0,
      "dmxMode": "Mode 1",
      "dmxUniverse": 0,
      "dmxAddress": 0,
      "dmxChannels": 5
    }
  ],
  "haze": 0.55,
  "showLabels": true,
  "customFixtures": []
}
```

## Campos de primer nivel

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `format` | `"lucerna-project"` | Identificador del formato. |
| `app` | `"Lucerna"` | Aplicación que generó el archivo. |
| `version` | número | Versión del formato. Actualmente `1`. |
| `savedAt` | ISO 8601 | Fecha de guardado. |
| `stage` | objeto | Medidas y nombre del escenario. |
| `fixtures` | array | Luminarias colocadas. |
| `haze` | 0–1 | Densidad de niebla. |
| `showLabels` | booleano | Mostrar etiquetas en el 3D. |
| `customFixtures` | array | Fichas de fixtures propios usadas por el proyecto. Opcional. |

## Escenario (`stage`)

| Campo | Unidad | Descripción |
| --- | --- | --- |
| `name` | texto | Nombre del escenario. |
| `width` | m | Ancho del escenario (eje X). |
| `depth` | m | Fondo del escenario (eje Z). |
| `height` | m | Alto del espacio escénico. |
| `trim` | m | Altura de las barras o truss sobre el suelo. |

Sistema de coordenadas: el centro del escenario es `(0, 0)`; **X** va de `-width/2` a `+width/2`, **Z** de `-depth/2` a `+depth/2` e **Y** es la altura, con el suelo en `y = 0`.

## Luminaria (`fixtures[]`)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | texto | Identificador único dentro del proyecto. |
| `catalogId` | texto | ID del catálogo, con forma `Fabricante::Modelo`. Los fixtures propios empiezan por `custom:`. |
| `label` | texto | Nombre visible de la luminaria. |
| `group` | texto | Grupo o barra a la que pertenece. |
| `x`, `y`, `z` | m | Posición de la luminaria. |
| `aimMode` | `"target"` o `"manual"` | Modo de apuntado. |
| `targetX`, `targetZ` | m | Punto del suelo al que apunta (solo en `target`). |
| `pan`, `tilt` | grados | Orientación manual (solo en `manual`). `tilt = 0` apunta hacia abajo. |
| `angle` | grados | Ángulo del haz. |
| `color` | `#rrggbb` | Color de la luz. |
| `intensity` | 0–100 | Intensidad en porcentaje. |
| `gobo` | entero | Índice del gobo procedural (`0` = haz abierto). |
| `dmxMode` | texto | Modo DMX, si procede de QLC+. |
| `dmxUniverse` | entero | Universo DMX basado en 0. |
| `dmxAddress` | entero | Dirección DMX basada en 0, como la guarda QLC+. |
| `dmxChannels` | entero | Número de canales ocupados. |

En modo `target`, `pan` y `tilt` son informativos: Lucerna calcula la orientación a partir de la posición y el objetivo. En modo `manual` se usan directamente.

## Fixtures propios (`customFixtures`)

Cuando el proyecto usa fichas importadas desde `.qxf` o creadas al importar un `.qxw` desconocido, se incluyen en este array. Así el archivo `.lmr` se puede abrir en otro equipo sin depender del almacenamiento local.

Cada elemento usa el mismo esquema que las fichas del catálogo:

```json
{
  "id": "custom:Acme:MegaBeam 9000",
  "m": "Acme",
  "n": "MegaBeam 9000",
  "t": "Moving Head",
  "k": "moving",
  "bmin": 16,
  "bmax": 20,
  "lm": 9000,
  "pmin": 540,
  "tmax": 270,
  "w": 18,
  "dw": 30,
  "dh": 50,
  "dd": 25,
  "pw": 350,
  "dmx": 16,
  "modes": [{ "name": "Advanced", "channels": 16 }],
  "f": {
    "rgb": false,
    "cmy": true,
    "wheel": true,
    "gobo": true,
    "pan": true,
    "tilt": true,
    "zoom": true,
    "strobe": true,
    "dimmer": true
  },
  "col": ["#ff0000", "#00ff00", "#0000ff"],
  "gobos": ["Puntos", "Estrella"],
  "src": "custom"
}
```

## Compatibilidad

- Los archivos `.json` exportados por versiones anteriores de Luces se pueden abrir: si no existe `format`, se interpretan como proyecto de Lucerna.
- Si un `catalogId` no está en el catálogo ni en `customFixtures`, la luminaria se descarta al abrir el proyecto y se avisa al usuario.
- Al cambiar `version`, Lucerna mantendrá la lectura de versiones anteriores siempre que sea posible.

## Importar un proyecto de QLC+ (`.qxw`)

Lucerna lee el XML del workspace de QLC+ y busca cada `Engine/Fixture` por fabricante y modelo. De QLC+ toma el nombre, el modo, el universo, la dirección y el número de canales. Los campos que no existen en QLC+ (posición, altura, color, gobo) se generan con valores razonables:

- las luminarias se reparten en filas centradas sobre el escenario actual,
- se colocan a la altura del truss (`stage.trim`),
- se apuntan al centro y se encienden al 85 %.

Las máquinas de humo se colocan en el suelo. Si el fabricante/modelo no está en el catálogo, se crea una ficha genérica `custom:` con el número de canales de QLC+ y se guarda en el dispositivo.
