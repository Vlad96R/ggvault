import { test, expect } from '@playwright/test'
import { login } from './helpers.js'

test('admin signs in and sees every admin section', async ({ page }) => {
  await login(page, 'admin@ggvault.ru', 'staff-demo-pass')

  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  for (const tab of [
    'Заказы',
    'Сотрудники',
    'Игры',
    'Ассортимент',
    'Скидки и промокоды',
    'Отзывы',
    'Нейросети',
    'Таблицы',
  ]) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible()
  }
})

test('operator opens the orders queue and chat, but not admin-only tabs', async ({ page }) => {
  await login(page, 'anna@ggvault.ru', 'staff-demo-pass')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Обращения из чата' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Игры/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Ассортимент/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Скидки и промокоды/ })).toBeVisible()

  for (const tab of ['Сотрудники', 'Отзывы', 'Нейросети']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toHaveCount(0)
  }
})

test('booster opens the boost queue without chat or admin-only tabs', async ({ page }) => {
  await login(page, 'booster@ggvault.ru', 'booster2026')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Центр заказов' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Обращения из чата' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: /^Игры/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Ассортимент/ })).toBeVisible()

  for (const tab of ['Сотрудники', 'Скидки и промокоды', 'Отзывы', 'Нейросети']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toHaveCount(0)
  }
})

test('operator cannot drag the chat panel in the orders center', async ({ page }) => {
  await login(page, 'anna@ggvault.ru', 'staff-demo-pass')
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

  await login(page, 'anna@ggvault.ru', 'staff-demo-pass')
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
    data: { email: 'anna@ggvault.ru', password: 'staff-demo-pass' },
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
    data: { email: 'anna@ggvault.ru', password: 'staff-demo-pass' },
  })
  const { token } = await loginResponse.json()
  const reply = await request.patch(`/api/chat/requests/${chatCode}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { status: 'answered', reply: 'Тестовый ответ' },
  })
  expect(reply.ok()).toBeTruthy()
})

test('booster loads a set of keys for a game', async ({ page, request }) => {
  await login(page, 'booster@ggvault.ru', 'booster2026')
  await expect(page).toHaveURL(/\/admin$/)

  // Исполнитель видит вкладки «Прокачка» и «Ключи»
  const keysTab = page.getByRole('tab', { name: /Ключи/ })
  await expect(keysTab).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Сотрудники' })).toHaveCount(0)

  await keysTab.click()
  await expect(page.getByRole('heading', { name: 'Пул CD-ключей' })).toBeVisible()

  const code = `E2E-${Date.now()}`
  await page.getByLabel('Игра *').selectOption('the-witcher-3')
  await page.getByLabel('Ключи *').fill(`${code}\n${code}-2`)
  await page.getByRole('button', { name: 'Добавить ключи' }).click()

  // Оба ключа появились в пуле свободными
  await expect(page.getByText(code, { exact: true })).toBeVisible()
  await expect(page.getByText(`${code}-2`, { exact: true })).toBeVisible()
  await expect(page.getByText(code, { exact: true }).locator('..')).toContainText('свободен')

  // Проверяем через API, что ключи лежат в пуле для выбранной игры
  const loginResponse = await request.post('/api/login', {
    data: { email: 'booster@ggvault.ru', password: 'booster2026' },
  })
  const { token } = await loginResponse.json()
  const stock = await request.get('/api/key-stock', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const mine = (await stock.json()).keys.filter((entry) => entry.code.startsWith(code))
  expect(mine.length).toBe(2)
  expect(mine.every((entry) => entry.gameId === 'the-witcher-3')).toBeTruthy()

  // Чистим тестовые ключи из пула
  for (const entry of mine) {
    const deleted = await request.delete(`/api/key-stock/${entry.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    expect(deleted.ok()).toBeTruthy()
  }
})

test('admin picks a game for the release countdown and it shows on home', async ({
  page,
  request,
}) => {
  await login(page, 'admin@ggvault.ru', 'staff-demo-pass')
  await expect(page).toHaveURL(/\/admin$/)

  await page.getByRole('tab', { name: /^Игры/ }).click()
  const form = page.locator('.countdown-admin-form', { hasText: 'Отсчёт до релиза' })
  await expect(form).toBeVisible()
  await form.getByLabel('Игра для баннера *').selectOption('fortnite')
  await form.getByLabel('Дата и время релиза *').fill('2030-01-02T03:04')
  await form.getByRole('button', { name: 'Сохранить баннер' }).click()
  await expect(page.getByText('Баннер отсчёта обновлён')).toBeVisible()

  await page.goto('/')
  const banner = page.locator('#countdown')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Fortnite')
  await expect(banner.locator('.countdown-cell')).toHaveCount(4)

  // Чистим настройку, чтобы не влиять на другие тесты
  const loginResponse = await request.post('/api/login', {
    data: { email: 'admin@ggvault.ru', password: 'staff-demo-pass' },
  })
  const { token } = await loginResponse.json()
  const cleared = await request.delete('/api/countdown', {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(cleared.ok()).toBeTruthy()
})

test('regular customer is pushed out of the admin area', async ({ page }) => {
  await login(page, 'alice@example.com', 'alice2026')
  await expect(page).toHaveURL(/\/orders$/)

  await page.goto('/admin')
  await expect(page).toHaveURL(/\/orders$/)
})
