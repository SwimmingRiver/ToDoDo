import { test, expect } from '@playwright/test'
import { loginAsTestUser } from '../utils/auth'
import { createTodo } from '../utils/todo'

/**
 * 놓친 일 "오늘로 옮기기" 골든 패스: 밀린 일 시드 → 행 옮기기 → 오늘 구간으로 이동 → 실행 취소.
 */
test.describe('놓친 일 오늘로 옮기기', () => {
  test('옮기면 놓친 일에서 빠져 남은 일로 가고, 실행 취소하면 놓친 일로 돌아온다', async ({ page }) => {
    await loginAsTestUser(page)

    const title = `E2E 놓친 일 ${Date.now()}`
    await createTodo(page, { title, dueDaysAgo: 2 })

    await page.goto('/today')
    // 다른 항목에 의존하지 않도록 이 스펙의 고유 제목 행과 섹션만 본다.
    const missedSection = page.locator('section').filter({
      has: page.getByRole('heading', { name: '놓친 일' }),
    })
    const remainingSection = page.locator('section').filter({
      has: page.getByRole('heading', { name: '남은 일' }),
    })
    const moveButton = page.getByRole('button', { name: `${title} 오늘로 옮기기` })
    await expect(missedSection.getByText(title, { exact: true })).toBeVisible({ timeout: 10000 })
    await expect(moveButton).toBeVisible()

    await moveButton.click()

    // 내 행만 놓친 일에서 빠지고 남은 일에 나타난다.
    await expect(missedSection.getByText(title, { exact: true })).toHaveCount(0, {
      timeout: 10000,
    })
    await expect(moveButton).toHaveCount(0)
    await expect(remainingSection.getByText(title, { exact: true })).toBeVisible()

    // 이 이동의 토스트 안에 있는 실행 취소 버튼만 누른다.
    await page
      .getByText('1개를 오늘로 옮겼어요')
      .locator('xpath=ancestor::*[.//button[normalize-space()="실행 취소"]][1]')
      .getByRole('button', { name: '실행 취소' })
      .click()

    await expect(missedSection.getByText(title, { exact: true })).toBeVisible({ timeout: 10000 })
    await expect(remainingSection.getByText(title, { exact: true })).toHaveCount(0)
    await expect(moveButton).toBeVisible()
  })
})
