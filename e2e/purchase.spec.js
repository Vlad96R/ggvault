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

test('customer leaves a review only after the order is delivered', async ({ page, request }) => {
  const email = `e2e-review-${Date.now()}@example.com`
  await register(page, { name: 'Review Player', email, password: 'secret123' })

  // Покупаем два разных товара в одном заказе
  await page.goto('/game/fortnite')
  await page.getByLabel('Ваш игровой ник / ID').fill('PlayerOne#EU')
  await page.getByRole('button', { name: /В корзину/ }).click()
  await page.locator('[role="radio"][aria-checked="false"]').first().click()
  await page.getByRole('button', { name: /В корзину/ }).click()
  await page.getByRole('button', { name: /Корзина, товаров: 2/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Корзина' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('link', { name: /Оформить заказ/ }).click()
  await expect(page).toHaveURL(/\/checkout$/)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /Оплатить/ }).click()
  await expect(page).toHaveURL(/\/orders$/)

  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('ggvault.token')))
  const headers = { Authorization: `Bearer ${token}` }
  const orders = (await (await request.get('/api/orders', { headers })).json()).orders
  const order = orders[0]
  expect(order.items.length).toBe(2)

  // Свежий заказ ещё не доставлен — кнопки отзыва нет.
  await expect(page.getByRole('button', { name: 'Оставить отзыв' })).toHaveCount(0)

  // Администратор отмечает заказ доставленным.
  const adminLogin = await request.post('/api/login', {
    data: { email: 'admin@ggvault.ru', password: 'staff-demo-pass' },
  })
  const { token: adminToken } = await adminLogin.json()
  const delivered = await request.patch(`/api/orders/${order.id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { status: 'delivered' },
  })
  expect(delivered.ok()).toBeTruthy()

  await page.reload()
  await page.getByRole('button', { name: 'Оставить отзыв' }).click()
  await page.getByRole('button', { name: '4 из 5' }).click()
  await page.getByLabel('Расскажите о покупке').fill('Всё пришло быстро, спасибо!')
  await page.getByRole('button', { name: 'Опубликовать отзыв' }).click()

  await expect(page.getByText('Ваш отзыв')).toBeVisible()
  await expect(page.getByText('Всё пришло быстро, спасибо!')).toBeVisible()
  // Один отзыв на заказ — повторно кнопка не появляется.
  await expect(page.getByRole('button', { name: 'Оставить отзыв' })).toHaveCount(0)

  // Отзыв покупателя виден на отдельной странице «Отзывы».
  await page.goto('/reviews')
  const reviewsBlock = page.locator('#reviews')
  await expect(reviewsBlock).toContainText('Всё пришло быстро, спасибо!')
  await expect(reviewsBlock).toContainText('Review Player')

  // Сортировка: по умолчанию новые, можно переключить на старые или на высокие оценки.
  const newestSort = reviewsBlock.getByRole('radio', { name: /Сначала новые/ })
  const oldSort = reviewsBlock.getByRole('radio', { name: /Сначала старые/ })
  const ratingSort = reviewsBlock.getByRole('radio', { name: /Сначала с высокой оценкой/ })
  await expect(newestSort).toHaveAttribute('aria-checked', 'true')

  // Сортировку считает сервер: при переключении уходит запрос с sort=old
  const sortedOld = page.waitForResponse(
    (response) => response.url().includes('/api/reviews?sort=old') && response.ok(),
  )
  await oldSort.click()
  await sortedOld
  await expect(oldSort).toHaveAttribute('aria-checked', 'true')

  // И остаётся доступной сортировка по рейтингу
  const sortedByRating = page.waitForResponse(
    (response) =>
      response.url().includes('/api/reviews?sort=rating') && response.ok(),
  )
  await ratingSort.click()
  await sortedByRating
  await expect(ratingSort).toHaveAttribute('aria-checked', 'true')
  // Лента перечитана сервером, отзыв покупателя на месте
  await expect(reviewsBlock).toContainText('Всё пришло быстро, спасибо!')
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

  // CD-ключ выдаётся автоматически: заказ уже доставлен, оператор не нужен,
  // а ключ виден в заказе (и уходит на почту).
  await expect(page.locator('.order-keys')).toBeVisible()
  await expect(
    page.locator('.order-keys').getByText('Выданы автоматически и отправлены на', {
      exact: false,
    }),
  ).toBeVisible()
  const keyCode = page.locator('.order-key').first()
  await expect(keyCode).toBeVisible()
  await expect(keyCode).toHaveText(/^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/)
  await expect(page.getByText('Доставлен').first()).toBeVisible()
})
