import { test, expect } from '@playwright/test'
import { register } from './helpers.js'

test('customer buys a product with promo GG10', async ({ page }) => {
  const email = `e2e-buyer-${Date.now()}@example.com`
  await register(page, { name: 'E2E Player', email, password: 'secret123' })

  await page.goto('/game/fortnite')
  await page.getByLabel('Ваш игровой ник / ID').fill('PlayerOne#EU')
  await page.getByRole('button', { name: /В корзину/ }).click()

  await page.getByRole('button', { name: /Корзина, товаров: 1/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Корзина' })
  await expect(drawer).toBeVisible()
  await drawer.getByLabel('Промокод').fill('GG10')
  await drawer.getByRole('button', { name: 'Применить' }).click()
  await expect(drawer.getByText('GG10')).toBeVisible()

  await drawer.getByRole('link', { name: /Оформить заказ/ }).click()
  await expect(page).toHaveURL(/\/checkout$/)
  await expect(page.getByText('Скидка GG10')).toBeVisible()
  await expect(page.getByLabel('Игровой ник / ID *')).toHaveValue('PlayerOne#EU')

  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /Оплатить/ }).click()

  await expect(page).toHaveURL(/\/orders$/)
  await expect(page.getByRole('heading', { name: 'Мои заказы' })).toBeVisible()
  await expect(page.getByText(/Заказ GG-\d+ оформлен/)).toBeVisible()
})

test('cart keeps items after page reload', async ({ page }) => {
  await page.goto('/game/roblox')
  await page.getByRole('button', { name: /В корзину/ }).click()
  await page.reload()
  await page.getByRole('button', { name: /Корзина, товаров: 1/ }).click()
  await expect(page.getByRole('dialog', { name: 'Корзина' })).toContainText('Roblox')
})

test('customer buys an activation key', async ({ page }) => {
  const email = `e2e-key-${Date.now()}@example.com`
  await register(page, { name: 'Key Buyer', email, password: 'secret123' })

  await page.goto('/game/elden-ring')
  await expect(page.getByRole('heading', { name: 'Elden Ring' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Ключи активации/ })).toBeVisible()

  await page.getByRole('button', { name: /В корзину/ }).click()
  await page.getByRole('button', { name: /Корзина, товаров: 1/ }).click()

  const drawer = page.getByRole('dialog', { name: 'Корзина' })
  await expect(drawer).toContainText('Elden Ring')
  await expect(drawer).toContainText('Ключ активации')
  await drawer.getByRole('link', { name: /Оформить заказ/ }).click()

  await expect(page).toHaveURL(/\/checkout$/)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /Оплатить/ }).click()

  await expect(page).toHaveURL(/\/orders$/)
  await expect(page.getByText(/Заказ GG-\d+ оформлен/)).toBeVisible()
  await expect(page.getByText('Ключ активации').first()).toBeVisible()
})
