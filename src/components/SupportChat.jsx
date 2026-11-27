import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'
import { createId } from '../utils/auth.js'
import { formatPrice } from '../utils/format.js'

const STORAGE_KEY = 'ggvault.chat'

const topics = ['Статус заказа', 'Проблема с оплатой', 'Возврат средств', 'Другой вопрос']

const orderLink = { to: '/orders', label: 'Открыть мои заказы' }

const statusLabels = {
  processing: 'обрабатывается',
  delivered: 'доставлен',
  cancelled: 'отменён',
}

const buildReply = (text, orders) => {
  const value = text.toLowerCase()
  const orderMatch = text.match(/GG-\d{4,}/i)

  if (orderMatch) {
    const order = orders.find(
      (entry) => entry.id.toLowerCase() === orderMatch[0].toLowerCase(),
    )
    if (order) {
      return {
        text: `Нашёл заказ ${order.id}. Сумма: ${formatPrice(order.total)}, статус: ${
          statusLabels[order.status] ?? 'обрабатывается'
        }. Если нужно, оператор проверит зачисление вручную.`,
        link: orderLink,
      }
    }
    return {
      text: `Заказ ${orderMatch[0].toUpperCase()} не найден. Проверьте номер или напишите e-mail, на который оформляли покупку.`,
    }
  }

  if (/(статус|заказ|доставк|зачисл|не пришл)/.test(value)) {
    return {
      text: 'Проверить статус можно в разделе «Мои заказы»: там виден каждый заказ и его состояние. Если доставка задерживается, пришлите номер заказа (GG-…) — передам оператору.',
      link: orderLink,
    }
  }

  if (/(оплат|списан|платеж|платёж|карт|сбп|чек)/.test(value)) {
    return {
      text: 'Уточните, пожалуйста, способ оплаты, сумму и время списания. Если деньги списались, а заказ не появился — пришлите чек или номер заказа, проверим платёж.',
    }
  }

  if (/(возврат|вернуть|деньги|отмен)/.test(value)) {
    return {
      text: 'Возврат возможен, если валюта ещё не зачислена. Напишите номер заказа и причину — передам запрос в финансовый отдел. Обычно ответ занимает до 24 часов.',
    }
  }

  if (/(привет|здравств|добрый)/.test(value)) {
    return {
      text: 'Здравствуйте! Я на связи. Опишите вопрос или выберите тему — помогу с заказом, оплатой и возвратом.',
    }
  }

  if (/(спасибо|благодар)/.test(value)) {
    return {
      text: 'Рад был помочь! Если появятся ещё вопросы — пишите, поддержка на связи 24/7.',
    }
  }

  return {
    text: 'Спасибо! Передал сообщение оператору — обычно отвечаем за 2–15 минут. Чтобы ускорить, укажите номер заказа (GG-…) или e-mail аккаунта.',
  }
}

const createWelcome = (user) => {
  const name = user?.name?.trim()
  return [
    {
      id: createId(),
      role: 'support',
      text: `${
        name ? `Здравствуйте, ${name}!` : 'Здравствуйте!'
      } Это поддержка GGVAULT. Чем помочь? Выберите тему ниже или напишите сообщение.`,
      at: Date.now(),
    },
  ]
}

const loadMessages = (user) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {
    /* ignore broken storage */
  }
  return createWelcome(user)
}

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
})

const timeLabel = (at) => timeFormatter.format(new Date(at || Date.now()))

export default function SupportChat() {
  const {
    chatOpen,
    chatUnread,
    openChat,
    closeChat,
    incrementChatUnread,
    user,
    orders,
  } = useStore()
  const [messages, setMessages] = useState(() => loadMessages(user))
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(0)
  const logRef = useRef(null)
  const inputRef = useRef(null)
  const timersRef = useRef([])
  const openRef = useRef(chatOpen)

  useEffect(() => {
    openRef.current = chatOpen
  }, [chatOpen])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
    } catch {
      /* ignore quota errors */
    }
  }, [messages])

  useEffect(
    () => () => {
      timersRef.current.forEach((timer) => clearTimeout(timer))
    },
    [],
  )

  useEffect(() => {
    if (!chatOpen) return undefined
    inputRef.current?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeChat()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [chatOpen, closeChat])

  useEffect(() => {
    const element = logRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages, pending, chatOpen])

  const send = (raw) => {
    const text = raw.trim()
    if (!text) return

    setMessages((prev) => [
      ...prev,
      { id: createId(), role: 'user', text, at: Date.now() },
    ])
    setDraft('')
    setPending((value) => value + 1)

    const reply = buildReply(text, orders)
    const timer = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((entry) => entry !== timer)
      setMessages((prev) => [
        ...prev,
        { id: createId(), role: 'support', ...reply, at: Date.now() },
      ])
      setPending((value) => Math.max(0, value - 1))
      if (!openRef.current) incrementChatUnread()
    }, 900)
    timersRef.current.push(timer)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    send(draft)
  }

  const showTopics = !messages.some((message) => message.role === 'user')

  return (
    <div className="support-chat">
      {chatOpen && (
        <section className="chat-panel" role="dialog" aria-label="Чат с поддержкой">
          <header className="chat-head">
            <span className="chat-avatar" aria-hidden="true">
              <Icon name="headset" size={20} />
              <span className="chat-online" />
            </span>
            <div className="chat-head-text">
              <b>Поддержка GGVAULT</b>
              <span>
                <i aria-hidden="true" /> Онлайн · отвечаем за 2 минуты
              </span>
            </div>
            <button
              type="button"
              className="icon-btn small"
              onClick={closeChat}
              aria-label="Свернуть чат"
            >
              <Icon name="close" size={18} />
            </button>
          </header>

          <div
            className="chat-log"
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-label="Сообщения поддержки"
          >
            {messages.map((message) => (
              <div key={message.id} className={`chat-msg ${message.role}`}>
                {message.role === 'support' && (
                  <span className="chat-msg-avatar" aria-hidden="true">
                    <Icon name="headset" size={14} />
                  </span>
                )}
                <div className="chat-bubble">
                  <p>{message.text}</p>
                  {message.link && (
                    <Link to={message.link.to} className="chat-msg-link" onClick={closeChat}>
                      {message.link.label} <Icon name="arrowRight" size={13} />
                    </Link>
                  )}
                  <span className="chat-time">{timeLabel(message.at)}</span>
                </div>
              </div>
            ))}

            {pending > 0 && (
              <div className="chat-msg support">
                <span className="chat-msg-avatar" aria-hidden="true">
                  <Icon name="headset" size={14} />
                </span>
                <div className="chat-bubble chat-typing" role="status">
                  <span className="sr-only">Поддержка печатает…</span>
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                </div>
              </div>
            )}
          </div>

          {showTopics && (
            <div className="chat-topics" aria-label="Быстрые темы">
              {topics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  className="chat-topic"
                  onClick={() => send(topic)}
                >
                  {topic}
                </button>
              ))}
            </div>
          )}

          <form className="chat-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Напишите сообщение…"
              aria-label="Сообщение"
              maxLength={600}
              autoComplete="off"
            />
            <button
              type="submit"
              className="chat-send"
              disabled={!draft.trim()}
              aria-label="Отправить сообщение"
            >
              <Icon name="send" size={18} />
            </button>
          </form>
          <p className="chat-note">
            <Icon name="shield" size={12} /> Не сообщайте пароль или коды из SMS
          </p>
        </section>
      )}

      <button
        type="button"
        className={`chat-launcher${chatOpen ? ' open' : ''}`}
        onClick={chatOpen ? closeChat : openChat}
        aria-label={chatOpen ? 'Свернуть чат с поддержкой' : 'Открыть чат с поддержкой'}
        aria-expanded={chatOpen}
      >
        <Icon name={chatOpen ? 'close' : 'headset'} size={chatOpen ? 20 : 22} />
        {!chatOpen && <span className="chat-launcher-label">Поддержка</span>}
        {!chatOpen && chatUnread > 0 && <span className="chat-unread">{chatUnread}</span>}
      </button>
    </div>
  )
}
