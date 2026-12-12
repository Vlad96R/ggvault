import { expect } from '@playwright/test'

export async function login(page, email, password) {
  await page.goto('/login')
  await page.getByLabel('E-mail *').fill(email)
  await page.getByLabel('Пароль *', { exact: true }).fill(password)
  await page.getByRole('button', { name: /Войти в аккаунт/ }).click()
}

export async function register(page, { name, email, password }) {
  await page.goto('/register')
  await page.getByLabel('Имя или ник *').fill(name)
  await page.getByLabel('E-mail *').fill(email)
  await page.getByLabel('Пароль *', { exact: true }).fill(password)
  await page.getByLabel('Повторите пароль *').fill(password)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(page).toHaveURL(/\/orders$/)
}
