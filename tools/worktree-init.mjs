// Bootstraps a git worktree in <1s by linking read-only/shared toolchains from
// the main checkout while keeping build/test/snap outputs isolated per worktree.
//
//   node tools/worktree-init.mjs
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const worktree = process.cwd()
const commonGit = resolve(worktree, execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim())
const mainRoot = resolve(commonGit, '..')

if (resolve(worktree).toLowerCase() === mainRoot.toLowerCase()) {
  console.log('worktree:init — already in main checkout; nothing to link.')
  process.exit(0)
}

const linkType = process.platform === 'win32' ? 'junction' : 'dir'
const fileHash = p => existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : ''

function linkDir(rel, { requireMatchingLock = false } = {}) {
  const src = join(mainRoot, rel)
  const dst = join(worktree, rel)
  if (existsSync(dst)) return `${rel}: exists`
  if (!existsSync(src)) return `${rel}: skipped (missing in main)`
  if (requireMatchingLock) {
    const a = fileHash(join(mainRoot, 'package-lock.json'))
    const b = fileHash(join(worktree, 'package-lock.json'))
    if (!a || a !== b) return `${rel}: skipped (package-lock.json differs — run npm ci)`
  }
  mkdirSync(dirname(dst), { recursive: true })
  symlinkSync(src, dst, linkType)
  return `${rel}: linked -> ${src}`
}

const results = [
  linkDir('node_modules', { requireMatchingLock: true }),
  linkDir('tools/bin'),
  linkDir('.local/art-venv'),
  linkDir('.local/planner'),
  linkDir('.local/runtime'),
]

for (const line of results) console.log(' ', line)
console.log('worktree:init — ready (.local/verification, .local/snap, .local/asset-cache remain isolated).')
