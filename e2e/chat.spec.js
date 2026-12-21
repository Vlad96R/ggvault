import { test, expect } from '@playwright/test'
import { register } from './helpers.js'

test('chat window can be dragged and keeps its position', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Открыть чат с поддержкой' }).click()

  const chat = page.getByRole('dialog', { name: 'Чат с поддержкой' })
  await expect(chat).toBeVisible()
  await page.waitForTimeout(300) // даём закончиться анимации появления

  const initial = await chat.boundingBox()
  const header = chat.locator('.chat-head')
  const headerBox = await header.boundingBox()

  await page.mouse.move(headerBox.x + headerBox.width / 2, headerBox.y + headerBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    headerBox.x + headerBox.width / 2 - 140,
    headerBox.y + headerBox.height / 2 - 100,
    { steps: 8 },
  )
  await page.mouse.up()

  const moved = await chat.boundingBox()
  expect(moved.x).toBeLessThan(initial.x - 80)
  expect(moved.y).toBeLessThan(initial.y - 60)

  // Позиция сохраняется после перезагрузки страницы.
  await page.reload()
  await page.getByRole('button', { name: 'Открыть чат с поддержкой' }).click()
  await expect(page.getByRole('dialog', { name: 'Чат с поддержкой' })).toBeVisible()
  await page.waitForTimeout(300)

  const reopened = await page.getByRole('dialog', { name: 'Чат с поддержкой' }).boundingBox()
  expect(reopened.x).toBeLessThan(initial.x - 80)
  expect(reopened.y).toBeLessThan(initial.y - 60)

  // Перетаскивание заголовка не должно «съедать» следующий клик по кнопке.
  await page.getByRole('button', { name: 'Свернуть чат с поддержкой' }).click()
  await expect(page.getByRole('dialog', { name: 'Чат с поддержкой' })).toHaveCount(0)
})

test('dragged chat can be returned to its starting spot', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Открыть чат с поддержкой' }).click()

  const chat = page.getByRole('dialog', { name: 'Чат с поддержкой' })
  await expect(chat).toBeVisible()
  await page.waitForTimeout(300)

  const initial = await chat.boundingBox()
  const resetButton = page.getByRole('button', { name: 'Вернуть чат на исходное место' })
  // На исходном месте кнопка возврата не нужна.
  await expect(resetButton).toHaveCount(0)

  const headerBox = await chat.locator('.chat-head').boundingBox()
  await page.mouse.move(headerBox.x + headerBox.width / 2, headerBox.y + headerBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    headerBox.x + headerBox.width / 2 - 140,
    headerBox.y + headerBox.height / 2 - 100,
    { steps: 8 },
  )
  await page.mouse.up()

  const moved = await chat.boundingBox()
  expect(moved.x).toBeLessThan(initial.x - 80)

  await resetButton.click()
  const restored = await chat.boundingBox()
  expect(Math.abs(restored.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(restored.y - initial.y)).toBeLessThan(2)
  await expect(resetButton).toHaveCount(0)

  // Сброс запоминается: после перезагрузки окно снова на исходном месте.
  await page.reload()
  await page.getByRole('button', { name: 'Открыть чат с поддержкой' }).click()
  await expect(page.getByRole('dialog', { name: 'Чат с поддержкой' })).toBeVisible()
  await page.waitForTimeout(300)
  const reopened = await page.getByRole('dialog', { name: 'Чат с поддержкой' }).boundingBox()
  expect(Math.abs(reopened.x - initial.x)).toBeLessThan(2)
  expect(Math.abs(reopened.y - initial.y)).toBeLessThan(2)
})

test('support launcher can be dragged without opening the chat', async ({ page }) => {
  await page.goto('/')
  const launcher = page.getByRole('button', { name: 'Открыть чат с поддержкой' })
  await expect(launcher).toBeVisible()

  const initial = await launcher.boundingBox()
  await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    initial.x + initial.width / 2 - 160,
    initial.y + initial.height / 2 - 120,
    { steps: 10 },
  )
  await page.mouse.up()

  // Перетаскивание — не клик: чат не должен раскрыться.
  await expect(page.getByRole('dialog', { name: 'Чат с поддержкой' })).toHaveCount(0)

  const moved = await launcher.boundingBox()
  expect(moved.x).toBeLessThan(initial.x - 80)
  expect(moved.y).toBeLessThan(initial.y - 60)

  // Кнопка остаётся на новом месте после перезагрузки и по-прежнему открывает чат.
  await page.reload()
  const reopenedLauncher = page.getByRole('button', { name: 'Открыть чат с поддержкой' })
  await expect(reopenedLauncher).toBeVisible()
  const restored = await reopenedLauncher.boundingBox()
  expect(restored.x).toBeLessThan(initial.x - 80)
  expect(restored.y).toBeLessThan(initial.y - 60)

  await reopenedLauncher.click()
  await expect(page.getByRole('dialog', { name: 'Чат с поддержкой' })).toBeVisible()
})

test('operator queue receives only explicit support requests', async ({ page, request }) => {
  const email = `e2e-chat-${Date.now()}@example.com`
  await register(page, { name: 'Chat User', email, password: 'secret123' })

  const login = await request.post('/api/login', {
    data: { email: 'anna@ggvault.ru', password: 'staff-demo-pass' },
  })
  expect(login.ok()).toBeTruthy()
  const { token } = await login.json()
  const operatorHeaders = { Authorization: `Bearer ${token}` }

  const queueTexts = async () => {
    const response = await request.get('/api/chat/requests', { headers: operatorHeaders })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).requests.map((entry) => entry.text)
  }

  await page.getByRole('button', { name: 'Открыть чат с поддержкой' }).click()
  const chat = page.getByRole('dialog', { name: 'Чат с поддержкой' })
  await expect(chat).toBeVisible()

  // Обычный вопрос, который не распознал скрипт и нейросеть: оператору
  // обращение не создаётся, клиент получает подсказку.
  const ordinaryQuestion = 'Как настроить скины в игре?'
  const input = chat.getByRole('textbox', { name: 'Сообщение' })
  await input.fill(ordinaryQuestion)
  await chat.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(chat.getByText(/Не смог ответить автоматически/)).toBeVisible()

  expect(await queueTexts()).not.toContain(ordinaryQuestion)

  // Явная просьба связаться с оператором — обращение появляется в очереди.
  const operatorQuestion = 'Хочу связаться с оператором'
  await input.fill(operatorQuestion)
  await chat.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(chat.getByText(/Номер обращения/)).toBeVisible()

  expect(await queueTexts()).toContain(operatorQuestion)
})
