import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'
import { createId } from '../utils/auth.js'
import { formatPrice } from '../utils/format.js'
import { useDraggable } from '../utils/useDraggable.js'

const STORAGE_KEY = 'ggvault.chat'
// Отметки «ответ оператора уже показан» — чтобы после перезагрузки страницы
// не дублировать в ленте старые ответы
const SEEN_KEY = 'ggvault.chat.replies'
// Положение окна чата: клиент может перетащить его за заголовок или кнопку
const CHAT_POSITION_KEY = 'ggvault.chat.position'

const topics = ['Статус заказа', 'Проблема с оплатой', 'Возврат средств', 'Другой вопрос']

const orderLink = { to: '/orders', label: 'Открыть мои заказы' }

const statusLabels = {
  processing: 'обрабатывается',
  delivered: 'доставлен',
  cancelled: 'отменён',
}

// Клиент попадёт в очередь операторов только если сам об этом попросит.
// Нераспознанные вопросы автоматически оператору не передаются.
const OPERATOR_WORD_RE = /оператор|\b(?:operator|human|agent)\b/i
const HUMAN_WORD_RE =
  /(?:живо(?:й|го)|реальн(?:ый|ого))\s+человек|специалист|сотрудник\s+поддержки/i
const CONTACT_INTENT_RE =
  /связаться|соедин|переключ|позов|позвать|вызови|перезвон|нужен|нужна|хочу|можно|дайте|дай/i

const wantsOperator = (text) =>
  OPERATOR_WORD_RE.test(text) || (CONTACT_INTENT_RE.test(text) && HUMAN_WORD_RE.test(text))

const buildReply = (text, orders) => {
  const value = text.toLowerCase()
  const orderMatch = text.match(/GG-\d{4,}/i)

  // Явная просьба связаться с оператором важнее любых скриптовых ответов.
  if (wantsOperator(text)) {
    return {
      text: 'Передаю вопрос оператору — обычно отвечаем за 2–15 минут.',
      needsOperator: true,
    }
  }

  if (orderMatch) {
    const order = orders.find(
      (entry) => entry.id.toLowerCase() === orderMatch[0].toLowerCase(),
    )
    if (order) {
      return {
        text: `Нашёл заказ ${order.id}. Сумма: ${formatPrice(order.total)}, статус: ${
          statusLabels[order.status] ?? 'обрабатывается'
        }. Если нужно, напишите «оператор» — он проверит зачисление вручную.`,
        link: orderLink,
      }
    }
    return {
      text: `Заказ ${orderMatch[0].toUpperCase()} не найден. Проверьте номер или напишите e-mail, на который оформляли покупку.`,
    }
  }

  if (/(статус|заказ|доставк|зачисл|не пришл)/.test(value)) {
    return {
      text: 'Проверить статус можно в разделе «Мои заказы»: там виден каждый заказ и его состояние. Если доставка задерживается, напишите «оператор» — сотрудник проверит заказ вручную.',
      link: orderLink,
    }
  }

  if (/(оплат|списан|платеж|платёж|карт|сбп|чек)/.test(value)) {
    return {
      text: 'Уточните, пожалуйста, способ оплаты, сумму и время списания. Если деньги списались, а заказ не появился — пришлите чек или номер заказа; для ручной проверки напишите «оператор».',
    }
  }

  if (/(возврат|вернуть|деньги|отмен)/.test(value)) {
    return {
      text: 'Возврат возможен, если валюта ещё не зачислена. Напишите номер заказа и причину. Если нужен ручной разбор, отправьте сообщение со словом «оператор».',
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

  // Скрипт не распознал вопрос — его попробует закрыть нейросеть. Оператору
  // сообщение автоматически не передаётся: для этого клиент должен написать,
  // что хочет связаться с оператором.
  return {
    text: 'Не смог ответить автоматически. Опишите вопрос подробнее или напишите «оператор», чтобы связаться с живым сотрудником.',
    askAi: true,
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

const loadSeenReplies = () => {
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

const saveSeenReplies = (seen) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200)))
  } catch {
    /* ignore quota errors */
  }
}

export default function SupportChat() {
  const {
    chatOpen,
    chatUnread,
    openChat,
    closeChat,
    incrementChatUnread,
    user,
    orders,
    myChatRequests,
    createChatRequest,
    askAi,
  } = useStore()
  const [messages, setMessages] = useState(() => loadMessages(user))
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(0)
  const {
    ref: chatRef,
    position,
    moved,
    dragging,
    consumeClick,
    resetPosition,
    dragHandlers,
  } = useDraggable(CHAT_POSITION_KEY, { clampKey: chatOpen })
  const logRef = useRef(null)
  const inputRef = useRef(null)
  const timersRef = useRef([])
  const openRef = useRef(chatOpen)
  const seenReplies = useRef(loadSeenReplies())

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

  // Ответы оператора дописываем в ленту: сервер отдаёт их в myChatRequests,
  // отметки в localStorage не дают показать один и тот же ответ дважды
  useEffect(() => {
    const fresh = myChatRequests.filter(
      (entry) => entry.reply && !seenReplies.current.has(`${entry.id}:${entry.repliedAt}`),
    )
    if (fresh.length === 0) return
    fresh.forEach((entry) => seenReplies.current.add(`${entry.id}:${entry.repliedAt}`))
    saveSeenReplies(seenReplies.current)
    setMessages((prev) => [
      ...prev,
      ...fresh.map((entry) => ({
        id: createId(),
        role: 'support',
        text: entry.reply,
        at: entry.repliedAt ? new Date(entry.repliedAt).getTime() : Date.now(),
      })),
    ])
    if (!openRef.current) incrementChatUnread()
  }, [incrementChatUnread, myChatRequests])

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
    // История нужна нейросети, чтобы понимать уточнения в диалоге
    const history = messages
      .filter((message) => message.text)
      .slice(-8)
      .map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: message.text,
      }))

    // Клиент явно попросил оператора — сразу ставим обращение в очередь.
    // Нейросеть в этом случае не нужна: человек хочет живого сотрудника.
    if (reply.needsOperator) {
      const orderCode = text.match(/GG-\d{4,}/i)?.[0]?.toUpperCase()
      // Если обращение ещё ждёт ответа, повторная просьба дополняет его,
      // а не создаёт новое — клиенту не показываем одинаковые номера
      const openRequest = myChatRequests.find((entry) => entry.status === 'new')
      createChatRequest({ text, orderCode })
        .then((created) => {
          const alreadyOpen = openRequest?.id === created.id
          setMessages((prev) => [
            ...prev,
            {
              id: createId(),
              role: 'support',
              text: alreadyOpen
                ? `Обращение ${created.id} уже у оператора — ваше сообщение добавлено.`
                : `${reply.text} Номер обращения — ${created.id}.`,
              at: Date.now(),
            },
          ])
        })
        .catch((error) => {
          setMessages((prev) => [
            ...prev,
            {
              id: createId(),
              role: 'support',
              text: `Не удалось передать обращение оператору: ${error.message}. Напишите на help@ggvault.ru — ответим вручную.`,
              at: Date.now(),
            },
          ])
        })
        .finally(() => {
          setPending((value) => Math.max(0, value - 1))
          if (!openRef.current) incrementChatUnread()
        })
      return
    }

    // Скрипт не распознал вопрос — пробуем нейросеть. Если её нет или она
    // недоступна, подсказываем, как позвать оператора, но обращение в очередь
    // не создаём.
    if (reply.askAi) {
      const orderCode = text.match(/GG-\d{4,}/i)?.[0]?.toUpperCase()
      askAi({ text, orderCode, history })
        .then((data) => {
          if (!data?.reply) throw new Error('Пустой ответ нейросети')
          setMessages((prev) => [
            ...prev,
            {
              id: createId(),
              role: 'support',
              text: data.reply,
              at: Date.now(),
            },
          ])
        })
        .catch(() => {
          setMessages((prev) => [
            ...prev,
            {
              id: createId(),
              role: 'support',
              text: reply.text,
              at: Date.now(),
            },
          ])
        })
        .finally(() => {
          setPending((value) => Math.max(0, value - 1))
          if (!openRef.current) incrementChatUnread()
        })
      return
    }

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

  // После перетаскивания кнопки клик не должен открывать/сворачивать чат
  const toggleChat = () => {
    if (consumeClick()) return
    if (chatOpen) closeChat()
    else openChat()
  }

  const showTopics = !messages.some((message) => message.role === 'user')

  return (
    <div
      className="support-chat"
      ref={chatRef}
      style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
    >
      {chatOpen && (
        <section className="chat-panel" role="dialog" aria-label="Чат с поддержкой">
          <header
            className={`chat-head${dragging ? ' is-dragging' : ''}`}
            {...dragHandlers}
            title="Перетащите за заголовок, чтобы переместить чат"
          >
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
            {moved && (
              <button
                type="button"
                className="icon-btn small chat-reset"
                onClick={resetPosition}
                aria-label="Вернуть чат на исходное место"
                title="Вернуть на исходное место"
              >
                <Icon name="refresh" size={16} />
              </button>
            )}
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
        className={`chat-launcher${chatOpen ? ' open' : ''}${
          dragging ? ' is-dragging' : ''
        }`}
        {...dragHandlers}
        onClick={toggleChat}
        aria-label={chatOpen ? 'Свернуть чат с поддержкой' : 'Открыть чат с поддержкой'}
        aria-expanded={chatOpen}
        title="Перетащите, чтобы переместить кнопку поддержки"
      >
        <Icon name={chatOpen ? 'close' : 'headset'} size={chatOpen ? 20 : 22} />
        {!chatOpen && <span className="chat-launcher-label">Поддержка</span>}
        {!chatOpen && chatUnread > 0 && <span className="chat-unread">{chatUnread}</span>}
      </button>
    </div>
  )
}
