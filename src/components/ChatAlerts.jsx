import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Icon from './Icon.jsx'
import { isStaffRole, isSupportRole } from '../data/staff.js'
import { useStore } from '../store/context.js'
import { formatTime } from '../utils/format.js'
import { useDraggable } from '../utils/useDraggable.js'

// Скрытые сотрудником уведомления: чтобы окно не всплывало заново при каждом
// опросе очереди и после перезагрузки страницы
const DISMISSED_KEY = 'ggvault.chat.alerts'
const MAX_CARDS = 3

const loadDismissed = () => {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

const saveDismissed = (set) => {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set].slice(-200)))
  } catch {
    /* ignore quota errors */
  }
}

// Ключ уведомления включает время обновления: если клиент дописал сообщение
// в уже скрытое обращение, карточка должна показаться снова
const alertKey = (entry) => `${entry.id}:${entry.updatedAt ?? entry.createdAt}`

// Окно уведомлений о новых сообщениях в чате поддержки.
// Показывается всей смене — операторам, исполнителям и администратору:
// клиент написал, скрипт не ответил, нужен живой сотрудник.
export default function ChatAlerts() {
  const { user, chatRequests, focusChatRequest } = useStore()
  const { pathname } = useLocation()
  const [dismissed, setDismissed] = useState(loadDismissed)
  const [collapsed, setCollapsed] = useState(false)
  const shownRef = useRef(new Set())

  const isStaff = isStaffRole(user?.role)
  // Ответить в чате могут операторы и администратор; исполнитель видит
  // уведомление, чтобы знать, о чём спрашивает клиент, но не отвечает
  const canReply = isSupportRole(user?.role)

  const pending = useMemo(
    () =>
      isStaff
        ? chatRequests.filter(
            (entry) => entry.status === 'new' && !dismissed.has(alertKey(entry)),
          )
        : [],
    [chatRequests, dismissed, isStaff],
  )

  // На странице центра заказов панель чата и так на виду — окно сворачиваем,
  // но счётчик оставляем, чтобы не терять новые обращения
  const onAdminPage = pathname.startsWith('/admin')

  // Окно уведомлений тоже можно отодвинуть с дороги: тянем за заголовок,
  // позиция запоминается. Размер меняется при сворачивании — пересчитываем.
  const {
    ref: alertsRef,
    position: alertsPosition,
    moved: alertsMoved,
    dragging: alertsDragging,
    consumeClick: consumeAlertsClick,
    resetPosition: resetAlertsPosition,
    dragHandlers: alertsDragHandlers,
  } = useDraggable('ggvault.chatAlerts.position', {
    clampKey: `${pending.length}:${collapsed}`,
  })

  const toggleCollapsed = () => {
    if (consumeAlertsClick()) return
    setCollapsed((value) => !value)
  }

  useEffect(() => {
    if (pending.length === 0) return
    const fresh = pending.filter((entry) => !shownRef.current.has(alertKey(entry)))
    if (fresh.length === 0) return
    fresh.forEach((entry) => shownRef.current.add(alertKey(entry)))
    setCollapsed(false)
  }, [pending])

  const dismiss = (entry) => {
    setDismissed((prev) => {
      const next = new Set(prev)
      next.add(alertKey(entry))
      saveDismissed(next)
      return next
    })
  }

  const dismissAll = () => {
    setDismissed((prev) => {
      const next = new Set(prev)
      pending.forEach((entry) => next.add(alertKey(entry)))
      saveDismissed(next)
      return next
    })
  }

  if (pending.length === 0) return null

  const visible = pending.slice(0, MAX_CARDS)
  const hidden = pending.length - visible.length

  return (
    <aside
      className={`chat-alerts${collapsed ? ' is-collapsed' : ''}${
        alertsDragging ? ' is-dragging' : ''
      }`}
      ref={alertsRef}
      style={{ transform: `translate3d(${alertsPosition.x}px, ${alertsPosition.y}px, 0)` }}
      role="status"
      aria-live="polite"
      aria-label="Новые сообщения в чате"
    >
      <header
        className="chat-alerts-head"
        {...alertsDragHandlers}
        title="Перетащите, чтобы переместить уведомления"
      >
        <span className="chat-alerts-icon" aria-hidden="true">
          <Icon name="bell" size={16} />
          <span className="chat-alerts-count">{pending.length}</span>
        </span>
        <div className="chat-alerts-title">
          <b>Новое в чате</b>
          <small>
            {pending.length === 1
              ? '1 сообщение ждёт ответа'
              : `${pending.length} сообщения ждут ответа`}
          </small>
        </div>
        {alertsMoved && (
          <button
            type="button"
            className="icon-btn small chat-alerts-reset"
            onClick={resetAlertsPosition}
            aria-label="Вернуть уведомления на исходное место"
            title="Вернуть на исходное место"
          >
            <Icon name="refresh" size={14} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn small"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Развернуть уведомления' : 'Свернуть уведомления'}
          aria-expanded={!collapsed}
        >
          <Icon name={collapsed ? 'bell' : 'minus'} size={15} />
        </button>
      </header>

      {!collapsed && (
        <>
          <ul className="chat-alerts-list">
            {visible.map((entry) => (
              <li className="chat-alert" key={entry.id}>
                <div className="chat-alert-top">
                  <b>{entry.name || 'Гость'}</b>
                  <span className="chat-alert-code">{entry.id}</span>
                  <time>{formatTime(entry.createdAt)}</time>
                </div>
                {entry.email && (
                  <small className="chat-alert-mail">
                    <Icon name="mail" size={11} /> {entry.email}
                  </small>
                )}
                <p className="chat-alert-text">{entry.text}</p>
                {entry.orderCode && (
                  <small className="chat-alert-order">
                    <Icon name="gift" size={11} /> {entry.orderCode}
                  </small>
                )}
                <div className="chat-alert-actions">
                  {canReply ? (
                    <Link
                      to="/admin"
                      className="btn btn-primary btn-sm"
                      onClick={() => focusChatRequest(entry.id)}
                    >
                      <Icon name="send" size={13} /> Ответить
                    </Link>
                  ) : (
                    <span className="chat-alert-note">
                      <Icon name="headset" size={12} /> Отвечают операторы
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => dismiss(entry)}
                  >
                    Скрыть
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="chat-alerts-foot">
            {hidden > 0 && <span className="chat-alerts-more">ещё {hidden} в очереди</span>}
            {canReply && !onAdminPage && (
              <Link to="/admin" className="chat-alerts-link">
                Открыть центр заказов <Icon name="arrowRight" size={12} />
              </Link>
            )}
            <button type="button" className="chat-alerts-clear" onClick={dismissAll}>
              Скрыть все
            </button>
          </div>
        </>
      )}
    </aside>
  )
}
