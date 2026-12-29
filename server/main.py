"""GGVAULT API: авторизация, заказы и сотрудники.

Запуск: python -m uvicorn server.main:app --reload --port 8000
Документация: http://127.0.0.1:8000/docs
"""
import base64
import io
import json
import math
import os
from pathlib import Path
import random
import re
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any
from urllib import error as urllib_error
from urllib import request as urllib_request

import pyotp
import qrcode
import qrcode.image.svg
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field, ValidationError, model_validator
from sqlalchemy import and_, func, inspect, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DBSession

from .catalog import (
    CATALOG_PATH,
    PROMO_CODES,
    add_promo,
    get_return_reason,
    get_return_reject_reason,
    list_promos,
    remove_promo,
)
from .database import DB_PATH, Base, SessionLocal, engine, get_db
from .mail import send_email
from .models import (
    AiConnection,
    BackupCode,
    CaptchaChallenge,
    ChatRequest,
    EmailCode,
    Favorite,
    Game,
    KeyStock,
    LoginChallenge,
    Order,
    OrderItem,
    OrderKey,
    PaymentMethod,
    Product,
    Review,
    Session,
    SiteSetting,
    User,
    utcnow,
)
from .ratelimit import BodySizeLimitMiddleware, RateLimitMiddleware
from .security import (
    create_token,
    hash_code,
    hash_password,
    verify_code,
    verify_password,
)

# Переменные окружения из .env в корне проекта (файл в git не входит).
# python-dotenv ставится вместе с uvicorn[standard]; значения из окружения
# имеют приоритет, поэтому прод-настройки .env не перебивает.
from dotenv import load_dotenv

load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    seed()
    yield


app = FastAPI(title="GGVAULT API", version="1.0.0", lifespan=lifespan)

# Лимитеры добавляются до CORS: последний add_middleware становится внешним,
# поэтому ответы 429/413 проходят через CORSMiddleware и получают его заголовки.
app.add_middleware(RateLimitMiddleware)
app.add_middleware(BodySizeLimitMiddleware, max_bytes=1_000_000)  # 1 МБ

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://127.0.0.1:5173"],
    # Локальная сеть: разрешаем частные подсети (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
    allow_origin_regex=(
        r"https?://(192\.168\.\d{1,3}\.\d{1,3}"
        r"|10\.\d{1,3}\.\d{1,3}\.\d{1,3}"
        r"|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})"
        r"(:\d+)?"
    ),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["service"])
def health() -> dict[str, str]:
    """Проверка доступности для хостинга и систем мониторинга."""
    return {"status": "ok"}


STAFF_ROLES = ("operator", "admin")
ALL_STAFF_ROLES = STAFF_ROLES + ("booster",)
ORDER_STATUSES = ("processing", "working", "delivered", "cancelled", "return_requested", "returned")
# Отменённый и возвращённый заказ считаются финальными: вернуть их в работу
# может только администратор.
FINAL_ORDER_STATUSES = ("cancelled", "returned")
RETURN_COMMENT_MIN = 5
RETURN_COMMENT_MAX = 500
# Сообщение чата: столько же, сколько maxLength у поля ввода на фронте
CHAT_TEXT_MAX = 1000
REVIEW_TEXT_MIN = 5
REVIEW_TEXT_MAX = 600
# Скриншоты выполнения: заказ на прокачку нельзя завершить без доказательств.
# Лимиты согласованы с глобальным телом запроса 1 МБ (см. ratelimit.py):
# 3 × 180 КБ данных ≈ 720 КБ в base64 — помещается с запасом.
SCREENSHOT_MAX_COUNT = 3
SCREENSHOT_MAX_BYTES = 180_000  # размер одного файла после base64-декодирования
SCREENSHOT_TYPES_RE = re.compile(r"^data:image/(?:png|jpeg|webp);base64$")
BOOSTER_EMAIL = "booster@ggvault.ru"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
# Свой системный промпт нейросети задаёт администратор в карточке подключения
AI_PROMPT_MAX = 4000

# ---------- Подтверждение e-mail, 2FA и капча ----------

EMAIL_CODE_TTL = 15 * 60  # срок жизни кода из письма, секунд
EMAIL_CODE_MAX_ATTEMPTS = 5  # попыток на один код
EMAIL_CODE_RESEND_AFTER = 60  # повторная отправка не чаще, секунд
CAPTCHA_TTL = 10 * 60  # срок жизни капчи, секунд
LOGIN_CHALLENGE_TTL = 5 * 60  # пауза между паролем и вторым фактором
LOGIN_CHALLENGE_MAX_ATTEMPTS = 5  # попыток ввести код 2FA на один challenge
BACKUP_CODES_COUNT = 8  # резервных кодов выдаётся при включении 2FA
CAPTCHA_NUMBERS_MIN, CAPTCHA_NUMBERS_MAX = 3, 12
SMTP_CONFIGURED = bool((os.environ.get("GGVAULT_SMTP_HOST") or "").strip())

def _demo_password(env_name: str) -> str:
    """Пароль демо-аккаунта: из GGVAULT_DEMO_* окружения, иначе случайный.

    В публичном репозитории паролей быть не должно: без переменной окружения
    генерируется случайный и печатается в консоль при первом заполнении базы.
    Тесты и e2e фиксируют свои значения через окружение.
    """
    value = (os.environ.get(env_name) or "").strip()
    return value or secrets.token_urlsafe(9)


_DEMO_STAFF_PASSWORD = _demo_password("GGVAULT_DEMO_STAFF_PASSWORD")
_DEMO_BOOSTER_PASSWORD = _demo_password("GGVAULT_DEMO_BOOSTER_PASSWORD")
_DEMO_CLIENT_PASSWORD = _demo_password("GGVAULT_DEMO_CLIENT_PASSWORD")

# Сидированные аккаунты сотрудников: [name, email, password, role, title, color]
STAFF_SEED = [
    ("Владислав Орлов", "admin@ggvault.ru", _DEMO_STAFF_PASSWORD, "admin", "Старший администратор", "#a78bfa"),
    ("Анна Соколова", "anna@ggvault.ru", _DEMO_STAFF_PASSWORD, "operator", "Оператор поддержки", "#22d3ee"),
    ("Максим Лебедев", "maksim@ggvault.ru", _DEMO_STAFF_PASSWORD, "operator", "Оператор поддержки", "#34d399"),
    ("Ирина Морозова", "irina@ggvault.ru", _DEMO_STAFF_PASSWORD, "operator", "Оператор поддержки", "#fbbf24"),
]


# ---------- Pydantic-схемы ----------

class RegisterInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    # Капча обязательна (в проде): id из GET /api/captcha и ответ на вопрос.
    # Опциональные только для тестовых флагов окружения
    captchaId: str | None = Field(default=None, min_length=8, max_length=64)
    captchaAnswer: str | None = Field(default=None, min_length=1, max_length=8)


class StaffCreateInput(BaseModel):
    """Новый сотрудник: создаёт только администратор из центра заказов."""

    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(pattern="^(operator|admin|booster)$")
    title: str = Field(default="", max_length=120)
    # Цвет аватара в списке команды; пусто — используется фиолетовый по умолчанию
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    captchaId: str | None = Field(default=None, min_length=8, max_length=64)
    captchaAnswer: str | None = Field(default=None, min_length=1, max_length=8)
    # Необязательный код 2FA: если передан, вход завершается в один шаг
    totpCode: str | None = Field(default=None, max_length=16)


class VerifyEmailInput(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class Login2FAInput(BaseModel):
    challenge: str = Field(min_length=16, max_length=128)
    # Код из приложения-аутентификатора (6 цифр) или резервный (XXXX-XXXX)
    code: str = Field(min_length=6, max_length=16)


class TwoFASetupInput(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class TwoFADisableInput(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class OrderItemInput(BaseModel):
    # Названия, цены и остальные характеристики берутся только из каталога на сервере.
    gameId: str
    productId: str
    qty: int = Field(ge=1, le=99)


class OrderCreateInput(BaseModel):
    nickname: str = Field(min_length=1, max_length=120)
    email: EmailStr
    comment: str = Field(default="", max_length=500)
    paymentMethod: str = "card"
    promo: str | None = Field(default=None, max_length=60)
    # Верхняя граница списка — часть защиты от всплесков: каждая позиция
    # проходит проверку по каталогу (см. ratelimit.py)
    items: list[OrderItemInput] = Field(min_length=1, max_length=50)


class OrderUpdateInput(BaseModel):
    status: str | None = None
    assignedTo: int | None = None
    # Короткая метка действия, попадает в историю заказа
    action: str | None = Field(default=None, max_length=60)
    # Причина отказа — заполняется сотрудником при отклонении заявки на возврат.
    rejectReasonId: str | None = Field(default=None, max_length=60)
    rejectComment: str = Field(default="", max_length=RETURN_COMMENT_MAX)
    # Скриншоты выполнения (data URL) — обязательны при завершении прокачки.
    screenshots: list[str] | None = Field(default=None, max_length=SCREENSHOT_MAX_COUNT)


class OrderReturnInput(BaseModel):
    reasonId: str = Field(max_length=60)
    comment: str = Field(default="", max_length=RETURN_COMMENT_MAX)


class KeyStockInput(BaseModel):
    """Ключи, которые исполнитель загружает для игры: по одному в строке."""

    gameId: str = Field(min_length=1, max_length=60)
    codes: str = Field(min_length=1, max_length=50_000)


class PaymentMethodInput(BaseModel):
    type: str = Field(pattern="^(card|crypto)$")
    cardNumber: str | None = None
    expiry: str | None = None
    holder: str | None = Field(default=None, max_length=120)
    wallet: str | None = Field(default=None, max_length=255)
    network: str | None = None


class ChatRequestInput(BaseModel):
    """Вопрос из чата, на который скрипт не смог ответить сам."""

    text: str = Field(min_length=3, max_length=CHAT_TEXT_MAX)
    # Гость опознаётся по id из localStorage — иначе ответ некому вернуть
    guestId: str | None = Field(default=None, max_length=64)
    orderCode: str | None = Field(default=None, max_length=20)
    name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=180)


class ChatReplyInput(BaseModel):
    reply: str = Field(default="", max_length=CHAT_TEXT_MAX)
    # new — вернуть обращение в очередь неотвеченных
    status: str = Field(default="answered", pattern="^(answered|new)$")


class ChatAskMessage(BaseModel):
    """Предыдущая реплика диалога для контекста нейросети."""

    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=CHAT_TEXT_MAX)


class ChatAskInput(BaseModel):
    """Вопрос клиента, который передаётся активной нейросети."""

    text: str = Field(min_length=3, max_length=CHAT_TEXT_MAX)
    orderCode: str | None = Field(default=None, max_length=20)
    history: list[ChatAskMessage] = Field(default_factory=list, max_length=10)


class ReviewInput(BaseModel):
    rating: int = Field(ge=1, le=5)
    text: str = Field(min_length=REVIEW_TEXT_MIN, max_length=REVIEW_TEXT_MAX)

    @model_validator(mode="after")
    def check_text(self) -> "ReviewInput":
        # Пробелы в начале и конце не считаются текстом отзыва
        self.text = self.text.strip()
        if len(self.text) < REVIEW_TEXT_MIN:
            raise ValueError(f"Напишите отзыв — минимум {REVIEW_TEXT_MIN} символов")
        return self


# ---------- Каталог в БД: хелперы ----------

PRICE_MAX = 1_000_000
AMOUNT_MAX = 10_000_000
FEATURE_MAX = 80


def slugify(text: str) -> str:
    """Человекочитаемый id: строчные буквы/цифры/дефисы (кириллицу сохраняем)."""
    return re.sub(r"[^a-zа-яё0-9]+", "-", text.lower()).strip("-")


def unique_candidate(base: str, taken: set[str]) -> str:
    candidate = base
    counter = 2
    while candidate in taken:
        candidate = f"{base}-{counter}"
        counter += 1
    return candidate


def unique_game_id_db(db: DBSession, title: str) -> str:
    """id новой игры из названия, свободный среди существующих."""
    taken = set(db.scalars(select(Game.id)).all())
    return unique_candidate(slugify(title), taken)


def unique_product_id_db(db: DBSession, game: Game, item: "ProductInput") -> str:
    """id нового товара: "{game}-{amount}" для валюты или "{game}-{название}"."""
    base = (
        str(item.amount)
        if item.type == "currency"
        else slugify((item.label or "").strip() or "product")
    )
    taken = {product.id for product in game.products}
    return unique_candidate(f"{game.id}-{base}", taken)


def product_effective_price(product: Product) -> int:
    """Цена товара со скидкой: базовая цена минус процент скидки."""
    if product.discount:
        return max(1, round(product.price * (100 - product.discount) / 100))
    return product.price


def product_to_dict(product: Product) -> dict[str, Any]:
    """dict товара в формате каталога: ключи совпадают с JSON-сидом."""
    result: dict[str, Any] = {"id": product.id, "type": product.type}
    if product.type == "currency":
        result["amount"] = product.amount or 0
        if product.bonus:
            result["bonus"] = product.bonus
    if product.label:
        result["label"] = product.label
    result["price"] = product_effective_price(product)
    # Со скидкой базовая цена показывается зачёркнутой вместо ручной oldPrice
    if product.discount and product_effective_price(product) < product.price:
        result["oldPrice"] = product.price
    elif product.old_price:
        result["oldPrice"] = product.old_price
    if product.popular:
        result["popular"] = True
    if product.image:
        result["image"] = product.image
    if product.paused:
        result["paused"] = True
    return result


def game_to_dict(game: Game) -> dict[str, Any]:
    return {
        "id": game.id,
        "image": game.image,
        "wallpaper": game.wallpaper,
        "wallpaperFocus": game.wallpaper_focus or "50% 50%",
        "title": game.title,
        "currency": game.currency,
        "emoji": game.emoji,
        "category": game.category,
        "genres": game.genres,
        "createdAt": game.created_at.isoformat() if game.created_at else None,
        "releaseYear": game.release_year,
        "releaseStatus": game.release_status or "released",
        "platform": game.platform,
        "delivery": game.delivery,
        "rating": game.rating,
        "reviews": game.reviews,
        "accent": game.accent,
        "description": game.description,
        "features": game.features,
        "products": [product_to_dict(product) for product in game.products],
    }


def find_catalog_product(
    db: DBSession, game_id: str, product_id: str
) -> tuple[Game, Product] | None:
    """Найти (игра, товар) в БД каталога или None, если позиции нет."""
    game = db.get(Game, game_id)
    if game is None:
        return None
    product = db.get(Product, product_id)
    if product is None or product.game_id != game_id:
        return None
    return game, product
PROMO_DISCOUNT_MAX = 0.5  # максимум — 50% скидки
PROMO_TOTAL_MAX = PRICE_MAX


class ProductInput(BaseModel):
    type: str = Field(pattern="^(currency|subscription|skin|boost|key|dlc)$")
    amount: int | None = Field(default=None, ge=1, le=AMOUNT_MAX)
    label: str | None = Field(default=None, max_length=120)
    price: int = Field(ge=1, le=PRICE_MAX)
    oldPrice: int | None = Field(default=None, ge=1, le=PRICE_MAX)
    # Скидка в процентах: клиенту отдаётся уценённая цена, базовая — зачёркнутая
    discount: int = Field(default=0, ge=0, le=70)
    bonus: int | None = Field(default=None, ge=0, le=AMOUNT_MAX)
    popular: bool = False
    # карточка товара: data URL сжатого на клиенте изображения
    image: str = Field(default="", max_length=500_000)
    # Приостановка продажи: товар остаётся в каталоге, но недоступен для покупки
    paused: bool = False

    @model_validator(mode="after")
    def check_kind_fields(self) -> "ProductInput":
        if self.type == "currency" and self.amount is None:
            raise ValueError("Для валюты укажите количество")
        if self.type != "currency" and not (self.label or "").strip():
            raise ValueError("Для подписки, скина, прокачки, ключа или DLC укажите название")
        if self.oldPrice is not None and self.oldPrice <= self.price:
            raise ValueError("Старая цена должна быть выше новой")
        return self


class CountdownInput(BaseModel):
    """Настройка баннера отсчёта: игра и дата релиза (ISO, UTC)."""

    gameId: str = Field(min_length=1, max_length=60)
    releaseAt: str = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def check_release(self) -> "CountdownInput":
        try:
            parsed = datetime.fromisoformat(self.releaseAt.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError("Некорректная дата релиза") from exc
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        self.releaseAt = parsed.astimezone(timezone.utc).isoformat()
        return self


COUNTDOWN_GAME_KEY = "countdown_game_id"
COUNTDOWN_DATE_KEY = "countdown_release_at"


def get_setting(db: DBSession, key: str) -> str | None:
    value = db.get(SiteSetting, key)
    return value.value if value else None


def set_setting(db: DBSession, key: str, value: str | None) -> None:
    row = db.get(SiteSetting, key)
    if value is None or value == "":
        if row is not None:
            db.delete(row)
    elif row is None:
        db.add(SiteSetting(key=key, value=value))
    else:
        row.value = value


def countdown_payload(db: DBSession) -> dict[str, Any]:
    """Публичные данные баннера: выбранная игра и дата релиза."""
    game_id = get_setting(db, COUNTDOWN_GAME_KEY)
    release_at = get_setting(db, COUNTDOWN_DATE_KEY)
    if not game_id or not release_at:
        return {"game": None, "releaseAt": None}
    game = db.get(Game, game_id)
    if game is None:
        return {"game": None, "releaseAt": None}
    return {"game": game_to_dict(game), "releaseAt": release_at}


class GameCreateInput(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    emoji: str = Field(default="🎮", max_length=8)
    # Название валюты нужно только играм, торгующим валютой;
    # для ключей/скинов и прочих товаров допускается пустое значение
    currency: str = Field(default="", max_length=30)
    category: str = Field(min_length=1, max_length=40)
    genres: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(
        default_factory=list, max_length=8
    )
    releaseYear: int | None = Field(default=None, ge=1970, le=2100)
    # released — игра уже вышла, preorder — предзаказ (ещё не вышла)
    releaseStatus: str = Field(default="released", pattern="^(released|preorder)$")
    platform: str = Field(default="", max_length=80)
    # обои игры: data URL сжатого на клиенте изображения, пусто — обоев нет
    wallpaper: str = Field(default="", max_length=500_000)
    # фокус обрезки обоев: CSS background-position
    wallpaperFocus: str = Field(default="50% 50%", max_length=20)
    delivery: str = Field(default="1–3 мин", max_length=40)
    description: str = Field(default="", max_length=500)
    features: list[Annotated[str, Field(min_length=1, max_length=FEATURE_MAX)]] = Field(
        default_factory=list, max_length=5
    )
    accentA: str = Field(default="#8b5cf6", pattern="^#[0-9a-fA-F]{6}$")
    accentB: str = Field(default="#22d3ee", pattern="^#[0-9a-fA-F]{6}$")
    # Игра без товаров выглядела бы в каталоге пустой карточкой — минимум один стартовый
    products: list[ProductInput] = Field(min_length=1, max_length=10)


class GameUpdateInput(BaseModel):
    """Редактирование игры: передаются только изменённые поля."""

    title: str | None = Field(default=None, min_length=1, max_length=60)
    emoji: str | None = Field(default=None, max_length=8)
    currency: str | None = Field(default=None, min_length=1, max_length=30)
    category: str | None = Field(default=None, min_length=1, max_length=40)
    genres: list[Annotated[str, Field(min_length=1, max_length=40)]] | None = Field(
        default=None, max_length=8
    )
    releaseYear: int | None = Field(default=None, ge=1970, le=2100)
    releaseStatus: str | None = Field(default=None, pattern="^(released|preorder)$")
    platform: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    features: list[Annotated[str, Field(min_length=1, max_length=FEATURE_MAX)]] | None = Field(
        default=None, max_length=5
    )
    # пустая строка в PATCH — убрать обои
    wallpaper: str | None = Field(default=None, max_length=500_000)
    wallpaperFocus: str | None = Field(default=None, max_length=20)
    accentA: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")
    accentB: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")


class PromoInput(BaseModel):
    """Промокод: скидка, минимальная сумма заказа и срок (или бессрочный)."""

    code: str = Field(pattern="^[A-Za-z0-9]{3,20}$")
    # Скидка — доля от суммы: 0.1 = 10%
    discount: float = Field(ge=0.01, le=PROMO_DISCOUNT_MAX)
    minTotal: int | None = Field(default=None, ge=0, le=PROMO_TOTAL_MAX)
    label: str | None = Field(default=None, max_length=120)
    # Срок в формате ГГГГ-ММ-ДД (промокод действует весь указанный день);
    # None — бессрочный
    expiresAt: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class GameRecommendInput(BaseModel):
    """Запрос на подбор игр: свободное описание, бюджет и история диалога."""

    text: str = Field(min_length=3, max_length=CHAT_TEXT_MAX)
    # Бюджет в рублях: если указан, нейросеть не предлагает игры дороже
    budget: int | None = Field(default=None, ge=0, le=PROMO_TOTAL_MAX)
    history: list[ChatAskMessage] = Field(default_factory=list, max_length=10)


class AiConnectionInput(BaseModel):
    """Подключение к нейросети: ключ API, базовый адрес, id модели и промпт."""

    name: str = Field(default="", max_length=80)
    apiKey: str = Field(min_length=1, max_length=512)
    # Базовый адрес вида https://api.openai.com/v1 (без пробелов)
    baseUrl: str = Field(min_length=8, max_length=255, pattern=r"^https?://\S+$")
    modelId: str = Field(min_length=1, max_length=120, pattern=r"^\S+$")
    # Системная инструкция: роль, тон и правила ответов модели.
    # Пусто — сервер использует стандартный промпт поддержки.
    prompt: str = Field(default="", max_length=AI_PROMPT_MAX)
    isActive: bool = False


class AiConnectionUpdateInput(BaseModel):
    """Изменение подключения: выбор активной нейросети, промпт и/или API-ключ."""

    isActive: bool | None = None
    prompt: str | None = Field(default=None, max_length=AI_PROMPT_MAX)
    apiKey: str | None = Field(default=None, max_length=512)


# ---------- Вспомогательное ----------

def loyalty_percent_for(order_count: int) -> int:
    """Процент начисления баллов: растёт с числом завершённых покупок (1–5%)."""
    if order_count >= 15:
        return 5
    if order_count >= 8:
        return 4
    if order_count >= 4:
        return 3
    if order_count >= 2:
        return 2
    return 1


def user_to_dict(user: User) -> dict:
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "title": user.title,
        "color": user.color,
        "loyaltyPoints": user.loyalty_points or 0,
        "emailVerified": bool(user.email_verified),
        "totpEnabled": bool(user.totp_enabled),
    }


# ---------- Капча, коды подтверждения и второй фактор ----------

def issue_captcha(db: DBSession) -> dict[str, str]:
    """Математическая капча: вопрос клиенту, ответ — хешем в таблице."""
    a = random.randint(CAPTCHA_NUMBERS_MIN, CAPTCHA_NUMBERS_MAX)
    b = random.randint(CAPTCHA_NUMBERS_MIN, CAPTCHA_NUMBERS_MAX)
    if random.random() < 0.5:
        question = f"Сколько будет {a} + {b}?"
        answer = str(a + b)
    else:
        if b > a:
            a, b = b, a
        question = f"Сколько будет {a} − {b}?"
        answer = str(a - b)
    challenge = CaptchaChallenge(
        id=secrets.token_hex(16),
        code_hash=hash_code(answer),
        expires_at=utcnow() + timedelta(seconds=CAPTCHA_TTL),
    )
    db.add(challenge)
    db.commit()
    return {"captchaId": challenge.id, "question": question}


def _test_flag(name: str) -> bool:
    """Тестовые флаги окружения: как GGVAULT_DISABLE_RATELIMIT из ratelimit.py."""
    return os.environ.get(name, "").strip() == "1"


def db_aware(value: datetime) -> datetime:
    """SQLite отдаёт naive-дату — добавляем UTC, чтобы сравнивать с utcnow()."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def check_captcha(db: DBSession, captcha_id: str | None, answer: str | None) -> None:
    """Капча обязательна: неверный, просроченный или использованный ответ — ошибка."""
    if _test_flag("GGVAULT_DISABLE_CAPTCHA"):
        return
    challenge = db.get(CaptchaChallenge, captcha_id or "") if captcha_id else None
    valid = (
        challenge is not None
        and db_aware(challenge.expires_at) > utcnow()
        and answer is not None
        and verify_code(answer.strip(), challenge.code_hash)
    )
    if challenge is not None:
        db.delete(challenge)  # одноразовая, даже при неверном ответе
    db.commit()
    if not valid:
        missing = not captcha_id or not answer
        raise HTTPException(
            status_code=400,
            detail={
                "message": (
                    "Подтвердите, что вы не робот — решите капчу"
                    if missing
                    else "Капча решена неверно — обновите вопрос и попробуйте снова"
                ),
                "field": "captcha",
            },
        )


def issue_email_code(db: DBSession, email: str) -> str:
    """Новый код подтверждения на почту. Возвращает код (для письма)."""
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        EmailCode(
            email=email.lower(),
            code_hash=hash_code(code),
            purpose="verify",
            expires_at=utcnow() + timedelta(seconds=EMAIL_CODE_TTL),
        )
    )
    db.commit()
    return code


def check_email_code(db: DBSession, email: str, code: str) -> None:
    """Проверяет последний код подтверждения; attempts ограничивают подбор."""
    record = db.scalar(
        select(EmailCode)
        .where(EmailCode.email == email.lower(), EmailCode.purpose == "verify")
        .order_by(EmailCode.created_at.desc())
    )
    if record is None:
        raise HTTPException(
            status_code=400,
            detail={"message": "Код не запрашивался — запросите новый", "field": "code"},
        )
    if record.expires_at is not None and db_aware(record.expires_at) < utcnow():
        db.delete(record)
        db.commit()
        raise HTTPException(
            status_code=400,
            detail={"message": "Код истёк — запросите новый", "field": "code"},
        )
    if record.attempts >= EMAIL_CODE_MAX_ATTEMPTS:
        db.delete(record)
        db.commit()
        raise HTTPException(
            status_code=400,
            detail={"message": "Слишком много попыток — запросите новый код", "field": "code"},
        )
    if not verify_code(code.strip(), record.code_hash):
        record.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=400,
            detail={"message": "Неверный код", "field": "code"},
        )
    db.delete(record)
    db.commit()


def send_verification_email(db: DBSession, email: str, code: str) -> None:
    """Код подтверждения на почту; без SMTP остаётся в журнале (демо-режим)."""
    send_email(
        db,
        to=email,
        subject="GGVAULT — подтверждение почты",
        body=(
            "Здравствуйте!\n\n"
            f"Код подтверждения почты для GGVAULT: {code}\n"
            f"Действует {EMAIL_CODE_TTL // 60} минут. Если это были не вы — просто"
            " проигнорируйте письмо.\n\nGGVAULT"
        ),
    )


def issue_login_challenge(db: DBSession, user: User) -> str:
    """Промежуточный токен между верным паролем и вторым фактором."""
    token = create_token()
    db.add(
        LoginChallenge(
            token=token,
            user_id=user.id,
            expires_at=utcnow() + timedelta(seconds=LOGIN_CHALLENGE_TTL),
        )
    )
    db.commit()
    return token


def take_login_challenge(db: DBSession, token: str) -> User:
    """Валидный challenge -> пользователь. Удаляется только при успехе (в login_2fa)."""
    challenge = db.get(LoginChallenge, token or "")
    if challenge is None or db_aware(challenge.expires_at) < utcnow():
        if challenge is not None:
            db.delete(challenge)
            db.commit()
        raise HTTPException(
            status_code=401,
            detail={"message": "Время на второй фактор истекло — войдите заново", "field": "code"},
        )
    user = db.get(User, challenge.user_id)
    if user is None:
        db.delete(challenge)
        db.commit()
        raise HTTPException(
            status_code=401,
            detail={"message": "Войдите заново", "field": "code"},
        )
    return user


def item_to_dict(item: OrderItem) -> dict:
    accent = item.accent
    if accent and accent.startswith("["):
        try:
            accent = json.loads(accent)
        except ValueError:
            pass
    if not isinstance(accent, list) or len(accent) < 2:
        accent = ["#8b5cf6", "#22d3ee"]
    return {
        "key": f"{item.game_id}:{item.product_id}",
        "gameId": item.game_id,
        "productId": item.product_id,
        "gameTitle": item.game_title,
        "emoji": item.emoji,
        "image": item.image,
        "accent": accent,
        "currency": item.currency,
        "type": item.type,
        "label": item.label,
        "amount": item.amount,
        "price": item.price,
        "qty": item.qty,
        "keys": [key.code for key in item.keys],
    }


def latest_return_state(order: Order) -> tuple[dict | None, dict | None]:
    """Последняя заявка на возврат и её рассмотрение сотрудником.

    Новая заявка клиента сбрасывает прошлый отказ: он относится к предыдущему
    обращению и больше не должен показываться.
    """
    request: dict | None = None
    rejection: dict | None = None
    for event in order.history:
        action = event.get("action")
        if action == "return_requested":
            request, rejection = event, None
        elif action == "return_rejected" and request is not None:
            rejection = event
    return request, rejection


def order_to_dict(order: Order) -> dict:
    return_request, return_rejection = latest_return_state(order)
    return_request = return_request or {}
    return_rejection = return_rejection or {}
    # Последнее событие со скриншотами выполнения — их видят и клиент, и сотрудники
    delivery_shots = next((event for event in reversed(order.history) if event.get("screenshots")), None)
    review = order.review
    return {
        "id": order.code,
        "createdAt": order.created_at.isoformat(),
        "updatedAt": order.updated_at.isoformat(),
        "items": [item_to_dict(item) for item in order.items],
        "subtotal": order.subtotal,
        "discount": order.discount,
        "total": order.total,
        "promo": order.promo,
        "loyaltyEarned": order.loyalty_earned or 0,
        "loyaltyPercent": order.loyalty_percent or 0,
        "status": order.status,
        "assignedTo": str(order.assigned_to) if order.assigned_to else None,
        "assignedName": order.assigned_name,
        "history": order.history,
        "deliveryScreenshots": (delivery_shots or {}).get("screenshots") or [],
        "deliveryScreenshotsBy": (delivery_shots or {}).get("by"),
        "deliveryScreenshotsAt": (delivery_shots or {}).get("at"),
        "returnReason": return_request.get("reason"),
        "returnReasonId": return_request.get("reasonId"),
        "returnReasonLabel": return_request.get("reasonLabel"),
        "returnComment": return_request.get("comment") or "",
        "returnRequestedAt": return_request.get("at"),
        "returnRejectReasonId": return_rejection.get("rejectReasonId"),
        "returnRejectReasonLabel": return_rejection.get("rejectReasonLabel"),
        "returnRejectComment": return_rejection.get("rejectComment") or "",
        "returnRejectedAt": return_rejection.get("at"),
        "returnRejectedBy": return_rejection.get("by"),
        "review": review_to_dict(review) if review else None,
        "nickname": order.nickname,
        "email": order.email,
        "comment": order.comment,
        "paymentMethod": order.payment_method,
        "payment": order.payment_method,
        "userId": str(order.user_id) if order.user_id else None,
    }


def get_current_user(request: Request, db: DBSession = Depends(get_db)) -> User:
    auth = request.headers.get("Authorization", "")
    token = auth.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail={"message": "Требуется вход в аккаунт"})
    session = db.get(Session, token)
    if not session:
        raise HTTPException(status_code=401, detail={"message": "Сессия не найдена, войдите заново"})
    user = db.get(User, session.user_id)
    if not user:
        raise HTTPException(status_code=401, detail={"message": "Пользователь не найден"})
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail={"message": "Доступно только администратору"})
    return user


def get_optional_user(request: Request, db: DBSession = Depends(get_db)) -> User | None:
    """Пользователь по токену или None: чат доступен и без входа в аккаунт."""
    auth = request.headers.get("Authorization", "")
    token = auth.removeprefix("Bearer ").strip()
    if not token:
        return None
    session = db.get(Session, token)
    if not session:
        return None
    return db.get(User, session.user_id)


def require_support(user: User = Depends(get_current_user)) -> User:
    """Ответ на обращение пишут операторы и администратор."""
    if user.role not in STAFF_ROLES:
        raise HTTPException(
            status_code=403, detail={"message": "Чат разбирают только операторы поддержки"}
        )
    return user


def require_staff(user: User = Depends(get_current_user)) -> User:
    """Читать очередь может вся смена: уведомление о новом сообщении получают
    и операторы, и исполнители — они должны видеть, о чём вопрос."""
    if user.role not in ALL_STAFF_ROLES:
        raise HTTPException(
            status_code=403, detail={"message": "Чат доступен только сотрудникам"}
        )
    return user


def require_key_manager(user: User = Depends(get_current_user)) -> User:
    """Пул CD-ключей по играм пополняют исполнители и администратор."""
    if user.role not in ("admin", "booster"):
        raise HTTPException(
            status_code=403,
            detail={"message": "Ключи по играм загружают исполнители и администратор"},
        )
    return user


def unique_chat_code(db: DBSession) -> str:
    while True:
        code = f"CH-{random.randint(100000, 999999)}"
        if not db.scalar(select(ChatRequest).where(ChatRequest.code == code)):
            return code


def chat_to_dict(chat: ChatRequest, *, for_staff: bool = True) -> dict[str, Any]:
    data = {
        "id": chat.code,
        "text": chat.text,
        "status": chat.status,
        "orderCode": chat.order_code,
        "createdAt": chat.created_at.isoformat(),
        "updatedAt": chat.updated_at.isoformat(),
        "reply": chat.reply_text or "",
        "repliedAt": chat.replied_at.isoformat() if chat.replied_at else None,
        "repliedBy": chat.replied_by_name,
    }
    # Данные о том, кто пишет, нужны только сотруднику: клиенту они не полезны
    if for_staff:
        data.update(
            {
                "name": chat.name,
                "email": chat.email,
                "userId": str(chat.user_id) if chat.user_id else None,
                "guestId": chat.guest_id,
            }
        )
    return data


def review_to_dict(review: Review) -> dict[str, Any]:
    return {
        "id": review.id,
        "orderId": review.order.code if review.order else None,
        "author": review.author_name,
        "rating": review.rating,
        "text": review.text,
        "hidden": bool(review.hidden),
        "createdAt": review.created_at.isoformat(),
    }


def make_session(db: DBSession, user: User) -> str:
    token = create_token()
    db.add(Session(token=token, user_id=user.id))
    db.commit()
    return token


def unique_order_code(db: DBSession) -> str:
    while True:
        code = f"GG-{random.randint(100000, 999999)}"
        if not db.scalar(select(Order).where(Order.code == code)):
            return code


def is_boost_order(order: Order) -> bool:
    return any(item.type == "boost" for item in order.items)


# Алфавит без похожих символов (0/O, 1/I/L): ключ легко перепечатать вручную
KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def generate_key_codes(db: DBSession, count: int) -> list[str]:
    """Генерирует уникальные ключи вида XXXXX-XXXXX-XXXXX-XXXXX."""
    codes: list[str] = []
    while len(codes) < count:
        code = "-".join(
            "".join(secrets.choice(KEY_ALPHABET) for _ in range(5)) for _ in range(4)
        )
        if code in codes:
            continue
        if db.scalar(select(OrderKey.id).where(OrderKey.code == code)):
            continue
        if db.scalar(select(KeyStock.id).where(KeyStock.code == code)):
            continue
        codes.append(code)
    return codes


def issue_order_keys(db: DBSession, order: Order) -> None:
    """Выдаёт ключи по каждой единице товаров типа key в заказе.

    Сначала берутся ключи из пула исполнителя для этой игры, а если пул
    пуст — остаток генерируется автоматически.
    """
    for item in order.items:
        if item.type != "key":
            continue
        missing = max(0, item.qty - len(item.keys))
        if missing == 0:
            continue
        # Свободные ключи из пула, загруженного исполнителем для этой игры
        stock = db.scalars(
            select(KeyStock)
            .where(KeyStock.game_id == item.game_id, KeyStock.used_at.is_(None))
            .order_by(KeyStock.id)
            .limit(missing)
        ).all()
        now = utcnow()
        for entry in stock:
            entry.used_at = now
            entry.order_id = order.id
            db.add(OrderKey(order_id=order.id, item=item, code=entry.code))
            missing -= 1
        for code in generate_key_codes(db, missing):
            db.add(OrderKey(order_id=order.id, item=item, code=code))
    order.add_history(
        {
            "at": utcnow().isoformat(),
            "by": "GGVAULT",
            "role": "system",
            "action": "keys_issued",
            "status": order.status,
        }
    )
    db.commit()


def send_order_keys_email(db: DBSession, order: Order) -> bool:
    """Отправляет ключи заказа на e-mail клиента (один раз на заказ)."""
    if order.keys_emailed_at:
        return False
    key_items = [item for item in order.items if item.type == "key" and item.keys]
    if not key_items:
        return False

    lines = [
        "Здравствуйте!",
        "",
        f"Спасибо за покупку в GGVAULT. Заказ {order.code} оплачен.",
        "Ваши ключи активации:",
        "",
    ]
    for item in key_items:
        lines.append(f"{item.game_title} — {item.label or 'Ключ активации'}")
        for key in item.keys:
            lines.append(f"  {key.code}")
        lines.append("")
    lines.extend(
        [
            "Ключи также доступны в разделе «Мои заказы» на сайте.",
            "",
            "С уважением,",
            "GGVAULT",
        ]
    )

    now = utcnow()
    send_email(
        db,
        to=order.email,
        subject=f"Ваши ключи активации — заказ {order.code}",
        body="\n".join(lines),
    )
    order.keys_emailed_at = now
    order.updated_at = now
    order.add_history(
        {
            "at": now.isoformat(),
            "by": "GGVAULT",
            "role": "system",
            "action": "keys_sent",
            "status": order.status,
        }
    )
    db.commit()
    return True


def validate_screenshots(screenshots: list[str] | None) -> list[str]:
    """Проверяет скриншоты выполнения: формат data URL и размер после декодирования."""
    if not screenshots:
        return []
    checked: list[str] = []
    for shot in screenshots:
        head, sep, data = shot.partition(",")
        if not sep or not SCREENSHOT_TYPES_RE.match(head):
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "Скриншоты должны быть изображениями PNG, JPEG или WebP",
                    "field": "screenshots",
                },
            )
        try:
            raw = base64.b64decode(data, validate=True)
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail={"message": "Скриншот повреждён: не удалось прочитать данные", "field": "screenshots"},
            )
        if len(raw) > SCREENSHOT_MAX_BYTES:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Скриншот весит больше {SCREENSHOT_MAX_BYTES // 1024} КБ — уменьшите его",
                    "field": "screenshots",
                },
            )
        checked.append(shot)
    return checked


def payment_method_to_dict(method: PaymentMethod) -> dict:
    return {
        "id": str(method.id),
        "type": method.type,
        "label": method.label,
        "holder": method.holder,
        "last4": method.last4,
        "expiry": method.expiry,
        "wallet": method.wallet,
        "network": method.network,
        "createdAt": method.created_at.isoformat(),
    }


def mask_api_key(api_key: str) -> str:
    """Маска ключа для списка: полный ключ не покидает сервер."""
    tail = api_key[-4:] if len(api_key) > 8 else ""
    return f"••••{tail}" if tail else "••••••••"


def ai_connection_to_dict(connection: AiConnection) -> dict[str, Any]:
    return {
        "id": str(connection.id),
        "name": connection.name or connection.model_id,
        "baseUrl": connection.base_url,
        "modelId": connection.model_id,
        "apiKeyPreview": mask_api_key(connection.api_key),
        "prompt": connection.prompt or "",
        "isActive": connection.is_active,
        "createdAt": connection.created_at.isoformat(),
        "updatedAt": connection.updated_at.isoformat(),
    }


# ---------- Нейросеть в чате поддержки ----------

AI_REQUEST_TIMEOUT = 20  # секунд на ответ провайдера
AI_MAX_TOKENS = 600
AI_REPLY_MAX = 2000  # символов в ответе клиенту
AI_HISTORY_MAX = 10  # последних реплик диалога

AI_SUPPORT_PROMPT = """Ты — поддержка интернет-магазина игровой валюты GGVAULT.
Отвечай кратко, вежливо и только на русском языке.
Помогай с заказами, оплатой, возвратами и выбором товара.
Если для ответа нужен номер заказа или e-mail, попроси их у клиента.
Никогда не проси пароль, коды из SMS или полные данные банковской карты.
Не обещай возврат денег: его рассматривает оператор.
Не выдумывай статусы заказов, суммы и сроки — используй только контекст ниже.
Если вопрос требует ручной проверки, предложи клиенту написать оператору."""

# Вариант для черновика оператору: отвечает не клиенту, а готовый текст оператору
AI_OPERATOR_DRAFT_PROMPT = """Ты — поддержка интернет-магазина игровой валюты GGVAULT.
Составь черновик ответа оператора на обращение клиента: пиши готовым сообщением
от лица поддержки, кратко, вежливо и только на русском языке.
Не задавай встречных вопросов, если ответ можно дать по контексту заказа ниже.
Никогда не проси пароль, коды из SMS или полные данные банковской карты.
Не обещай возврат денег: его рассматривает оператор.
Не выдумывай статусы заказов, суммы и сроки — используй только контекст ниже.
Если данных не хватает, попроси оператора уточнить их у клиента в квадратных скобках.
Пиши обычным текстом без markdown."""

# Формат ответа действует даже при кастомном промпте подключения: чат и подбор
# игр показывают текст как есть, без рендеринга markdown
AI_FORMAT_RULE = (
    "Пиши обычным текстом. Запрещено использовать символы Markdown-разметки: "
    "**, __, ##, ` и таблицы. Обычные списки через тире допустимы."
)

# Модели всё равно иногда вставляют разметку — зачищаем самые частые артефакты
MARKDOWN_BOLD_RE = re.compile(r"\*\*([^*\n]+)\*\*|__([^_\n]+)__")
MARKDOWN_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+", re.MULTILINE)
MARKDOWN_CODE_RE = re.compile(r"`([^`\n]+)`")


def strip_markdown(text: str) -> str:
    """Убираем разметку, которую чат показал бы «звёздочками» как текст."""
    text = MARKDOWN_BOLD_RE.sub(lambda m: m.group(1) or m.group(2) or "", text)
    text = MARKDOWN_HEADING_RE.sub("", text)
    return MARKDOWN_CODE_RE.sub(r"\1", text).strip()

AI_ORDER_STATUS_LABELS = {
    "processing": "в обработке",
    "working": "в работе",
    "delivered": "доставлен",
    "cancelled": "отменён",
    "return_requested": "запрошен возврат",
    "returned": "возвращён",
}


# ---------- Нейросеть в подборе игр ----------

AI_RECOMMEND_GAME_MAX = 6  # игр в одном ответе
AI_COMMENT_MAX = 600  # символов в комментарии нейросети

# Подписи типов товаров для дайджеста каталога: нейросеть понимает их лучше id
PRODUCT_TYPE_LABELS = {
    "currency": "валюта",
    "subscription": "подписки",
    "skin": "скины",
    "boost": "прокачка",
    "key": "ключи",
    "dlc": "дополнения (DLC)",
}

AI_RECOMMEND_PROMPT = """Ты — помощник интернет-магазина GGVAULT: подбираешь клиенту игры из его каталога.
Каталог передан отдельным системным сообщением: id, название, жанры, год выхода, минимальная цена и типы товаров.
Выбери до 6 игр каталога, которые лучше всего подходят под запрос клиента.
Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг:
{"gameIds": ["elden-ring", "hades"], "comment": "1-2 предложения по-русски о том, почему подходят"}
Правила:
- в gameIds — только id из каталога, ничего не выдумывай; порядок — от самой подходящей;
- в comment — 1-2 коротких предложения по-русски, без списков и markdown-разметки;
- если клиент назвал бюджет, не предлагай игры дороже него;
- если запрос общий, предложи самые популярные и высоко оценённые игры каталога."""


def build_catalog_digest(games: list[Game]) -> list[dict[str, Any]]:
    """Компактное описание каталога для системного сообщения нейросети."""
    digest: list[dict[str, Any]] = []
    for game in games:
        # Нейросеть видит цены уже со скидкой — рекомендует по реальной цене
        prices = [product_effective_price(product) for product in game.products]
        digest.append(
            {
                "id": game.id,
                "title": game.title,
                "category": game.category,
                "genres": game.genres,
                "year": game.release_year,
                "minPrice": min(prices) if prices else None,
                "types": sorted(
                    {PRODUCT_TYPE_LABELS.get(p.type, p.type) for p in game.products}
                ),
                "rating": game.rating,
            }
        )
    return digest


def parse_ai_recommendation(raw: str) -> tuple[list[str], str]:
    """Достаёт {"gameIds": [...], "comment": "..."} из ответа модели.

    Модель может обернуть JSON в ```...``` или добавить пояснения вокруг —
    срезаем ограждения и ищем первый объект. Разобрать не удалось —
    возвращаем пустой список и сырой текст: клиент всё равно увидит ответ.
    """
    fallback = raw.strip()[:AI_REPLY_MAX]
    text = raw.strip()
    fenced = re.search(r"```(?:json)?\s*(.+?)\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    data: Any = None
    try:
        data = json.loads(text)
    except ValueError:
        candidate = re.search(r"\{.*\}", text, re.DOTALL)
        if candidate:
            try:
                data = json.loads(candidate.group(0))
            except ValueError:
                data = None
    if not isinstance(data, (dict, list)):
        return [], fallback
    # Модель может назвать поле ids/games вместо gameIds или вернуть список
    # объектов {"id": ..., "reason": ...} — понимаем все три варианта
    items: Any = data if isinstance(data, list) else None
    if isinstance(data, dict):
        for key, value in data.items():
            if str(key).lower().replace("_", "") in ("gameids", "ids", "games"):
                items = value
                break
    ids: list[str] = []
    for item in items if isinstance(items, list) else []:
        if isinstance(item, str) and item.strip():
            ids.append(item.strip())
        elif isinstance(item, dict):
            for key in ("id", "gameId", "game_id"):
                if isinstance(item.get(key), str) and item[key].strip():
                    ids.append(item[key].strip())
                    break
    if not isinstance(data, dict):
        return ids, ""
    comment = data.get("comment")
    comment = comment.strip()[:AI_COMMENT_MAX] if isinstance(comment, str) else ""
    return ids, comment


# ---------- Нейросеть в создании игры ----------

AI_GAME_GENERATE_TOKENS = 2000  # черновик игры длиннее обычного ответа чата
AI_GAME_PROMPT_MAX = 500  # символов в запросе админа
AI_GAME_GENERATE_TIMEOUT = 90  # длинный ответ генерируется дольше чата

AI_GAME_GENERATE_PROMPT = """Ты — помощник администратора интернет-магазина GGVAULT: составляешь черновик карточки игры по запросу.
Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг, по схеме:
{"title": "Название (латиницей)", "emoji": "один эмодзи", "currency": "название валюты или пусто", "category": "категория по-русски", "genres": ["жанры по-русски"], "platform": "платформы через · ", "releaseYear": 2024, "releaseStatus": "released|preorder", "description": "описание до 500 символов по-русски", "features": ["1-5 преимуществ по-русски"], "accentA": "#RRGGBB", "accentB": "#RRGGBB", "products": [{"type": "currency|subscription|skin|boost|key|dlc", "amount": 1000, "label": "название товара", "price": 749}]}
Правила:
- releaseYear — год выпуска (число), для ещё не вышедших — ожидаемый год; releaseStatus — "released" для вышедших игр, "preorder" для ещё не вышедших;
- products — 1-3 реалистичных товара с ценами в рублях: для type=currency заполняй amount (число) и не заполняй label; для остальных типов заполняй label и не заполняй amount;
- currency пусто, если игра не торгует валютой;
- category и genres — по-русски, title — как в официальном названии игры;
- accentA и accentB — два разных ярких hex-цвета в фирменных тонах игры;
- если игры с таким названием не существует (или ты не уверена, что она реальна) — ответь ровно {"exists": false} и ничего больше, ничего не выдумывай."""


class AiGameNotFoundError(Exception):
    """Нейросеть сообщила, что такой игры не существует."""


def extract_ai_json(raw: str) -> dict[str, Any]:
    """Терпимый разбор ответа модели: срезаем ``` и пояснения, берём объект.

    Разобрать не удалось — ValueError, клиенту уйдёт 502.
    """
    text = raw.strip()
    fenced = re.search(r"```(?:json)?\s*(.+?)\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    data: Any = None
    try:
        data = json.loads(text)
    except ValueError:
        candidate = re.search(r"\{.*\}", text, re.DOTALL)
        if candidate:
            try:
                data = json.loads(candidate.group(0))
            except ValueError:
                pass
    if not isinstance(data, dict):
        raise ValueError("в ответе нейросети нет валидного JSON") from None
    return data


def parse_ai_game_draft(raw: str) -> dict[str, Any]:
    """Достаёт черновик игры из ответа модели.

    Тот же терпимый разбор, что у подбора игр: модель может обернуть JSON
    в ```...``` или добавить пояснения вокруг — срезаем ограждения и берём
    первый объект.
    """
    data = extract_ai_json(raw)

    # Модель по правилам промпта отказывается выдумывать несуществующие игры
    if data.get("exists") is False or (
        not data.get("products") and not str(data.get("title") or "").strip()
    ):
        raise AiGameNotFoundError()

    # Картинки нейросеть не генерирует — любые поля-изображения выбрасываем,
    # чтобы черновик не сломал валидацию
    draft = {
        key: value
        for key, value in data.items()
        if key.lower() not in ("image", "wallpaper", "wallpaperfocus", "id", "games", "gameid")
    }

    # Цены приводим к числам: модели иногда пишут "749 руб."
    products = draft.get("products")
    price_re = re.compile(r"[-+]?\d+(?:[.,]\d+)?")
    cleaned: list[dict[str, Any]] = []
    if isinstance(products, list):
        for item in products:
            if not isinstance(item, dict):
                continue
            product = dict(item)
            match = price_re.search(str(product.get("price", "")))
            if not match:
                continue
            product["price"] = int(round(float(match.group(0).replace(",", "."))))
            if product["price"] <= 0:
                continue
            cleaned.append(product)
    if not cleaned:
        raise ValueError("нейросеть не вернула ни одного товара с ценой")
    draft["products"] = cleaned
    return draft


# Обои из Steam: публичный поиск без ключа + CDN-обложка header.jpg.
# Ошибка загрузки не должна ломать черновик — обои тогда ставит админ вручную.
STEAM_SEARCH_URL = "https://store.steampowered.com/api/storesearch/"
STEAM_HEADER_URL = "https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/header.jpg"
STEAM_WALLPAPER_MAX_BYTES = 400_000  # data URL обоев на клиенте ограничен 500 000


def fetch_steam_wallpaper(title: str) -> str:
    """Скачивает обложку игры из Steam и возвращает data URL для обоев.

    Ищем по названию в публичном поиске Steam, берём наиболее близкое
    совпадение и тянем header.jpg с CDN. Не нашли или не скачали — пусто.
    """
    term = title.strip()
    if not term:
        return ""
    try:
        from urllib.parse import quote

        search_url = f"{STEAM_SEARCH_URL}?term={quote(term)}&cc=us&l=en"
        request = urllib_request.Request(search_url, headers={"Accept": "application/json"})
        with urllib_request.urlopen(request, timeout=10) as response:
            data = json.loads(response.read(200_000).decode("utf-8", errors="replace"))
        items = data.get("items") if isinstance(data, dict) else None
        if not isinstance(items, list):
            return ""
        lowered = term.lower()
        appid = next(
            (
                item["id"]
                for item in items
                if isinstance(item, dict)
                and isinstance(item.get("id"), int)
                and str(item.get("name", "")).strip().lower() == lowered
            ),
            None,
        )
        # Точного совпадения нет — пробуем первое, модель могла дать чуть иное название
        if appid is None:
            first = next(
                (item for item in items if isinstance(item, dict) and isinstance(item.get("id"), int)),
                None,
            )
            appid = first.get("id") if first else None
        if appid is None:
            return ""
        image_url = STEAM_HEADER_URL.format(appid=appid)
        request = urllib_request.Request(image_url, headers={"Accept": "image/jpeg"})
        with urllib_request.urlopen(request, timeout=15) as response:
            payload = response.read(STEAM_WALLPAPER_MAX_BYTES + 1)
        if len(payload) > STEAM_WALLPAPER_MAX_BYTES:
            return ""
        return "data:image/jpeg;base64," + base64.b64encode(payload).decode("ascii")
    except (urllib_error.URLError, TimeoutError, OSError, ValueError):
        return ""


def get_active_ai_connection(db: DBSession) -> AiConnection | None:
    """Активная нейросеть; если в БД несколько, берём последнюю изменённую."""
    return db.scalar(
        select(AiConnection)
        .where(AiConnection.is_active.is_(True))
        .order_by(AiConnection.updated_at.desc())
    )


def build_ai_messages(
    payload: ChatAskInput, user: User | None, db: DBSession, system_prompt: str
) -> list[dict[str, str]]:
    """Системная инструкция + проверенный контекст заказа + история диалога."""
    messages: list[dict[str, str]] = [
        {"role": "system", "content": system_prompt.strip() or AI_SUPPORT_PROMPT},
        {"role": "system", "content": AI_FORMAT_RULE},
    ]

    order_code = (payload.orderCode or "").strip().upper() or None
    if order_code and user is not None:
        order = db.scalar(select(Order).where(Order.code == order_code))
        # Заказ показываем нейросети, только если он принадлежит этому клиенту
        if order and order.user_id == user.id:
            status = AI_ORDER_STATUS_LABELS.get(order.status, order.status)
            messages.append(
                {
                    "role": "system",
                    "content": f"Заказ {order.code}: статус {status}, сумма {order.total} руб.",
                }
            )

    for item in payload.history[-AI_HISTORY_MAX:]:
        messages.append({"role": item.role, "content": item.content})
    messages.append({"role": "user", "content": payload.text.strip()})
    return messages


def request_ai_reply(
    connection: AiConnection,
    messages: list[dict[str, str]],
    *,
    max_tokens: int = AI_MAX_TOKENS,
    reply_max: int = AI_REPLY_MAX,
    timeout: int = AI_REQUEST_TIMEOUT,
) -> str:
    """Запрос к OpenAI-совместимому API. Ключ остаётся на сервере."""
    url = connection.base_url.rstrip("/")
    if not url.endswith("/chat/completions"):
        url = f"{url}/chat/completions"

    body = json.dumps(
        {
            "model": connection.model_id,
            "messages": messages,
            "temperature": 0.3,
            "max_tokens": max_tokens,
        },
        ensure_ascii=False,
    ).encode("utf-8")

    request_error = {
        "message": "Нейросеть не смогла ответить. Передайте вопрос оператору или попробуйте позже."
    }
    try:
        request = urllib_request.Request(
            url,
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {connection.api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        with urllib_request.urlopen(request, timeout=timeout) as response:
            raw = response.read(2_000_000)
    except urllib_error.HTTPError:
        raise HTTPException(status_code=502, detail=request_error)
    except (urllib_error.URLError, TimeoutError, OSError, ValueError):
        raise HTTPException(status_code=502, detail=request_error)

    try:
        data = json.loads(raw.decode("utf-8", errors="replace"))
        content = data["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(status_code=502, detail=request_error)

    # Некоторые провайдеры отдают content списком частей
    if isinstance(content, list):
        content = "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    if not isinstance(content, str):
        raise HTTPException(status_code=502, detail=request_error)

    content = content.strip()
    if not content:
        raise HTTPException(status_code=502, detail=request_error)
    return strip_markdown(content)[:reply_max]


# ---------- Маршруты ----------


@app.get("/api/captcha")
def get_captcha(db: DBSession = Depends(get_db)) -> dict[str, Any]:
    """Вопрос математической капчи для форм входа и регистрации."""
    if _test_flag("GGVAULT_DISABLE_CAPTCHA"):
        # Тестовый режим: сообщаем фронту, что капчу проходить не нужно,
        # чтобы клиентская валидация не блокировала вход и регистрацию.
        return {"disabled": True}
    return issue_captcha(db)


@app.post("/api/register", status_code=201)
def register(payload: RegisterInput, db: DBSession = Depends(get_db)) -> dict[str, Any]:
    check_captcha(db, payload.captchaId, payload.captchaAnswer)
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(
            status_code=409,
            detail={"message": "Аккаунт с такой почтой уже зарегистрирован", "field": "email"},
        )
    user = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role="user",
        # В e2e-тестах без SMTP подтверждение пропускается флагом окружения
        email_verified=_test_flag("GGVAULT_DISABLE_EMAIL_VERIFICATION"),
    )
    db.add(user)
    db.commit()
    if _test_flag("GGVAULT_DISABLE_EMAIL_VERIFICATION"):
        token = make_session(db, user)
        return {"token": token, "user": user_to_dict(user), "verificationRequired": False}
    # Новый аккаунт подтверждает почту кодом из письма: без этого заказы
    # недоступны (см. require_verified_user)
    code = issue_email_code(db, email)
    send_verification_email(db, email, code)
    token = make_session(db, user)
    result: dict[str, Any] = {
        "token": token,
        "user": user_to_dict(user),
        "verificationRequired": True,
    }
    # Без SMTP письмо не уйдёт — в демо-режиме показываем код на экране
    if not SMTP_CONFIGURED:
        result["devCode"] = code
    return result


@app.post("/api/verify-email")
def verify_email(
    payload: VerifyEmailInput,
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Подтверждение почты кодом из письма."""
    if user.email_verified:
        return {"ok": True, "user": user_to_dict(user)}
    check_email_code(db, user.email, payload.code)
    user.email_verified = True
    db.commit()
    return {"ok": True, "user": user_to_dict(user)}


@app.post("/api/resend-verification")
def resend_verification(
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Повторная отправка кода: не чаще одного раза в минуту."""
    if user.email_verified:
        return {"ok": True, "sent": False, "user": user_to_dict(user)}
    last = db.scalar(
        select(EmailCode)
        .where(EmailCode.email == user.email, EmailCode.purpose == "verify")
        .order_by(EmailCode.created_at.desc())
    )
    if last is not None and utcnow() < db_aware(last.created_at) + timedelta(
        seconds=EMAIL_CODE_RESEND_AFTER
    ):
        wait = EMAIL_CODE_RESEND_AFTER - int(
            (utcnow() - db_aware(last.created_at)).total_seconds()
        )
        raise HTTPException(
            status_code=429,
            detail={"message": f"Повторите через {wait} сек.", "field": "code"},
        )
    code = issue_email_code(db, user.email)
    send_verification_email(db, user.email, code)
    result: dict[str, Any] = {"ok": True, "sent": True, "user": user_to_dict(user)}
    if not SMTP_CONFIGURED:
        result["devCode"] = code
    return result


@app.post("/api/login")
def login(payload: LoginInput, db: DBSession = Depends(get_db)) -> dict[str, Any]:
    check_captcha(db, payload.captchaId, payload.captchaAnswer)
    email = payload.email.lower()
    user = db.scalar(select(User).where(User.email == email))
    # Одинаковый ответ на неизвестную почту и неверный пароль — чтобы логин
    # нельзя было использовать для перечисления чужих e-mail
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=401,
            detail={"message": "Неверная почта или пароль", "field": "email"},
        )
    # Двухфакторная защита: код можно прислать сразу вместе с паролем,
    # иначе выдаём временный challenge для второго шага
    if user.totp_enabled:
        code = (payload.totpCode or "").strip().upper()
        if not code:
            return {"twoFactorRequired": True, "challenge": issue_login_challenge(db, user)}
        totp = pyotp.TOTP(user.totp_secret or "")
        if totp.verify(code, valid_window=1) or _use_backup_code(db, user, code):
            token = make_session(db, user)
            return {"token": token, "user": user_to_dict(user)}
        return {
            "twoFactorRequired": True,
            "challenge": issue_login_challenge(db, user),
            "error": "Неверный код подтверждения",
            "field": "code",
        }
    token = make_session(db, user)
    return {"token": token, "user": user_to_dict(user)}


@app.post("/api/login/2fa")
def login_2fa(payload: Login2FAInput, db: DBSession = Depends(get_db)) -> dict[str, Any]:
    """Второй фактор входа: код TOTP или резервный код."""
    challenge = db.get(LoginChallenge, payload.challenge or "")
    user = take_login_challenge(db, payload.challenge)
    # Лимит попыток на один challenge: перебор кодов бессмыслен
    challenge.attempts += 1
    if challenge.attempts > LOGIN_CHALLENGE_MAX_ATTEMPTS:
        db.delete(challenge)
        db.commit()
        raise HTTPException(
            status_code=401,
            detail={"message": "Слишком много попыток — войдите заново", "field": "code"},
        )
    totp = pyotp.TOTP(user.totp_secret or "")
    code = payload.code.strip().upper()
    ok = totp.verify(code, valid_window=1) or _use_backup_code(db, user, code)
    if ok:
        db.delete(challenge)
        db.commit()
    else:
        db.commit()
        raise HTTPException(
            status_code=401,
            detail={"message": "Неверный код подтверждения", "field": "code"},
        )
    token = make_session(db, user)
    return {"token": token, "user": user_to_dict(user)}


def _use_backup_code(db: DBSession, user: User, code: str) -> bool:
    """Размен резервного кода 2FA: одноразовый, формат XXXX-XXXX."""
    normalized = code.replace(" ", "").upper()
    codes = db.scalars(
        select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
    ).all()
    for record in codes:
        if verify_code(normalized, record.code_hash):
            record.used_at = utcnow()
            db.commit()
            return True
    return False


def _otpauth_qr_svg(url: str) -> str:
    """QR-код otpauth-ссылки в SVG (без Pillow)."""
    qr = qrcode.QRCode(image_factory=qrcode.image.svg.SvgPathImage, box_size=12, border=2)
    qr.add_data(url)
    qr.make(fit=True)
    buffer = io.BytesIO()
    qr.make_image().save(buffer)
    return buffer.getvalue().decode()


@app.post("/api/2fa/setup")
def totp_setup(
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Начало настройки 2FA: секрет и QR-код для приложения-аутентификатора."""
    secret = pyotp.random_base32()
    user.totp_secret = secret
    user.totp_enabled = False  # включится после первого верного кода
    db.commit()
    url = pyotp.totp.TOTP(secret).provisioning_uri(
        name=user.email, issuer_name="GGVAULT"
    )
    return {"otpauthUrl": url, "qrSvg": _otpauth_qr_svg(url)}


@app.post("/api/2fa/enable")
def totp_enable(
    payload: TwoFASetupInput,
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Включение 2FA: проверяем код и выдаём резервные коды (один раз)."""
    if user.totp_enabled:
        raise HTTPException(
            status_code=400,
            detail={"message": "Двухфакторная защита уже включена"},
        )
    if not user.totp_secret:
        raise HTTPException(
            status_code=400,
            detail={"message": "Сначала откройте настройку 2FA", "field": "code"},
        )
    totp = pyotp.TOTP(user.totp_secret)
    if not totp.verify(payload.code.strip(), valid_window=1):
        raise HTTPException(
            status_code=400,
            detail={"message": "Неверный код — попробуйте следующий", "field": "code"},
        )
    user.totp_enabled = True
    # Старые резервные коды аннулируем, выдаём новый набор
    for old in db.scalars(
        select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
    ):
        old.used_at = utcnow()
    backup_codes: list[str] = []
    for _ in range(BACKUP_CODES_COUNT):
        code = f"{secrets.randbelow(10000):04d}-{secrets.randbelow(10000):04d}"
        backup_codes.append(code)
        db.add(BackupCode(user_id=user.id, code_hash=hash_code(code)))
    db.commit()
    return {"ok": True, "user": user_to_dict(user), "backupCodes": backup_codes}


@app.post("/api/2fa/disable")
def totp_disable(
    payload: TwoFADisableInput,
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Выключение 2FA — только по паролю."""
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=401,
            detail={"message": "Неверный пароль", "field": "password"},
        )
    user.totp_enabled = False
    user.totp_secret = None
    for old in db.scalars(
        select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
    ):
        old.used_at = utcnow()
    db.commit()
    return {"ok": True, "user": user_to_dict(user)}


def require_verified_user(user: User = Depends(get_current_user)) -> User:
    """Заказы и отзывы — только с подтверждённой почтой."""
    if not user.email_verified and not _test_flag("GGVAULT_DISABLE_EMAIL_VERIFICATION"):
        raise HTTPException(
            status_code=403,
            detail={
                "message": "Подтвердите e-mail кодом из письма, чтобы продолжить",
                "field": "email",
                "code": "email_not_verified",
            },
        )
    return user


@app.post("/api/logout")
def logout(
    request: Request,
    db: DBSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    session = db.get(Session, token)
    if session:
        db.delete(session)
        db.commit()
    return {"ok": True}


@app.get("/api/me")
def me(user: User = Depends(get_current_user)) -> dict:
    return {"user": user_to_dict(user)}


@app.get("/api/orders")
def list_orders(
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict:
    query = select(Order).order_by(Order.created_at.desc())
    if user.role in STAFF_ROLES:
        orders = db.scalars(query).all()
    elif user.role == "booster":
        # Исполнитель видит только заказы на прокачку
        orders = [o for o in db.scalars(query).all() if is_boost_order(o)]
    else:
        orders = db.scalars(query.where(Order.user_id == user.id)).all()
    return {"orders": [order_to_dict(order) for order in orders]}


@app.get("/api/orders/{code}")
def get_order(
    code: str,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    order = db.scalar(select(Order).where(Order.code == code))
    if not order:
        raise HTTPException(status_code=404, detail={"message": "Заказ не найден"})
    is_owner = order.user_id == user.id
    is_booster = user.role == "booster" and is_boost_order(order)
    if not (user.role in STAFF_ROLES or is_owner or is_booster):
        raise HTTPException(status_code=403, detail={"message": "Нет доступа к этому заказу"})
    return {"order": order_to_dict(order)}


@app.post("/api/orders/{code}/return")
def request_order_return(
    code: str,
    payload: OrderReturnInput,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Клиент запрашивает возврат доставленного заказа и выбирает причину."""
    order = db.scalar(select(Order).where(Order.code == code))
    if not order:
        raise HTTPException(status_code=404, detail={"message": "Заказ не найден"})
    if order.user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail={"message": "Запросить возврат может только владелец заказа"},
        )
    if order.status == "returned":
        raise HTTPException(status_code=409, detail={"message": "Заказ уже возвращён"})
    if order.status == "return_requested":
        raise HTTPException(status_code=409, detail={"message": "Возврат уже запрошен"})
    if order.status != "delivered":
        raise HTTPException(
            status_code=400,
            detail={"message": "Возврат возможен только для доставленного заказа"},
        )

    reason = get_return_reason(payload.reasonId.strip())
    if not reason:
        raise HTTPException(
            status_code=400,
            detail={"message": "Выберите причину возврата", "field": "reason"},
        )

    comment = payload.comment.strip()
    if reason.get("commentRequired") and len(comment) < RETURN_COMMENT_MIN:
        raise HTTPException(
            status_code=400,
            detail={
                "message": f"Опишите ситуацию — минимум {RETURN_COMMENT_MIN} символов",
                "field": "comment",
            },
        )

    reason_label = reason["label"]
    now = utcnow()
    order.status = "return_requested"
    order.updated_at = now
    order.add_history(
        {
            "at": now.isoformat(),
            "by": user.name,
            "role": user.role,
            "action": "return_requested",
            "status": "return_requested",
            # reason — готовая строка для истории, остальные поля — для фильтров и UI
            "reason": f"{reason_label}: {comment}" if comment else reason_label,
            "reasonId": reason["id"],
            "reasonLabel": reason_label,
            "comment": comment,
        }
    )
    db.commit()
    db.refresh(order)
    return {"order": order_to_dict(order)}


def public_review_to_dict(review: Review) -> dict[str, Any]:
    """Отзыв для витрины: без номера заказа, но с названиями игр."""
    games: list[str] = []
    if review.order:
        for item in review.order.items:
            if item.game_title and item.game_title not in games:
                games.append(item.game_title)
    elif review.game_title:
        games.append(review.game_title)
    return {
        "id": review.id,
        "author": review.author_name,
        "rating": review.rating,
        "text": review.text,
        "games": games,
        "createdAt": review.created_at.isoformat(),
    }


@app.get("/api/reviews")
def list_public_reviews(
    limit: int = 12,
    sort: str = "new",
    rating: int | None = None,
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Отзывы покупателей для главной страницы.

    sort=new — сначала свежие; sort=old — сначала старые;
    sort=rating — сначала с высокой оценкой, при равных оценках свежие выше.
    rating — фильтр по количеству звёзд (1–5), без него отдаются все.
    """
    limit = max(1, min(limit, 50))
    if sort == "old":
        order = (Review.created_at.asc(), Review.id.asc())
    elif sort == "rating":
        order = (Review.rating.desc(), Review.created_at.desc(), Review.id.desc())
    else:
        sort = "new"
        order = (Review.created_at.desc(), Review.id.desc())
    query = select(Review).where(Review.hidden.is_(False))
    if rating is not None:
        if not 1 <= rating <= 5:
            raise HTTPException(status_code=422, detail={"message": "Оценка должна быть от 1 до 5"})
        query = query.where(Review.rating == rating)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(*order).limit(limit)).all()
    return {
        "reviews": [public_review_to_dict(review) for review in rows],
        "total": total,
        "sort": sort,
        "rating": rating,
    }


@app.post("/api/orders/{code}/review", status_code=201)
def create_order_review(
    code: str,
    payload: ReviewInput,
    user: User = Depends(require_verified_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Отзыв на заказ: один на весь заказ, только после доставки."""
    order = db.scalar(select(Order).where(Order.code == code))
    if not order:
        raise HTTPException(status_code=404, detail={"message": "Заказ не найден"})
    if order.user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail={"message": "Оставить отзыв может только владелец заказа"},
        )
    if order.status != "delivered":
        raise HTTPException(
            status_code=400,
            detail={"message": "Отзыв можно оставить только после получения заказа"},
        )
    if order.review:
        raise HTTPException(
            status_code=409,
            detail={"message": "Отзыв по этому заказу уже оставлен"},
        )

    review = Review(
        order_id=order.id,
        user_id=user.id,
        author_name=user.name,
        rating=payload.rating,
        text=payload.text,
    )
    db.add(review)
    try:
        db.commit()
    except IntegrityError:
        # Две одновременные отправки: уникальный order_id не даст сохранить второй
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail={"message": "Отзыв по этому заказу уже оставлен"},
        )
    db.refresh(order)
    return {"order": order_to_dict(order), "review": review_to_dict(review)}


# ---------- Модерация отзывов ----------

AI_REVIEW_MODERATION_PROMPT = """Ты — модератор отзывов интернет-магазина игр GGVAULT.
Реши, можно ли публиковать отзыв. Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг, по схеме:
{"verdict": "ok|spam|abuse", "reason": "короткое пояснение по-русски"}
Правила:
- ok — обычный отзыв о покупке или магазине;
- spam — реклама, ссылки, предложение купить в другом месте, нецензурные приглашения;
- abuse — оскорбления, мат, травля сотрудников или других клиентов;
- правдивость фактов не оценивай — только форма и содержание текста;
- сомневаешься — ставь ok: скрыть хороший отзыв хуже, чем показать плохой."""


@app.get("/api/reviews/moderation")
def list_reviews_moderation(
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Все отзывы для модерации, включая скрытые. Читает вся смена."""
    rows = db.scalars(select(Review).order_by(Review.created_at.desc()).limit(200)).all()
    return {"reviews": [review_to_dict(review) for review in rows]}


@app.post("/api/reviews/{review_id}/ai-check")
def ai_check_review(
    review_id: int,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, str]:
    """Вердикт нейросети по отзыву: ok | spam | abuse. Решение остаётся за сменой."""
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail={"message": "Отзыв не найден"})
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )
    messages = [
        {"role": "system", "content": AI_REVIEW_MODERATION_PROMPT},
        {"role": "system", "content": AI_FORMAT_RULE},
        {
            "role": "user",
            "content": json.dumps(
                {"author": review.author_name, "rating": review.rating, "text": review.text},
                ensure_ascii=False,
            ),
        },
    ]
    reply = request_ai_reply(connection, messages)
    try:
        data = extract_ai_json(reply)
    except ValueError as error:
        raise HTTPException(status_code=502, detail={"message": str(error)}) from None
    verdict = str(data.get("verdict") or "").strip().lower()
    if verdict not in ("ok", "spam", "abuse"):
        raise HTTPException(
            status_code=502,
            detail={"message": "Нейросеть вернула неизвестный вердикт — попробуйте ещё раз"},
        )
    return {
        "verdict": verdict,
        "reason": strip_markdown(str(data.get("reason") or ""))[:200],
        "model": connection.model_id,
    }


class ReviewHiddenInput(BaseModel):
    """Скрытие или возврат отзыва на витрину."""

    hidden: bool


@app.post("/api/reviews/{review_id}/hidden")
def set_review_hidden(
    review_id: int,
    payload: ReviewHiddenInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Скрыть отзыв с витрины или вернуть обратно — решение администратора."""
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status_code=404, detail={"message": "Отзыв не найден"})
    review.hidden = payload.hidden
    db.commit()
    return {"review": review_to_dict(review)}


@app.post("/api/orders", status_code=201)
def create_order(
    payload: OrderCreateInput,
    user: User = Depends(require_verified_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    # Цены, скидки и состав заказа считаем только по серверному каталогу в БД:
    # присланные клиентом price/discount/названия игнорируются.
    order_items: list[dict[str, Any]] = []
    subtotal = 0
    for item in payload.items:
        entry = find_catalog_product(db, item.gameId, item.productId)
        if not entry:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Товар {item.gameId}:{item.productId} не найден в каталоге",
                    "field": "items",
                },
            )
        game, product = entry
        if product.paused:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Товар {game.title} снят с продажи — выберите другой",
                    "field": "items",
                },
            )
        price = product_effective_price(product)  # со скидкой игры, если есть
        subtotal += price * item.qty
        order_items.append(
            {
                "game": game,
                "product": product,
                "price": price,
                "qty": item.qty,
            }
        )

    discount = 0
    promo_code: str | None = None
    if payload.promo:
        promo_code = payload.promo.strip().upper()
        promo = PROMO_CODES.get(promo_code)
        if not promo:
            raise HTTPException(
                status_code=400,
                detail={"message": "Промокод не найден", "field": "promo"},
            )
        if promo.get("minTotal") and subtotal < promo["minTotal"]:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Промокод действует от {promo['minTotal']} ₽",
                    "field": "promo",
                },
            )
        if promo_is_expired(promo):
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "Срок действия промокода истёк",
                    "field": "promo",
                },
            )
        discount = math.floor(subtotal * promo["discount"] + 0.5)

    discount = min(discount, subtotal)
    total = subtotal - discount
    now = datetime.now(timezone.utc)
    # Программа лояльности: процент зависит от числа прошлых покупок, 1 балл = 1 ₽
    past_orders = db.scalar(
        select(func.count()).select_from(Order).where(Order.user_id == user.id)
    ) or 0
    loyalty_percent = loyalty_percent_for(past_orders)
    loyalty_earned = max(0, math.floor(total * loyalty_percent / 100))
    # Заказ целиком из CD-ключей не требует оператора и исполнителя: ключи
    # выдаются сразу при оплате и уходят клиенту на почту.
    auto_keys = all(item["product"].type == "key" for item in order_items)
    order = Order(
        code=unique_order_code(db),
        user_id=user.id,
        nickname=payload.nickname.strip(),
        email=payload.email.lower(),
        comment=payload.comment,
        payment_method=payload.paymentMethod,
        subtotal=subtotal,
        discount=discount,
        total=total,
        promo=promo_code,
        loyalty_earned=loyalty_earned,
        loyalty_percent=loyalty_percent,
        status="delivered" if auto_keys else "processing",
        created_at=now,
        updated_at=now,
    )
    order.add_history(
        {
            "at": now.isoformat(),
            "by": user.name,
            "role": user.role,
            "action": "created",
            "status": order.status,
        }
    )
    for item in order_items:
        game = item["game"]
        product = item["product"]
        db.add(
            OrderItem(
                order=order,
                game_id=game.id,
                product_id=product.id,
                game_title=game.title,
                emoji=game.emoji,
                image=game.image or None,
                accent=json.dumps(game.accent),
                currency=game.currency,
                type=product.type,
                label=product.label,
                amount=product.amount,
                price=item["price"],
                qty=item["qty"],
            )
        )
    db.add(order)
    if loyalty_earned > 0:
        user.loyalty_points = (user.loyalty_points or 0) + loyalty_earned
    db.commit()
    db.refresh(order)

    if auto_keys:
        issue_order_keys(db, order)
        send_order_keys_email(db, order)

    return {"order": order_to_dict(order), "loyaltyPoints": user.loyalty_points or 0}


@app.patch("/api/orders/{code}")
def update_order(
    code: str,
    payload: OrderUpdateInput,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    order = db.scalar(select(Order).where(Order.code == code))
    if not order:
        raise HTTPException(status_code=404, detail={"message": "Заказ не найден"})

    is_staff = user.role in STAFF_ROLES
    is_admin = user.role == "admin"
    is_booster = user.role == "booster"
    is_owner = order.user_id == user.id
    if not (is_staff or is_booster or is_owner):
        raise HTTPException(status_code=403, detail={"message": "Нет доступа к этому заказу"})

    if is_booster and not is_boost_order(order):
        raise HTTPException(
            status_code=403,
            detail={"message": "Исполнитель работает только с заказами на прокачку"},
        )

    changes: list[str] = []
    status_action: str | None = None
    screenshots: list[str] = []
    if payload.status and payload.status != order.status:
        previous_status = order.status
        if payload.status not in ORDER_STATUSES:
            raise HTTPException(
                status_code=400, detail={"message": "Недопустимый статус заказа"}
            )
        # Статус «возврат запрошен» ставится только клиентской заявкой.
        if payload.status == "return_requested":
            raise HTTPException(
                status_code=400,
                detail={"message": "Возврат оформляется клиентом через заявку"},
            )
        # Подтвердить возврат можно только по заявке клиента.
        if payload.status == "returned" and previous_status != "return_requested":
            raise HTTPException(
                status_code=400,
                detail={"message": "Возврат можно подтвердить только по заявке клиента"},
            )
        if previous_status == "returned" and payload.status == "delivered":
            raise HTTPException(
                status_code=400, detail={"message": "Заказ уже возвращён"}
            )
        # Клиент не может менять статус своего заказа. Администратор может всё,
        # оператор — только свои заказы и заявки на возврат, исполнитель —
        # только свои заказы на прокачку.
        if is_admin:
            allowed = True
        elif user.role == "operator":
            is_mine = order.assigned_to == user.id or payload.assignedTo == user.id
            handles_return = previous_status == "return_requested" and payload.status in (
                "returned",
                "delivered",
            )
            if previous_status in FINAL_ORDER_STATUSES:
                allowed = False
            elif handles_return:
                allowed = True
            else:
                allowed = is_mine and payload.status in (
                    "working",
                    "delivered",
                    "cancelled",
                )
        elif is_booster:
            allowed = payload.status in ("working", "delivered") and (
                order.assigned_to == user.id or payload.assignedTo == user.id
            )
        else:
            allowed = False
        if not allowed:
            raise HTTPException(status_code=403, detail={"message": "Недостаточно прав"})
        if previous_status == "return_requested":
            if payload.status == "returned":
                status_action = "return_approved"
            elif payload.status == "delivered":
                status_action = "return_rejected"
        # Заявку на возврат рассматривают только операторы и администратор.
        if status_action == "return_rejected" and not is_staff:
            raise HTTPException(
                status_code=403,
                detail={"message": "Отклонить возврат может только оператор поддержки"},
            )
        # Заказ на прокачку завершается только со скриншотами выполнения.
        # Повторный перевод в delivered после отклонённого возврата (уже был
        # завершён однажды) доказательств не требует.
        if payload.status == "delivered" and is_boost_order(order) and previous_status != "return_requested":
            screenshots = validate_screenshots(payload.screenshots)
            if not screenshots:
                raise HTTPException(
                    status_code=400,
                    detail={
                        "message": "Прикрепите скриншоты выполнения заказа на прокачку",
                        "field": "screenshots",
                    },
                )
        order.status = payload.status
        changes.append("status")
        # При подтверждённом возврате списываем начисленные баллы
        if status_action == "return_approved" and order.loyalty_earned > 0:
            owner = db.get(User, order.user_id) if order.user_id else None
            if owner is not None:
                owner.loyalty_points = max(0, (owner.loyalty_points or 0) - order.loyalty_earned)
                order.loyalty_earned = 0
    if (is_staff or is_booster) and "assignedTo" in payload.model_fields_set:
        if is_booster:
            # Исполнитель может только взять свободный заказ в работу на себя
            if payload.assignedTo is None:
                raise HTTPException(
                    status_code=403, detail={"message": "Снять исполнителя может сотрудник поддержки"}
                )
            if payload.assignedTo != user.id:
                raise HTTPException(
                    status_code=403, detail={"message": "Исполнитель может взять в работу только себя"}
                )
            if order.assigned_to is not None:
                raise HTTPException(
                    status_code=403, detail={"message": "Заказ уже назначен на другого исполнителя"}
                )
            assignee = user
        elif user.role == "operator":
            # Оператор берёт свободный заказ на себя; переназначать и снимать
            # сотрудников может только администратор.
            if payload.assignedTo is None:
                raise HTTPException(
                    status_code=403,
                    detail={"message": "Снять сотрудника с заказа может только администратор"},
                )
            if payload.assignedTo != user.id:
                raise HTTPException(
                    status_code=403,
                    detail={"message": "Оператор может взять в работу только себя"},
                )
            if order.assigned_to not in (None, user.id):
                raise HTTPException(
                    status_code=403,
                    detail={"message": "Заказ уже назначен на другого сотрудника"},
                )
            assignee = user
        elif payload.assignedTo is None:
            order.assigned_to = None
            order.assigned_name = None
            changes.append("unassigned")
            assignee = None
        else:
            assignee = db.get(User, payload.assignedTo)
            if not assignee or assignee.role not in ALL_STAFF_ROLES:
                raise HTTPException(
                    status_code=400, detail={"message": "Исполнитель должен быть сотрудником"}
                )
            if assignee.role == "booster" and not is_boost_order(order):
                raise HTTPException(
                    status_code=400,
                    detail={"message": "Исполнитель работает только с заказами на прокачку"},
                )
        if assignee is not None:
            order.assigned_to = assignee.id
            order.assigned_name = assignee.name
            changes.append("assigned")

    # Причина отказа обязательна при отклонении заявки на возврат.
    reject_reason: dict | None = None
    reject_comment = payload.rejectComment.strip()
    if status_action == "return_rejected":
        reject_reason = get_return_reject_reason((payload.rejectReasonId or "").strip())
        if not reject_reason:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "Укажите причину отказа по заявке на возврат",
                    "field": "rejectReason",
                },
            )
        if reject_reason.get("commentRequired") and len(reject_comment) < RETURN_COMMENT_MIN:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Опишите причину отказа — минимум {RETURN_COMMENT_MIN} символов",
                    "field": "rejectComment",
                },
            )

    if changes:
        order.updated_at = utcnow()
        event: dict[str, Any] = {
            "at": order.updated_at.isoformat(),
            "by": user.name,
            "role": user.role,
            "action": payload.action
            or status_action
            or ("update" if is_staff else "delivered"),
            "status": order.status,
        }
        if reject_reason:
            event["rejectReasonId"] = reject_reason["id"]
            event["rejectReasonLabel"] = reject_reason["label"]
            event["rejectComment"] = reject_comment
            event["rejectReason"] = (
                f"{reject_reason['label']}: {reject_comment}"
                if reject_comment
                else reject_reason["label"]
            )
        if screenshots:
            event["screenshots"] = screenshots
        order.add_history(event)
        db.commit()

    # Смешанный заказ: ключи выдаём и отправляем на почту в момент доставки,
    # остальные позиции доставляет оператор как обычно
    if order.status == "delivered" and any(
        item.type == "key" for item in order.items
    ):
        if any(item.type == "key" and not item.keys for item in order.items):
            issue_order_keys(db, order)
        send_order_keys_email(db, order)

    return {"order": order_to_dict(order)}


@app.get("/api/staff")
def list_staff(
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict:
    staff = db.scalars(select(User).where(User.role.in_(ALL_STAFF_ROLES))).all()
    return {"staff": [user_to_dict(member) for member in staff]}


@app.post("/api/staff", status_code=201)
def create_staff(
    payload: StaffCreateInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict:
    """Администратор добавляет сотрудника: оператора, исполнителя или админа."""
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(
            status_code=409,
            detail={
                "message": "Аккаунт с такой почтой уже зарегистрирован",
                "field": "email",
            },
        )
    member = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        title=payload.title.strip() or None,
        color=payload.color or None,
    )
    db.add(member)
    db.commit()
    return {"staff": user_to_dict(member)}


# ---------- Пул CD-ключей по играм ----------

KEY_STOCK_MAX_BATCH = 500
KEY_STOCK_CODE_MIN = 4
KEY_STOCK_CODE_MAX = 128
KEY_STOCK_SEPARATORS_RE = re.compile(r"[\s,;]+")


def parse_stock_codes(raw: str) -> list[str]:
    """Разбирает вставленный список ключей: строки, запятые и точки с запятой."""
    codes: list[str] = []
    seen: set[str] = set()
    for part in KEY_STOCK_SEPARATORS_RE.split(raw):
        code = part.strip()
        if not code or code in seen:
            continue
        seen.add(code)
        codes.append(code)
    return codes


def key_stock_to_dict(entry: KeyStock, game: Game | None, order_code: str | None) -> dict:
    return {
        "id": str(entry.id),
        "gameId": entry.game_id,
        "gameTitle": game.title if game else entry.game_id,
        "code": entry.code,
        "status": "used" if entry.used_at else "available",
        "orderId": order_code,
        "addedBy": entry.added_by_name,
        "createdAt": entry.created_at.isoformat(),
        "usedAt": entry.used_at.isoformat() if entry.used_at else None,
    }


@app.get("/api/key-stock")
def list_key_stock(
    user: User = Depends(require_key_manager),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Пул ключей по играм: свободные и уже выданные покупателям."""
    rows = db.scalars(select(KeyStock).order_by(KeyStock.created_at.desc())).all()
    games = {game.id: game for game in db.scalars(select(Game)).all()}
    order_codes = {
        order.id: order.code
        for order in db.scalars(
            select(Order).where(Order.id.in_({row.order_id for row in rows if row.order_id}))
        ).all()
    } if rows else {}
    keys = [
        key_stock_to_dict(row, games.get(row.game_id), order_codes.get(row.order_id))
        for row in rows
    ]
    # Сводка по играм: сколько свободных ключей осталось
    summary: dict[str, dict[str, Any]] = {}
    for entry in keys:
        item = summary.setdefault(
            entry["gameId"],
            {
                "gameId": entry["gameId"],
                "gameTitle": entry["gameTitle"],
                "available": 0,
                "used": 0,
            },
        )
        item["available" if entry["status"] == "available" else "used"] += 1
    return {"keys": keys, "games": sorted(summary.values(), key=lambda row: row["gameTitle"])}


@app.post("/api/key-stock", status_code=201)
def add_key_stock(
    payload: KeyStockInput,
    user: User = Depends(require_key_manager),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Исполнитель загружает набор ключей для конкретной игры."""
    game = db.get(Game, payload.gameId)
    if game is None:
        raise HTTPException(
            status_code=404,
            detail={"message": "Игра не найдена", "field": "gameId"},
        )

    codes = parse_stock_codes(payload.codes)
    if not codes:
        raise HTTPException(
            status_code=400,
            detail={"message": "Вставьте хотя бы один ключ", "field": "codes"},
        )
    if len(codes) > KEY_STOCK_MAX_BATCH:
        raise HTTPException(
            status_code=400,
            detail={
                "message": f"За один раз можно загрузить не больше {KEY_STOCK_MAX_BATCH} ключей",
                "field": "codes",
            },
        )

    added: list[KeyStock] = []
    skipped: list[str] = []
    for code in codes:
        if not (KEY_STOCK_CODE_MIN <= len(code) <= KEY_STOCK_CODE_MAX):
            skipped.append(code)
            continue
        # Ключ не должен повторяться ни в пуле, ни в уже выданных заказах
        if db.scalar(select(KeyStock.id).where(KeyStock.code == code)):
            skipped.append(code)
            continue
        if db.scalar(select(OrderKey.id).where(OrderKey.code == code)):
            skipped.append(code)
            continue
        entry = KeyStock(
            game_id=game.id,
            code=code,
            added_by_id=user.id,
            added_by_name=user.name,
        )
        db.add(entry)
        added.append(entry)

    db.commit()
    return {
        "added": len(added),
        "skipped": skipped,
        "keys": [key_stock_to_dict(entry, game, None) for entry in added],
    }


@app.delete("/api/key-stock/{key_id}")
def delete_key_stock(
    key_id: int,
    user: User = Depends(require_key_manager),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Удаляет свободный ключ из пула; выданный покупателю удалять нельзя."""
    entry = db.get(KeyStock, key_id)
    if entry is None:
        raise HTTPException(status_code=404, detail={"message": "Ключ не найден"})
    if entry.used_at:
        raise HTTPException(
            status_code=409,
            detail={"message": "Ключ уже выдан покупателю — удалить его нельзя"},
        )
    db.delete(entry)
    db.commit()
    return {"ok": True}


# ---------- Способы оплаты ----------

CRYPTO_NETWORKS = ("TRC-20", "ERC-20", "BTC", "TON")
MAX_PAYMENT_METHODS = 5
CARD_RE = re.compile(r"^\d{13,19}$")
EXPIRY_RE = re.compile(r"^(0[1-9]|1[0-2])/[0-9]{2}$")


def mask_wallet(wallet: str) -> str:
    return f"{wallet[:6]}…{wallet[-4:]}" if len(wallet) > 12 else wallet


@app.get("/api/payment-methods")
def list_payment_methods(
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict:
    methods = db.scalars(
        select(PaymentMethod)
        .where(PaymentMethod.user_id == user.id)
        .order_by(PaymentMethod.created_at.desc())
    ).all()
    return {"methods": [payment_method_to_dict(m) for m in methods]}


@app.post("/api/payment-methods", status_code=201)
def create_payment_method(
    payload: PaymentMethodInput,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    count = db.scalar(
        select(func.count()).select_from(PaymentMethod).where(PaymentMethod.user_id == user.id)
    )
    if count >= MAX_PAYMENT_METHODS:
        raise HTTPException(
            status_code=400,
            detail={"message": f"Можно сохранить не более {MAX_PAYMENT_METHODS} способов оплаты"},
        )

    if payload.type == "card":
        digits = re.sub(r"\D", "", payload.cardNumber or "")
        if not CARD_RE.match(digits):
            raise HTTPException(
                status_code=400,
                detail={"message": "Номер карты должен содержать 13–19 цифр", "field": "cardNumber"},
            )
        expiry = (payload.expiry or "").strip()
        if not EXPIRY_RE.match(expiry):
            raise HTTPException(
                status_code=400,
                detail={"message": "Срок действия в формате ММ/ГГ", "field": "expiry"},
            )
        # Полный номер не сохраняется — только последние 4 цифры
        last4 = digits[-4:]
        method = PaymentMethod(
            user_id=user.id,
            type="card",
            label=f"Карта ·· {last4}",
            holder=(payload.holder or "").strip() or None,
            last4=last4,
            expiry=expiry,
        )
    else:
        wallet = (payload.wallet or "").strip()
        if len(wallet) < 12:
            raise HTTPException(
                status_code=400,
                detail={"message": "Адрес кошелька слишком короткий", "field": "wallet"},
            )
        network = payload.network or ""
        if network not in CRYPTO_NETWORKS:
            raise HTTPException(
                status_code=400,
                detail={"message": "Выберите сеть кошелька", "field": "network"},
            )
        method = PaymentMethod(
            user_id=user.id,
            type="crypto",
            label=f"{network} · {mask_wallet(wallet)}",
            wallet=wallet,
            network=network,
        )

    db.add(method)
    db.commit()
    return {"method": payment_method_to_dict(method)}


@app.delete("/api/payment-methods/{method_id}")
def delete_payment_method(
    method_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict:
    method = db.get(PaymentMethod, method_id)
    if not method or method.user_id != user.id:
        raise HTTPException(status_code=404, detail={"message": "Способ оплаты не найден"})
    db.delete(method)
    db.commit()
    return {"ok": True}


# ---------- Промокоды ----------

def promo_is_expired(promo: dict, today: date | None = None) -> bool:
    """Промокод действует весь день expiresAt включительно."""
    expires_at = promo.get("expiresAt")
    if not expires_at:
        return False
    try:
        return (today or datetime.now(timezone.utc).date()) > date.fromisoformat(expires_at)
    except ValueError:
        return False


@app.get("/api/promos")
def get_promos() -> dict:
    """Все промокоды каталога — данные публичные: коды и так публикуются на витрине."""
    return {"promos": list_promos()}


@app.post("/api/promos", status_code=201)
def create_promo(
    payload: PromoInput,
    user: User = Depends(require_admin),
) -> dict[str, Any]:
    """Новый промокод: бессрочный или со сроком, с минимальной суммой и ссылкой активации."""
    code = payload.code.strip().upper()
    promo: dict[str, Any] = {
        "discount": round(payload.discount, 4),
        "label": (payload.label or f"−{round(payload.discount * 100)}% на заказ").strip(),
    }
    if payload.minTotal:
        promo["minTotal"] = payload.minTotal
    if payload.expiresAt:
        try:
            date.fromisoformat(payload.expiresAt)
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "Срок укажите реальной датой в формате ГГГГ-ММ-ДД",
                    "field": "expiresAt",
                },
            )
        promo["expiresAt"] = payload.expiresAt
    # Ссылка, по которой промокод активируется сразу при переходе
    promo["link"] = f"/?promo={code}"
    if not add_promo(code, promo):
        raise HTTPException(
            status_code=409,
            detail={"message": "Промокод с таким кодом уже существует", "field": "code"},
        )
    return {"code": code, "promo": promo}


@app.delete("/api/promos/{code}")
def delete_promo_route(
    code: str,
    user: User = Depends(require_admin),
) -> dict:
    """Удаляет промокод из каталога — новые заказы с ним уже не оформятся."""
    if not remove_promo(code.strip().upper()):
        raise HTTPException(status_code=404, detail={"message": "Промокод не найден"})
    return {"ok": True}


@app.delete("/api/genres/{genre}")
def delete_genre_route(
    genre: str,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Удаляет жанр из каталога: убирает его из genres_json всех игр.

    Если жанр был у игры основным (category), основным становится первый
    из оставшихся, а без жанров игра получает пустую категорию.
    """
    name = genre.strip()
    affected = 0
    for game in db.scalars(select(Game)).all():
        genres = [g for g in game.genres if g != name]
        if genres == game.genres:
            continue
        game.genres_json = json.dumps(genres, ensure_ascii=False)
        if game.category == name:
            game.category = genres[0] if genres else ""
        affected += 1
    if not affected:
        raise HTTPException(status_code=404, detail={"message": "Такого жанра нет в каталоге"})
    db.commit()
    return {"ok": True, "deleted": name, "games": affected}


# ---------- Нейросети ----------
# Администратор добавляет подключение к API языковой модели: ключ, базовый
# адрес и id модели. Ключ хранится в БД и в ответах показывается только маской.

@app.get("/api/ai/connections")
def list_ai_connections(
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    connections = db.scalars(
        select(AiConnection).order_by(AiConnection.created_at.desc())
    ).all()
    return {"connections": [ai_connection_to_dict(item) for item in connections]}


@app.post("/api/ai/connections", status_code=201)
def create_ai_connection(
    payload: AiConnectionInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    base_url = payload.baseUrl.strip().rstrip("/")
    model_id = payload.modelId.strip()
    api_key = payload.apiKey.strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail={"message": "Укажите API-ключ", "field": "apiKey"},
        )

    duplicate = db.scalar(
        select(AiConnection).where(
            AiConnection.base_url == base_url,
            AiConnection.model_id == model_id,
        )
    )
    if duplicate:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "Такая нейросеть уже добавлена — измените адрес или id модели",
                "field": "modelId",
            },
        )

    connections = db.scalars(select(AiConnection)).all()
    is_active = payload.isActive or not connections
    if is_active:
        for connection in connections:
            connection.is_active = False

    connection = AiConnection(
        name=payload.name.strip() or model_id,
        base_url=base_url,
        model_id=model_id,
        api_key=api_key,
        prompt=payload.prompt.strip(),
        is_active=is_active,
    )
    db.add(connection)
    db.commit()
    return {"connection": ai_connection_to_dict(connection)}


@app.patch("/api/ai/connections/{connection_id}")
def update_ai_connection(
    connection_id: int,
    payload: AiConnectionUpdateInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    connection = db.get(AiConnection, connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail={"message": "Нейросеть не найдена"})

    # Активной может быть только одна нейросеть
    if payload.isActive is not None:
        if payload.isActive:
            for other in db.scalars(
                select(AiConnection).where(AiConnection.id != connection_id)
            ).all():
                other.is_active = False
        connection.is_active = payload.isActive
    if payload.prompt is not None:
        connection.prompt = payload.prompt.strip()
    if payload.apiKey is not None:
        api_key = payload.apiKey.strip()
        if not api_key:
            raise HTTPException(
                status_code=400,
                detail={"message": "Укажите API-ключ", "field": "apiKey"},
            )
        connection.api_key = api_key
    connection.updated_at = utcnow()
    db.commit()
    return {"connection": ai_connection_to_dict(connection)}


@app.delete("/api/ai/connections/{connection_id}")
def delete_ai_connection(
    connection_id: int,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict:
    connection = db.get(AiConnection, connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail={"message": "Нейросеть не найдена"})
    db.delete(connection)
    db.commit()
    return {"ok": True}


# ---------- Просмотр таблиц БД (только администратор) ----------

# Человекочитаемые названия таблиц для вкладки «Таблицы»
ADMIN_TABLE_LABELS = {
    "users": "Сотрудники и пользователи",
    "orders": "Заказы",
    "order_items": "Позиции заказов",
    "products": "Товары",
    "games": "Игры",
    "reviews": "Отзывы",
    "chat_requests": "Обращения из чата",
    "order_keys": "Ключи в заказах",
    "key_stock": "Пул ключей",
    "payment_methods": "Способы оплаты",
    "ai_connections": "Нейросети",
    "site_settings": "Настройки сайта",
    "email_messages": "Письма",
    "backup_codes": "Резервные коды 2FA",
    "email_codes": "Коды подтверждения почты",
}
# Технические таблицы сессий и одноразовых токенов не показываем
ADMIN_TABLE_HIDDEN = {"sessions", "login_challenges", "captcha_challenges"}
# Секретные колонки не отдаём даже администратору
ADMIN_COLUMN_HIDDEN = {"password_hash", "totp_secret", "code_hash", "token", "api_key"}


def _db_value(value: Any) -> Any:
    """Дата/время и прочие типы -> JSON-совместимое значение."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


@app.get("/api/admin/tables")
def list_admin_tables(
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Список таблиц БД для просмотра в панели администратора."""
    names = [
        name
        for name in inspect(db.get_bind()).get_table_names()
        if name not in ADMIN_TABLE_HIDDEN
    ]
    # Сначала основные таблицы сайта, затем остальные по алфавиту
    priority = ["orders", "users", "products", "games"]
    names.sort(key=lambda name: (priority.index(name) if name in priority else len(priority), name))
    return {
        "tables": [
            {"id": name, "label": ADMIN_TABLE_LABELS.get(name, name)} for name in names
        ]
    }


@app.get("/api/admin/tables/{table_name}")
def get_admin_table(
    table_name: str,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Содержимое таблицы БД (до 500 строк) без секретных колонок."""
    inspector = inspect(db.get_bind())
    if table_name not in inspector.get_table_names() or table_name in ADMIN_TABLE_HIDDEN:
        raise HTTPException(status_code=404, detail={"message": "Таблица не найдена"})
    columns = [
        column["name"]
        for column in inspector.get_columns(table_name)
        if column["name"] not in ADMIN_COLUMN_HIDDEN
    ]
    if not columns:
        raise HTTPException(status_code=404, detail={"message": "Таблица не найдена"})
    quoted = ", ".join(f'"{name}"' for name in columns)
    safe_table = table_name.replace('"', '""')
    rows = db.execute(
        text(f'SELECT {quoted} FROM "{safe_table}" LIMIT 500')
    ).all()
    total = db.execute(text(f'SELECT COUNT(*) FROM "{safe_table}"')).scalar_one()
    return {
        "id": table_name,
        "label": ADMIN_TABLE_LABELS.get(table_name, table_name),
        "columns": columns,
        "rows": [[_db_value(value) for value in row] for row in rows],
        "total": total,
        "limit": 500,
    }


# ---------- Каталог в БД ----------

@app.get("/api/catalog")
def get_catalog(db: DBSession = Depends(get_db)) -> dict:
    """Каталог игр и товаров из БД — публичный, без авторизации."""
    games = db.scalars(select(Game).order_by(Game.position)).all()
    return {
        "games": [game_to_dict(game) for game in games],
        "countdown": countdown_payload(db),
    }


# ---------- Избранное ----------

@app.get("/api/favorites")
def list_favorites(
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Избранные игры текущего пользователя."""
    rows = db.scalars(
        select(Favorite).where(Favorite.user_id == user.id).order_by(Favorite.created_at.desc())
    ).all()
    ids = [row.game_id for row in rows]
    games = {game.id: game_to_dict(game) for game in db.scalars(select(Game)).all()}
    return {
        "gameIds": ids,
        "games": [games[game_id] for game_id in ids if game_id in games],
    }


@app.post("/api/favorites/{game_id}", status_code=201)
def add_favorite(
    game_id: str,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Добавить игру в избранное. Повторный вызов — идемпотентный."""
    if db.get(Game, game_id) is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    existing = db.scalar(
        select(Favorite).where(Favorite.user_id == user.id, Favorite.game_id == game_id)
    )
    if existing is None:
        db.add(Favorite(user_id=user.id, game_id=game_id))
        db.commit()
    return {"gameId": game_id, "favorite": True}


@app.delete("/api/favorites/{game_id}", status_code=204)
def remove_favorite(
    game_id: str,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
) -> None:
    """Убрать игру из избранного. Отсутствие — считаем удалённой."""
    row = db.scalar(
        select(Favorite).where(Favorite.user_id == user.id, Favorite.game_id == game_id)
    )
    if row is not None:
        db.delete(row)
        db.commit()


@app.get("/api/countdown")
def get_countdown(db: DBSession = Depends(get_db)) -> dict[str, Any]:
    """Публичная настройка баннера отсчёта до релиза игры."""
    return countdown_payload(db)


@app.put("/api/countdown")
def set_countdown(
    payload: CountdownInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Администратор выбирает игру и дату релиза для баннера на главной."""
    game = db.get(Game, payload.gameId)
    if game is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    set_setting(db, COUNTDOWN_GAME_KEY, payload.gameId)
    set_setting(db, COUNTDOWN_DATE_KEY, payload.releaseAt)
    db.commit()
    return countdown_payload(db)


@app.delete("/api/countdown")
def clear_countdown(
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Убрать баннер отсчёта с главной."""
    set_setting(db, COUNTDOWN_GAME_KEY, None)
    set_setting(db, COUNTDOWN_DATE_KEY, None)
    db.commit()
    return {"game": None, "releaseAt": None}


@app.post("/api/games", status_code=201)
def create_game(
    payload: GameCreateInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Новая игра каталога; игра и товары сохраняются в БД. Доступно всей смене."""
    category = payload.category.strip()
    genres = [genre.strip() for genre in payload.genres if genre.strip()] or [category]
    game = Game(
        id=unique_game_id_db(db, payload.title.strip()),
        image="",
        title=payload.title.strip(),
        currency=payload.currency.strip(),
        emoji=payload.emoji.strip() or "🎮",
        category=category,
        genres_json=json.dumps(genres, ensure_ascii=False),
        release_year=payload.releaseYear,
        release_status=payload.releaseStatus,
        platform=payload.platform.strip(),
        delivery=payload.delivery.strip() or "1–3 мин",
        wallpaper=payload.wallpaper,
        wallpaper_focus=payload.wallpaperFocus,
        rating=5.0,
        reviews=0,
        accent_json=json.dumps([payload.accentA, payload.accentB]),
        description=payload.description.strip(),
        features_json=json.dumps(list(payload.features), ensure_ascii=False),
        position=(db.scalar(select(func.max(Game.position))) or 0) + 1,
    )
    for position, item in enumerate(payload.products):
        game.products.append(
            Product(
                id=unique_product_id_db(db, game, item),
                game_id=game.id,
                type=item.type,
                amount=item.amount if item.type == "currency" else None,
                label=(item.label or "").strip() or None,
                price=item.price,
                old_price=item.oldPrice,
                discount=item.discount,
                bonus=item.bonus if item.type == "currency" else None,
                popular=item.popular,
                paused=item.paused,
                position=position,
            )
        )
    db.add(game)
    db.commit()
    return {"game": game_to_dict(game)}


@app.post("/api/games/{game_id}/products", status_code=201)
def create_game_product(
    game_id: str,
    payload: ProductInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Новый товар в существующей игре каталога. Доступно всей смене."""
    game = db.get(Game, game_id)
    if game is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    product = Product(
        id=unique_product_id_db(db, game, payload),
        game_id=game.id,
        type=payload.type,
        amount=payload.amount if payload.type == "currency" else None,
        label=(payload.label or "").strip() or None,
        price=payload.price,
        old_price=payload.oldPrice,
        discount=payload.discount,
        bonus=payload.bonus if payload.type == "currency" else None,
        popular=payload.popular,
        image=payload.image,
        paused=payload.paused,
        position=len(game.products),
    )
    db.add(product)
    db.commit()
    return {"gameId": game_id, "product": product_to_dict(product)}


@app.patch("/api/games/{game_id}")
def update_game(
    game_id: str,
    payload: GameUpdateInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Редактирование игры каталога (только администратор)."""
    game = db.get(Game, game_id)
    if game is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    if payload.title is not None:
        game.title = payload.title.strip()
    if payload.emoji is not None:
        game.emoji = payload.emoji.strip() or "🎮"
    if payload.currency is not None:
        game.currency = payload.currency.strip()
    if payload.category is not None:
        game.category = payload.category.strip()
    if payload.genres is not None:
        genres = [genre.strip() for genre in payload.genres if genre.strip()]
        if genres:
            game.genres_json = json.dumps(genres, ensure_ascii=False)
            if payload.category is None:
                game.category = genres[0]
    if payload.releaseYear is not None:
        game.release_year = payload.releaseYear
    if payload.releaseStatus is not None:
        game.release_status = payload.releaseStatus
    if payload.platform is not None:
        game.platform = payload.platform.strip()
    if payload.wallpaper is not None:
        game.wallpaper = payload.wallpaper
    if payload.wallpaperFocus is not None:
        game.wallpaper_focus = payload.wallpaperFocus
    if payload.description is not None:
        game.description = payload.description.strip()
    if payload.features is not None:
        game.features_json = json.dumps(
            [feature.strip() for feature in payload.features if feature.strip()],
            ensure_ascii=False,
        )
    if payload.accentA is not None or payload.accentB is not None:
        accent = game.accent
        if payload.accentA is not None:
            accent[0] = payload.accentA
        if payload.accentB is not None:
            accent[1] = payload.accentB
        game.accent_json = json.dumps(accent)
    db.commit()
    return {"game": game_to_dict(game)}


@app.delete("/api/games/{game_id}")
def delete_game(
    game_id: str,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Удаление игры вместе с её товарами (только администратор)."""
    game = db.get(Game, game_id)
    if game is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    # Если эта игра выбрана для баннера отсчёта — убираем настройку
    if get_setting(db, COUNTDOWN_GAME_KEY) == game_id:
        set_setting(db, COUNTDOWN_GAME_KEY, None)
        set_setting(db, COUNTDOWN_DATE_KEY, None)
    db.delete(game)
    db.commit()
    return {"ok": True}


@app.patch("/api/games/{game_id}/products/{product_id}")
def update_game_product(
    game_id: str,
    product_id: str,
    payload: ProductInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Редактирование товара игры (только администратор)."""
    found = find_catalog_product(db, game_id, product_id)
    if found is None:
        raise HTTPException(status_code=404, detail={"message": "Товар не найден"})
    _, product = found
    product.type = payload.type
    product.amount = payload.amount if payload.type == "currency" else None
    product.label = (payload.label or "").strip() or None
    product.price = payload.price
    product.old_price = payload.oldPrice
    product.bonus = payload.bonus if payload.type == "currency" else None
    product.popular = payload.popular
    product.image = payload.image
    product.paused = payload.paused
    db.commit()
    return {"gameId": game_id, "product": product_to_dict(product)}


@app.delete("/api/games/{game_id}/products/{product_id}")
def delete_game_product(
    game_id: str,
    product_id: str,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Удаление товара игры (только администратор)."""
    found = find_catalog_product(db, game_id, product_id)
    if found is None:
        raise HTTPException(status_code=404, detail={"message": "Товар не найден"})
    game, product = found
    if len(game.products) <= 1:
        raise HTTPException(
            status_code=400,
            detail={"message": "В игре должен остаться хотя бы один товар"},
        )
    db.delete(product)
    db.commit()
    return {"ok": True}


# ---------- Чат поддержки ----------
# Скриптовые ответы живут во фронте (SupportChat.jsx). Нераспознанный вопрос
# пробует закрыть активная нейросеть. В очередь оператора обращение попадает
# только когда клиент явно просит связаться с оператором.

@app.post("/api/chat/ask")
def ask_chat_ai(
    payload: ChatAskInput,
    user: User | None = Depends(get_optional_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Ответ нейросети на вопрос клиента. Ключ API клиенту не передаётся."""
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — передайте вопрос оператору"},
        )
    reply = request_ai_reply(
        connection,
        build_ai_messages(payload, user, db, connection.prompt or AI_SUPPORT_PROMPT),
    )
    return {"reply": reply, "source": "ai", "model": connection.model_id}


@app.post("/api/recommend")
def recommend_games(
    payload: GameRecommendInput,
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Подбор игр активной нейросетью под запрос клиента.

    Доступно и гостям, как чат поддержки: нейросеть видит только каталог
    и текст запроса, ключ API остаётся на сервере.
    """
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "Нейросеть не подключена — администратор может добавить её в панели управления"
            },
        )

    games = db.scalars(select(Game).order_by(Game.position)).all()
    messages: list[dict[str, str]] = [
        {"role": "system", "content": AI_RECOMMEND_PROMPT},
        {
            "role": "system",
            "content": "Каталог магазина:\n"
            + json.dumps(build_catalog_digest(games), ensure_ascii=False),
        },
    ]
    for item in payload.history[-AI_HISTORY_MAX:]:
        messages.append({"role": item.role, "content": item.content})
    text = payload.text.strip()
    if payload.budget:
        text += f"\nБюджет: до {payload.budget} руб."
    messages.append({"role": "user", "content": text})

    reply = request_ai_reply(connection, messages)
    wanted_ids, comment = parse_ai_recommendation(reply)
    # Идём по id в порядке рекомендации и оставляем только существующие игры
    by_id = {game.id: game for game in games}
    picked: list[Game] = []
    seen: set[str] = set()
    for game_id in wanted_ids[:AI_RECOMMEND_GAME_MAX]:
        game = by_id.get(game_id)
        if game is not None and game.id not in seen:
            picked.append(game)
            seen.add(game.id)
    return {
        "games": [game_to_dict(game) for game in picked],
        "comment": comment,
        "source": "ai",
        "model": connection.model_id,
    }


class GameGenerateInput(BaseModel):
    """Запрос админа на черновик карточки игры: свободное описание."""

    prompt: str = Field(min_length=3, max_length=AI_GAME_PROMPT_MAX)


@app.post("/api/games/ai-generate")
def ai_generate_game(
    payload: GameGenerateInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Черновик карточки игры от нейросети: только предзаполнение формы.

    Игру создаёт администратор отдельным POST /api/games после правки —
    здесь БД не меняется. Доступно всей смене, как и ручное добавление.
    """
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )

    games = db.scalars(select(Game).order_by(Game.position)).all()
    existing = [
        {"category": game.category, "genres": game.genres} for game in games
    ]
    messages = [
        {"role": "system", "content": AI_GAME_GENERATE_PROMPT},
        {
            "role": "system",
            "content": "Категории и жанры, уже используемые в каталоге:\n"
            + json.dumps(existing, ensure_ascii=False),
        },
        {"role": "user", "content": payload.prompt.strip()},
    ]
    reply = request_ai_reply(
        connection,
        messages,
        max_tokens=AI_GAME_GENERATE_TOKENS,
        reply_max=100_000,
        timeout=AI_GAME_GENERATE_TIMEOUT,
    )
    try:
        draft = parse_ai_game_draft(reply)
        # Валидируем схемой создания игры: все ограничения полей и товаров уже там
        game_input = GameCreateInput.model_validate(draft)
        # Обои нейросеть не рисует — подтягиваем обложку из Steam (неуспех не мешает черновику)
        if not game_input.wallpaper:
            wallpaper = fetch_steam_wallpaper(game_input.title)
            if wallpaper:
                game_input = game_input.model_copy(update={"wallpaper": wallpaper})
    except AiGameNotFoundError:
        raise HTTPException(
            status_code=404,
            detail={"message": "Нейросеть не нашла такую игру — проверьте название или добавьте карточку вручную"},
        ) from None
    except ValueError as error:
        raise HTTPException(status_code=502, detail={"message": str(error)}) from None
    except ValidationError:
        raise HTTPException(
            status_code=502,
            detail={"message": "Нейросеть вернула некорректные данные — попробуйте другой запрос"},
        ) from None
    return {"draft": game_input.model_dump(), "model": connection.model_id}


@app.get("/api/steam-wallpaper")
def steam_wallpaper(
    title: str,
    user: User = Depends(require_staff),
) -> dict[str, str]:
    """Обложка игры из Steam как data URL — для ручного добавления игры."""
    wallpaper = fetch_steam_wallpaper(title)
    if not wallpaper:
        raise HTTPException(
            status_code=404,
            detail={"message": "Обложка не найдена — загрузите файл вручную"},
        )
    return {"wallpaper": wallpaper}


class ChatAiDraftInput(BaseModel):
    """Обращение, для которого оператор просит черновик ответа."""

    code: str = Field(min_length=2, max_length=20)


@app.post("/api/chat/ai-draft")
def chat_ai_draft(
    payload: ChatAiDraftInput,
    user: User = Depends(require_support),
    db: DBSession = Depends(get_db),
) -> dict[str, str]:
    """Черновик ответа оператора на обращение из чата.

    Отправляет ответ всё равно оператор: нейросеть только предлагает текст,
    оператор правит его в форме и публикует. Заказ клиента подставляется
    в контекст независимо от того, кто запросил черновик.
    """
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )
    chat = db.scalar(
        select(ChatRequest).where(ChatRequest.code == payload.code.strip().upper())
    )
    if chat is None:
        raise HTTPException(status_code=404, detail={"message": "Обращение не найдено"})

    messages: list[dict[str, str]] = [
        {"role": "system", "content": AI_OPERATOR_DRAFT_PROMPT},
        {"role": "system", "content": AI_FORMAT_RULE},
    ]
    order_code = (chat.order_code or "").strip().upper() or None
    if order_code:
        order = db.scalar(select(Order).where(Order.code == order_code))
        if order:
            status = AI_ORDER_STATUS_LABELS.get(order.status, order.status)
            messages.append(
                {
                    "role": "system",
                    "content": f"Заказ {order.code}: статус {status}, сумма {order.total} руб.",
                }
            )
    if chat.email:
        messages.append({"role": "system", "content": f"E-mail клиента: {chat.email}"})
    messages.append({"role": "user", "content": chat.text.strip()})

    reply = request_ai_reply(connection, messages)
    # Поле ответа на клиенте ограничено 1000 символами — обрежем сразу
    return {"draft": strip_markdown(reply)[:CHAT_TEXT_MAX]}


AI_GAME_IMPROVE_PROMPT = """Ты — копирайтер интернет-магазина игр GGVAULT: улучшаешь тексты карточки игры.
Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг, по схеме:
{"description": "улучшенное описание по-русски", "features": ["1-5 преимуществ по-русски"]}
Правила:
- сохрани факты исходных текстов, сделай описание живым и продающим;
- description — до 500 символов, features — 1-5 коротких пунктов до 80 символов;
- не выдумывай факты, которых нет в исходных данных."""


class GameImproveInput(BaseModel):
    """Тексты карточки игры, которые нейросеть переписывает."""

    title: str = Field(min_length=1, max_length=60)
    description: str = Field(default="", max_length=500)
    features: list[Annotated[str, Field(min_length=1, max_length=FEATURE_MAX)]] = Field(
        default_factory=list, max_length=5
    )


@app.post("/api/games/ai-improve")
def ai_improve_game(
    payload: GameImproveInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Улучшенные описание и преимущества карточки игры: только черновик.

    Применяет тексты администратор в форме редактирования — БД не меняется.
    """
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )
    messages = [
        {"role": "system", "content": AI_GAME_IMPROVE_PROMPT},
        {"role": "system", "content": AI_FORMAT_RULE},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "title": payload.title.strip(),
                    "description": payload.description.strip(),
                    "features": payload.features,
                },
                ensure_ascii=False,
            ),
        },
    ]
    reply = request_ai_reply(connection, messages)
    try:
        data = extract_ai_json(reply)
        description = str(data.get("description") or "").strip()[:500]
        features = [
            str(item).strip()[:FEATURE_MAX]
            for item in (data.get("features") or [])
            if str(item).strip()
        ][:5]
    except ValueError as error:
        raise HTTPException(status_code=502, detail={"message": str(error)}) from None
    if not description and not features:
        raise HTTPException(
            status_code=502,
            detail={"message": "Нейросеть вернула пустые тексты — попробуйте ещё раз"},
        )
    return {
        "description": description,
        "features": features,
        "model": connection.model_id,
    }


# ---------- Скидки на игры ----------

DISCOUNT_MAX = 70  # потолок скидки на товары игры, %


class GameDiscountInput(BaseModel):
    """Скидка на все товары игры в процентах; 0 — убрать скидку."""

    percent: int = Field(ge=0, le=DISCOUNT_MAX)


@app.post("/api/games/{game_id}/discount")
def set_game_discount(
    game_id: str,
    payload: GameDiscountInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Скидка на игру: уценяет все её товары, базовая цена остаётся в oldPrice.

    Доступно админу и оператору. percent=0 снимает скидку.
    """
    game = db.get(Game, game_id)
    if game is None:
        raise HTTPException(status_code=404, detail={"message": "Игра не найдена в каталоге"})
    for product in game.products:
        product.discount = payload.percent
    db.commit()
    return {"game": game_to_dict(game)}


class DiscountSuggestInput(BaseModel):
    """Запрос смены на акцию: свободное описание."""

    prompt: str = Field(min_length=3, max_length=AI_GAME_PROMPT_MAX)


AI_DISCOUNT_PROMPT = """Ты — помощник администратора интернет-магазина игр GGVAULT: предлагаешь скидку на игру по запросу.
Из каталога ниже выбери ОДНУ игру, которая лучше всего подходит под запрос, и реалистичный процент скидки.
Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг, по схеме:
{"gameId": "id игры из каталога", "percent": 30, "comment": "1 предложение по-русски — почему такая скидка"}
Правила:
- gameId — только существующий id из каталога, ничего не выдумывай;
- percent — целое число от 5 до 70; чем размытее запрос, тем скромнее скидка;
- если подходящей игры в каталоге нет — ответь ровно {"exists": false} и ничего больше."""


@app.post("/api/discounts/ai-suggest")
def ai_suggest_discount(
    payload: DiscountSuggestInput,
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Нейросеть предлагает игру и процент скидки по описанию акции.

    Скидку применяет сменя отдельным POST /api/games/{id}/discount — здесь БД не меняется.
    """
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )
    games = db.scalars(select(Game).order_by(Game.position)).all()
    messages = [
        {"role": "system", "content": AI_DISCOUNT_PROMPT},
        {"role": "system", "content": "Каталог магазина:\n" + json.dumps(
            build_catalog_digest(games), ensure_ascii=False
        )},
        {"role": "user", "content": payload.prompt.strip()},
    ]
    reply = request_ai_reply(connection, messages)
    try:
        data = extract_ai_json(reply)
    except ValueError as error:
        raise HTTPException(status_code=502, detail={"message": str(error)}) from None
    if data.get("exists") is False:
        raise HTTPException(
            status_code=404,
            detail={"message": "Нейросеть не нашла в каталоге подходящую игру — уточните запрос"},
        )
    game_id = str(data.get("gameId") or "").strip()
    game = db.get(Game, game_id)
    if game is None:
        raise HTTPException(
            status_code=502,
            detail={"message": "Нейросеть вернула неизвестную игру — попробуйте другой запрос"},
        )
    try:
        percent = int(round(float(str(data.get("percent", 0)).replace(",", "."))))
    except ValueError:
        percent = 0
    percent = max(5, min(DISCOUNT_MAX, percent))
    comment = strip_markdown(str(data.get("comment") or ""))[:300]
    return {
        "suggestion": {"gameId": game.id, "title": game.title, "emoji": game.emoji, "percent": percent, "comment": comment},
        "model": connection.model_id,
    }


AI_PROMO_SUGGEST_PROMPT = """Ты — помощник администратора интернет-магазина игр GGVAULT: придумываешь промокод по описанию акции.
Отвечай СТРОГО одним валидным JSON без markdown и текста вокруг, по схеме:
{"code": "КОД", "percent": 20, "minTotal": 1000, "expiresAt": "2027-01-15", "label": "Новогодняя скидка 20%"}
Правила:
- code — латиница и цифры, 3-20 символов, запоминающийся и связанный с акцией;
- percent — целое число от 1 до 50, реалистичное для описанной акции;
- minTotal — минимальная сумма заказа в рублях (целое) или null, если акция без порога;
- expiresAt — дата окончания "YYYY-MM-DD" или null, если акция бессрочная;
- label — короткая подпись акции по-русски, до 60 символов."""


class PromoSuggestInput(BaseModel):
    """Запрос админа на идею промокода: свободное описание акции."""

    prompt: str = Field(min_length=3, max_length=AI_GAME_PROMPT_MAX)


@app.post("/api/promos/ai-suggest")
def ai_suggest_promo(
    payload: PromoSuggestInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Идея промокода от нейросети: предзаполняет форму — создаёт админ."""
    connection = get_active_ai_connection(db)
    if connection is None:
        raise HTTPException(
            status_code=503,
            detail={"message": "Нейросеть не подключена — добавьте её в панели управления"},
        )
    messages = [
        {"role": "system", "content": AI_PROMO_SUGGEST_PROMPT},
        {"role": "system", "content": AI_FORMAT_RULE},
        {"role": "user", "content": payload.prompt.strip()},
    ]
    reply = request_ai_reply(connection, messages)
    try:
        data = extract_ai_json(reply)
    except ValueError as error:
        raise HTTPException(status_code=502, detail={"message": str(error)}) from None

    # Код: оставляем латиницу и цифры, короткие или пустые заменяем на свой вариант
    code = re.sub(r"[^A-Za-z0-9]", "", str(data.get("code") or "")).upper()[:20]
    if len(code) < 3:
        code = f"SALE{secrets.randbelow(900) + 100}"
    try:
        percent = int(round(float(str(data.get("percent", 0)).replace(",", "."))))
    except ValueError:
        percent = 0
    percent = max(1, min(int(PROMO_DISCOUNT_MAX * 100), percent))
    try:
        min_total = int(str(data.get("minTotal") or 0))
    except ValueError:
        min_total = None
    expires = re.search(r"\d{4}-\d{2}-\d{2}", str(data.get("expiresAt") or ""))
    return {
        "suggestion": {
            "code": code,
            "percent": percent,
            "minTotal": min_total if min_total and min_total > 0 else None,
            "expiresAt": expires.group(0) if expires else None,
            "label": strip_markdown(str(data.get("label") or ""))[:60],
        },
        "model": connection.model_id,
    }


@app.post("/api/chat/requests", status_code=201)
def create_chat_request(
    payload: ChatRequestInput,
    response: Response,
    user: User | None = Depends(get_optional_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Сообщение клиента, на которое скрипт не ответил — в очередь оператора."""
    text = payload.text.strip()
    if len(text) < 3:
        raise HTTPException(
            status_code=400,
            detail={"message": "Опишите вопрос подробнее — минимум 3 символа", "field": "text"},
        )
    guest_id = (payload.guestId or "").strip() or None
    if user is None and not guest_id:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Не удалось определить, кому отвечать — обновите страницу",
                "field": "text",
            },
        )

    order_code = (payload.orderCode or "").strip().upper() or None
    if order_code and not re.fullmatch(r"GG-\d{4,}", order_code):
        order_code = None

    # Одно открытое обращение на клиента: если он ещё раз просит оператора,
    # не плодим дубликаты в очереди, а обновляем текст уже существующего
    # обращения и отдаём клиенту тот же номер. Гостевое обращение (user_id
    # пуст) подхватываем и после входа в аккаунт, но чужой аккаунт с тем же
    # браузерным guest_id не трогаем.
    identity = []
    if user is not None:
        identity.append(ChatRequest.user_id == user.id)
    if guest_id:
        identity.append(
            and_(ChatRequest.user_id.is_(None), ChatRequest.guest_id == guest_id)
        )
    existing = (
        db.scalars(
            select(ChatRequest)
            .where(ChatRequest.status == "new", or_(*identity))
            .order_by(ChatRequest.created_at.desc())
        ).first()
        if identity
        else None
    )
    if existing is not None:
        changed = False
        if existing.text.strip() != text:
            existing.text = text
            changed = True
        if order_code and existing.order_code != order_code:
            existing.order_code = order_code
            changed = True
        if changed:
            existing.updated_at = utcnow()
            db.commit()
        response.status_code = 200
        return {"request": chat_to_dict(existing, for_staff=False)}

    chat = ChatRequest(
        code=unique_chat_code(db),
        user_id=user.id if user else None,
        guest_id=guest_id,
        name=(user.name if user else (payload.name or "").strip()),
        email=(user.email if user else ((payload.email or "").strip().lower() or None)),
        text=text,
        order_code=order_code,
    )
    db.add(chat)
    db.commit()
    return {"request": chat_to_dict(chat, for_staff=False)}


@app.get("/api/chat/mine")
def my_chat_requests(
    guestId: str | None = None,
    user: User | None = Depends(get_optional_user),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Свои обращения и ответы на них — клиент показывает их в чате."""
    guest_id = (guestId or "").strip() or None
    if user and guest_id:
        # Гость написал до входа в аккаунт — после входа видит оба потока
        query = select(ChatRequest).where(
            or_(ChatRequest.user_id == user.id, ChatRequest.guest_id == guest_id)
        )
    elif user:
        query = select(ChatRequest).where(ChatRequest.user_id == user.id)
    elif guest_id:
        query = select(ChatRequest).where(ChatRequest.guest_id == guest_id)
    else:
        return {"requests": []}
    rows = db.scalars(query.order_by(ChatRequest.created_at)).all()
    return {"requests": [chat_to_dict(row, for_staff=False) for row in rows]}


@app.get("/api/chat/requests")
def list_chat_requests(
    user: User = Depends(require_staff),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Очередь обращений: читает вся смена, отвечают операторы и админ."""
    rows = db.scalars(select(ChatRequest).order_by(ChatRequest.created_at.desc())).all()
    return {"requests": [chat_to_dict(row) for row in rows]}


@app.patch("/api/chat/requests/{code}")
def reply_chat_request(
    code: str,
    payload: ChatReplyInput,
    user: User = Depends(require_support),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Ответ оператора: клиент получит его в чате при следующем опросе."""
    chat = db.scalar(select(ChatRequest).where(ChatRequest.code == code))
    if chat is None:
        raise HTTPException(status_code=404, detail={"message": "Обращение не найдено"})

    reply = payload.reply.strip()
    if payload.status == "answered" and not reply:
        raise HTTPException(
            status_code=400,
            detail={"message": "Введите текст ответа", "field": "reply"},
        )

    now = utcnow()
    chat.status = payload.status
    if reply:
        chat.reply_text = reply
        chat.replied_by_id = user.id
        chat.replied_by_name = user.name
        chat.replied_at = now
    chat.updated_at = now
    db.commit()
    return {"request": chat_to_dict(chat)}


def seed_catalog(db: DBSession) -> None:
    """Переносит каталог из shared/catalog.json в БД.

    При первом запуске создаёт все игры, при следующих — добавляет новые
    игры, подставляет обложки, если у существующей записи картинки ещё нет,
    и дополняет состав существующих игр товарами из сида (например DLC),
    не трогая уже существующие цены. Правки админа и заказы не затрагиваются.
    """
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        data = json.load(catalog_file)
    games = data.get("games", [])
    existing = {game.id: game for game in db.scalars(select(Game)).all()}
    added = 0
    products_added = 0
    images_updated = 0
    genres_updated = 0
    years_updated = 0
    for position, game_data in enumerate(games):
        game = existing.get(game_data["id"])
        if game is not None:
            image = game_data.get("image", "")
            if image and not game.image:
                game.image = image
                images_updated += 1
            # Игры из старой БД получили колонку genres_json пустой — один раз
            # заполняем жанры из сида, не трогая уже заданные значения
            seed_genres = game_data.get("genres") or (
                [game_data["category"]] if game_data.get("category") else []
            )
            if seed_genres and game.genres_json.strip() in ("", "[]", "null"):
                game.genres_json = json.dumps(seed_genres, ensure_ascii=False)
                genres_updated += 1
            # Год выхода из сида заполняем только если в БД он ещё не задан
            if game.release_year is None and game_data.get("releaseYear"):
                game.release_year = int(game_data["releaseYear"])
                years_updated += 1
            # Дополняем состав существующей игры товарами из сида (например DLC):
            # новые товары добавляем, существующие — не перезаписываем
            known_product_ids = {product.id for product in game.products}
            for product_data in game_data.get("products", []):
                if product_data["id"] in known_product_ids:
                    continue
                game.products.append(
                    Product(
                        id=product_data["id"],
                        game_id=game.id,
                        type=product_data.get("type", "currency"),
                        amount=product_data.get("amount"),
                        label=product_data.get("label"),
                        price=product_data.get("price", 0),
                        old_price=product_data.get("oldPrice"),
                        bonus=product_data.get("bonus"),
                        popular=bool(product_data.get("popular")),
                        position=len(known_product_ids),
                    )
                )
                known_product_ids.add(product_data["id"])
                products_added += 1
            continue
        category = game_data.get("category", "")
        genres = game_data.get("genres") or ([category] if category else [])
        game = Game(
            id=game_data["id"],
            image=game_data.get("image", ""),
            title=game_data["title"],
            currency=game_data.get("currency", ""),
            emoji=game_data.get("emoji", ""),
            category=category,
            genres_json=json.dumps(genres, ensure_ascii=False),
            release_year=game_data.get("releaseYear"),
            platform=game_data.get("platform", ""),
            delivery=game_data.get("delivery", ""),
            rating=game_data.get("rating", 5.0),
            reviews=game_data.get("reviews", 0),
            accent_json=json.dumps(
                game_data.get("accent") or ["#8b5cf6", "#22d3ee"], ensure_ascii=False
            ),
            description=game_data.get("description", ""),
            features_json=json.dumps(game_data.get("features") or [], ensure_ascii=False),
            position=position,
        )
        for product_position, product_data in enumerate(game_data.get("products", [])):
            game.products.append(
                Product(
                    id=product_data["id"],
                    game_id=game.id,
                    type=product_data.get("type", "currency"),
                    amount=product_data.get("amount"),
                    label=product_data.get("label"),
                    price=product_data.get("price", 0),
                    old_price=product_data.get("oldPrice"),
                    bonus=product_data.get("bonus"),
                    popular=bool(product_data.get("popular")),
                    position=product_position,
                )
            )
        db.add(game)
        existing[game_data["id"]] = game
        added += 1
    if added or products_added or images_updated or genres_updated or years_updated:
        db.commit()
        product_count = db.scalar(select(func.count()).select_from(Product))
        changes = []
        if added:
            changes.append(f"добавлено {added} игр")
        if products_added:
            changes.append(f"товаров {products_added}")
        if images_updated:
            changes.append(f"обложек {images_updated}")
        if genres_updated:
            changes.append(f"жанров у {genres_updated} игр")
        if years_updated:
            changes.append(f"годов выхода у {years_updated} игр")
        print(
            f"Каталог синхронизирован: {', '.join(changes)}; "
            f"всего {len(existing)} игр и {product_count} товаров"
        )


def ensure_game_columns() -> None:
    """Добавляет genres_json в уже существующую таблицу games (SQLite)."""
    with engine.begin() as connection:
        columns = {
            row[1] for row in connection.exec_driver_sql("PRAGMA table_info(games)")
        }
        if "genres_json" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE games ADD COLUMN genres_json TEXT NOT NULL DEFAULT '[]'"
            )
            print("Добавлено поле genres_json в таблицу games")
        if "created_at" not in columns:
            connection.exec_driver_sql("ALTER TABLE games ADD COLUMN created_at DATETIME")
            print("Добавлено поле created_at в таблицу games")
        if "release_year" not in columns:
            connection.exec_driver_sql("ALTER TABLE games ADD COLUMN release_year INTEGER")
            print("Добавлено поле release_year в таблицу games")
        if "release_status" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE games ADD COLUMN release_status TEXT NOT NULL DEFAULT 'released'"
            )
            print("Добавлено поле release_status в таблицу games")
        if "wallpaper" not in columns:
            connection.exec_driver_sql("ALTER TABLE games ADD COLUMN wallpaper TEXT NOT NULL DEFAULT ''")
            print("Добавлено поле wallpaper в таблицу games")
        if "wallpaper_focus" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE games ADD COLUMN wallpaper_focus TEXT NOT NULL DEFAULT '50% 50%'"
            )
            print("Добавлено поле wallpaper_focus в таблицу games")
        product_columns = {
            row[1] for row in connection.exec_driver_sql("PRAGMA table_info(products)")
        }
        if "image" not in product_columns:
            connection.exec_driver_sql("ALTER TABLE products ADD COLUMN image TEXT NOT NULL DEFAULT ''")
            print("Добавлено поле image в таблицу products")
        if "discount" not in product_columns:
            connection.exec_driver_sql("ALTER TABLE products ADD COLUMN discount INTEGER NOT NULL DEFAULT 0")
            print("Добавлено поле discount в таблицу products")


def ensure_ai_prompt_column() -> None:
    """Добавляет prompt в уже существующую таблицу ai_connections (SQLite).

    Base.metadata.create_all создаёт только недостающие таблицы, но не меняет
    старые. Поэтому после обновления кода колонку добавляем отдельно.
    """
    with engine.begin() as connection:
        columns = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA table_info(ai_connections)")
        }
        if "prompt" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE ai_connections ADD COLUMN prompt TEXT NOT NULL DEFAULT ''"
            )
            print("Добавлено поле prompt в таблицу ai_connections")


def ensure_user_columns() -> None:
    """Добавляет новые колонки в существующую таблицу users (SQLite)."""
    with engine.begin() as connection:
        columns = {
            row[1] for row in connection.exec_driver_sql("PRAGMA table_info(users)")
        }
        if "loyalty_points" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN loyalty_points INTEGER NOT NULL DEFAULT 0"
            )
            print("Добавлено поле loyalty_points в таблицу users")
        if "email_verified" not in columns:
            # Существующие аккаунты (сид и демо-клиенты) уже проверены временем:
            # подтверждение e-mail обязательно только для новых регистраций
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 1"
            )
            print("Добавлено поле email_verified в таблицу users")
        if "totp_secret" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN totp_secret VARCHAR(64)"
            )
            print("Добавлено поле totp_secret в таблицу users")
        if "totp_enabled" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT 0"
            )
            print("Добавлено поле totp_enabled в таблицу users")


def ensure_order_columns() -> None:
    """Добавляет новые колонки в существующую таблицу orders (SQLite)."""
    with engine.begin() as connection:
        columns = {
            row[1] for row in connection.exec_driver_sql("PRAGMA table_info(orders)")
        }
        if "keys_emailed_at" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE orders ADD COLUMN keys_emailed_at DATETIME"
            )
            print("Добавлено поле keys_emailed_at в таблицу orders")
        if "loyalty_earned" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE orders ADD COLUMN loyalty_earned INTEGER NOT NULL DEFAULT 0"
            )
            print("Добавлено поле loyalty_earned в таблицу orders")
        if "loyalty_percent" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE orders ADD COLUMN loyalty_percent INTEGER NOT NULL DEFAULT 0"
            )
            print("Добавлено поле loyalty_percent в таблицу orders")


def ensure_product_columns() -> None:
    """Добавляет paused в уже существующую таблицу products (SQLite)."""
    with engine.begin() as connection:
        columns = {
            row[1] for row in connection.exec_driver_sql("PRAGMA table_info(products)")
        }
        if columns and "paused" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE products ADD COLUMN paused BOOLEAN NOT NULL DEFAULT 0"
            )
            print("Добавлено поле paused в таблицу products")


def ensure_reviews_schema() -> None:
    """Приводит таблицу reviews к новой схеме (SQLite).

    Отзывы для витрины могут существовать без заказа и пользователя, поэтому
    order_id и user_id стали необязательными, а игра хранится в game_title.
    SQLite не умеет менять NOT NULL на лету — пересобираем таблицу с переносом
    данных.
    """
    with engine.begin() as connection:
        tables = {
            row[0]
            for row in connection.exec_driver_sql(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        if "reviews" not in tables:
            return

        # Подбираем строки, если прошлая миграция прервалась на середине
        if "reviews_old" in tables:
            old_columns = {
                row[1]
                for row in connection.exec_driver_sql("PRAGMA table_info(reviews_old)")
            }
            copied = [
                "order_id",
                "user_id",
                "author_name",
                "rating",
                "text",
                "created_at",
            ]
            if "game_title" in old_columns:
                copied.append("game_title")
            names = ", ".join(copied)
            connection.exec_driver_sql(
                f"INSERT OR IGNORE INTO reviews ({names}) "
                f"SELECT {names} FROM reviews_old"
            )
            connection.exec_driver_sql("DROP TABLE reviews_old")
            tables.discard("reviews_old")

        info = connection.exec_driver_sql("PRAGMA table_info(reviews)").fetchall()
        columns = {row[1]: row for row in info}
        # Скрытие отзывов: колонка для модерации добавляется без пересборки
        if "hidden" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE reviews ADD COLUMN hidden BOOLEAN NOT NULL DEFAULT 0"
            )
            print("Добавлено поле hidden в таблицу reviews")
        order_required = columns["order_id"][3] == 1
        user_required = columns["user_id"][3] == 1
        if "game_title" not in columns or order_required or user_required:
            # Индексы старой таблицы перекрывают имена новых — убираем заранее
            connection.exec_driver_sql("DROP INDEX IF EXISTS ix_reviews_order_id")
            connection.exec_driver_sql("DROP INDEX IF EXISTS ix_reviews_user_id")
            connection.exec_driver_sql("ALTER TABLE reviews RENAME TO reviews_rebuild")
            # create() создаёт и индексы, включая уникальный по order_id
            Review.__table__.create(connection)
            copied = [
                "id",
                "order_id",
                "user_id",
                "author_name",
                "rating",
                "text",
                "created_at",
            ]
            if "game_title" in columns:
                copied.append("game_title")
            if "hidden" in columns:
                copied.append("hidden")
            names = ", ".join(copied)
            connection.exec_driver_sql(
                f"INSERT INTO reviews ({names}) SELECT {names} FROM reviews_rebuild"
            )
            connection.exec_driver_sql("DROP TABLE reviews_rebuild")
            print("Таблица reviews обновлена: отзывы могут быть без заказа")

        # Индексы могли не создаться при прерванной миграции
        indexes = {
            row[0]
            for row in connection.exec_driver_sql(
                "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='reviews'"
            )
        }
        if "ix_reviews_order_id" not in indexes:
            connection.exec_driver_sql(
                "CREATE UNIQUE INDEX ix_reviews_order_id ON reviews (order_id)"
            )
        if "ix_reviews_user_id" not in indexes:
            connection.exec_driver_sql(
                "CREATE INDEX ix_reviews_user_id ON reviews (user_id)"
            )


def seed() -> None:
    if os.environ.get("GGVAULT_FRESH_DB") == "1":
        # e2e: начинаем с пустой базы. Удаляем файлы прошлого прогона здесь,
        # при старте сервера, — это последний безопасный момент. Очистка в
        # playwright.config/globalSetup не подходит: она выполняется после
        # поднятия webServer и стирает уже засеянную базу (на Linux файлы
        # удаляются даже при открытых дескрипторах, на Windows — блокируются).
        for suffix in ("", "-wal", "-shm"):
            try:
                Path(str(DB_PATH) + suffix).unlink(missing_ok=True)
            except OSError:
                pass
    Base.metadata.create_all(engine)
    ensure_game_columns()
    ensure_ai_prompt_column()
    ensure_user_columns()
    ensure_order_columns()
    ensure_product_columns()
    ensure_reviews_schema()
    with SessionLocal() as db:
        seed_catalog(db)
        if not db.scalar(select(User).limit(1)):
            for name, email, password, role, title, color in STAFF_SEED:
                db.add(
                    User(
                        name=name,
                        email=email,
                        password_hash=hash_password(password),
                        role=role,
                        title=title,
                        color=color,
                    )
                )
            db.add(
                User(
                    name="Алиса Кузнецова",
                    email="alice@example.com",
                    password_hash=hash_password(_DEMO_CLIENT_PASSWORD),
                    role="user",
                )
            )
            db.commit()
            print("База заполнена: 4 сотрудника, 1 демо-клиент")
            if not (os.environ.get("GGVAULT_DEMO_STAFF_PASSWORD") or "").strip():
                print(f"  Пароль сотрудников (admin@ggvault.ru и др.): {_DEMO_STAFF_PASSWORD}")
            if not (os.environ.get("GGVAULT_DEMO_CLIENT_PASSWORD") or "").strip():
                print(f"  Пароль клиента (alice@example.com): {_DEMO_CLIENT_PASSWORD}")
        # Демо-исполнитель прокачки добавляется идемпотентно — база могла быть создана раньше
        if not db.scalar(select(User).where(User.email == BOOSTER_EMAIL)):
            db.add(
                User(
                    name="Тимур Гусев",
                    email=BOOSTER_EMAIL,
                    password_hash=hash_password(_DEMO_BOOSTER_PASSWORD),
                    role="booster",
                    title="Исполнитель · Прокачка аккаунтов",
                    color="#f472b6",
                )
            )
            db.commit()
            print(f"Добавлен демо-исполнитель: {BOOSTER_EMAIL} / {_DEMO_BOOSTER_PASSWORD}")
