import { execFileSync, spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Credentials stay in memory; never pass them as CLI arguments or save browser auth state.
const env = { ...process.env }
env.PATH = dirname(process.execPath) + ';' + env.PATH
if (!env.LOCAL_E2E_ACCOUNT || !env.LOCAL_E2E_PASSWORD) {
  let text
  try {
    text = execFileSync('wsl.exe', ['-d', 'Ubuntu', '-u', 'root', '-e', 'cat', '/opt/fancyqube-wsltest/.env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch {
    // execFileSync errors can contain buffered config output; never print that object.
    throw new Error('Local acceptance configuration cannot be read from WSL')
  }
  const values = Object.fromEntries(text.split(/\r?\n/).filter((line) => line.includes('=')).map((line) => {
    const index = line.indexOf('=')
    return [line.slice(0, index), line.slice(index + 1).replace(/^(['"])(.*)\1$/, '$2')]
  }))
  env.LOCAL_E2E_ACCOUNT ||= values.ADMIN_INITIAL_ACCOUNT
  env.LOCAL_E2E_PASSWORD ||= values.ADMIN_INITIAL_PASSWORD
}
if (!env.LOCAL_E2E_ACCOUNT || !env.LOCAL_E2E_PASSWORD) throw new Error('Local acceptance credentials are unavailable')
const project = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--config=playwright.local.config.ts', ...process.argv.slice(2)], { cwd: project, env, stdio: 'inherit' })
process.exit(result.status ?? 1)
