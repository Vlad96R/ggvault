"""ORM-модели: пользователи (user/operator/admin/booster), сессии, заказы и каталог."""
import json
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(180), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="user")  # user | operator | admin | booster
    title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    color: Mapped[str | None] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Баллы лояльности (1 балл = 1 ₽), начисляются за покупки
    loyalty_points: Mapped[int] = mapped_column(Integer, default=0)
    # Подтверждение e-mail: код из письма при регистрации. Старые аккаунты
    # (сид сотрудников и демо-клиенты) помечены подтверждёнными миграцией.
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    # Двухфакторная защита: секрет TOTP появляется при настройке, включается
    # после первого верного кода из приложения-аутентификатора
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False)

    orders: Mapped[list["Order"]] = relationship(
        back_populates="user", foreign_keys="Order.user_id"
    )
    sessions: Mapped[list["Session"]] = relationship(back_populates="user", cascade="all, delete")
    payment_methods: Mapped[list["PaymentMethod"]] = relationship(
        back_populates="user", cascade="all, delete"
    )


class Session(Base):
    __tablename__ = "sessions"

    token: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="sessions")


class EmailCode(Base):
    """Одноразовый 6-значный код подтверждения e-mail (хранится хешем)."""

    __tablename__ = "email_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(180), index=True)
    code_hash: Mapped[str] = mapped_column(String(80))
    purpose: Mapped[str] = mapped_column(String(20), default="verify")  # verify | ...
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class LoginChallenge(Base):
    """Промежуточный токен между паролем и вторым фактором (2FA) при входе."""

    __tablename__ = "login_challenges"

    token: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class BackupCode(Base):
    """Одноразовый резервный код 2FA на случай потери аутентификатора."""

    __tablename__ = "backup_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    code_hash: Mapped[str] = mapped_column(String(80))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CaptchaChallenge(Base):
    """Математическая капча: вопрос отдаётся клиенту, ответ ждём хешем."""

    __tablename__ = "captcha_challenges"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PaymentMethod(Base):
    """Сохранённый способ оплаты. Полный номер карты не хранится — только last4."""

    __tablename__ = "payment_methods"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    type: Mapped[str] = mapped_column(String(20))  # card | crypto
    label: Mapped[str] = mapped_column(String(120))
    holder: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last4: Mapped[str | None] = mapped_column(String(4), nullable=True)
    expiry: Mapped[str | None] = mapped_column(String(5), nullable=True)  # ММ/ГГ
    wallet: Mapped[str | None] = mapped_column(String(255), nullable=True)
    network: Mapped[str | None] = mapped_column(String(20), nullable=True)  # TRC-20 | ERC-20 | BTC | TON
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="payment_methods")


class AiConnection(Base):
    """Подключение к API языковой модели, добавленное администратором.

    api_key хранится на сервере и никогда не отдаётся клиенту целиком:
    в ответах API видна только маска из последних символов.
    """

    __tablename__ = "ai_connections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    base_url: Mapped[str] = mapped_column(String(255))
    model_id: Mapped[str] = mapped_column(String(120))
    api_key: Mapped[str] = mapped_column(String(512))
    # Системная инструкция для модели. Пусто — используется стандартный промпт
    # поддержки из server/main.py.
    prompt: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Review(Base):
    """Отзыв клиента на заказ. Один заказ — один отзыв, только после доставки.

    У отзывов, сгенерированных для витрины (демо-контент), заказа нет:
    order_id и user_id пусты, а игра указана в game_title.
    """

    __tablename__ = "reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id"), unique=True, index=True, nullable=True
    )
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), index=True, nullable=True
    )
    # Игра для отзывов без заказа: в витрине показывается вместо состава заказа
    game_title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    author_name: Mapped[str] = mapped_column(String(120), default="")
    rating: Mapped[int] = mapped_column(Integer, default=5)
    text: Mapped[str] = mapped_column(Text, default="")
    # Скрытый модератором отзыв (например, по вердикту нейросети) не виден на витрине
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    order: Mapped["Order | None"] = relationship(back_populates="review")


class Favorite(Base):
    """Избранная игра клиента. Одна игра — один раз на пользователя."""

    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "game_id", name="uq_favorite_user_game"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # Идентификатор игры из каталога (строка, как в shared/catalog.json)
    game_id: Mapped[str] = mapped_column(String(80), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ChatRequest(Base):
    """Обращение из чата поддержки, которое скрипт не смог закрыть сам.

    Такие сообщения ждут оператора: он отвечает из центра заказов, а ответ
    клиент получает при опросе /api/chat/mine. Гость опознаётся по guest_id
    из localStorage, авторизованный клиент — по user_id.
    """

    __tablename__ = "chat_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)  # CH-123456
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True, index=True
    )
    guest_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    name: Mapped[str] = mapped_column(String(120), default="")
    email: Mapped[str | None] = mapped_column(String(180), nullable=True)
    text: Mapped[str] = mapped_column(Text, default="")
    order_code: Mapped[str | None] = mapped_column(String(20), nullable=True)

    status: Mapped[str] = mapped_column(String(20), default="new", index=True)  # new | answered
    reply_text: Mapped[str] = mapped_column(Text, default="")
    replied_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    replied_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)  # GG-61047786
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)

    nickname: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(180))
    comment: Mapped[str] = mapped_column(Text, default="")
    payment_method: Mapped[str] = mapped_column(String(40), default="card")

    subtotal: Mapped[int] = mapped_column(Integer, default=0)
    discount: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer, default=0)
    promo: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # Программа лояльности: начисленные баллы (1 балл = 1 ₽) и процент
    loyalty_earned: Mapped[int] = mapped_column(Integer, default=0)
    loyalty_percent: Mapped[int] = mapped_column(Integer, default=0)

    status: Mapped[str] = mapped_column(String(20), default="processing", index=True)
    assigned_to: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    assigned_name: Mapped[str | None] = mapped_column(String(120), nullable=True)

    # история изменений: [{at, by, role, action, status}]
    history_json: Mapped[str] = mapped_column(Text, default="[]")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Когда клиенту ушли ключи активации по e-mail (автовыдача или доставка
    # смешанного заказа): письмо отправляется один раз
    keys_emailed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    user: Mapped[User | None] = relationship(foreign_keys=[user_id])
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )
    review: Mapped["Review | None"] = relationship(
        back_populates="order", uselist=False, cascade="all, delete-orphan"
    )

    @property
    def history(self) -> list[dict]:
        try:
            return json.loads(self.history_json)
        except (TypeError, ValueError):
            return []

    def add_history(self, entry: dict) -> None:
        events = self.history
        events.append(entry)
        self.history_json = json.dumps(events, ensure_ascii=False)


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)

    game_id: Mapped[str] = mapped_column(String(60))
    product_id: Mapped[str] = mapped_column(String(60))
    game_title: Mapped[str] = mapped_column(String(120))
    emoji: Mapped[str] = mapped_column(String(10), default="")
    image: Mapped[str | None] = mapped_column(String(255), nullable=True)
    accent: Mapped[str | None] = mapped_column(String(40), nullable=True)
    currency: Mapped[str] = mapped_column(String(40), default="")
    type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    amount: Mapped[int | None] = mapped_column(Integer, nullable=True)
    price: Mapped[int] = mapped_column(Integer, default=0)
    qty: Mapped[int] = mapped_column(Integer, default=1)

    order: Mapped[Order] = relationship(back_populates="items")
    keys: Mapped[list["OrderKey"]] = relationship(
        back_populates="item", cascade="all, delete-orphan", order_by="OrderKey.id"
    )


class OrderKey(Base):
    """Лицензионный ключ, выданный по единице товара типа key."""

    __tablename__ = "order_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    order_item_id: Mapped[int] = mapped_column(ForeignKey("order_items.id"), index=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    item: Mapped[OrderItem] = relationship(back_populates="keys")


class KeyStock(Base):
    """Пул CD-ключей, загруженных исполнителем для конкретной игры.

    Свободный ключ (used_at пуст) автоматически уходит покупателю при
    оформлении заказа на ключ этой игры; после выдачи помечается used_at
    и ссылкой на заказ.
    """

    __tablename__ = "key_stock"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    game_id: Mapped[str] = mapped_column(ForeignKey("games.id"), index=True)
    code: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    added_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    added_by_name: Mapped[str] = mapped_column(String(120), default="")
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EmailMessage(Base):
    """Журнал исходящих писем.

    Если SMTP настроен (переменные GGVAULT_SMTP_*), письмо сразу уходит
    адресату и получает статус sent. Без настроек письмо остаётся в журнале
    со статусом queued — удобно для демо и проверок.
    """

    __tablename__ = "email_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    to: Mapped[str] = mapped_column(String(180), index=True)
    subject: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued | sent | failed
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Game(Base):
    """Игра каталога. Товары (products) — дочерние записи.

    id — человекочитаемый slug из JSON-сида ("fortnite"); корзина строит
    ключ позиции как "gameId:productId", поэтому формат id менять нельзя.
    """

    __tablename__ = "games"

    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    image: Mapped[str] = mapped_column(String(255), default="")
    # обои игры (фон страницы игры) — data URL после сжатия на клиенте
    wallpaper: Mapped[str] = mapped_column(Text, default="")
    # фокус обрезки обоев: CSS background-position ("50% 50%" — центр)
    wallpaper_focus: Mapped[str] = mapped_column(String(20), default="50% 50%")
    title: Mapped[str] = mapped_column(String(120))
    currency: Mapped[str] = mapped_column(String(40), default="")
    emoji: Mapped[str] = mapped_column(String(10), default="")
    category: Mapped[str] = mapped_column(String(40), default="")
    # жанры игры: JSON-список строк ("RPG", "Экшн", "MMO"...); category —
    # основной жанр для совместимости со старыми данными и карточками
    genres_json: Mapped[str] = mapped_column(Text, default="[]")
    platform: Mapped[str] = mapped_column(String(80), default="")
    delivery: Mapped[str] = mapped_column(String(40), default="")
    rating: Mapped[float] = mapped_column(Float, default=5.0)
    reviews: Mapped[int] = mapped_column(Integer, default=0)
    # accent — список из двух цветов ["#...", "#..."], features — список строк:
    # обе структуры хранятся JSON-строкой, как history у заказа
    accent_json: Mapped[str] = mapped_column(Text, default='["#8b5cf6", "#22d3ee"]')
    description: Mapped[str] = mapped_column(Text, default="")
    features_json: Mapped[str] = mapped_column(Text, default="[]")
    # порядок игры в каталоге (как в JSON-сиде)
    position: Mapped[int] = mapped_column(Integer, default=0)
    # когда игра добавлена в каталог (для сортировки «Сначала новые»)
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=utcnow
    )
    # год выхода игры (для фильтра по годам)
    release_year: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)
    # статус релиза: released — вышла, preorder — предзаказ (ещё не вышла)
    release_status: Mapped[str] = mapped_column(String(20), default="released")

    products: Mapped[list["Product"]] = relationship(
        back_populates="game", cascade="all, delete-orphan", order_by="Product.position"
    )

    @property
    def accent(self) -> list[str]:
        try:
            accent = json.loads(self.accent_json)
        except (TypeError, ValueError):
            accent = None
        return accent if isinstance(accent, list) and len(accent) >= 2 else ["#8b5cf6", "#22d3ee"]

    @property
    def features(self) -> list[str]:
        try:
            return json.loads(self.features_json)
        except (TypeError, ValueError):
            return []

    @property
    def genres(self) -> list[str]:
        try:
            genres = json.loads(self.genres_json)
        except (TypeError, ValueError):
            genres = []
        if not isinstance(genres, list) or not genres:
            genres = [self.category] if self.category else []
        return [genre for genre in genres if isinstance(genre, str) and genre]


class SiteSetting(Base):
    """Простая настройка сайта «ключ — значение», меняется администратором."""

    __tablename__ = "site_settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


class Product(Base):
    """Товар игры каталога: валюта, подписка, скин или прокачка."""

    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    game_id: Mapped[str] = mapped_column(ForeignKey("games.id"), index=True)

    type: Mapped[str] = mapped_column(String(20), default="currency")
    amount: Mapped[int | None] = mapped_column(Integer, nullable=True)
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    price: Mapped[int] = mapped_column(Integer, default=0)
    old_price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Скидка на товар в процентах: 0 — без скидки, клиенту цена отдаётся уже уценённой
    discount: Mapped[int] = mapped_column(Integer, default=0)
    bonus: Mapped[int | None] = mapped_column(Integer, nullable=True)
    popular: Mapped[bool] = mapped_column(Boolean, default=False)
    # карточка товара (изображение) — data URL после сжатия на клиенте
    image: Mapped[str] = mapped_column(Text, default="")
    # Продажа приостановлена: товар виден в каталоге, но его нельзя купить
    paused: Mapped[bool] = mapped_column(Boolean, default=False)
    # порядок сортировки как в каталоге-сиде
    position: Mapped[int] = mapped_column(Integer, default=0)

    game: Mapped[Game] = relationship(back_populates="products")
