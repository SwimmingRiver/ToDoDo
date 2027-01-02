import { test, expect, type Page } from '@playwright/test'
import { loginAsTestUser } from '../utils/auth'
import { createTodo } from '../utils/todo'

/**
 * 목록에서 한 번 눌러 완료하고 "실행 취소"로 되돌린다. 화면은 저장 전에 먼저 바뀌므로, 실제로
 * 저장된 결과는 새로고침한 뒤에 확인한다.
 */
const ring = (page: Page, title: string) => page.getByRole('checkbox', { name: new RegExp(`^${title} 완료 처리`) })
const shot = (page: Page, name: string) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : undefined

const addChild = async (page: Page, parent: string, child: string) => {
  await page.getByRole('button', { name: `${parent} 메뉴` }).click()
  await page.getByRole('menuitem', { name: '하위 할 일 추가' }).click()
  const input = page.getByPlaceholder('무엇을 해야 하나요?')
  await input.fill(child)
  await page.getByRole('dialog').getByRole('button', { name: '추가', exact: true }).click()
  await expect(input).not.toBeVisible({ timeout: 10000 })
}

test.describe('목록에서 한 번 눌러 완료', () => {
  for (const [device, viewport] of Object.entries({
    desktop: { width: 1280, height: 800 },
    mobile: { width: 390, height: 844 },
  })) {
    test(`상위를 완료하고 바로 실행 취소하면 하위까지 되돌아가 저장된다 (${device})`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await loginAsTestUser(page)
      const id = Date.now()
      const [parent, c1, c2] = [`상위 ${id}`, `하위하나 ${id}`, `하위둘 ${id}`]
      await createTodo(page, { title: parent })
      await addChild(page, parent, c1)
      await addChild(page, parent, c2)
      await page.getByRole('button', { name: '하위 할 일 펼치기' }).click()

      // 진행 중은 더보기 메뉴에서 고른다.
      await page.getByRole('button', { name: `${c1} 메뉴` }).click()
      await shot(page, `${device}-menu`)
      await page.getByRole('menuitem', { name: '상태 변경' }).click()
      await page.getByText('진행 중', { exact: true }).click()
      await expect(ring(page, c1)).toHaveAccessibleName(/진행 중/)
      await expect(ring(page, parent)).toHaveAccessibleName(/진행 중/)

      await ring(page, parent).click()
      const undo = page.getByRole('button', { name: '실행 취소' })
      await expect(page.getByText('하위 할 일 2개도 함께 완료했어요')).toBeVisible()
      await expect(ring(page, parent)).toHaveCount(0)
      await shot(page, `${device}-done`)
      await undo.click()
      await expect(ring(page, parent)).toHaveAccessibleName(/진행 중/)

      // 저장이 끝날 시간을 준 뒤 서버 값으로 다시 확인한다.
      await page.waitForTimeout(1000)
      await page.reload()
      await expect(ring(page, parent)).toHaveAccessibleName(/진행 중/, { timeout: 10000 })
      await page.getByRole('button', { name: '하위 할 일 펼치기' }).click()
      await expect(ring(page, c1)).toHaveAccessibleName(/진행 중/)
      await expect(ring(page, c2)).toHaveAttribute('aria-checked', 'false')
    })
  }

  test('하위를 빠르게 이어서 모두 체크하면 상위까지 완료로 저장된다', async ({ page }) => {
    await loginAsTestUser(page)
    const id = Date.now()
    const parent = `상위 ${id}`
    const children = ['가', '나', '다'].map((name) => `하위${name} ${id}`)
    await createTodo(page, { title: parent })
    for (const child of children) await addChild(page, parent, child)
    await page.getByRole('button', { name: '하위 할 일 펼치기' }).click()

    for (const child of children) await ring(page, child).click()
    await expect(page.getByText('상위 할 일도 함께 완료했어요')).toBeVisible()
    await expect(ring(page, parent)).toHaveCount(0)

    await page.waitForTimeout(1500)
    await page.goto('/todo')
    await expect(page.getByText('할 일이 없어요')).toBeVisible({ timeout: 10000 })
  })

  test('모바일 오늘 화면에서 완료 토스트가 떠도 "할 일 추가"를 누를 수 있다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await loginAsTestUser(page)
    await page.goto('/today')
    const title = `장보기 ${Date.now()}`
    await page.getByLabel('빠른 할 일 추가').fill(title)
    await page.keyboard.press('Enter')
    await ring(page, title).click()
    await expect(page.getByRole('button', { name: '실행 취소' })).toBeVisible()
    await page.waitForTimeout(400)
    await shot(page, 'mobile-today-toast')
    await page.getByRole('button', { name: '할 일 추가', exact: true }).click({ timeout: 3000 })
    await expect(page.getByRole('dialog')).toBeVisible()
    await shot(page, 'mobile-today-modal-toast')
    await page.getByRole('dialog').getByRole('button', { name: '추가', exact: true }).click({ timeout: 2000 })
  })
})
