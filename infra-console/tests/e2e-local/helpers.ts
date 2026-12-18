import { expect, type Page, type APIResponse, type APIRequestContext } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export function appPath(path: string) {
  const history = process.env.LOCAL_E2E_ROUTER_HISTORY || (process.env.LOCAL_E2E_BASE_URL ? 'history' : 'hash')
  return history === 'hash' ? `/#${path}` : path
}

export async function realData(response: APIResponse) {
  expect(response.status(), 'real backend HTTP status').toBe(200)
  const body = await response.json()
  expect(body.code, 'real backend business status').toBe(0)
  return body.data
}

/** Explicit local-site setup only; never change another deployment's data mode. */
export async function enableLocalLiveMode(request: APIRequestContext, headers: Record<string, string>) {
  if (process.env.LOCAL_E2E_SET_LIVE !== '1') return
  const origin = new URL(process.env.LOCAL_E2E_BASE_URL || 'http://127.0.0.1:5178').origin
  if (origin !== 'http://127.0.0.1:18080') throw new Error('Live-mode setup is restricted to the local acceptance site')
  const before = await realData(await request.get('/api/system/settings', { headers }))
  const after = before.dataMode === 'live' ? before : await realData(await request.put('/api/system/settings', { headers, data: { dataMode: 'live', mockModules: [], password: process.env.LOCAL_E2E_PASSWORD } }))
  const directory = resolve('deliverables', 'local-browser')
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'runtime-mode-20261015.json'), JSON.stringify({ origin, before: { dataMode: before.dataMode, mockModules: before.mockModules }, after: { dataMode: after.dataMode, mockModules: after.mockModules }, retainedForLocalAcceptance: true }, null, 2))
}

export async function realLogin(page: Page) {
  const account = process.env.LOCAL_E2E_ACCOUNT
  const password = process.env.LOCAL_E2E_PASSWORD
  if (!account || !password) throw new Error('Local acceptance credentials are unavailable')
  await page.goto(appPath('/login'))
  await page.getByTestId('login-mode').getByText(/账号密码|Password/).click()
  const field = (name: string) => page.locator(`input[data-test="${name}"], [data-test="${name}"] input`).first()
  await field('login-account').fill(account)
  await field('login-password').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('sidebar')).toBeVisible()
  const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem('fancyqube-token') || 'null')?.accessToken)
  expect(typeof token).toBe('string')
  return { Authorization: `Bearer ${token}` }
}

export const uiEnabled = () => process.env.LOCAL_E2E_RUN_UI === '1' || process.env.LOCAL_E2E_RUN_UPLOAD === '1'
