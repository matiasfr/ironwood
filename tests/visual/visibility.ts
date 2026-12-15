import { NearestFilter, Scene, WebGLRenderTarget, Mesh, ShaderMaterial } from 'three'
import type { TableScene } from './table.ts'

// Diagnostic render only. Count real depth-tested engine fragments and
// compare to the isolated engine at exactly the same camera and wheel pose.
export function visiblePixels(table: TableScene, distances: number[], angles: number[], workingDay?: 'solo' | 'passing') {
  const { world } = table
  const { scene, renderer, view } = world
  const engine = scene.children.find(c => c instanceof Mesh && c.material instanceof ShaderMaterial &&
    c.material.uniforms.atlas?.value === world.locomotivePage) as Mesh
  const original = engine.material as ShaderMaterial
  const mask = new ShaderMaterial({
    vertexShader: original.vertexShader, uniforms: original.uniforms,
    fragmentShader: original.fragmentShader.replace(/gl_FragColor\s*=\s*[^;]+;/, 'gl_FragColor = vec4(1.,0.,1.,1.);'),
  })
  const size = renderer.domElement
  const target = new WebGLRenderTarget(size.width, size.height, { minFilter: NearestFilter, magFilter: NearestFilter })
  const solo = new Scene()
  engine.material = mask
  solo.add(engine.clone())
  const transparent = scene.children.filter(m => m instanceof Mesh && m.renderOrder === 10)
  for (const m of transparent) m.visible = false
  const diameter = Math.min(400, size.width, size.height)
  const pixels = new Uint8Array(diameter * diameter * 4)
  const count = (x: number, y: number) => {
    const left = Math.min(size.width - diameter, Math.max(0, Math.round(x - diameter / 2)))
    const bottom = Math.min(size.height - diameter, Math.max(0, Math.round(size.height - y - diameter / 2)))
    renderer.readRenderTargetPixels(target, left, bottom, diameter, diameter, pixels)
    let n = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 255) n++
    }
    return n
  }
  const results = []
  renderer.setRenderTarget(target)
  try {
    for (const d of distances) for (const yaw of angles) {
      if (workingDay) table.freight(d, yaw, 'chestnut', false, workingDay === 'passing')
      else table.render('follow', 0, yaw, d)
      const p = world.locomotive
      const centre = view.project(p.x, p.y, p.z + .76)
      const x = centre.x * size.width / view.width, y = centre.y * size.height / view.height
      const visible = count(x, y)
      renderer.render(solo, view.camera)
      const full = count(x, y)
      if (full < 12) throw new Error('No engine in the reference frame')
      results.push({ d, yaw, visible, full, fraction: visible / full })
    }
  } finally {
    renderer.setRenderTarget(null)
    engine.material = original
    for (const m of transparent) m.visible = true
    target.dispose()
    mask.dispose()
    table.render('orbit', 0)
  }
  return results
}
