import { test, expect } from '@playwright/test'

const PUBLIC_PAGES = [
  '/',
  '/catalog',
  '/finder',
  '/game/fortnite',
  '/game/elden-ring',
  '/faq',
  '/contacts',
  '/login',
  '/register',
]

for (const path of PUBLIC_PAGES) {
  test(`public page ${path} loads without console errors`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    const response = await page.goto(path)
    expect(response.status()).toBeLessThan(400)
    await expect(page.locator('h1')).toBeVisible()
    // Вход и регистрация — фокусированные страницы: шапка и футер там скрыты намеренно
    if (path === '/login' || path === '/register') {
      await expect(page.locator('form.auth-panel')).toBeVisible()
    } else {
      await expect(page.locator('footer')).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}

test('deep link /faq#rules opens the service rules block', async ({ page }) => {
  await page.goto('/faq#rules')
  const rules = page.locator('#rules')
  await expect(rules).toBeVisible()
  await expect(rules).toContainText('Правила сервиса')
  await expect(rules).toBeInViewport()
})

test('new game cover is served and rendered', async ({ page }) => {
  await page.goto('/game/elden-ring')
  const cover = page.locator('.game-hero-img')
  await expect(cover).toBeVisible()
  expect(await cover.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
})

test('guest is redirected from admin area to login', async ({ page }) => {
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
})

test('guest is redirected from checkout to login', async ({ page }) => {
  await page.goto('/checkout')
  await expect(page).toHaveURL(/\/login$/)
})

function reviewWord(count) {
  if (count % 10 === 1 && count % 100 !== 11) return 'отзыв'
  if ([2, 3, 4].includes(count % 10) && (count % 100 < 10 || count % 100 >= 20)) {
    return 'отзыва'
  }
  return 'отзывов'
}

test('home review badge shows the real number of reviews', async ({ page }) => {
  const response = await page.request.get('/api/reviews')
  expect(response.ok()).toBeTruthy()
  const { total } = await response.json()

  await page.goto('/')
  const expected = `${new Intl.NumberFormat('ru-RU').format(total)} ${reviewWord(total)}`
  await expect(page.locator('.badge-rating div > span')).toHaveText(expected)
})
