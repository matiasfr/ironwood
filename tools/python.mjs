// Cross-platform Python 3 launcher for art scripts.
// Prefers .local/art-venv, avoiding macOS's legacy /usr/local/bin/python (2.7).
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const win = process.platform === 'win32'
const venvPy = join(root, '.local/art-venv', win ? 'Scripts/python.exe' : 'bin/python')
const candidates = [
  ...(existsSync(venvPy) ? [venvPy] : []),
  ...(win ? ['python'] : ['python3.14', 'python3.13', 'python3.12', 'python3']),
]

let chosen = ''
for (const py of candidates) {
  const probe = spawnSync(py, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)'], { stdio: 'ignore' })
  if (probe.status === 0) { chosen = py; break }
}
if (!chosen) chosen = candidates[0] ?? (win ? 'python' : 'python3')
const result = spawnSync(chosen, process.argv.slice(2), { stdio: 'inherit' })
process.exit(result.status ?? 1)
