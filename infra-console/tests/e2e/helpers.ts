import { expect, type Locator, type Page } from '@playwright/test'

export const ACCOUNTS = {
  admin: { account: 'admin', password: 'Admin@123' },
  kb: { account: 'kb', password: 'Kb@123' },
  audit: { account: 'audit', password: 'Audit@123' },
}

/** 收集页面运行时错误，测试结束时断言为空 */
export function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  return errors
}

export async function login(page: Page, who: keyof typeof ACCOUNTS = 'admin') {
  await page.goto('./#/login')
  await page.getByTestId('login-mode').getByText(/账号密码|Password/).click()
  const acc = ACCOUNTS[who]
  await field(page, 'login-account').fill(acc.account)
  await field(page, 'login-password').fill(acc.password)
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('sidebar')).toBeVisible()
}

export async function go(page: Page, path: string) {
  await page.goto(`./#${path}`)
}

/** AntDV 可能把 data-test 放在外层包裹或原生 input 上，两种都兼容 */
export function field(root: Page | Locator, id: string) {
  return root
    .locator(`input[data-test="${id}"], textarea[data-test="${id}"], [data-test="${id}"] input:not([type=checkbox]), [data-test="${id}"] textarea`)
    .first()
}
