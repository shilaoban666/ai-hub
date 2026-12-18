import { expect, test } from '@playwright/test'
import { field, go, login, watchErrors } from './helpers'

test.describe('三期：演示数据 / 安全过滤 / 能力 / 系统管理', () => {
  test('演示模式顶栏显示「演示数据」', async ({ page }) => {
    await login(page)
    await expect(page.getByTestId('demo-tag')).toBeVisible()
    await expect(page.getByTestId('demo-tag')).toContainText('演示数据')
  })

  test('安全过滤：测试框即时预览，新增规则后生效', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/dialog/safety')
    await expect(page.getByTestId('robot-safety')).toBeVisible()
    await expect(page.getByTestId('safety-to-model')).toContainText('[手机号1]')
    await field(page, 'safety-sample').fill('北极星项目的负责人电话 13900001111')
    await expect(page.getByTestId('safety-to-model')).toContainText('[项目代号1]')
    await page.getByTestId('safety-add').click()
    await field(page, 'rule-name').last().fill('客户名')
    await field(page, 'rule-pattern').last().fill('宇宙科技')
    await field(page, 'safety-sample').fill('宇宙科技的合同')
    await expect(page.getByTestId('safety-to-model')).toContainText('[客户名1]')
    await page.getByTestId('footer-save').click()
    await expect(page.locator('.ant-message')).toContainText('保存成功')
    expect(errors).toEqual([])
  })

  test('能力列表与卡片设置', async ({ page }) => {
    await login(page)
    await go(page, '/harness/capabilities')
    await expect(page.getByTestId('cap-search_company_knowledge')).toBeVisible()
    await expect(page.getByTestId('cap-search_colleagues')).toBeVisible()
    await go(page, '/dialog/attrs')
    await expect(page.getByTestId('pref-card')).toBeVisible()
    await field(page, 'pref-template').fill('my-card.schema')
    await expect(field(page, 'pref-content-key')).toHaveValue('content')
    await expect(page.getByTestId('footer-toolbar')).toBeVisible()
  })

  test('系统设置：只有演示 / 真实两种模式，切换不需要二次验证', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/system/settings')
    await expect(page.getByTestId('system-settings')).toBeVisible()
    await expect(page.getByTestId('data-mode').locator('.ant-radio-wrapper')).toHaveCount(2)
    await expect(page.getByTestId('mode-hybrid')).toHaveCount(0)
    await page.getByTestId('mode-live').click()
    await page.getByTestId('system-save').click()
    // 演示包没有后端可切：如实提示、不弹验证框、页面不刷新
    await expect(page.locator('.ant-message')).toContainText('已保存，但当前前端是演示包')
    await expect(page.locator('.ant-modal-confirm')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('权限管理：授权、同步通讯录；审计员看不到系统管理', async ({ page }) => {
    await login(page)
    await go(page, '/system/access')
    await expect(page.getByTestId('access-table').locator('tbody tr.ant-table-row').first()).toBeVisible()
    await page.getByTestId('sync-org').click()
    await expect(page.locator('.ant-message')).toContainText('同步完成')
    // 退出登录：清掉令牌后整页重新加载（只改 hash 不会重载，内存里的登录态还在）
    await page.evaluate(() => {
      sessionStorage.clear()
      localStorage.clear()
    })
    await page.goto('about:blank')
    await login(page, 'audit')
    await expect(page.getByTestId('menu-system')).toHaveCount(0)
  })
})
