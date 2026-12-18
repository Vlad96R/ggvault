"""Хеширование паролей и токены сессий (без внешних зависимостей)."""
import hashlib
import secrets


def hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, _ = stored.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_password(password, salt), stored)


def create_token() -> str:
    return secrets.token_hex(32)


# Короткие одноразовые коды (подтверждение e-mail, капча, резервные коды):
# быстрый sha256 с солью вместо PBKDF2 — лимит попыток и срок жизни не дают
# подобрать код даже при утечке таблицы.
def hash_code(code: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(8)
    digest = hashlib.sha256(salt.encode() + code.strip().encode()).hexdigest()
    return f"{salt}${digest}"


def verify_code(code: str, stored: str) -> bool:
    try:
        salt, _ = stored.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_code(code, salt), stored)
