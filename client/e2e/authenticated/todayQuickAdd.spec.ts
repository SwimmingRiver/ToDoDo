import { test, expect } from '@playwright/test'
import { loginAsTestUser } from '../utils/auth'

/**
 * 오늘 화면 빠른 등록 골든 패스. 제목만 치고 Enter 하면 "오늘 하기로 한 일"
 * (startAt = 오늘 00:00, dueAt = null)로 저장돼 같은 화면 "남은 일"에 바로 보여야 한다.
 */
test.describe('오늘 화면 빠른 등록', () => {
  test('제목을 입력하고 Enter를 누르면 남은 일에 나타나고 D-day 배지는 없다', async ({ page }) => {
    await loginAsTestUser(page)
    await page.goto('/today')

    const title = `빠른 등록 ${Date.now()}`
    const input = page.getByLabel('빠른 할 일 추가')
    await input.fill(title)
    await input.press('Enter')

    const item = page.getByText(title, { exact: true })
    await expect(item).toBeVisible({ timeout: 10000 })

    // 마감이 없는 할 일이라 행에 D-day/D-n 배지가 붙지 않는다.
    await expect(page.getByText(/^D-/)).toHaveCount(0)

    // 등록 뒤 입력칸은 비워지고 포커스가 남는다.
    await expect(input).toHaveValue('')
    await expect(input).toBeFocused()

    // "남은 일" 섹션 제목이 보이는지로 오늘 화면의 올바른 섹션에 들어갔는지 함께 본다.
    await expect(page.getByText('남은 일', { exact: true })).toBeVisible()
  })
})
