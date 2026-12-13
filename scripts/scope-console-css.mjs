/**
 * Aísla los estilos de la consola bajo `.console-app`.
 *
 * La consola se puede cargar dentro de la app principal (modo Consola) y sus
 * selectores genéricos (`.badge`, `.swatch`, `.panel-scroll`…) no deben tocar
 * el diseñador. Este script reescribe `src/console/console.css` dejando:
 *
 *   - las variables y reglas base del documento tal cual,
 *   - todo lo demás prefijado con `.console-app`.
 *
 * Es idempotente: los selectores que ya empiezan por `.console-app` se dejan.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import postcss from 'postcss'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'src', 'console', 'console.css')
const css = readFileSync(file, 'utf8')
const ast = postcss.parse(css)

const DOCUMENT_SELECTORS = new Set(['*', 'html', 'body', '#root', 'button', 'input', 'select', 'textarea'])

function scoped(selector) {
  const s = selector.trim()
  if (!s) return s
  if (s === ':root') return '.console-app'
  if (s === '.console-app' || s.startsWith('.console-app ')) return s
  if (DOCUMENT_SELECTORS.has(s)) return s
  if (s === 'body.console-page') return s
  if (s.startsWith('::-webkit-scrollbar')) return `.console-app ${s}`
  return `.console-app ${s}`
}

ast.walkRules((rule) => {
  // No tocar keyframes (por si se añaden en el futuro).
  let parent = rule.parent
  while (parent) {
    if (parent.type === 'atrule' && /keyframes/i.test(parent.name)) return
    parent = parent.parent
  }
  if (rule.selector.startsWith('@')) return
  rule.selectors = rule.selectors.map(scoped)
})

writeFileSync(file, ast.toString())
console.log(`✓ ${path.relative(root, file)} aislado bajo .console-app`)
