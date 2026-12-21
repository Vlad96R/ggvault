import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Accordion from '../components/Accordion.jsx'
import CountdownBanner from '../components/CountdownBanner.jsx'
import CtaArt from '../components/CtaArt.jsx'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import StepArt from '../components/StepArt.jsx'
import Stars from '../components/Stars.jsx'
import { faq, reviews as demoReviews } from '../data/games.js'
import { useStore } from '../store/context.js'
import { formatNumber, plural } from '../utils/format.js'

const reviewDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
})

const MAX_REVIEWS = 6

// Сортировка витрины отзывов: по новизне (по умолчанию), по старине или по оценке
const reviewSorts = [
  { id: 'new', label: 'Сначала новые' },
  { id: 'old', label: 'Сначала старые' },
  { id: 'rating', label: 'Сначала с высокой оценкой' },
]

const reviewSortIcons = {
  new: 'clock',
  old: 'refresh',
  rating: 'star',
}

const quickGames = [
  { id: 'fortnite', label: 'Fortnite' },
  { id: 'roblox', label: 'Roblox' },
  { id: 'genshin-impact', label: 'Genshin' },
  { id: 'valorant', label: 'Valorant' },
]

const stats = [
  { value: '58 000+', label: 'выполненных заказов' },
  { value: '1–10 мин', label: 'средняя доставка' },
  { value: '4.9 / 5', label: 'рейтинг клиентов' },
  { value: '24/7', label: 'поддержка на связи' },
]

const steps = [
  {
    icon: 'search',
    title: 'Выберите игру и пакет',
    text: 'В каталоге более 100 популярных проектов — от Fortnite до Elden Ring. Цены фиксированные, без скрытых комиссий.',
  },
  {
    icon: 'card',
    title: 'Оплатите удобным способом',
    text: 'Карта, СБП, ЮMoney или криптовалюта. Платёж проходит автоматически, деньги не задерживаются.',
  },
  {
    icon: 'bolt',
    title: 'Получите валюту в игре',
    text: 'Остаётся лишь указать игровой ник. Зачисление занимает от 1 до 10 минут, статус виден в личном кабинете.',
  },
]

const advantages = [
  {
    icon: 'bolt',
    title: 'Моментальная доставка',
    text: 'Большинство заказов закрываем за 1–3 минуты после оплаты.',
  },
  {
    icon: 'shield',
    title: 'Без пароля от аккаунта',
    text: 'Для пополнения достаточно ника, UID или тега игрока.',
  },
  {
    icon: 'gift',
    title: 'Честные цены',
    text: 'Работаем напрямую с поставщиками — без наценок посредников.',
  },
  {
    icon: 'headset',
    title: 'Поддержка 24/7',
    text: 'Отвечаем в Telegram и на почту в любое время дня и ночи.',
  },
  {
    icon: 'refresh',
    title: 'Возврат средств',
    text: 'Если товар не удалось выдать — вернём деньги в течение 24 часов.',
  },
  {
    icon: 'lock',
    title: 'Безопасные платежи',
    text: 'Данные карты передаются по защищённому соединению и не хранятся у нас.',
  },
]

export default function Home() {
  const [query, setQuery] = useState('')
  const [reviewSort, setReviewSort] = useState('new')
  const navigate = useNavigate()
  const {
    pushToast,
    games,
    reviews: liveReviews,
    reviewsTotal,
    refreshReviews,
  } = useStore()

  // Сортировку считает сервер: при смене варианта перечитываем ленту.
  // Демо-отзывы добирают витрину, пока реальных отзывов мало, и всегда идут
  // после них — серверный порядок сохраняется.
  const changeReviewSort = (nextSort) => {
    if (nextSort === reviewSort) return
    setReviewSort(nextSort)
    refreshReviews(nextSort).catch(() => {})
  }

  const showcaseReviews = useMemo(() => {
    const merged = [
      ...liveReviews.map((review) => ({
        key: `live-${review.id}`,
        name: review.author || 'Покупатель',
        game: review.games?.length ? review.games.join(', ') : 'GGVAULT',
        date: reviewDate.format(new Date(review.createdAt)),
        rating: review.rating,
        text: review.text,
        live: true,
      })),
      ...demoReviews.map((review) => ({ ...review, key: review.name })),
    ]
    return merged.slice(0, MAX_REVIEWS)
  }, [liveReviews])

  const submitSearch = (event) => {
    event.preventDefault()
    const value = query.trim()
    navigate(value ? `/catalog?q=${encodeURIComponent(value)}` : '/catalog')
  }

  const copyPromo = async () => {
    try {
      await navigator.clipboard.writeText('GG10')
      pushToast('Промокод GG10 скопирован')
    } catch {
      pushToast('Промокод: GG10', 'success')
    }
  }

  return (
    <>
      <section className="hero">
        <div className="hero-bg" aria-hidden="true">
          <span className="hero-grid-lines" />
          <span className="orb orb-violet" />
          <span className="orb orb-cyan" />
        </div>
        <div className="container hero-inner">
          <div className="hero-copy">
            <span className="pill">
              <span className="pulse-dot" />
              Более {formatNumber(58000)} заказов и рейтинг 4.9
            </span>
            <h1>
              Игровая валюта <span className="text-gradient">без переплат</span> и ожидания
            </h1>
            <p className="hero-lead">
              V-Bucks, Robux, кристаллы, гемы и золото — пополняйте любимые игры за пару минут.
              Официальные методы, доставка от 1 минуты и поддержка 24/7.
            </p>

            <form className="hero-search" onSubmit={submitSearch} role="search">
              <Icon name="search" size={19} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Найдите игру: Fortnite, Roblox, Genshin…"
                aria-label="Поиск игры"
              />
              <button type="submit" className="btn btn-primary">
                Найти
              </button>
            </form>

            <div className="hero-quick">
              <span>Хиты:</span>
              {quickGames.map((game) => (
                <Link key={game.id} to={`/game/${game.id}`} className="chip">
                  {game.label}
                </Link>
              ))}
            </div>

            <ul className="hero-points">
              <li>
                <Icon name="check" size={15} /> Без пароля от аккаунта
              </li>
              <li>
                <Icon name="check" size={15} /> Возврат при неудаче
              </li>
              <li>
                <Icon name="check" size={15} /> Оплата картой и СБП
              </li>
            </ul>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="hero-panel">
              <div className="hero-panel-head">
                <span className="hero-panel-avatar">
                  <Icon name="target" size={26} />
                </span>
                <div>
                  <b>Fortnite</b>
                  <span>2 800 V-Bucks</span>
                </div>
                <span className="status status-done">
                  <Icon name="check" size={12} /> Выдано
                </span>
              </div>
              <div className="hero-progress">
                <span style={{ width: '100%' }} />
              </div>
              <div className="hero-panel-meta">
                <span>
                  <Icon name="bolt" size={13} /> Доставка 0:48
                </span>
                <span>Заказ GG-482913</span>
              </div>
              <div className="hero-panel-receipt">
                <div>
                  <span>Пакет</span>
                  <b>2 800 V-Bucks</b>
                </div>
                <div>
                  <span>Оплачено</span>
                  <b>1 799 ₽</b>
                </div>
              </div>
            </div>

            <div className="float-badge badge-rating">
              <Stars value={5} size={12} />
              <div>
                <b>4.9 из 5</b>
                <span>
                  {formatNumber(reviewsTotal)}{' '}
                  {plural(reviewsTotal, 'отзыв', 'отзыва', 'отзывов')}
                </span>
              </div>
            </div>

            <div className="float-badge badge-speed">
              <span className="badge-icon">
                <Icon name="bolt" size={16} />
              </span>
              <div>
                <b>Среднее время</b>
                <span>1 мин 12 сек</span>
              </div>
            </div>

            <div className="float-badge badge-secure">
              <span className="badge-icon">
                <Icon name="shield" size={16} />
              </span>
              <div>
                <b>100% безопасно</b>
                <span>Без входа в аккаунт</span>
              </div>
            </div>
          </div>
        </div>

        <div className="container">
          <dl className="hero-stats">
            {stats.map((stat) => (
              <div key={stat.label}>
                <dt>{stat.value}</dt>
                <dd>{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <CountdownBanner />

      <section className="section" id="popular">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Каталог</span>
              <h2>Популярные игры</h2>
              <p>Валюту каких проектов чаще всего заказывают на этой неделе.</p>
            </div>
            <Link to="/catalog" className="btn btn-ghost">
              Весь каталог <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          <div className="games-grid">
            {games.slice(0, 8).map((game) => (
              <GameCard key={game.id} game={game} type="currency" />
            ))}
          </div>
        </div>
      </section>

      <section className="section section-muted" id="how">
        <div className="container">
          <div className="section-head centered">
            <div>
              <span className="eyebrow">Как это работает</span>
              <h2>Три шага до валюты в игре</h2>
              <p>Никаких сложных регистраций и передачи данных аккаунта.</p>
            </div>
          </div>
          <div className="steps">
            {steps.map((step, index) => (
              <article className="step-card" key={step.title}>
                <span className="step-number">0{index + 1}</span>
                <span className="step-icon">
                  <StepArt variant={step.icon} />
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="why">
        <div className="container why-grid">
          <div className="why-copy">
            <span className="eyebrow">Почему мы</span>
            <h2>Магазин, которому доверяют геймеры</h2>
            <p>
              За 7 лет мы обработали десятки тысяч заказов и научились делать пополнение
              максимально быстрым и незаметным. Ни одного запроса пароля — только ник и пакет
              валюты.
            </p>
            <div className="why-support">
              <span className="why-support-icon">
                <Icon name="headset" size={22} />
              </span>
              <div>
                <b>Нужна помощь с выбором?</b>
                <span>Напишите в Telegram — подскажем пакет и способ оплаты.</span>
              </div>
              <a
                href="https://t.me/ggvault"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
              >
                <Icon name="telegram" size={16} /> Написать
              </a>
            </div>
          </div>
          <div className="why-list">
            {advantages.map((item) => (
              <article key={item.title} className="why-item">
                <span className="why-icon">
                  <Icon name={item.icon} size={20} />
                </span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-muted" id="reviews">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Отзывы</span>
              <h2>Что говорят игроки</h2>
              <p>Реальные отзывы клиентов за последнюю неделю.</p>
            </div>
            <div className="reviews-score">
              <b>4.9</b>
              <span>
                <Stars value={4.9} size={13} />
                58 000+ заказов
              </span>
            </div>
          </div>
          <div className="reviews-toolbar">
            <span className="reviews-toolbar-label">Сортировка</span>
            <div className="reviews-sort" role="radiogroup" aria-label="Сортировка отзывов">
              {reviewSorts.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={reviewSort === option.id}
                  className={`reviews-sort-btn${reviewSort === option.id ? ' active' : ''}`}
                  onClick={() => changeReviewSort(option.id)}
                >
                  <Icon name={reviewSortIcons[option.id]} size={13} />
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="reviews-grid">
            {showcaseReviews.map((review) => (
              <article className="review-card" key={review.key}>
                <div className="review-head">
                  <span className="review-avatar">{review.name.charAt(0)}</span>
                  <div>
                    <b>{review.name}</b>
                    <span>{review.game} · {review.date}</span>
                  </div>
                  <Stars value={review.rating} size={12} className="review-stars" />
                </div>
                <p>«{review.text}»</p>
                <span className="review-verified">
                  <Icon name="check" size={13} /> Проверенная покупка
                </span>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cta-banner">
            <div className="cta-banner-glow" aria-hidden="true" />
            <CtaArt />
            <div className="cta-banner-copy">
              <span className="eyebrow light">Первый заказ</span>
              <h2>Скидка 10% по промокоду GG10</h2>
              <p>
                Скопируйте промокод и примените его в корзине. Скидка суммируется с акционными
                пакетами.
              </p>
              <div className="cta-actions">
                <button type="button" className="promo-copy" onClick={copyPromo}>
                  <span>GG10</span>
                  <Icon name="gift" size={17} />
                  <small>нажмите, чтобы скопировать</small>
                </button>
                <Link to="/catalog" className="btn btn-light">
                  Выбрать игру <Icon name="arrowRight" size={16} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-last">
        <div className="container faq-teaser">
          <div className="faq-teaser-copy">
            <span className="eyebrow">FAQ</span>
            <h2>Частые вопросы</h2>
            <p>
              Собрали ответы на главные вопросы о доставке, безопасности и оплате. Не нашли свой —
              напишите в поддержку.
            </p>
            <div className="faq-teaser-actions">
              <Link to="/faq" className="btn btn-ghost">
                Все вопросы <Icon name="arrowRight" size={16} />
              </Link>
              <Link to="/contacts" className="btn btn-subtle">
                <Icon name="headset" size={16} /> Поддержка
              </Link>
            </div>
          </div>
          <Accordion items={faq.slice(0, 4)} defaultOpen={-1} />
        </div>
      </section>
    </>
  )
}
