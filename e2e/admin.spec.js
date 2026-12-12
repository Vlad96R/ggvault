import { test, expect } from '@playwright/test'
import { login } from './helpers.js'

test('admin signs in and sees every admin section', async ({ page }) => {
  await login(page, 'admin@ggvault.ru', 'admin2026')

  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  for (const tab of ['Заказы', 'Сотрудники', 'Товары', 'Игры', 'Промокоды', 'Нейросети']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible()
  }
})

test('operator opens the orders queue and chat, but not admin tabs', async ({ page }) => {
  await login(page, 'anna@ggvault.ru', 'anna2026')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Обращения из чата' })).toBeVisible()

  for (const tab of ['Сотрудники', 'Товары', 'Игры', 'Промокоды', 'Нейросети']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toHaveCount(0)
  }
})

test('booster opens the boost queue without chat or admin tabs', async ({ page }) => {
  await login(page, 'booster@ggvault.ru', 'booster2026')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Обращения из чата' })).toHaveCount(0)

  for (const tab of ['Сотрудники', 'Товары', 'Игры', 'Промокоды', 'Нейросети']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toHaveCount(0)
  }
})

test('operator cannot drag the chat panel in the orders center', async ({ page }) => {
  await login(page, 'anna@ggvault.ru', 'anna2026')
  await expect(page).toHaveURL(/\/admin$/)

  const panel = page.locator('.admin-chat-panel')
  await expect(panel).toBeVisible()
  const head = panel.locator('.panel-head')
  await head.scrollIntoViewIfNeeded()
  await page.waitForTimeout(200)

  const resetPanel = page.getByRole('button', { name: 'Вернуть панель чата на исходное место' })
  await expect(resetPanel).toHaveCount(0)

  const docBox = () =>
    panel.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.left + window.scrollX, y: rect.top + window.scrollY }
    })

  const initial = await docBox()
  const headBox = await head.boundingBox()

  await page.mouse.move(headBox.x + headBox.width / 2, headBox.y + headBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    headBox.x + headBox.width / 2 - 120,
    headBox.y + headBox.height / 2 - 70,
    { steps: 8 },
  )
  await page.mouse.up()

  // Большая панель закреплена: попытка перетаскивания её не сдвигает.
  const afterDrag = await docBox()
  expect(Math.abs(afterDrag.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(afterDrag.y - initial.y)).toBeLessThan(2)
  await expect(panel).not.toHaveClass(/is-dragging/)

  // После перезагрузки панель остаётся на своём месте, следов перетаскивания нет.
  await page.reload()
  await expect(page.locator('.admin-chat-panel')).toBeVisible()
  await page.waitForTimeout(200)
  const reopened = await docBox()
  expect(Math.abs(reopened.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(reopened.y - initial.y)).toBeLessThan(2)
  await expect(panel).not.toHaveClass(/is-dragging/)
  await expect(panel).toHaveCSS('transform', 'none')
  await expect(resetPanel).toHaveCount(0)
})

test('staff can drag the chat alerts window and its position persists', async ({ page, request }) => {
  // Готовим живое обращение, чтобы у оператора появилось окно уведомлений
  const created = await request.post('/api/chat/requests', {
    data: {
      guestId: `e2e-alerts-${Date.now()}`,
      name: 'Alert Guest',
      text: 'Нужен оператор по заказу',
    },
  })
  expect(created.ok()).toBeTruthy()
  const chatCode = (await created.json()).request.id

  await login(page, 'anna@ggvault.ru', 'anna2026')
  await expect(page).toHaveURL(/\/admin$/)
  await page.goto('/')

  const alerts = page.getByRole('status', { name: 'Новые сообщения в чате' })
  await expect(alerts).toBeVisible()
  await page.waitForTimeout(350) // даём закончиться анимации появления

  const initial = await alerts.boundingBox()
  const headBox = await alerts.locator('.chat-alerts-head').boundingBox()

  await page.mouse.move(headBox.x + headBox.width / 2, headBox.y + headBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    headBox.x + headBox.width / 2 + 130,
    headBox.y + headBox.height / 2 - 90,
    { steps: 8 },
  )
  await page.mouse.up()

  const moved = await alerts.boundingBox()
  expect(moved.x).toBeGreaterThan(initial.x + 70)
  expect(moved.y).toBeLessThan(initial.y - 50)

  // Позиция сохраняется после перезагрузки страницы.
  await page.reload()
  await expect(page.getByRole('status', { name: 'Новые сообщения в чате' })).toBeVisible()
  await page.waitForTimeout(350)
  const reopened = await page
    .getByRole('status', { name: 'Новые сообщения в чате' })
    .boundingBox()
  expect(reopened.x).toBeGreaterThan(initial.x + 70)
  expect(reopened.y).toBeLessThan(initial.y - 50)

  // Кнопка возврата ставит окно уведомлений на исходное место.
  await page.getByRole('button', { name: 'Вернуть уведомления на исходное место' }).click()
  const restoredAlerts = await page
    .getByRole('status', { name: 'Новые сообщения в чате' })
    .boundingBox()
  expect(Math.abs(restoredAlerts.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(restoredAlerts.y - initial.y)).toBeLessThan(2)

  // Убираем тестовое обращение из очереди, чтобы оно не мешало другим тестам
  const loginResponse = await request.post('/api/login', {
    data: { email: 'anna@ggvault.ru', password: 'anna2026' },
  })
  const { token } = await loginResponse.json()
  const reply = await request.patch(`/api/chat/requests/${chatCode}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { status: 'answered', reply: 'Тестовый ответ' },
  })
  expect(reply.ok()).toBeTruthy()
})

test('booster can return the chat alerts window to its starting spot', async ({
  page,
  request,
}) => {
  const created = await request.post('/api/chat/requests', {
    data: {
      guestId: `e2e-booster-${Date.now()}`,
      name: 'Booster Alert Guest',
      text: 'Нужен оператор, проверьте заказ',
    },
  })
  expect(created.ok()).toBeTruthy()
  const chatCode = (await created.json()).request.id

  await login(page, 'booster@ggvault.ru', 'booster2026')
  await expect(page).toHaveURL(/\/admin$/)
  await page.goto('/')

  const alerts = page.getByRole('status', { name: 'Новые сообщения в чате' })
  await expect(alerts).toBeVisible()
  await page.waitForTimeout(350)

  const initial = await alerts.boundingBox()
  const headBox = await alerts.locator('.chat-alerts-head').boundingBox()
  await page.mouse.move(headBox.x + headBox.width / 2, headBox.y + headBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    headBox.x + headBox.width / 2 + 130,
    headBox.y + headBox.height / 2 - 90,
    { steps: 8 },
  )
  await page.mouse.up()

  const moved = await alerts.boundingBox()
  expect(moved.x).toBeGreaterThan(initial.x + 70)

  await page.getByRole('button', { name: 'Вернуть уведомления на исходное место' }).click()
  const restored = await alerts.boundingBox()
  expect(Math.abs(restored.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(restored.y - initial.y)).toBeLessThan(2)

  // Убираем тестовое обращение из очереди, чтобы оно не мешало другим тестам
  const loginResponse = await request.post('/api/login', {
    data: { email: 'anna@ggvault.ru', password: 'anna2026' },
  })
  const { token } = await loginResponse.json()
  const reply = await request.patch(`/api/chat/requests/${chatCode}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { status: 'answered', reply: 'Тестовый ответ' },
  })
  expect(reply.ok()).toBeTruthy()
})

test('regular customer is pushed out of the admin area', async ({ page }) => {
  await login(page, 'alice@example.com', 'alice2026')
  await expect(page).toHaveURL(/\/orders$/)

  await page.goto('/admin')
  await expect(page).toHaveURL(/\/orders$/)
})
