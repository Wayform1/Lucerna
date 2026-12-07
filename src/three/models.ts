import * as THREE from 'three'
import type { CatalogFixture, FixtureKind } from '../types'

const BODY = 0x333b45
const BODY_DARK = 0x232a32
const METAL = 0x555f6b

function mat(color = BODY, metalness = 0.65, roughness = 0.42) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness })
}

function makeLens(color: string, radius = 0.105): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ color })
  const lens = new THREE.Mesh(new THREE.CircleGeometry(radius, 28), m)
  lens.name = 'lens'
  return lens
}

function box(w: number, h: number, d: number, material: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  return m
}

function cylinder(r: number, h: number, material: THREE.Material, seg = 24) {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), material)
}

export interface FixtureModel {
  group: THREE.Group
  /** Punto local del objetivo del haz respecto al grupo. */
  kind: FixtureKind
  panGroup?: THREE.Object3D
  tiltGroup?: THREE.Object3D
}

/**
 * Modelo simplificado pero reconocible. El origen es el punto de anclaje
 * (normalmente la barra) y el cuerpo cuelga hacia abajo.
 */
export function buildFixtureModel(cat: CatalogFixture, color: string): FixtureModel {
  const group = new THREE.Group()
  const bodyMat = mat(BODY)
  const darkMat = mat(BODY_DARK, 0.5, 0.6)
  const metalMat = mat(METAL, 0.85, 0.3)
  const kind = cat.k

  // Abrazadera de anclaje
  const clamp = box(0.13, 0.14, 0.13, metalMat)
  clamp.position.y = 0.04
  group.add(clamp)

  if (kind === 'moving') {
    const panGroup = new THREE.Group()
    group.add(panGroup)

    const base = cylinder(0.17, 0.11, darkMat, 28)
    base.position.y = -0.09
    panGroup.add(base)

    const yoke = new THREE.Group()
    yoke.position.y = -0.16
    panGroup.add(yoke)
    for (const sx of [-1, 1]) {
      const arm = box(0.045, 0.26, 0.09, metalMat)
      arm.position.set(sx * 0.175, -0.09, 0)
      yoke.add(arm)
    }
    const bridge = box(0.39, 0.05, 0.1, metalMat)
    bridge.position.y = 0.02
    yoke.add(bridge)

    const tiltGroup = new THREE.Group()
    tiltGroup.position.y = -0.19
    panGroup.add(tiltGroup)

    const head = cylinder(0.135, 0.34, bodyMat, 30)
    head.position.y = -0.1
    tiltGroup.add(head)

    const headRing = cylinder(0.14, 0.05, darkMat, 30)
    headRing.position.y = -0.26
    tiltGroup.add(headRing)

    const lens = makeLens(color, 0.105)
    lens.position.y = -0.286
    lens.rotation.x = Math.PI / 2
    tiltGroup.add(lens)

    return { group, kind, panGroup, tiltGroup }
  }

  if (kind === 'par' || kind === 'wash') {
    const bracket = box(0.07, 0.16, 0.07, metalMat)
    bracket.position.y = -0.1
    group.add(bracket)

    const can = new THREE.Group()
    can.position.y = -0.12
    group.add(can)

    const r = kind === 'wash' ? 0.17 : 0.13
    const h = kind === 'wash' ? 0.32 : 0.27
    const body = cylinder(r, h, bodyMat, 26)
    body.position.y = -h / 2
    can.add(body)

    const ring = cylinder(r * 1.04, 0.04, darkMat, 26)
    ring.position.y = -h
    can.add(ring)

    const lens = makeLens(color, r * 0.78)
    lens.position.y = -h - 0.021
    lens.rotation.x = Math.PI / 2
    can.add(lens)

    return { group, kind }
  }

  if (kind === 'scanner') {
    const body = box(0.34, 0.2, 0.3, bodyMat)
    body.position.y = -0.14
    group.add(body)

    const mirror = box(0.22, 0.02, 0.18, metalMat)
    mirror.position.set(0, -0.23, 0.04)
    mirror.rotation.x = -0.65
    group.add(mirror)

    return { group, kind }
  }

  if (kind === 'bar') {
    const bar = box(1.35, 0.1, 0.16, bodyMat)
    bar.position.y = -0.1
    group.add(bar)
    for (let i = 0; i < 7; i++) {
      const lens = makeLens(color, 0.045)
      lens.position.set(-0.54 + i * 0.18, -0.151, 0)
      lens.rotation.x = Math.PI / 2
      group.add(lens)
      lens.name = i === 0 ? 'lens' : 'lens'
    }
    return { group, kind }
  }

  if (kind === 'strobe') {
    const panel = box(0.62, 0.16, 0.22, bodyMat)
    panel.position.y = -0.12
    group.add(panel)
    for (let i = 0; i < 4; i++) {
      const lens = makeLens(color, 0.055)
      lens.position.set(-0.21 + i * 0.14, -0.201, 0)
      lens.rotation.x = Math.PI / 2
      group.add(lens)
    }
    return { group, kind }
  }

  if (kind === 'laser') {
    const b = box(0.26, 0.18, 0.22, bodyMat)
    b.position.y = -0.12
    group.add(b)
    const aperture = makeLens(color, 0.035)
    aperture.position.set(0, -0.212, 0)
    aperture.rotation.x = Math.PI / 2
    group.add(aperture)
    return { group, kind }
  }

  if (kind === 'atmosphere') {
    const b = box(0.4, 0.3, 0.3, bodyMat)
    b.position.y = -0.2
    group.add(b)
    const vent = cylinder(0.1, 0.06, darkMat, 20)
    vent.position.y = -0.37
    group.add(vent)
    return { group, kind }
  }

  // effect / other
  const b = box(0.3, 0.22, 0.26, bodyMat)
  b.position.y = -0.15
  group.add(b)
  const lens = makeLens(color, 0.075)
  lens.position.set(0, -0.27, 0)
  lens.rotation.x = Math.PI / 2
  group.add(lens)
  return { group, kind }
}
