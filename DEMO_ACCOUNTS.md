# Демо-аккаунты GGVAULT

Аккаунты создаются автоматически при первом заполнении базы (`seed()` в `server/main.py`).

> **Локальная разработка:** настоящие пароли этой машины — в `CREDENTIALS.md`
> (файл в git не входит), значения задаются в `.env`.

## Пароли: откуда берутся

- Заданы переменной окружения `GGVAULT_DEMO_*` — используется она (так делают тесты и e2e).
- Не задана — генерируется **случайный** пароль и печатается в консоль сервера при первом
  заполнении базы (в коде паролей нет намеренно: репозиторий публичный).
- Пароли в базе хранятся только в виде хеша — посмотреть их задним числом нельзя,
  только из консоли первого запуска или из переменных окружения.

| Переменная окружения        | Чьи пароли                                  |
| --------------------------- | ------------------------------------------- |
| `GGVAULT_DEMO_STAFF_PASSWORD`  | все сотрудники: admin, anna, maksim, irina  |
| `GGVAULT_DEMO_BOOSTER_PASSWORD` | исполнитель booster@ggvault.ru              |
| `GGVAULT_DEMO_CLIENT_PASSWORD`  | демо-клиент alice@example.com               |

## Аккаунты

| Логин (e-mail)       | Пароль                         | Роль     | Кто это                       |
| -------------------- | ------------------------------ | -------- | ----------------------------- |
| `admin@ggvault.ru`   | `GGVAULT_DEMO_STAFF_PASSWORD`  | admin    | Владислав Орлов, старший администратор |
| `anna@ggvault.ru`    | `GGVAULT_DEMO_STAFF_PASSWORD`  | operator | Анна Соколова, оператор поддержки |
| `maksim@ggvault.ru`  | `GGVAULT_DEMO_STAFF_PASSWORD`  | operator | Максим Лебедев, оператор поддержки |
| `irina@ggvault.ru`   | `GGVAULT_DEMO_STAFF_PASSWORD`  | operator | Ирина Морозова, оператор поддержки |
| `booster@ggvault.ru` | `GGVAULT_DEMO_BOOSTER_PASSWORD` | booster | Тимур Гусев, исполнитель прокачки |
| `alice@example.com`  | `GGVAULT_DEMO_CLIENT_PASSWORD` | user     | Алиса Кузнецова, демо-клиент  |

## Пароли в e2e-тестах

Тестовый прогон фиксирует пароли через окружение (`playwright.config.js`):

| Логин (e-mail)       | Пароль           |
| -------------------- | ---------------- |
| `admin@ggvault.ru`, `anna@ggvault.ru`, `maksim@ggvault.ru`, `irina@ggvault.ru` | `staff-demo-pass` |
| `booster@ggvault.ru` | `booster2026`    |
| `alice@example.com`  | `alice2026`      |

## Как задать свои пароли для локальной разработки

```bash
# Windows (PowerShell)
$env:GGVAULT_DEMO_STAFF_PASSWORD="mypassword1"
$env:GGVAULT_DEMO_BOOSTER_PASSWORD="mypassword2"
$env:GGVAULT_DEMO_CLIENT_PASSWORD="mypassword3"
npm run server
```

Пароли читаются при старте сервера и применяются только при создании аккаунта:
переменная, заданная после того, как база уже заполнена, существующие пароли
не меняет (нужно пересоздать базу).
