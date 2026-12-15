import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'

export function worktreePort(cwd = process.cwd()) {
  if (process.env.PW_PORT) return Number(process.env.PW_PORT)
  return 4200 + (parseInt(createHash('sha256').update(cwd).digest('hex').slice(0, 4), 16) % 700)
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}` ||
    process.argv[1]?.endsWith('verify-serve.mjs')) {
  const { values } = parseArgs({ options: {
    port: { type: 'string' },
    noBuild: { type: 'boolean', default: false },
  } })
  const port = Number(values.port || worktreePort())
  const vite = 'node_modules/vite/bin/vite.js'

  const run = args => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [vite, ...args], { stdio: 'inherit' })
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`vite exited with ${code}`)))
  })

  if (!values.noBuild) {
    await run(['build', '--mode', 'verification', '--outDir', '.local/verification'])
  }
  await run(['preview', '--outDir', '.local/verification', '--host', '127.0.0.1', '--port', String(port), '--strictPort'])
}
