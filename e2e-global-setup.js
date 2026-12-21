import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Выполняется один раз в главном процессе до старта webServer: удаляем БД
// прошлого прогона, чтобы каждый запуск начинался с чистого seed().
// ВАЖНО: не делать это на верхнем уровне playwright.config.js — конфиг
// пере-читается воркерами уже ПОСЛЕ заполнения БД, и на Linux (в отличие
// от Windows, где открытый SQLite-файл удалить нельзя) тесты остаются
// с пустой базой: "no such table".
const DB_PATH = path.join(os.tmpdir(), 'ggvault-e2e.db')

export default async function globalSetup() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(`${DB_PATH}${suffix}`, { force: true })
    } catch {
      // файл ещё держит прошлый процесс — следующий запуск попробует снова
    }
  }
}
