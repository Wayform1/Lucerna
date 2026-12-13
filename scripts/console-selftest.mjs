/**
 * Prueba de la consola virtual de QLC+ sin abrir el navegador:
 *   npm run console:selftest
 *
 * Compila el lector del workspace y el motor de reproducción con esbuild y
 * comprueba frames, botones, faders, escenas, chasers, EFX y la mezcla DMX.
 */
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const sample = `<?xml version="1.0" encoding="UTF-8"?>
<Workspace xmlns="http://www.qlcplus.org/Workspace">
 <Engine>
  <Fixture>
   <Manufacturer>Acme</Manufacturer><Model>Dotline180</Model><Mode>14 Channel</Mode>
   <ID>0</ID><Name>Mover 1</Name><Universe>0</Universe><Address>0</Address><Channels>14</Channels>
  </Fixture>
  <Fixture>
   <Manufacturer>Acme</Manufacturer><Model>Dotline180</Model><Mode>14 Channel</Mode>
   <ID>7</ID><Name>Mover 2</Name><Universe>0</Universe><Address>20</Address><Channels>14</Channels>
  </Fixture>
  <Function ID="0" Type="Scene" Name="Rojo">
   <Speed FadeIn="0" FadeOut="0" Duration="0"/>
   <FixtureVal ID="0">0,200,1,10</FixtureVal>
  </Function>
  <Function ID="1" Type="Scene" Name="Azul">
   <Speed FadeIn="0" FadeOut="0" Duration="0"/>
   <FixtureVal ID="7">0,40</FixtureVal>
  </Function>
  <Function ID="2" Type="Chaser" Name="Chase">
   <Speed FadeIn="0" FadeOut="0" Duration="1000"/>
   <Direction>Forward</Direction>
   <RunOrder>Loop</RunOrder>
   <Step Number="0" FadeIn="0" Hold="0" FadeOut="0">0</Step>
   <Step Number="1" FadeIn="0" Hold="0" FadeOut="0">1</Step>
  </Function>
  <Function ID="3" Type="RGBMatrix" Name="LEDs"/>
  <Function ID="4" Type="EFX" Name="Circulo">
   <Fixture><ID>0</ID><Head>0</Head><Mode>0</Mode></Fixture>
   <Speed FadeIn="0" FadeOut="0" Duration="1000"/>
   <Direction>Forward</Direction>
   <RunOrder>Loop</RunOrder>
   <Algorithm>Circle</Algorithm>
   <Width>100</Width><Height>80</Height><Rotation>0</Rotation>
   <Axis Name="X"><Offset>128</Offset><Frequency>2</Frequency><Phase>0</Phase></Axis>
   <Axis Name="Y"><Offset>128</Offset><Frequency>2</Frequency><Phase>90</Phase></Axis>
  </Function>
  <Function ID="5" Type="Scene" Name="Dimmer">
   <Speed FadeIn="0" FadeOut="0" Duration="0"/>
   <FixtureVal ID="0">3,200,4,10</FixtureVal>
  </Function>
 </Engine>
 <VirtualConsole>
  <Frame Caption="">
   <Frame Caption="Cabezas" ID="0">
    <Appearance>
     <ForegroundColor>Default</ForegroundColor>
     <BackgroundColor>Default</BackgroundColor>
     <Font>Segoe UI,18,-1,5,700,0,0,0,0,0,0,0,0,0,0,1</Font>
    </Appearance>
    <WindowState Visible="True" X="10" Y="10" Width="300" Height="220"/>
    <ShowHeader>True</ShowHeader>
    <Button Caption="Rojo" ID="1">
     <WindowState Visible="True" X="20" Y="40" Width="70" Height="70"/>
     <Appearance><ForegroundColor>4278190080</ForegroundColor><BackgroundColor>4294901760</BackgroundColor></Appearance>
     <Function ID="0"/>
     <Action>Toggle</Action>
    </Button>
    <Button Caption="LEDs" ID="2">
     <WindowState Visible="True" X="110" Y="40" Width="70" Height="70"/>
     <Function ID="3"/>
     <Action>Toggle</Action>
    </Button>
   </Frame>
   <Frame Caption="Faders" ID="3">
    <WindowState Visible="True" X="330" Y="10" Width="180" Height="220"/>
    <ShowHeader>True</ShowHeader>
    <Slider Caption="Rojo" ID="4" WidgetStyle="Slider" InvertedAppearance="false">
     <WindowState Visible="True" X="20" Y="40" Width="70" Height="160"/>
     <Appearance><ForegroundColor>Default</ForegroundColor><BackgroundColor>Default</BackgroundColor></Appearance>
     <SliderMode ValueDisplayStyle="Exact" ClickAndGoType="None">Playback</SliderMode>
     <Level LowLimit="0" HighLimit="255" Value="0"/>
     <Playback><Function>0</Function></Playback>
    </Slider>
   </Frame>
  </Frame>
 </VirtualConsole>
</Workspace>`

const contents = `
import { parseQlcWorkspace } from './src/console/qlc/workspace'
import { showEngine } from './src/console/qlc/engine'
import { buildUniverses, resolvePatch } from './src/console/dmx/patch'

const fail = (msg) => { throw new Error(msg) }
const eq = (actual, expected, msg) => {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) fail(msg + ' · esperado ' + e + ', recibido ' + a)
}

const XML = ${JSON.stringify(sample)}

// --- Lectura del workspace -------------------------------------------
const ws = parseQlcWorkspace(XML)
if (!ws) fail('no se pudo leer la consola virtual')
eq(ws.fixtures.map((f) => f.name), ['Mover 1', 'Mover 2'], 'orden de luminarias')
eq(ws.functions.length, 6, 'funciones leídas')
eq(ws.unsupported, ['LEDs'], 'función sin soporte detectada')
eq(ws.widgets.length, 2, 'frames raíz')
const cabezas = ws.widgets[0]
eq([cabezas.kind, cabezas.caption, cabezas.children.length], ['frame', 'Cabezas', 2], 'frame con botones')
const boton = cabezas.children[0]
eq([boton.kind, boton.caption, boton.functionId, boton.action], ['button', 'Rojo', 0, 'Toggle'], 'botón')
eq(boton.bg, '#ff0000', 'color de fondo del botón')
const faders = ws.widgets[1]
const slider = faders.children[0]
eq([slider.kind, slider.caption, slider.functionId, slider.mode], ['slider', 'Rojo', 0, 'Playback'], 'fader playback')
const scene = ws.functions.find((fn) => fn.id === 0)
eq(scene.values, [{ fixture: 0, channels: [[0, 200], [1, 10]] }], 'valores de la escena')

// --- Motor ------------------------------------------------------------
const fixture = (id, label, address) => ({
  id,
  catalogId: 'Acme::Dotline180',
  label,
  group: 'QLC',
  x: 0, y: 6, z: 0,
  aimMode: 'target',
  targetX: 0, targetZ: 0,
  pan: 0, tilt: 0,
  angle: 20,
  color: '#ffffff',
  intensity: 100,
  gobo: 0,
  dmxMode: '14 Channel',
  dmxChannels: 14,
  dmxUniverse: 0,
  dmxAddress: address,
})
const fixtures = [fixture('f1', 'Mover 1', 0), fixture('f2', 'Mover 2', 20)]
const patch = resolvePatch(fixtures)
showEngine.configure(ws, fixtures)

showEngine.setActive(0, true, 1000)
let live = showEngine.render(1000)
eq(Array.from(live.get('f1').slice(0, 2)), [200, 10], 'escena aplicada a la luminaria 1')

// Dos escenas a la vez se mezclan por HTP.
showEngine.setActive(1, true, 1000)
live = showEngine.render(1000)
eq(Array.from(live.get('f2').slice(0, 1)), [40], 'escena aplicada a la luminaria 2')
showEngine.stopAll()

// Fader: la intensidad escala la escena.
showEngine.setIntensity(0, 0.5, 1000)
live = showEngine.render(1000)
eq(Array.from(live.get('f1').slice(0, 2)), [100, 5], 'fader al 50%')
showEngine.stopAll()

// Chaser: 1 s por paso y sin fundido.
showEngine.setActive(2, true, 0)
eq(Array.from(showEngine.render(0).get('f1').slice(0, 1)), [200], 'paso 0 del chaser')
const step1 = showEngine.render(1000)
eq(step1.has('f1'), false, 'el paso 1 ya no enciende la luminaria 1')
eq(Array.from(step1.get('f2').slice(0, 1)), [40], 'paso 1 del chaser')
showEngine.stopAll()

// EFX: escribe pan/tilt de la luminaria.
showEngine.setActive(4, true, 0)
const efx = showEngine.render(250)
const efxLayer = efx.get('f1')
if (!efxLayer || !efxLayer.some((value) => value > 0)) fail('el EFX no escribió pan/tilt')
showEngine.stopAll()

// SoloFrame: activar una función para las demás.
showEngine.activateExclusive(0, [0, 1], 1000)
eq([showEngine.isActive(0), showEngine.isActive(1), showEngine.intensityOf(0)], [true, false, 1], 'solo frame')
showEngine.stopAll()

// --- Salida DMX -------------------------------------------------------
// El grand master escala intensidad y color, pero no pan/tilt ni gobo.
showEngine.configure(ws, fixtures)
showEngine.setActive(0, true, 1000)
showEngine.setActive(5, true, 1000)
const frames = buildUniverses(
  patch.entries,
  { master: 0.5, blackout: false, test: false, phase: 0, showMode: true },
  showEngine.render(1000),
)
eq(
  [frames.get(0)[0], frames.get(0)[1], frames.get(0)[3], frames.get(0)[4]],
  [200, 10, 100, 5],
  'grand master: posición intacta, dimmer al 50%',
)

const dark = buildUniverses(
  patch.entries,
  { master: 1, blackout: true, test: false, phase: 0, showMode: true },
  showEngine.render(1000),
)
eq(dark.get(0)[0], 0, 'blackout en modo consola')

// Al detener todo se sigue enviando el universo a cero (no se queda el último valor).
showEngine.stopAll()
const idle = buildUniverses(
  patch.entries,
  { master: 1, blackout: false, test: false, phase: 0, showMode: true },
  showEngine.render(),
)
if (!idle.has(0) || idle.get(0).length !== 512) fail('el universo parcheado no se envía al detener el show')
if (idle.get(0).some((value) => value > 0)) fail('al detener el show quedan canales encendidos')

// Sin showMode se sigue enviando la pose estática del diseñador.
const pose = buildUniverses(patch.entries, { master: 1, blackout: false, test: false, phase: 0 })
if (!pose.get(0).some((value) => value > 0)) fail('la pose estática dejó de enviarse')

console.log('✓ Consola virtual: widgets, escenas, chaser, EFX y salida DMX correctos')
`

try {
  const result = await build({
    stdin: {
      contents,
      resolveDir: root,
      sourcefile: 'console-selftest.ts',
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
  })
  const code = result.outputFiles[0].text
  await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
} catch (err) {
  console.error('✗', err instanceof Error ? err.message : err)
  process.exit(1)
}
