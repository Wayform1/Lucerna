import { useEffect, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { attachElements } from './elements3d'
import { attachLights } from './lights3d'
import { isLight } from '../quality'
import { getCatalog } from '../catalog'
import { aimOf, beamLength, footprintOf } from '../optics'
import { useStore } from '../store'
import type { Fixture, StageSettings, ViewPreset } from '../types'
import { makeBeamMaterial, makeGradientTexture, makePoolMaterial, makeStageTexture, makeTextSprite } from './materials'
import { buildFixtureModel } from './models'

export interface StageApi {
  capture: () => string | null
  flyTo: (view: ViewPreset) => void
}

const DOWN = new THREE.Vector3(0, -1, 0)
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const UP_Y = new THREE.Vector3(0, 1, 0)
const LENS_OFFSET = 0.45

interface FixtureObj {
  model: ReturnType<typeof buildFixtureModel>
  hit: THREE.Mesh
  beam?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  pool?: { group: THREE.Group; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> }
  glow?: THREE.Sprite
  label?: THREE.Sprite
  labelText?: string
  color?: string
}

function disposeObject(obj: THREE.Object3D, disposedGeometries = new Set<THREE.BufferGeometry>()) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
      mesh.geometry.dispose()
      disposedGeometries.add(mesh.geometry)
    }
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const m of materials) {
      const material = m as THREE.MeshStandardMaterial & Record<string, unknown>
      for (const key of Object.keys(material)) {
        const value = material[key]
        if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
          ;(value as THREE.Texture).dispose()
        }
      }
      if (material.map) material.map.dispose()
      material.dispose()
    }
  })
}

function poseFor(view: ViewPreset, s: StageSettings, aspect = 1.6) {
  const { width: w, depth: d, height: h } = s
  const lookY = Math.min(2.7, Math.max(1.1, h * 0.36))
  const target = new THREE.Vector3(0, view === 'top' ? 0 : lookY, 0)
  const far = Math.max(w, d)
  const vHalf = Math.tan((45 * Math.PI) / 360)
  const fitDist = (spanW: number, spanH: number) => {
    const dv = spanH / 2 / vHalf
    const dh = spanW / 2 / (vHalf * Math.max(0.4, aspect))
    return Math.max(dv, dh)
  }
  const fit = (base: THREE.Vector3, spanW: number, spanH: number, customTarget = target) => {
    const dir = base.clone().sub(customTarget)
    const dist = Math.max(dir.length(), fitDist(spanW, spanH))
    return { pos: customTarget.clone().add(dir.normalize().multiplyScalar(dist)), target: customTarget }
  }
  switch (view) {
    case 'top':
      return fit(new THREE.Vector3(0.001, far * 1.35 + 2.5, 0.001), w * 1.26, d * 1.26)
    case 'front':
      return fit(new THREE.Vector3(0, h * 0.4, d * 0.5 + far * 0.95), w * 1.26, h * 1.22)
    case 'side':
      return fit(new THREE.Vector3(w * 0.5 + far * 0.95, h * 0.4, 0.001), d * 1.26, h * 1.22)
    case 'audience':
      return fit(
        new THREE.Vector3(0, 1.7, d * 0.5 + 4.2),
        w * 1.28,
        h * 1.12,
        new THREE.Vector3(0, Math.min(3.2, h * 0.45), 0),
      )
    default:
      return fit(new THREE.Vector3(w * 0.58, h * 0.52 + 2.4, d * 0.5 + far * 0.95 + 3.8), w * 1.34, h * 1.22)
  }
}

function createEngine(host: HTMLDivElement, apiRef: MutableRefObject<StageApi | null>, onFixtureClick?: () => void) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x07090c)
  scene.fog = new THREE.FogExp2(0x07090c, 0.014)

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500)
  // Modo ligero: sin suavizado, resolución 1×, haces más simples y 30 fotogramas por segundo.
  const light = isLight()
  const renderer = new THREE.WebGLRenderer({
    antialias: !light,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(light ? 1 : Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.setClearColor(0x000000, 0)
  renderer.domElement.className = 'stage-canvas'
  host.appendChild(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 2.2
  controls.maxDistance = 90
  controls.minPolarAngle = 0.002
  controls.maxPolarAngle = Math.PI / 2 - 0.012
  controls.target.set(0, 2.5, 0)
  controls.screenSpacePanning = false

  // Luces de escena suaves para leer los cuerpos.
  scene.add(new THREE.HemisphereLight(0xa8bdd4, 0x0b0e12, 1.45))
  const key = new THREE.DirectionalLight(0xdce8ff, 0.95)
  key.position.set(9, 18, 12)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x7f9dc4, 0.45)
  rim.position.set(-12, 8, -10)
  scene.add(rim)

  const envGroup = new THREE.Group()
  const trussGroup = new THREE.Group()
  const fixtureGroup = new THREE.Group()
  const beamGroup = new THREE.Group()
  const poolGroup = new THREE.Group()
  const labelGroup = new THREE.Group()
  const selectionGroup = new THREE.Group()
  scene.add(envGroup, trussGroup, fixtureGroup, beamGroup, poolGroup, labelGroup, selectionGroup)

  const unitCone = new THREE.ConeGeometry(1, 1, light ? 24 : 48, light ? 4 : 10, true)
  unitCone.translate(0, -0.5, 0)
  const unitPool = new THREE.CircleGeometry(1, 64)

  const glowCanvas = document.createElement('canvas')
  glowCanvas.width = glowCanvas.height = 128
  {
    const ctx = glowCanvas.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.65)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  }
  const glowTex = new THREE.CanvasTexture(glowCanvas)
  glowTex.colorSpace = THREE.SRGBColorSpace

  const objects = new Map<string, FixtureObj>()
  const hitMeshes: THREE.Mesh[] = []
  const beamMaterials: THREE.ShaderMaterial[] = []
  const stageRef: { current: StageSettings } = {
    current: useStore.getState().stage,
  }
  let selectedId: string | null = null
  let showLabels = useStore.getState().showLabels
  let currentHaze = useStore.getState().haze

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.018, 8, 56),
    new THREE.MeshBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.95 }),
  )
  ring.rotation.x = -Math.PI / 2
  selectionGroup.add(ring)
  const ringLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.28 }),
  )
  selectionGroup.add(ringLine)
  selectionGroup.visible = false

  function rebuildStage(s: StageSettings) {
    stageRef.current = s
    for (const child of [...envGroup.children]) {
      envGroup.remove(child)
      disposeObject(child)
    }

    const w = s.width
    const d = s.depth
    const h = s.height

    const floorTex = makeStageTexture()
    floorTex.repeat.set(Math.max(1, w / 4), Math.max(1, d / 4))
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.08, color: 0xffffff }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = 0
    floor.receiveShadow = true
    ;(floor.material as THREE.MeshStandardMaterial).color.setScalar(5) // suelo más claro: así se ven la luz y las sombras
    envGroup.add(floor)

    // Retícula de 1 m
    const pts: number[] = []
    for (let x = -Math.floor(w / 2); x <= Math.floor(w / 2); x++) {
      pts.push(x, 0.011, -d / 2, x, 0.011, d / 2)
    }
    for (let z = -Math.floor(d / 2); z <= Math.floor(d / 2); z++) {
      pts.push(-w / 2, 0.011, z, w / 2, 0.011, z)
    }
    const gridGeo = new THREE.BufferGeometry()
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const grid = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({ color: 0x2a333d, transparent: true, opacity: 0.55 }),
    )
    envGroup.add(grid)

    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-w / 2, 0.014, -d / 2),
        new THREE.Vector3(w / 2, 0.014, -d / 2),
        new THREE.Vector3(w / 2, 0.014, d / 2),
        new THREE.Vector3(-w / 2, 0.014, d / 2),
      ]),
      new THREE.LineBasicMaterial({ color: 0x46515e }),
    )
    envGroup.add(border)

    // Fondo / ciclorama
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: makeGradientTexture('#080d12', '#1d252f') }),
    )
    wall.position.set(0, h / 2, -d / 2)
    envGroup.add(wall)

    // Piso exterior
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x0c0f13, roughness: 1, metalness: 0 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.03
    envGroup.add(ground)

    const outerGrid = new THREE.GridHelper(80, 80, 0x11161d, 0x0e1218)
    outerGrid.position.y = -0.02
    ;(outerGrid.material as THREE.Material).transparent = true
    ;(outerGrid.material as THREE.Material).opacity = 0.45
    envGroup.add(outerGrid)

    // Cotas
    const dimColor = 0x5a6572
    const dimPoints = [
      new THREE.Vector3(-w / 2, 0.05, d / 2 + 0.5),
      new THREE.Vector3(w / 2, 0.05, d / 2 + 0.5),
      new THREE.Vector3(w / 2 + 0.5, 0.05, -d / 2),
      new THREE.Vector3(w / 2 + 0.5, 0.05, d / 2),
      new THREE.Vector3(w / 2 + 0.4, 0, -d / 2),
      new THREE.Vector3(w / 2 + 0.4, h, -d / 2),
    ]
    const dimGeo = new THREE.BufferGeometry().setFromPoints(dimPoints)
    envGroup.add(new THREE.LineSegments(dimGeo, new THREE.LineBasicMaterial({ color: dimColor, transparent: true, opacity: 0.55 })))

    const addLabel = (text: string, x: number, y: number, z: number, color = '#8d99a6') => {
      const sp = makeTextSprite(text, { color, size: 44 })
      sp.position.set(x, y, z)
      sp.scale.multiplyScalar(1.5)
      envGroup.add(sp)
    }
    addLabel(`${w.toFixed(1)} m`, 0, 0.32, d / 2 + 0.75)
    addLabel(`${d.toFixed(1)} m`, w / 2 + 0.9, 0.32, 0)
    addLabel(`${h.toFixed(1)} m`, w / 2 + 0.7, h / 2, -d / 2)

    // Altura de iluminación
    const trimPts = [
      new THREE.Vector3(-w / 2 - 0.45, 0, -d / 2 + 0.2),
      new THREE.Vector3(-w / 2 - 0.45, s.trim, -d / 2 + 0.2),
    ]
    const trimLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(trimPts),
      new THREE.LineDashedMaterial({ color: 0xffb454, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.5 }),
    )
    trimLine.computeLineDistances()
    envGroup.add(trimLine)
  }

  function rebuildTruss(fixtures: Fixture[]) {
    for (const child of [...trussGroup.children]) {
      trussGroup.remove(child)
      disposeObject(child)
    }
    const groups = new Map<string, Fixture[]>()
    for (const f of fixtures) {
      if (!getCatalog(f.catalogId)) continue
      const arr = groups.get(f.group) ?? []
      arr.push(f)
      groups.set(f.group, arr)
    }

    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x596573, metalness: 0.9, roughness: 0.32 })
    const braceMat = new THREE.LineBasicMaterial({ color: 0x3c4653 })
    for (const [, arr] of groups) {
      if (!arr.length) continue
      const xs = arr.map((f) => f.x)
      const minX = Math.min(...xs) - 0.7
      const maxX = Math.max(...xs) + 0.7
      const span = Math.max(1.1, maxX - minX)
      const cx = (minX + maxX) / 2
      const y = Math.max(...arr.map((f) => f.y)) + 0.2
      const z = arr.reduce((a, f) => a + f.z, 0) / arr.length
      const g = new THREE.Group()
      g.position.set(cx, y, z)
      for (const dy of [-0.12, 0.12]) {
        for (const dz of [-0.12, 0.12]) {
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, span, 8), tubeMat)
          tube.rotation.z = Math.PI / 2
          tube.position.set(0, dy, dz)
          g.add(tube)
        }
      }
      const pts: number[] = []
      for (const dz of [-0.12, 0.12]) {
        const steps = Math.max(3, Math.round(span / 0.42))
        for (let i = 0; i < steps; i++) {
          const x1 = -span / 2 + (span * i) / steps
          const x2 = -span / 2 + (span * (i + 1)) / steps
          const y1 = i % 2 === 0 ? -0.12 : 0.12
          pts.push(x1, y1, dz, x2, -y1, dz)
        }
      }
      const braces = new THREE.BufferGeometry()
      braces.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      g.add(new THREE.LineSegments(braces, braceMat))
      trussGroup.add(g)
    }
  }

  function ensureFixture(f: Fixture): FixtureObj | null {
    const cat = getCatalog(f.catalogId)
    if (!cat) return null
    let obj = objects.get(f.id)
    if (obj) return obj
    const model = buildFixtureModel(cat, f.color)
    model.group.position.set(f.x, f.y, f.z)
    model.group.userData.fixtureId = f.id
    fixtureGroup.add(model.group)

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 12, 10),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    )
    hit.position.y = -0.2
    hit.userData.fixtureId = f.id
    model.group.add(hit)
    hitMeshes.push(hit)

    obj = { model, hit, color: f.color }
    objects.set(f.id, obj)

    if (cat.k !== 'atmosphere') {
      const beamMat = makeBeamMaterial(f.color, 0.5, currentHaze)
      beamMaterials.push(beamMat)
      const beam = new THREE.Mesh(unitCone, beamMat)
      beam.renderOrder = 6
      beam.frustumCulled = false
      beamGroup.add(beam)
      obj.beam = beam

      const poolGroupObj = new THREE.Group()
      const poolMat = makePoolMaterial(f.color, 0.7, f.gobo)
      const poolMesh = new THREE.Mesh(unitPool, poolMat)
      poolMesh.rotation.x = -Math.PI / 2
      poolMesh.position.y = 0.016
      poolMesh.renderOrder = 5
      poolGroupObj.add(poolMesh)
      poolGroup.add(poolGroupObj)
      obj.pool = { group: poolGroupObj, mesh: poolMesh }

      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color(f.color),
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      glow.scale.set(0.85, 0.85, 1)
      beamGroup.add(glow)
      obj.glow = glow
    }

    return obj
  }

  function updateFixture(f: Fixture, obj: FixtureObj, groupIndex = 0) {
    const cat = getCatalog(f.catalogId)!
    obj.model.group.position.set(f.x, f.y, f.z)
    const aim = aimOf(f)
    const pan = (aim.pan * Math.PI) / 180
    const tilt = (aim.tilt * Math.PI) / 180
    if (obj.model.panGroup) obj.model.panGroup.rotation.y = pan
    if (obj.model.tiltGroup) obj.model.tiltGroup.rotation.x = -tilt

    if (obj.color !== f.color) {
      obj.color = f.color
      obj.model.group.traverse((o) => {
        if (o.name === 'lens') ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(f.color)
      })
      if (obj.beam) obj.beam.material.uniforms.uColor.value.set(f.color)
      if (obj.pool) obj.pool.mesh.material.uniforms.uColor.value.set(f.color)
      if (obj.glow) (obj.glow.material as THREE.SpriteMaterial).color.set(f.color)
    }

    if (obj.beam) {
      const L = beamLength(f, aim)
      const len = Math.max(0.25, L - LENS_OFFSET)
      const radius = Math.max(0.02, Math.tan((f.angle * Math.PI) / 360) * L)
      const beam = obj.beam
      beam.position.set(f.x + aim.dx * LENS_OFFSET, f.y + aim.dy * LENS_OFFSET, f.z + aim.dz * LENS_OFFSET)
      beam.scale.set(radius, len, radius)
      beam.quaternion.setFromUnitVectors(DOWN, new THREE.Vector3(aim.dx, aim.dy, aim.dz))
      const on = f.intensity > 0.5 && aim.dy < -0.02
      beam.visible = on
      beam.material.uniforms.uOpacity.value = 0.5 * (f.intensity / 100)
      beam.material.uniforms.uHaze.value = currentHaze

      if (obj.glow) {
        obj.glow.position.set(f.x + aim.dx * 0.42, f.y + aim.dy * 0.42, f.z + aim.dz * 0.42)
        obj.glow.visible = f.intensity > 0.5
        ;(obj.glow.material as THREE.SpriteMaterial).opacity = 0.4 * (f.intensity / 100)
      }

      if (obj.pool) {
        const fp = footprintOf(f, aim)
        const visible = on && f.intensity > 0.5
        obj.pool.group.visible = visible
        obj.pool.group.position.set(fp.cx, 0.016, fp.cz)
        obj.pool.group.rotation.y = (fp.pan * Math.PI) / 180
        obj.pool.mesh.scale.set(fp.radius * 1.06, fp.major * 1.06, 1)
        obj.pool.mesh.material.uniforms.uIntensity.value = 0.95 * (f.intensity / 100)
        obj.pool.mesh.material.uniforms.uGobo.value = f.gobo
      }
    }

    // Etiqueta
    if (showLabels) {
      if (!obj.label || obj.labelText !== f.label) {
        if (obj.label) {
          labelGroup.remove(obj.label)
          obj.label.material.map?.dispose()
          obj.label.material.dispose()
        }
        const sp = makeTextSprite(f.label, {
          color: selectedId === f.id ? '#ffd089' : '#cfd8e3',
          size: 28,
          bg: true,
        })
        labelGroup.add(sp)
        obj.label = sp
        obj.labelText = f.label
      }
      obj.label.position.set(f.x, f.y + 0.9 + (groupIndex % 3) * 0.26, f.z)
      obj.label.visible = true
    } else if (obj.label) {
      obj.label.visible = false
    }
  }

  function syncFixtures(fixtures: Fixture[]) {
    const seen = new Set<string>()
    const groupIndex = new Map<string, number>()
    for (const f of fixtures) {
      if (!groupIndex.has(f.group)) groupIndex.set(f.group, groupIndex.size)
    }
    for (const f of fixtures) {
      if (!getCatalog(f.catalogId)) continue
      seen.add(f.id)
      const obj = ensureFixture(f)
      if (obj) updateFixture(f, obj, groupIndex.get(f.group) ?? 0)
    }
    for (const [id, obj] of [...objects]) {
      if (seen.has(id)) continue
      objects.delete(id)
      fixtureGroup.remove(obj.model.group)
      disposeObject(obj.model.group)
      const hitIdx = hitMeshes.indexOf(obj.hit)
      if (hitIdx >= 0) hitMeshes.splice(hitIdx, 1)
      if (obj.beam) {
        beamGroup.remove(obj.beam)
        const mi = beamMaterials.indexOf(obj.beam.material)
        if (mi >= 0) beamMaterials.splice(mi, 1)
        obj.beam.material.dispose()
      }
      if (obj.pool) {
        poolGroup.remove(obj.pool.group)
        obj.pool.mesh.material.dispose()
      }
      if (obj.glow) {
        beamGroup.remove(obj.glow)
        obj.glow.material.dispose()
      }
      if (obj.label) {
        labelGroup.remove(obj.label)
        obj.label.material.map?.dispose()
        obj.label.material.dispose()
      }
    }
    rebuildTruss(fixtures)
    syncSelection(selectedId)
  }

  function syncSelection(id: string | null) {
    selectedId = id
    const f = id ? useStore.getState().fixtures.find((x) => x.id === id) : null
    selectionGroup.visible = !!f
    if (!f) return
    ring.position.set(f.x, 0.02, f.z)
    const linePos = ringLine.geometry.getAttribute('position') as THREE.BufferAttribute
    linePos.setXYZ(0, f.x, 0.03, f.z)
    linePos.setXYZ(1, f.x, Math.max(0.1, f.y - 0.45), f.z)
    linePos.needsUpdate = true
    ringLine.geometry.computeBoundingSphere()
    for (const [fid, obj] of objects) {
      if (obj.label) {
        ;(obj.label.material as THREE.SpriteMaterial).color.set(fid === id ? 0xffd089 : 0xffffff)
      }
    }
  }

  function syncHaze(h: number) {
    currentHaze = h
    for (const m of beamMaterials) m.uniforms.uHaze.value = h
    ;(scene.fog as THREE.FogExp2).density = 0.007 + h * 0.014
  }

  function syncLabels(v: boolean) {
    showLabels = v
    labelGroup.visible = v
    for (const [, obj] of objects) {
      if (obj.label) obj.label.visible = v
    }
  }

  let tween: { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number } | null = null

  function flyTo(view: ViewPreset, instant = false) {
    const { pos, target } = poseFor(view, stageRef.current, camera.aspect)
    if (instant) {
      camera.position.copy(pos)
      controls.target.copy(target)
      camera.lookAt(target)
      controls.update()
      return
    }
    tween = {
      p0: camera.position.clone(),
      p1: pos,
      t0: controls.target.clone(),
      t1: target,
      start: performance.now(),
      dur: 650,
    }
  }

  controls.addEventListener('start', () => {
    tween = null
  })

  // Selección por clic (sin arrastrar la cámara).
  const raycaster = new THREE.Raycaster()
  let downX = 0
  let downY = 0
  let downAt = 0
  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX
    downY = e.clientY
    downAt = performance.now()
  }
  const onPointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7 || performance.now() - downAt > 900) return
    const rect = renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(ndc, camera)
    const hits = raycaster.intersectObjects(hitMeshes, false)
    const id = hits.length ? (hits[0].object.userData.fixtureId as string) : null
    useStore.getState().select(id)
    if (id) onFixtureClick?.()
  }
  renderer.domElement.addEventListener('pointerdown', onPointerDown)
  renderer.domElement.addEventListener('pointerup', onPointerUp)
  const detachElements = attachElements(scene, camera, renderer.domElement, controls)
  // La luz sobre el suelo la ponen focos reales, que sí respetan las sombras.
  poolGroup.visible = false
  const detachLights = attachLights(scene, renderer)

  function resize() {
    const w = host.clientWidth || 1
    const h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  const clock = new THREE.Clock()
  let raf = 0
  let lastFrame = 0
  // Resolución adaptable (modo ligero): si el equipo no llega a unos 18 fotogramas por segundo, se dibuja con menos píxeles.
  let ratio = 1
  let windowStart = 0
  let frames = 0
  const startedAt = performance.now()
  const loop = (now: number = performance.now()) => {
    raf = requestAnimationFrame(loop)
    if (light && now - lastFrame < 30) return
    lastFrame = now
    if (light && now - startedAt > 3000) {
      frames++
      if (!windowStart) windowStart = now
      if (now - windowStart > 1500) {
        if ((now - windowStart) / frames > 55 && ratio > 0.5) {
          ratio = Math.max(0.5, ratio * 0.8)
          renderer.setPixelRatio(ratio)
          resize()
        }
        windowStart = now
        frames = 0
      }
    }
    const dt = clock.getDelta()
    const t = clock.elapsedTime
    for (const m of beamMaterials) m.uniforms.uTime.value = t
    if (tween) {
      const k = Math.min(1, (performance.now() - tween.start) / tween.dur)
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      camera.position.lerpVectors(tween.p0, tween.p1, e)
      controls.target.lerpVectors(tween.t0, tween.t1, e)
      camera.lookAt(controls.target)
      if (k >= 1) tween = null
    } else {
      controls.update()
    }
    renderer.render(scene, camera)
  }
  loop()

  flyTo('iso', true)
  syncHaze(currentHaze)

  apiRef.current = {
    capture: () => {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    },
    flyTo: (v) => flyTo(v),
  }

  return {
    syncStage: (s: StageSettings) => rebuildStage(s),
    syncFixtures: (f: Fixture[]) => syncFixtures(f),
    syncSelection: (id: string | null) => syncSelection(id),
    syncHaze,
    syncLabels,
    flyTo,
    dispose: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      detachElements()
      detachLights()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      disposeObject(envGroup)
      disposeObject(trussGroup)
      disposeObject(fixtureGroup)
      disposeObject(beamGroup)
      disposeObject(poolGroup)
      disposeObject(labelGroup)
      disposeObject(selectionGroup)
      unitCone.dispose()
      unitPool.dispose()
      glowTex.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
    },
  }
}

export default function StageView({
  apiRef,
  onFixtureClick,
}: {
  apiRef: MutableRefObject<StageApi | null>
  onFixtureClick?: () => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<ReturnType<typeof createEngine> | null>(null)
  const stage = useStore((s) => s.stage)
  const fixtures = useStore((s) => s.fixtures)
  const haze = useStore((s) => s.haze)
  const showLabels = useStore((s) => s.showLabels)
  const selectedId = useStore((s) => s.selectedId)
  const view = useStore((s) => s.view)
  const viewNonce = useStore((s) => s.viewNonce)

  useEffect(() => {
    if (!hostRef.current) return
    const engine = createEngine(hostRef.current, apiRef, onFixtureClick)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
      apiRef.current = null
    }
  }, [apiRef, onFixtureClick])

  useEffect(() => {
    engineRef.current?.syncStage(stage)
  }, [stage])

  useEffect(() => {
    engineRef.current?.syncFixtures(fixtures)
  }, [fixtures])

  useEffect(() => {
    engineRef.current?.syncSelection(selectedId)
  }, [selectedId])

  useEffect(() => {
    engineRef.current?.syncHaze(haze)
  }, [haze])

  useEffect(() => {
    engineRef.current?.syncLabels(showLabels)
  }, [showLabels])

  useEffect(() => {
    engineRef.current?.flyTo(view)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewNonce])

  return <div className="stage-host" ref={hostRef} aria-label="Visualización 3D del escenario" />
}
