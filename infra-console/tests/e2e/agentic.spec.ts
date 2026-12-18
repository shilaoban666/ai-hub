import { expect, test } from '@playwright/test'
import { go, login, watchErrors, field } from './helpers'

test.describe('Agentic 策略', () => {
  test('策略页保存、试运行出现推理轨迹', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    // 已从 Agent 详情移到「聊天设置」；旧地址仍可用（重定向）
    await go(page, '/agents/kb-assistant/agentic')
    await expect(page).toHaveURL(/dialog\/agentic/)
    await expect(page.getByTestId('ptab-dialog-agentic')).toBeVisible()
    await expect(page.getByTestId('agentic-page')).toBeVisible()
    await expect(page.getByTestId('agentic-stats')).toBeVisible()
    await field(page, 'agentic-question').fill('年假有几天？试用期有吗？')
    await page.getByTestId('agentic-run').click()
    await expect(page.getByTestId('agentic-answer')).toContainText('年休假')
    expect(await page.getByTestId('agentic-try').getByTestId('agent-trace').count()).toBeGreaterThanOrEqual(5)

    // 流程图：试运行后高亮实际路径；分组按 感知 → 计划 → 执行 → 验证 排列
    await expect(page.getByTestId('agentic-flow')).toBeVisible()
    await expect(page.locator('[data-test="flow-execute-generate"].step.hit')).toBeVisible()
    const order = await page.locator('[data-test^="agentic-group-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-test')))
    expect(order).toEqual(['agentic-group-control', 'agentic-group-perceive', 'agentic-group-plan', 'agentic-group-execute',
      'agentic-group-verify', 'agentic-group-resource'])
    // 关闭 HyDE：流程图上置灰
    await page.getByTestId('agentic-field-hyde').locator('button.ant-switch').click()
    await expect(page.locator('[data-test="flow-execute-hyde"].step.off')).toBeVisible()
    await page.getByTestId('agentic-quick-run').click()
    await expect(page.getByTestId('agentic-quick').locator('table')).toBeVisible()

    // 术语表：从知识库挖掘建议 → 勾选采纳 → 并进术语表（随保存生效）
    await page.getByTestId('agentic-mine-terms').click()
    await expect(page.getByTestId('agentic-terms-modal')).toContainText('FBA=亚马逊物流')
    await page.locator('.ant-modal-footer .ant-btn-primary').click()
    await expect(field(page, 'agentic-synonyms')).toHaveValue(/FBA=亚马逊物流/)
    await field(page, 'agentic-synonyms').fill('年假=年休假\n报销=费用报销\n加班=延时工作')
    await page.getByTestId('footer-save').click()
    await expect(page.locator('.ant-message')).toContainText('已保存')
    expect(errors).toEqual([])
  })

  test('聊天记录的消息详情可打开推理轨迹', async ({ page }) => {
    await login(page)
    await go(page, '/analysis/records')
    await page.getByTestId('chat-table').getByTestId('view-session').first().click()
    const drawer = page.getByTestId('session-drawer')
    await drawer.getByTestId('open-trace').first().click()
    await expect(page.getByTestId('agent-trace-tree').getByTestId('agent-trace').first()).toBeVisible()
  })

  test('聊天言语偏好：长度自适应、说话方式与禁用词', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/dialog/language')
    await expect(page.getByTestId('pref-length-adaptive')).toBeVisible()
    await field(page, 'pref-voice').fill('你是行政部的小李，说话简短直接。')
    await expect(page.getByTestId('footer-toolbar')).toBeVisible()
    await page.getByTestId('pref-expression').click()
    await expect(page.getByTestId('pref-voice')).toHaveCount(0)   // 关掉表达层：说话方式与禁用词收起
    await page.getByTestId('footer-save').click()
    await expect(page.getByTestId('footer-toolbar')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('影子对比：上线检查与 A / B 盲判', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/agents/kb-assistant/agentic')
    const card = page.getByTestId('agentic-shadow')
    await expect(card.getByTestId('agentic-shadow-ready')).toContainText(/还不能|Not ready/)
    await expect(card.getByTestId('agentic-shadow-checks')).toContainText(/影子运行天数|Shadow days/)
    await expect(card.getByTestId('agentic-shadow-judge')).toContainText('出差住宿能报多少')
    await card.getByTestId('agentic-shadow-a').click()
    await expect(card.getByTestId('agentic-shadow-judge')).toContainText('试用期能请年假吗')
    await expect(card).toContainText(/Agentic 更好 1|Agentic better 1/)
    expect(errors).toEqual([])
  })
})
