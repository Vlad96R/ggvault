"""GGVAULT API: авторизация, заказы и сотрудники.

Запуск: python -m uvicorn server.main:app --reload --port 8000
Документация: http://127.0.0.1:8000/docs
"""
import base64
import json
import math
import re
import random
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from typing import Annotated, Any
from urllib import error as urllib_error
from urllib import request as urllib_request

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import and_, func, or_, select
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
from .database import Base, SessionLocal, engine, get_db
from .models import (
    AiConnection,
    ChatRequest,
    Game,
    Order,
    OrderItem,
    PaymentMethod,
    Product,
    Session,
    User,
    utcnow,
)
from .ratelimit import BodySizeLimitMiddleware, RateLimitMiddleware
from .security import create_token, hash_password, verify_password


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

# Сидированные аккаунты сотрудников: [name, email, password, role, title, color]
STAFF_SEED = [
    ("Владислав Орлов", "admin@ggvault.ru", "admin2026", "admin", "Старший администратор", "#a78bfa"),
    ("Анна Соколова", "anna@ggvault.ru", "anna2026", "operator", "Оператор поддержки", "#22d3ee"),
    ("Максим Лебедев", "maksim@ggvault.ru", "maksim2026", "operator", "Оператор поддержки", "#34d399"),
    ("Ирина Морозова", "irina@ggvault.ru", "irina2026", "operator", "Оператор поддержки", "#fbbf24"),
]


# ---------- Pydantic-схемы ----------

class RegisterInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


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
    action: str | None = None
    # Причина отказа — заполняется сотрудником при отклонении заявки на возврат.
    rejectReasonId: str | None = Field(default=None, max_length=60)
    rejectComment: str = Field(default="", max_length=RETURN_COMMENT_MAX)
    # Скриншоты выполнения (data URL) — обязательны при завершении прокачки.
    screenshots: list[str] | None = Field(default=None, max_length=SCREENSHOT_MAX_COUNT)


class OrderReturnInput(BaseModel):
    reasonId: str = Field(max_length=60)
    comment: str = Field(default="", max_length=RETURN_COMMENT_MAX)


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


def product_to_dict(product: Product) -> dict[str, Any]:
    """dict товара в формате каталога: ключи совпадают с JSON-сидом."""
    result: dict[str, Any] = {"id": product.id, "type": product.type}
    if product.type == "currency":
        result["amount"] = product.amount or 0
        if product.bonus:
            result["bonus"] = product.bonus
    if product.label:
        result["label"] = product.label
    result["price"] = product.price
    if product.old_price:
        result["oldPrice"] = product.old_price
    if product.popular:
        result["popular"] = True
    return result


def game_to_dict(game: Game) -> dict[str, Any]:
    return {
        "id": game.id,
        "image": game.image,
        "title": game.title,
        "currency": game.currency,
        "emoji": game.emoji,
        "category": game.category,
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
    type: str = Field(pattern="^(currency|subscription|skin|boost|key)$")
    amount: int | None = Field(default=None, ge=1, le=AMOUNT_MAX)
    label: str | None = Field(default=None, max_length=120)
    price: int = Field(ge=1, le=PRICE_MAX)
    oldPrice: int | None = Field(default=None, ge=1, le=PRICE_MAX)
    bonus: int | None = Field(default=None, ge=0, le=AMOUNT_MAX)
    popular: bool = False

    @model_validator(mode="after")
    def check_kind_fields(self) -> "ProductInput":
        if self.type == "currency" and self.amount is None:
            raise ValueError("Для валюты укажите количество")
        if self.type != "currency" and not (self.label or "").strip():
            raise ValueError("Для подписки, скина или прокачки укажите название")
        if self.oldPrice is not None and self.oldPrice <= self.price:
            raise ValueError("Старая цена должна быть выше новой")
        return self


class GameCreateInput(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    emoji: str = Field(default="🎮", max_length=8)
    currency: str = Field(min_length=1, max_length=30)
    category: str = Field(min_length=1, max_length=40)
    platform: str = Field(default="", max_length=80)
    delivery: str = Field(default="1–3 мин", max_length=40)
    description: str = Field(default="", max_length=500)
    features: list[Annotated[str, Field(min_length=1, max_length=FEATURE_MAX)]] = Field(
        default_factory=list, max_length=5
    )
    accentA: str = Field(default="#8b5cf6", pattern="^#[0-9a-fA-F]{6}$")
    accentB: str = Field(default="#22d3ee", pattern="^#[0-9a-fA-F]{6}$")
    # Игра без товаров выглядела бы в каталоге пустой карточкой — минимум один стартовый
    products: list[ProductInput] = Field(min_length=1, max_length=10)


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
    """Изменение подключения: выбор активной нейросети и/или её промпта."""

    isActive: bool | None = None
    prompt: str | None = Field(default=None, max_length=AI_PROMPT_MAX)


# ---------- Вспомогательное ----------

def user_to_dict(user: User) -> dict:
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "title": user.title,
        "color": user.color,
    }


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
    return {
        "id": order.code,
        "createdAt": order.created_at.isoformat(),
        "updatedAt": order.updated_at.isoformat(),
        "items": [item_to_dict(item) for item in order.items],
        "subtotal": order.subtotal,
        "discount": order.discount,
        "total": order.total,
        "promo": order.promo,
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

AI_ORDER_STATUS_LABELS = {
    "processing": "в обработке",
    "working": "в работе",
    "delivered": "доставлен",
    "cancelled": "отменён",
    "return_requested": "запрошен возврат",
    "returned": "возвращён",
}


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
        {"role": "system", "content": system_prompt.strip() or AI_SUPPORT_PROMPT}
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


def request_ai_reply(connection: AiConnection, messages: list[dict[str, str]]) -> str:
    """Запрос к OpenAI-совместимому API. Ключ остаётся на сервере."""
    url = connection.base_url.rstrip("/")
    if not url.endswith("/chat/completions"):
        url = f"{url}/chat/completions"

    body = json.dumps(
        {
            "model": connection.model_id,
            "messages": messages,
            "temperature": 0.3,
            "max_tokens": AI_MAX_TOKENS,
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
        with urllib_request.urlopen(request, timeout=AI_REQUEST_TIMEOUT) as response:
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
    return content[:AI_REPLY_MAX]


# ---------- Маршруты ----------

@app.post("/api/register", status_code=201)
def register(payload: RegisterInput, db: DBSession = Depends(get_db)) -> dict[str, Any]:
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
    )
    db.add(user)
    db.commit()
    token = make_session(db, user)
    return {"token": token, "user": user_to_dict(user)}


@app.post("/api/login")
def login(payload: LoginInput, db: DBSession = Depends(get_db)) -> dict[str, Any]:
    email = payload.email.lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise HTTPException(
            status_code=404,
            detail={"message": "Аккаунт с такой почтой не найден", "field": "email"},
        )
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=401,
            detail={"message": "Неверный пароль", "field": "password"},
        )
    token = make_session(db, user)
    return {"token": token, "user": user_to_dict(user)}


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
    return {"order": order_to_dict(order)}


@app.post("/api/orders", status_code=201)
def create_order(
    payload: OrderCreateInput,
    user: User = Depends(get_current_user),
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
        price = product.price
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
    now = datetime.now(timezone.utc)
    order = Order(
        code=unique_order_code(db),
        user_id=user.id,
        nickname=payload.nickname.strip(),
        email=payload.email.lower(),
        comment=payload.comment,
        payment_method=payload.paymentMethod,
        subtotal=subtotal,
        discount=discount,
        total=subtotal - discount,
        promo=promo_code,
        status="processing",
        created_at=now,
        updated_at=now,
    )
    order.add_history(
        {
            "at": now.isoformat(),
            "by": user.name,
            "role": user.role,
            "action": "created",
            "status": "processing",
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
    db.commit()
    return {"order": order_to_dict(order)}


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


# ---------- Каталог в БД ----------

@app.get("/api/catalog")
def get_catalog(db: DBSession = Depends(get_db)) -> dict:
    """Каталог игр и товаров из БД — публичный, без авторизации."""
    games = db.scalars(select(Game).order_by(Game.position)).all()
    return {"games": [game_to_dict(game) for game in games]}


@app.post("/api/games", status_code=201)
def create_game(
    payload: GameCreateInput,
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Новая игра каталога; игра и товары сохраняются в БД."""
    game = Game(
        id=unique_game_id_db(db, payload.title.strip()),
        image="",
        title=payload.title.strip(),
        currency=payload.currency.strip(),
        emoji=payload.emoji.strip() or "🎮",
        category=payload.category.strip(),
        platform=payload.platform.strip(),
        delivery=payload.delivery.strip() or "1–3 мин",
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
                bonus=item.bonus if item.type == "currency" else None,
                popular=item.popular,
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
    user: User = Depends(require_admin),
    db: DBSession = Depends(get_db),
) -> dict[str, Any]:
    """Новый товар в существующей игре каталога."""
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
        bonus=payload.bonus if payload.type == "currency" else None,
        popular=payload.popular,
        position=len(game.products),
    )
    db.add(product)
    db.commit()
    return {"gameId": game_id, "product": product_to_dict(product)}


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
    игры и подставляет обложки, если у существующей записи картинки ещё нет.
    Правки админа и заказы не затрагиваются.
    """
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        data = json.load(catalog_file)
    games = data.get("games", [])
    existing = {game.id: game for game in db.scalars(select(Game)).all()}
    added = 0
    images_updated = 0
    for position, game_data in enumerate(games):
        game = existing.get(game_data["id"])
        if game is not None:
            image = game_data.get("image", "")
            if image and not game.image:
                game.image = image
                images_updated += 1
            continue
        game = Game(
            id=game_data["id"],
            image=game_data.get("image", ""),
            title=game_data["title"],
            currency=game_data.get("currency", ""),
            emoji=game_data.get("emoji", ""),
            category=game_data.get("category", ""),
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
    if added or images_updated:
        db.commit()
        product_count = db.scalar(select(func.count()).select_from(Product))
        changes = []
        if added:
            changes.append(f"добавлено {added} игр")
        if images_updated:
            changes.append(f"обложек {images_updated}")
        print(
            f"Каталог синхронизирован: {', '.join(changes)}; "
            f"всего {len(existing)} игр и {product_count} товаров"
        )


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


def seed() -> None:
    Base.metadata.create_all(engine)
    ensure_ai_prompt_column()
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
                    password_hash=hash_password("alice2026"),
                    role="user",
                )
            )
            db.commit()
            print("База заполнена: 4 сотрудника, 1 демо-клиент")
        # Демо-исполнитель прокачки добавляется идемпотентно — база могла быть создана раньше
        if not db.scalar(select(User).where(User.email == BOOSTER_EMAIL)):
            db.add(
                User(
                    name="Тимур Гусев",
                    email=BOOSTER_EMAIL,
                    password_hash=hash_password("booster2026"),
                    role="booster",
                    title="Исполнитель · Прокачка аккаунтов",
                    color="#f472b6",
                )
            )
            db.commit()
            print("Добавлен демо-исполнитель: booster@ggvault.ru / booster2026")
