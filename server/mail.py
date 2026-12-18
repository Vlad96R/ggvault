"""Отправка писем клиентам.

Настройки SMTP читаются из окружения:
  GGVAULT_SMTP_HOST      — адрес SMTP-сервера (без него письма не отправляются)
  GGVAULT_SMTP_PORT      — порт (по умолчанию 587, для SSL — 465)
  GGVAULT_SMTP_USER      — логин
  GGVAULT_SMTP_PASSWORD  — пароль / пароль приложения
  GGVAULT_SMTP_SSL       — "1" для SMTPS (порт 465)
  GGVAULT_MAIL_FROM      — отправитель (по умолчанию GGVAULT <no-reply@ggvault.ru>)

Каждое письмо попадает в журнал email_messages: sent — ушло через SMTP,
queued — SMTP не настроен (демо-режим), failed — SMTP вернул ошибку.
Ошибка отправки не должна ломать оформление заказа.
"""
import os
import smtplib
from email.message import EmailMessage as MimeMessage

from sqlalchemy.orm import Session as DBSession

from .models import EmailMessage

SMTP_TIMEOUT = 10
DEFAULT_FROM = "GGVAULT <no-reply@ggvault.ru>"


def send_email(db: DBSession, *, to: str, subject: str, body: str) -> EmailMessage:
    """Сохраняет письмо в журнал и пытается отправить его через SMTP."""
    record = EmailMessage(to=to, subject=subject, body=body, status="queued")
    host = (os.environ.get("GGVAULT_SMTP_HOST") or "").strip()
    if host:
        port_raw = (os.environ.get("GGVAULT_SMTP_PORT") or "587").strip()
        try:
            port = int(port_raw)
        except ValueError:
            port = 587
        use_ssl = (os.environ.get("GGVAULT_SMTP_SSL") or "").strip() == "1" or port == 465
        sender = (os.environ.get("GGVAULT_MAIL_FROM") or DEFAULT_FROM).strip() or DEFAULT_FROM
        user = (os.environ.get("GGVAULT_SMTP_USER") or "").strip()
        password = os.environ.get("GGVAULT_SMTP_PASSWORD") or ""

        mime = MimeMessage()
        mime["From"] = sender
        mime["To"] = to
        mime["Subject"] = subject
        mime.set_content(body)

        try:
            if use_ssl:
                client = smtplib.SMTP_SSL(host, port, timeout=SMTP_TIMEOUT)
            else:
                client = smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT)
            with client:
                if not use_ssl:
                    client.ehlo()
                    client.starttls()
                    client.ehlo()
                if user:
                    client.login(user, password)
                client.send_message(mime)
            record.status = "sent"
        except Exception as exc:  # noqa: BLE001 — сеть/авторизация SMTP могут упасть по-разному
            record.status = "failed"
            record.error = str(exc)

    db.add(record)
    db.commit()
    return record
