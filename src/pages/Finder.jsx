import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import KingCat from '../components/KingCat.jsx'
import { useStore } from '../store/context.js'
import { createId } from '../utils/auth.js'
import { formatPrice } from '../utils/format.js'

// Быстрые подсказки: клик сразу отправляет готовый запрос нейросети
const prompts = [
  'Кооператив на двоих',
  'Сюжетная одиночная игра',
  'Хорроры',
  'Стратегии',
  'Что-то лёгкое и весёлое',
]

const welcomeText =
  'Здравствуйте! Я подберу игры из каталога GGVAULT. Опишите, во что любите играть — жанры, платформу или настроение, можно указать бюджет.'

const noAiText =
  'Нейросеть пока не подключена. Администратор может добавить её в панели управления — раздел «Нейросети»: ключ API, адрес и модель. А пока можно выбрать игру поиском или фильтрами в каталоге.'

// Верхняя граница бюджета на сервере (PROMO_TOTAL_MAX): всё, что дороже,
// для этого магазина и так «без ограничений», поэтому не отправляем
const BUDGET_MAX = 1_000_000

const minPriceFor = (game) => {
  const prices = (game.products ?? []).map((product) => product.price)
  return prices.length ? Math.min(...prices) : 0
}

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
})

const timeLabel = (at) => timeFormatter.format(new Date(at || Date.now()))

export default function Finder() {
  const { recommendGames } = useStore()
  const [messages, setMessages] = useState(() => [
    { id: createId(), role: 'ai', text: welcomeText, games: [], at: Date.now() },
  ])
  const [draft, setDraft] = useState('')
  const [budget, setBudget] = useState('')
  const [pending, setPending] = useState(false)
  // Настроение кота-короля: idle — ждёт, thinking — подбирает, sad — ошибка
  const [catMood, setCatMood] = useState('idle')
  const logRef = useRef(null)
  const inputRef = useRef(null)

  // История диалога для нейросети: только текстовые реплики, без карточек
  const buildHistory = (current) =>
    current
      .filter((message) => message.text)
      .slice(-8)
      .map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: message.text,
      }))

  const send = (raw) => {
    const text = raw.trim()
    if (!text || pending) return

    const budgetValue = Number(budget.replace(/\s/g, ''))
    const parsedBudget =
      Number.isFinite(budgetValue) && budgetValue > 0 && budgetValue <= BUDGET_MAX
        ? Math.round(budgetValue)
        : null

    setMessages((prev) => [
      ...prev,
      { id: createId(), role: 'user', text, games: [], at: Date.now() },
    ])
    setDraft('')
    setPending(true)
    setCatMood('thinking')

    recommendGames({ text, budget: parsedBudget, history: buildHistory(messages) })
      .then((data) => {
        const games = Array.isArray(data?.games) ? data.games : []
        const comment =
          data?.comment?.trim() ||
          (games.length
            ? 'Вот что подобрал из нашего каталога:'
            : 'Не смог подобрать игры под такой запрос — попробуйте описать его иначе.')
        setMessages((prev) => [
          ...prev,
          { id: createId(), role: 'ai', text: comment, games, at: Date.now() },
        ])
        setCatMood('idle')
      })
      .catch((error) => {
        const fallback =
          error.status === 503
            ? noAiText
            : `Не получилось связаться с нейросетью: ${error.message}. Попробуйте ещё раз.`
        setMessages((prev) => [
          ...prev,
          { id: createId(), role: 'ai', text: fallback, games: [], at: Date.now(), error: true },
        ])
        setCatMood('sad')
      })
      .finally(() => setPending(false))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    send(draft)
  }

  const resetChat = () => {
    if (pending) return
    setMessages([{ id: createId(), role: 'ai', text: welcomeText, games: [], at: Date.now() }])
    setBudget('')
    setCatMood('idle')
  }

  useEffect(() => {
    const element = logRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages, pending])

  const showPrompts = messages.filter((message) => message.role === 'user').length === 0

  return (
    <div className="page finder-page">
      <section className="finder-full">
        <div className="container finder-layout">
          <div className="finder-panel">
            <header className="finder-panel-head">
              <KingCat className="finder-cat-head" mood={catMood} decorative />
              <div className="finder-title">
                <nav className="breadcrumbs" aria-label="Хлебные крошки">
                  <Link to="/">Главная</Link>
                  <span>/</span>
                  <span aria-current="page">Подбор игры для тебя</span>
                </nav>
                <h1 className="finder-heading">ИИ-подбор игр</h1>
                <span>
                  Расскажите, во что любите играть — жанры, настроение или бюджет, ответ
                  можно уточнять в диалоге
                </span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={resetChat}
                disabled={pending}
                aria-label="Начать диалог заново"
                title="Начать заново"
              >
                <Icon name="refresh" size={16} />
              </button>
            </header>

            <div className="finder-log" ref={logRef} role="log" aria-live="polite" aria-label="Подбор игр">
              {messages.map((message) => (
                <div key={message.id} className={`chat-msg ${message.role === 'user' ? 'user' : 'support'}`}>
                  {message.role !== 'user' && (
                    <span className="chat-msg-avatar" aria-hidden="true">
                      <Icon name="sparkles" size={14} />
                    </span>
                  )}
                  <div className="chat-bubble">
                    {message.error && (
                      <KingCat className="finder-mini-cat" mood="sad" decorative />
                    )}
                    <p>{message.text}</p>
                    {message.games?.length > 0 && (
                      <div className="finder-games">
                        {message.games.map((game) => (
                          <Link
                            key={game.id}
                            to={`/game/${game.id}`}
                            className="finder-game"
                            style={{
                              '--accent-a': game.accent?.[0] ?? '#8b5cf6',
                              '--accent-b': game.accent?.[1] ?? '#22d3ee',
                            }}
                          >
                            <span className="finder-game-cover" aria-hidden="true">
                              {game.image ? (
                                <img src={game.image} alt="" loading="lazy" />
                              ) : game.emoji ? (
                                <span className="finder-game-emoji">{game.emoji}</span>
                              ) : (
                                <Icon name="gamepad" size={22} className="finder-game-fallback" />
                              )}
                            </span>
                            <span className="finder-game-body">
                              <b>{game.title}</b>
                              <small>
                                {(game.genres ?? []).slice(0, 3).join(' · ') || game.category}
                              </small>
                              <span className="finder-game-price">
                                от {formatPrice(minPriceFor(game))}
                              </span>
                            </span>
                            <Icon name="arrowRight" size={14} />
                          </Link>
                        ))}
                      </div>
                    )}
                    <span className="chat-time">{timeLabel(message.at)}</span>
                  </div>
                </div>
              ))}

              {pending && (
                <div className="chat-msg support">
                  <span className="chat-msg-avatar" aria-hidden="true">
                    <Icon name="sparkles" size={14} />
                  </span>
                  <div className="chat-bubble chat-typing" role="status">
                    <span className="sr-only">Нейросеть подбирает игры…</span>
                    <i aria-hidden="true" />
                    <i aria-hidden="true" />
                    <i aria-hidden="true" />
                  </div>
                </div>
              )}
            </div>

            {showPrompts && (
              <div className="finder-prompts" aria-label="Готовые запросы">
                {prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="finder-prompt"
                    onClick={() => send(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            <form className="finder-form" onSubmit={handleSubmit}>
              <textarea
                ref={inputRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    send(draft)
                  }
                }}
                placeholder="Опишите, во что любите играть…"
                aria-label="Что подобрать"
                maxLength={600}
                rows={2}
              />
              <label className="finder-budget">
                <input
                  type="number"
                  min="0"
                  max={BUDGET_MAX}
                  step="100"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  placeholder="Бюджет"
                  aria-label="Бюджет в рублях (необязательно)"
                  title="Бюджет в рублях — можно не указывать"
                />
              </label>
              <button
                type="submit"
                className="btn btn-primary finder-send"
                disabled={!draft.trim() || pending}
              >
                <Icon name="sparkles" size={16} />
                {pending ? 'Подбираем…' : 'Подобрать'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  )
}
