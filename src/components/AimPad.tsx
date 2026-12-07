import { useMemo, useRef } from 'react'
import { aimOf, beamLength, footprintOf } from '../optics'
import type { Fixture, StageSettings } from '../types'
import { fmt } from '../utils'

interface Props {
  fixture: Fixture
  stage: StageSettings
  onChange: (x: number, z: number) => void
}

export default function AimPad({ fixture, stage, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)

  const W = stage.width
  const D = stage.depth
  const pad = 0.8
  const vb = `${-W / 2 - pad} ${-D / 2 - pad} ${W + pad * 2} ${D + pad * 2}`

  const aim = aimOf(fixture)
  const fp = footprintOf(fixture, aim)
  const targetX = fixture.aimMode === 'target' ? fixture.targetX : fixture.x + aim.dx * Math.min(beamLength(fixture, aim), 30)
  const targetZ = fixture.aimMode === 'target' ? fixture.targetZ : fixture.z + aim.dz * Math.min(beamLength(fixture, aim), 30)

  const grid = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = []
    const step = W > 16 ? 4 : W > 9 ? 2 : 1
    for (let x = -Math.floor(W / 2 / step) * step; x <= W / 2; x += step) {
      lines.push({ x1: x, y1: -D / 2, x2: x, y2: D / 2 })
    }
    for (let z = -Math.floor(D / 2 / step) * step; z <= D / 2; z += step) {
      lines.push({ x1: -W / 2, y1: z, x2: W / 2, y2: z })
    }
    return lines
  }, [W, D])

  const toStage = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const loc = pt.matrixTransform(ctm.inverse())
    return {
      x: Math.max(-W / 2, Math.min(W / 2, Math.round(loc.x * 10) / 10)),
      z: Math.max(-D / 2, Math.min(D / 2, Math.round(loc.y * 10) / 10)),
    }
  }

  const update = (clientX: number, clientY: number) => {
    const p = toStage(clientX, clientY)
    if (p) onChange(p.x, p.z)
  }

  return (
    <div className="aim-pad">
      <svg
        ref={svgRef}
        viewBox={vb}
        style={{ aspectRatio: `${(W + pad * 2) / (D + pad * 2)}` }}
        onPointerDown={(e) => {
          dragging.current = true
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          update(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (dragging.current) update(e.clientX, e.clientY)
        }}
        onPointerUp={() => {
          dragging.current = false
        }}
        onPointerLeave={() => {
          dragging.current = false
        }}
        role="application"
        aria-label="Mapa de apuntado del haz"
      >
        <rect x={-W / 2} y={-D / 2} width={W} height={D} className="aim-stage" rx={0.1} />
        {grid.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="aim-grid" />
        ))}
        <line x1={-W / 2} y1={D / 2 - 0.35} x2={W / 2} y2={D / 2 - 0.35} className="aim-front" />
        <text x={0} y={D / 2 - 0.5} className="aim-label">
          PÚBLICO
        </text>

        <ellipse
          cx={fp.cx}
          cy={fp.cz}
          rx={Math.min(fp.radius, W)}
          ry={Math.min(fp.major, D)}
          transform={`rotate(${-fp.pan} ${fp.cx} ${fp.cz})`}
          className="aim-footprint"
        />
        <line x1={fixture.x} y1={fixture.z} x2={targetX} y2={targetZ} className="aim-line" />

        <circle cx={fixture.x} cy={fixture.z} r={0.18} className="aim-fixture" />
        <circle cx={fixture.x} cy={fixture.z} r={0.28} className="aim-fixture-halo" />
        <g className="aim-target">
          <circle cx={targetX} cy={targetZ} r={0.22} />
          <line x1={targetX - 0.34} y1={targetZ} x2={targetX + 0.34} y2={targetZ} />
          <line x1={targetX} y1={targetZ - 0.34} x2={targetX} y2={targetZ + 0.34} />
        </g>
      </svg>
      <div className="aim-caption">
        <span>Arrastra la diana para apuntar</span>
        <span>
          objetivo {fmt(targetX)} · {fmt(targetZ)} m
        </span>
      </div>
    </div>
  )
}
