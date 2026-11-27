"""Справочники GGVAULT из shared/catalog.json: промокоды и причины возврата.

Игры и товары каталога переехали в SQLite (server/models.py: Game, Product);
этот JSON остаётся сидом каталога при первом запуске (см. seed() в main.py)
и источником статичных справочников. Свежесть справочников проверяется
по mtime файла — правка руками видна без перезапуска сервера.
"""
import json
import os
import threading
from pathlib import Path

CATALOG_PATH = Path(__file__).resolve().parent.parent / "shared" / "catalog.json"

# Весь JSON (для seed() каталога и записи промокодов) + быстрые словари справочников
CATALOG: dict = {}
PROMO_CODES: dict[str, dict] = {}
RETURN_REASONS: dict[str, dict] = {}
RETURN_REJECT_REASONS: dict[str, dict] = {}

_catalog_mtime_ns = 0
# Синхронные обработчики работают в threadpool, а маршруты промокодов пишут
# файл — все обращения к состоянию справочников идут через один блокирующий замок.
_state_lock = threading.RLock()


def _load() -> None:
    """Перечитывает файл и обновляет модульные словари на месте.

    На месте, а не переприсваиванием: main.py импортирует PROMO_CODES
    по ссылке, и после перезагрузки она осталась бы старой.
    """
    global _catalog_mtime_ns
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        data = json.load(catalog_file)
    CATALOG.clear()
    CATALOG.update(data)
    PROMO_CODES.clear()
    PROMO_CODES.update({code.upper(): promo for code, promo in data["promoCodes"].items()})
    RETURN_REASONS.clear()
    RETURN_REASONS.update({reason["id"]: reason for reason in data["returnReasons"]})
    RETURN_REJECT_REASONS.clear()
    RETURN_REJECT_REASONS.update({
        reason["id"]: reason for reason in data.get("returnRejectReasons", [])
    })
    _catalog_mtime_ns = CATALOG_PATH.stat().st_mtime_ns


def _ensure_fresh() -> None:
    try:
        mtime = CATALOG_PATH.stat().st_mtime_ns
    except OSError:
        return
    if mtime != _catalog_mtime_ns:
        _load()


def _write_file() -> None:
    """Атомарно сохраняет каталог: tmp-файл + os.replace. Вызывается под замком."""
    global _catalog_mtime_ns
    tmp_path = CATALOG_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as catalog_file:
        json.dump(CATALOG, catalog_file, ensure_ascii=False, indent=2)
        catalog_file.write("\n")
    os.replace(tmp_path, CATALOG_PATH)
    _catalog_mtime_ns = CATALOG_PATH.stat().st_mtime_ns


_load()


def get_return_reason(reason_id: str) -> dict | None:
    """Вернуть причину возврата по id или None, если такого варианта нет."""
    with _state_lock:
        _ensure_fresh()
        return RETURN_REASONS.get(reason_id)


def get_return_reject_reason(reason_id: str) -> dict | None:
    """Вернуть причину отказа по заявке на возврат или None."""
    with _state_lock:
        _ensure_fresh()
        return RETURN_REJECT_REASONS.get(reason_id)


def list_promos() -> dict[str, dict]:
    """Все промокоды каталога: код -> {discount, label, minTotal?, expiresAt?, link?}."""
    with _state_lock:
        _ensure_fresh()
        return dict(PROMO_CODES)


def add_promo(code: str, promo: dict) -> bool:
    """Добавляет промокод в каталог. False — код уже занят."""
    with _state_lock:
        if code in PROMO_CODES:
            return False
        CATALOG["promoCodes"][code] = promo
        PROMO_CODES[code] = promo
        _write_file()
        return True


def remove_promo(code: str) -> bool:
    """Удаляет промокод из каталога. False — такого кода нет."""
    with _state_lock:
        if code not in PROMO_CODES:
            return False
        CATALOG["promoCodes"].pop(code, None)
        PROMO_CODES.pop(code, None)
        _write_file()
        return True
