import { defineConfig, devices } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'

// Отдельные порты и временная БД: e2e не конфликтует с рабочим dev-сервером
// и не оставляет тестовые заказы в server/ggvault.db.
const API_PORT = 8010
const WEB_PORT = 5175
const API_TARGET = `http://127.0.0.1:${API_PORT}`
const DB_PATH = path.join(os.tmpdir(), 'ggvault-e2e.db')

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
      command: `python -m uvicorn server.main:app --host 127.0.0.1 --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/health`,
      env: {
        ...process.env,
        GGVAULT_DB_PATH: DB_PATH,
        // Пустая база на каждый прогон: сервер сам удаляет файлы прошлого
        // запуска при старте (см. seed() в server/main.py)
        GGVAULT_FRESH_DB: '1',
        // Детерминированные пароли демо-аккаунтов для e2e
        GGVAULT_DEMO_STAFF_PASSWORD: 'staff-demo-pass',
        GGVAULT_DEMO_BOOSTER_PASSWORD: 'booster2026',
        GGVAULT_DEMO_CLIENT_PASSWORD: 'alice2026',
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
