import { test, expect } from '@playwright/test'

const PUBLIC_PAGES = [
  '/',
  '/catalog',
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
    await expect(page.locator('footer')).toBeVisible()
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
