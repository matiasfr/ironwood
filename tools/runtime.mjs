// Optional isolated Windows toolchain. Never change the global nvm selection.
import { createHash } from 'node:crypto'
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('This local setup is for Windows x64.')
const base = fileURLToPath(new URL('../', import.meta.url))
const local = join(base, '.local/runtime')
const binary = join(local, 'node.exe')
const pin = (await readFile(join(base, '.node-version'), 'utf8')).trim()
const sha256 = '833569f1bb586ea2e7547383f02b5f1fc3fb70fd9204399c40625603c3794588'
const cli = JSON.parse(await readFile(join(base, 'package.json'), 'utf8')).packageManager
const hash = data => createHash('sha256').update(data).digest('hex')
await mkdir(local, { recursive: true })
if (hash(await readFile(binary).catch(() => '')) !== sha256) {
  const response = await fetch('https://nodejs.org/dist/v' + pin + '/win-x64/node.exe')
  if (!response.ok) throw new Error('Could not download Node ' + pin)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (hash(bytes) !== sha256) throw new Error('Unexpected Node download digest. Check the release checksums.')
  await writeFile(binary, bytes)
}
const bin = join(local, 'node_modules/npm/bin')
const installed = await readFile(join(bin, '../package.json'), 'utf8').catch(() => '{}')
if ('npm@' + JSON.parse(installed).version !== cli) {
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prefix', local,
    '--no-audit', '--no-fund', '--ignore-scripts', '--save-exact', cli], { stdio: 'inherit' })
}
for (const file of ['npm.cmd', 'npx.cmd']) await copyFile(join(bin, file), join(local, file))
const version = execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim()
const npm = execFileSync(binary, [join(bin, 'npm-cli.js'), '--version'], { encoding: 'utf8' }).trim()
if (version !== 'v' + pin || 'npm@' + npm !== cli) throw new Error('Local runtime mismatch')
console.log('Ready in .local/runtime with Node', version, 'and npm', npm)
