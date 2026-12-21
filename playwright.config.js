import { defineConfig, devices } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Отдельные порты и временная БД: e2e не конфликтует с рабочим dev-сервером
// и не оставляет тестовые заказы в server/ggvault.db.
const API_PORT = 8010
const WEB_PORT = 5175
const API_TARGET = `http://127.0.0.1:${API_PORT}`
const DB_PATH = path.join(os.tmpdir(), 'ggvault-e2e.db')

// Конфиг читается до старта webServer: удаляем БД прошлого прогона,
// чтобы каждый запуск начинался с чистого seed().
for (const suffix of ['', '-wal', '-shm']) {
  try {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true })
  } catch {
    // файл ещё держит прошлый процесс — следующий запуск попробует снова
  }
}

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `bash e2e-debug-server.sh`, // ВРЕМЕННО: debug-обёртка, вернуть uvicorn-команду после починки
      url: `http://127.0.0.1:${API_PORT}/health`,
      env: {
        ...process.env,
        GGVAULT_DB_PATH: DB_PATH,
        GGVAULT_DISABLE_RATELIMIT: '1',
        GGVAULT_DISABLE_CAPTCHA: '1',
        GGVAULT_DISABLE_EMAIL_VERIFICATION: '1',
        PYTHONIOENCODING: 'utf-8',
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { ...process.env, VITE_API_TARGET: API_TARGET },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
