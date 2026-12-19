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
    const missedHeading = page.getByRole('heading', { name: '놓친 일' })
    await expect(missedHeading).toBeVisible({ timeout: 10000 })
    const moveButton = page.getByRole('button', { name: `${title} 오늘로 옮기기` })
    await expect(moveButton).toBeVisible()

    await moveButton.click()

    // 옮기면 행이 놓친 일에서 사라지고(섹션도 없어짐) 남은 일에 같은 제목이 보인다.
    await expect(moveButton).toHaveCount(0, { timeout: 10000 })
    await expect(missedHeading).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '남은 일' })).toBeVisible()
    await expect(page.getByText(title, { exact: true })).toBeVisible()

    await page.getByRole('button', { name: '실행 취소' }).click()

    await expect(missedHeading).toBeVisible({ timeout: 10000 })
    await expect(page.getByRole('button', { name: `${title} 오늘로 옮기기` })).toBeVisible()
  })
})
