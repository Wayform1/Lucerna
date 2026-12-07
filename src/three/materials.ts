import * as THREE from 'three'

/** Material de haz volumétrico falso: cono aditivo con densidad por ángulo de visión. */
export function makeBeamMaterial(color: string, opacity: number, haze: number): THREE.ShaderMaterial {
  const c = new THREE.Color(color)
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: c },
      uOpacity: { value: opacity },
      uHaze: { value: haze },
      uTime: { value: Math.random() * 10 },
    },
    vertexShader: /* glsl */ `
      varying float vT;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vT = clamp(-position.y, 0.0, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uHaze;
      uniform float uTime;
      varying float vT;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float density = 0.3 + 0.7 * pow(facing, 1.2);
        float fadeIn = smoothstep(0.0, 0.05, vT);
        float fadeOut = 1.0 - smoothstep(0.9, 1.0, vT);
        float streak = 0.88 + 0.12 * sin(vT * 18.0 + uTime * 0.55 + vN.x * 7.0);
        float alpha = uOpacity * (0.26 + uHaze * 1.05) * density * fadeIn * fadeOut * streak;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  })
}

/** Mancha de luz proyectada en el suelo. */
export function makePoolMaterial(color: string, intensity: number, gobo: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uGobo: { value: gobo },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uGobo;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float goboMask(vec2 p) {
        float r = length(p);
        if (uGobo < 0.5) return 1.0;
        if (uGobo < 1.5) {
          vec2 q = fract(p * 3.2 + 0.5) - 0.5;
          return smoothstep(0.26, 0.18, length(q));
        }
        if (uGobo < 2.5) {
          vec2 q = p * 5.0;
          vec2 i = floor(q);
          vec2 f = fract(q);
          float n = hash21(i);
          float d = length(f - 0.5 - (n - 0.5) * 0.3);
          return smoothstep(0.32, 0.12, d) * step(0.25, n);
        }
        if (uGobo < 3.5) {
          float a = atan(p.y, p.x);
          float s = abs(cos(a * 5.0));
          return smoothstep(0.72, 0.96, s * (1.0 - r * 0.55));
        }
        if (uGobo < 4.5) {
          float bands = abs(sin(p.x * 9.0));
          return smoothstep(0.55, 0.95, bands);
        }
        if (uGobo < 5.5) {
          return smoothstep(0.06, 0.015, abs(r - 0.58)) + smoothstep(0.09, 0.02, abs(r - 0.24));
        }
        float a = atan(p.y, p.x);
        float tri = abs(cos(a * 3.0));
        return smoothstep(0.45, 0.85, tri) * step(0.12, r);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float fall = pow(max(0.0, 1.0 - r), 1.35);
        float hot = 0.55 * pow(max(0.0, 1.0 - r * 2.1), 2.2);
        float mask = goboMask(p);
        float alpha = (fall * 0.9 + hot) * mask * uIntensity;
        alpha *= smoothstep(1.0, 0.92, r);
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

/** Textura procedural del suelo del escenario. */
export function makeStageTexture(): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#232932'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 5200; i++) {
    const v = 34 + Math.random() * 34
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},${Math.random() * 0.55})`
    const s = Math.random() * 3 + 0.5
    ctx.fillRect(Math.random() * size, Math.random() * size, s, s)
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const rr = 20 + Math.random() * 90
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr)
    g.addColorStop(0, 'rgba(8,10,13,0.20)')
    g.addColorStop(1, 'rgba(8,10,13,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rr, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

export function makeGradientTexture(top: string, bottom: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 8, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeTextSprite(text: string, opts: { color?: string; size?: number; bold?: boolean; bg?: boolean } = {}): THREE.Sprite {
  const { color = '#c7d0da', size = 52, bold = false, bg = false } = opts
  const pad = 18
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = `${bold ? '600 ' : ''}${size}px "Segoe UI", system-ui, sans-serif`
  ctx.font = font
  const w = Math.ceil(ctx.measureText(text).width + pad * 2)
  const h = size + pad * 2
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  if (bg) {
    c.fillStyle = 'rgba(8,10,13,0.72)'
    c.beginPath()
    c.roundRect(2, 2, w - 4, h - 4, 12)
    c.fill()
    c.strokeStyle = 'rgba(255,255,255,0.10)'
    c.lineWidth = 2
    c.stroke()
  }
  c.font = font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.fillText(text, w / 2, h / 2 + 1)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  const scale = size / 120
  sprite.scale.set((w / h) * scale, scale, 1)
  return sprite
}
