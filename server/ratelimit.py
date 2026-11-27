"""Защита API от всплесков запросов (без внешних зависимостей).

Два ASGI-middleware, подключаются в main.py:

- RateLimitMiddleware — счётчик запросов на IP с окном фиксированной длины:
  жёсткий лимит на /api/login и /api/register (подбор пароля нагружает CPU
  через PBKDF2) и общий потолок на остальные /api*;
- BodySizeLimitMiddleware — ответ 413, если Content-Length больше лимита:
  без него uvicorn прочитает в память тело любого размера.

Ограничения подхода: счётчики живут в памяти процесса (при --workers у
каждого воркера свой счётчик и лимиты умножаются на число воркеров; для
точных лимитов нужен внешний store, например Redis), пользователи за одним
NAT делят общий лимит, а chunked-запросы без Content-Length обходят лимит
тела — за reverse-proxy добавляется client_max_body_size.
"""
import math
import time

from starlette.responses import JSONResponse

# Политика: [лимит запросов, длина окна в секундах]
AUTH_LIMIT = (5, 60)  # подбор пароля: каждая попытка гоняет PBKDF2 на CPU
API_LIMIT = (60, 60)  # обычной работе фронта хватает с запасом
AUTH_PATHS = {"/api/login", "/api/register"}
MAX_TRACKED_IPS = 4096  # чтобы флук новых IP не раздувал память


def _error_response(status: int, message: str, headers: dict[str, str] | None = None) -> JSONResponse:
    # detail в том же формате, что у HTTPException в main.py
    return JSONResponse(
        {"detail": {"message": message}},
        status_code=status,
        headers=headers,
    )


class RateLimitMiddleware:
    """Счётчик запросов по IP: окно фиксированной длины, ключ = IP + политика."""

    def __init__(self, app):
        self.app = app
        self._buckets: dict[str, tuple[float, int]] = {}

    def _register(self, key: str, limit: int, window: float) -> tuple[int, int]:
        """Увеличивает счётчик ключа; возвращает (счётчик, секунд до сброса окна).

        Внутри нет await, а event loop однопоточен — состояние не гонится.
        """
        now = time.monotonic()
        window_start, count = self._buckets.get(key, (now, 0))
        if now - window_start >= window:
            window_start, count = now, 0
        count += 1
        self._buckets[key] = (window_start, count)
        if len(self._buckets) > MAX_TRACKED_IPS:
            self._cleanup(now, window)
        return count, max(1, math.ceil(window - (now - window_start)))

    def _cleanup(self, now: float, window: float) -> None:
        # Сначала выкидываем просроченные окна, а если IP всё ещё слишком
        # много (флук свежих IP) — жертвуем самые старые.
        expired = [k for k, (start, _) in self._buckets.items() if now - start >= window]
        for key in expired:
            del self._buckets[key]
        overflow = len(self._buckets) - MAX_TRACKED_IPS
        if overflow > 0:
            oldest = sorted(self._buckets.items(), key=lambda item: item[1][0])[:overflow]
            for key, _ in oldest:
                del self._buckets[key]

    async def __call__(self, scope, receive, send):
        if (
            scope["type"] != "http"
            or scope["method"] == "OPTIONS"  # CORS-preflight не считаем
            or not scope["path"].startswith("/api/")
        ):
            await self.app(scope, receive, send)
            return
        client = scope.get("client")
        ip = client[0] if client else "-"
        is_auth = scope["path"] in AUTH_PATHS
        limit, window = AUTH_LIMIT if is_auth else API_LIMIT
        count, reset_in = self._register(f"{ip}|{'auth' if is_auth else 'api'}", limit, window)
        if count > limit:
            response = _error_response(
                429,
                "Слишком много запросов, попробуйте позже",
                {"Retry-After": str(reset_in)},
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


class BodySizeLimitMiddleware:
    """Отказ 413 для запросов, которые заранее объявили слишком большое тело."""

    def __init__(self, app, max_bytes: int = 1_000_000):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            for name, value in scope["headers"]:
                if name != b"content-length":
                    continue
                try:
                    declared = int(value)
                except ValueError:
                    declared = 0
                if declared > self.max_bytes:
                    response = _error_response(
                        413,
                        f"Тело запроса больше {self.max_bytes} байт",
                    )
                    await response(scope, receive, send)
                    return
        await self.app(scope, receive, send)
