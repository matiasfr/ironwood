import { spawn } from 'node:child_process'
import { performance } from 'node:perf_hooks'

const tasks = [
  ['typecheck', ['node_modules/typescript/bin/tsc', '--noEmit']],
  ['test', ['node_modules/vitest/vitest.mjs', 'run']],
  ['replay', ['tools/replay.ts']],
  ['build', ['node_modules/vite/bin/vite.js', 'build']],
]

const totalStart = performance.now()
const results = await Promise.all(tasks.map(([name, args]) => new Promise(resolve => {
  const start = performance.now()
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', chunk => { output += chunk })
  child.on('close', code => {
    resolve({ name, code: code ?? 1, ms: performance.now() - start, output })
  })
})))

let failed = false
for (const r of results) {
  const mark = r.code === 0 ? 'ok' : 'FAIL'
  console.log(`${mark.padEnd(4)} ${r.name.padEnd(10)} ${(r.ms / 1000).toFixed(2)}s`)
  if (r.code !== 0) {
    failed = true
    process.stderr.write(`\n--- ${r.name} (exit ${r.code}) ---\n${r.output}\n`)
  }
}
console.log(`done check      ${((performance.now() - totalStart) / 1000).toFixed(2)}s`)
if (failed) process.exit(1)
