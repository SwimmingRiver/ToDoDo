import { test, expect } from '@playwright/test'
import { loginAsTestUser } from '../utils/auth'
import { createTodo } from '../utils/todo'

test('고친 뒤 브라우저 뒤로 가기를 눌러도 묻고, 계속 수정하면 내용이 남는다', async ({ page }) => {
  await loginAsTestUser(page)
  const title = `상세 보호 ${Date.now()}`
  await createTodo(page, { title })
  await page.getByText(title, { exact: true }).click()

  const input = page.getByLabel('제목', { exact: true })
  await input.fill('고친 제목')
  await page.goBack()
  await page.getByRole('button', { name: '계속 수정' }).click()
  await expect(input).toHaveValue('고친 제목')
  await expect(page).toHaveURL(/\/todo\/.+/)

  await page.goBack()
  await page.getByRole('button', { name: '저장하지 않고 나가기' }).click()
  await expect(page).toHaveURL(/\/todo$/)
})

test('하위 할 일 창이 열린 채 뒤로 가도 확인창이 그 위에 보인다', async ({ page }) => {
  await loginAsTestUser(page)
  const title = `겹친 창 ${Date.now()}`
  await createTodo(page, { title })
  await page.getByText(title, { exact: true }).click()
  await page.getByLabel('제목', { exact: true }).fill('고친 제목')
  await page.getByText('+ 첫 하위 할 일 추가').click()
  await expect(page.getByRole('dialog', { name: '하위 할 일 추가' })).toBeVisible()

  await page.goBack()
  // 다른 창에 가려져 있으면 클릭이 닿지 않아 실패한다.
  await page.getByRole('button', { name: '계속 수정' }).click({ timeout: 5000 })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: '하위 할 일 추가' })).toBeVisible()
})

test.describe('터치 기기', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  // 터치 기기에서는 index.css가 입력 칸을 16px로 키운다. 링크를 칠하는 레이어가 같이 커지지
  // 않으면 보이는 글자와 실제 커서 위치가 어긋난다.
  test('설명에 링크가 있어도 보이는 글자와 입력 칸의 크기가 같다', async ({ page }) => {
    await loginAsTestUser(page)
    const title = `링크 설명 ${Date.now()}`
    await createTodo(page, { title })
    await page.getByText(title, { exact: true }).click()

    const textarea = page.getByLabel('설명', { exact: true })
    await textarea.fill('참고 자료 https://example.com/docs')
    const sizes = await textarea.evaluate((el) => {
      const overlay = el.parentElement!.querySelector('[aria-hidden="true"]')!
      const read = (e: Element) => [getComputedStyle(e).fontSize, getComputedStyle(e).lineHeight]
      return { textarea: read(el), overlay: read(overlay) }
    })
    expect(sizes.overlay).toEqual(sizes.textarea)
  })

  test('날짜 오류 문구가 저장 줄에 가려지지 않는다', async ({ page }) => {
    await loginAsTestUser(page)
    const title = `날짜 오류 ${Date.now()}`
    await createTodo(page, { title })
    await page.getByText(title, { exact: true }).click()

    await page.getByLabel('시작일시').fill('2099-01-02T09:00')
    await page.getByLabel('마감일시').fill('2099-01-01T09:00')
    await page.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page.getByText('시작일시는 마감일시보다 늦을 수 없어요')).toBeInViewport({ ratio: 1 })
  })
})
