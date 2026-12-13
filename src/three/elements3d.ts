import * as THREE from 'three'
import { SIZES, useElements, type StageElement } from '../elements'
import { useStore } from '../store'

function build(e: StageElement, selected: boolean) {
  const { w, d, h } = SIZES[e.kind]
  const g = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({ color: e.kind === 'mesa' || e.kind === 'grada' ? 0x8a6a4a : e.kind === 'panel' ? 0xb9bec6 : 0x6f7885, roughness: 0.85 })
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), material)
    mesh.position.set(x, y, z)
    mesh.userData.elementId = e.id
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: selected ? 0xffb54a : 0x1b1f26 })))
    g.add(mesh)
  }
  if (e.kind === 'mesa') {
    box(w, 0.05, d, 0, h - 0.025, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, h - 0.05, 0.05, sx * (w / 2 - 0.05), (h - 0.05) / 2, sz * (d / 2 - 0.05))
  } else if (e.kind === 'grada') {
    // El escalón bajo queda delante y el alto detrás.
    box(w, h / 2, d / 2, 0, h / 4, d / 4)
    box(w, h, d / 2, 0, h / 2, -d / 4)
  } else box(w, h, d, 0, h / 2, 0)
  if (selected) {
    // Anillo con tirador para girar el elemento.
    const radius = Math.max(w, d) / 2 + 0.25
    const amber = new THREE.MeshBasicMaterial({ color: 0xffb54a })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.015, 8, 64), amber)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.03
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), amber.clone())
    knob.position.set(0, 0.17, radius)
    knob.userData.rotateId = e.id
    g.add(ring, knob)
  }
  g.position.set(e.x, 0, e.z)
  g.rotation.y = THREE.MathUtils.degToRad(e.rot)
  return g
}

function clear(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    ;(m.material as THREE.Material | undefined)?.dispose()
  })
  group.clear()
}

/** Dibuja los elementos y permite arrastrarlos por el suelo. */
export function attachElements(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement, controls: { enabled: boolean }) {
  const group = new THREE.Group()
  scene.add(group)
  const draw = () => {
    const { items, selected } = useElements.getState()
    clear(group)
    items.forEach((e) => group.add(build(e, e.id === selected)))
  }
  const unsubscribe = useElements.subscribe(draw)
  draw()

  const ray = new THREE.Raycaster()
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  let drag: { id: string; dx: number; dz: number; turn: boolean } | null = null
  const aim = (e: PointerEvent) => {
    const r = dom.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    return ray.ray.intersectPlane(floor, new THREE.Vector3())
  }
  const down = (e: PointerEvent) => {
    const point = aim(e)
    const hits = ray.intersectObjects(group.children, true)
    // El tirador de giro tiene prioridad sobre las piezas.
    const knob = hits.find((h) => h.object.userData.rotateId)
    const hit = knob ?? hits.find((h) => h.object.userData.elementId)
    if (!hit || !point) return useElements.getState().select(null)
    const id = (hit.object.userData.rotateId ?? hit.object.userData.elementId) as string
    const item = useElements.getState().items.find((i) => i.id === id)!
    drag = { id, dx: item.x - point.x, dz: item.z - point.z, turn: !!knob }
    controls.enabled = false
    dom.setPointerCapture(e.pointerId)
    useElements.getState().select(id)
  }
  const move = (e: PointerEvent) => {
    const point = drag && aim(e)
    if (!drag || !point) return
    if (drag.turn) {
      const { id } = drag
      const item = useElements.getState().items.find((i) => i.id === id)!
      const deg = THREE.MathUtils.radToDeg(Math.atan2(point.x - item.x, point.z - item.z))
      return useElements.getState().update(id, { rot: (Math.round(deg / 5) * 5 + 360) % 360 })
    }
    const { width, depth } = useStore.getState().stage
    const snap = (v: number, max: number) => Math.round(Math.max(-max, Math.min(max, v)) * 20) / 20
    useElements.getState().update(drag.id, { x: snap(point.x + drag.dx, width / 2), z: snap(point.z + drag.dz, depth / 2) })
  }
  const up = () => {
    drag = null
    controls.enabled = true
  }
  // En fase de captura, para detener la cámara antes de que empiece a girar.
  dom.addEventListener('pointerdown', down, true)
  dom.addEventListener('pointermove', move)
  dom.addEventListener('pointerup', up)
  dom.addEventListener('pointercancel', up)

  return () => {
    unsubscribe()
    dom.removeEventListener('pointerdown', down, true)
    dom.removeEventListener('pointermove', move)
    dom.removeEventListener('pointerup', up)
    dom.removeEventListener('pointercancel', up)
    clear(group)
    scene.remove(group)
  }
}
