"""Подключение к базе данных SQLite через SQLAlchemy."""
import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

BASE_DIR = Path(__file__).resolve().parent
# Тесты и e2e подставляют временную БД через GGVAULT_DB_PATH,
# чтобы не трогать рабочий server/ggvault.db.
DB_PATH = Path(os.environ.get("GGVAULT_DB_PATH") or BASE_DIR / "ggvault.db")

engine = create_engine(
    f"sqlite:///{DB_PATH}",
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record) -> None:
    # WAL: читатели не блокируют писателя; busy_timeout ждёт освобождения
    # записи вместо мгновенной ошибки "database is locked" под нагрузкой
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
