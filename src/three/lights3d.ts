import * as THREE from 'three'
import { aimOf } from '../optics'
import { isLight } from '../quality'
import { useStore } from '../store'
import type { Fixture } from '../types'

const LIGHT_MODE = isLight()
const MAX_LIGHTS = LIGHT_MODE ? 3 : 24 // cada foco real encarece el dibujo del suelo y de los elementos
const MAX_SHADOWS = LIGHT_MODE ? 0 : 10 // cada sombra ocupa una unidad de textura de la GPU

/** Un foco real por luminaria, para iluminar el suelo y los elementos y proyectar sombras. */
export function attachLights(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.shadowMap.enabled = !LIGHT_MODE
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const lights: THREE.SpotLight[] = []

  const remove = (light: THREE.SpotLight) => {
    scene.remove(light, light.target)
    light.dispose()
  }

  const sync = (all: Fixture[]) => {
    // Si hay más luminarias que focos reales, se usan las más intensas en cada momento.
    const fixtures = all.length > MAX_LIGHTS ? [...all].sort((a, b) => b.intensity - a.intensity).slice(0, MAX_LIGHTS) : all
    const count = fixtures.length
    while (lights.length > count) remove(lights.pop()!)
    while (lights.length < count) {
      const light = new THREE.SpotLight(0xffffff, 0, 0, 0.3, 0.35, 0)
      light.castShadow = lights.length < MAX_SHADOWS
      light.shadow.mapSize.set(1024, 1024)
      light.shadow.camera.near = 0.3
      light.shadow.camera.far = 60
      light.shadow.bias = -0.0004
      light.shadow.normalBias = 0.02
      lights.push(light)
      scene.add(light, light.target)
    }
    lights.forEach((light, i) => {
      const f = fixtures[i]
      const aim = aimOf(f)
      light.position.set(f.x, f.y, f.z)
      light.target.position.set(f.x + aim.dx, f.y + aim.dy, f.z + aim.dz)
      light.color.set(f.color)
      light.angle = THREE.MathUtils.degToRad(Math.max(2, Math.min(160, f.angle))) / 2
      light.intensity = (f.intensity / 100) * 2.2
    })
  }

  const unsubscribe = useStore.subscribe((s, prev) => {
    if (s.fixtures !== prev.fixtures) sync(s.fixtures)
  })
  sync(useStore.getState().fixtures)

  return () => {
    unsubscribe()
    lights.forEach(remove)
  }
}
