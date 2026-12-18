import { expect, test } from '@playwright/test'
import { go, login, watchErrors, field } from './helpers'

test.describe('登录与权限', () => {
  test('未登录访问后台页 → 跳转登录并带 redirect', async ({ page }) => {
    await go(page, '/analysis/records')
    await expect(page).toHaveURL(/#\/login\?redirect=/)
    await expect(page.getByTestId('login-page')).toBeVisible()
  })

  test('账号密码：错误提示、3 次后出现验证码、成功后回到 redirect 页', async ({ page }) => {
    const errors = watchErrors(page)
    await go(page, '/analysis/records')
    await page.getByTestId('login-mode').getByText('账号密码').click()
    for (let i = 0; i < 3; i++) {
      await field(page, 'login-account').fill('admin')
      await field(page, 'login-password').fill('wrong-pass')
      await page.getByTestId('login-submit').click()
      await expect(page.getByTestId('login-error')).toContainText(/错误/)
      // 等本次请求返回（失败后密码框会被清空）再进行下一次
      await expect(field(page, 'login-password')).toHaveValue('')
    }
    const img = page.getByTestId('captcha-img')
    await expect(img).toBeVisible()
    const answer = await img.getAttribute('data-answer')
    await field(page, 'login-captcha').fill(answer!)
    await field(page, 'login-password').fill('Admin@123')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/#\/analysis\/records/)
    await expect(page.getByTestId('chat-table')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('钉钉扫码（Mock）登录', async ({ page }) => {
    await go(page, '/login')
    await expect(page.getByTestId('qr-login')).toBeVisible()
    await page.getByTestId('mock-scan').click()
    await expect(page.getByTestId('sidebar')).toBeVisible()
    await expect(page).toHaveURL(/#\/agents$/)
    await expect(page.getByTestId('agent-wall')).toBeVisible()
  })

  test('知识库管理员：看不到 Agent / 记忆等菜单，直接访问返回 403', async ({ page }) => {
    await login(page, 'kb')
    for (const m of ['agents', 'dialog', 'memory', 'routing', 'ops', 'harness', 'system']) await expect(page.getByTestId(`menu-${m}`)).toHaveCount(0)
    await expect(page.getByTestId('menu-knowledge')).toBeVisible()
    await go(page, '/agents/kb-assistant/model')
    await expect(page.getByTestId('page-403')).toBeVisible()
  })

  test('审计员：只读，没有编辑按钮', async ({ page }) => {
    await login(page, 'audit')
    await go(page, '/agents/kb-assistant/model')
    await expect(page.getByTestId('robot-model')).toBeVisible()
    await expect(page.getByTestId('add-provider')).toHaveCount(0)
    await go(page, '/knowledge/base')
    await expect(page.getByTestId('kb-list')).toBeVisible()
    await expect(page.getByTestId('kb-create')).toHaveCount(0)
  })

  test('退出登录', async ({ page }) => {
    await login(page)
    await page.getByTestId('user-menu').click()
    await page.getByTestId('logout').click()
    await page.locator('.ant-modal-confirm-btns .ant-btn-primary').click()
    await expect(page.getByTestId('login-page')).toBeVisible()
  })
})
