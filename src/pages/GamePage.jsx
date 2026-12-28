import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import EmptyArt from '../components/EmptyArt.jsx'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import LiveStatus from '../components/LiveStatus.jsx'
import { productTypes } from '../data/games.js'
import { isStaffRole } from '../data/staff.js'
import { useStore } from '../store/context.js'
import { formatPrice } from '../utils/format.js'

const nicknameHints = {
  fortnite: 'Ник в Epic Games. Пароль не нужен.',
  roblox: 'Имя пользователя Roblox без символа @.',
  'genshin-impact': 'UID аккаунта и сервер (Europe, Asia, America…).',
  valorant: 'Riot ID в формате Name#TAG.',
  'pubg-mobile': 'Числовой ID игрока из профиля PUBG Mobile.',
  'brawl-stars': 'Тег игрока из профиля, например #2PP.',
  'clash-royale': 'Тег игрока из профиля, например #9YQ.',
  steam: 'Ссылка на профиль Steam или логин.',
  minecraft: 'Ник Microsoft-аккаунта.',
  'world-of-tanks': 'Ник в игре на сервере RU или EU.',
  'mobile-legends': 'ID и Zone ID аккаунта Mobile Legends.',
  'league-of-legends': 'Riot ID в формате Name#TAG.',
}

const getStoredNickname = () => {
  try {
    return localStorage.getItem('ggvault.nickname') ?? ''
  } catch {
    return ''
  }
}

export default function GamePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { addToCart, user, games, catalogSyncedAt } = useStore()
  const game = games.find((item) => item.id === id)

  const typesInGame = useMemo(
    () =>
      productTypes
        .map((type) => ({
          ...type,
          count: game ? game.products.filter((product) => product.type === type.id).length : 0,
        }))
        .filter((type) => type.count > 0),
    [game],
  )

  const requestedType = searchParams.get('type')
  const selectedType = typesInGame.some((type) => type.id === requestedType)
    ? requestedType
    : typesInGame.find((type) => type.id === 'currency')?.id ?? typesInGame[0]?.id

  const typeProducts = useMemo(
    () => (game ? game.products.filter((product) => product.type === selectedType) : []),
    [game, selectedType],
  )

  const [selectedId, setSelectedId] = useState('')
  const [qty, setQty] = useState(1)
  // Выбранные DLC и количество каждого: { [productId]: qty }. Только для вкладки
  // «Дополнения (DLC)» — остальные типы товаров выбираются по одному.
  const [dlcPicks, setDlcPicks] = useState({})
  const [nickname, setNickname] = useState(getStoredNickname)

  const isDlc = selectedType === 'dlc'

  const selected = useMemo(
    () =>
      typeProducts.find((product) => product.id === selectedId) ??
      typeProducts.find((product) => product.popular && !product.paused) ??
      typeProducts.find((product) => !product.paused) ??
      typeProducts[0],
    [selectedId, typeProducts],
  )

  const dlcSelected = useMemo(
    () =>
      isDlc
        ? typeProducts
            .filter((product) => !product.paused && dlcPicks[product.id] > 0)
            .map((product) => ({ product, qty: dlcPicks[product.id] }))
        : [],
    [isDlc, typeProducts, dlcPicks],
  )

  const related = useMemo(() => {
    if (!game) return []
    const ownGenres = new Set(game.genres ?? [game.category])
    const sharedCount = (item) =>
      (item.genres ?? [item.category]).filter((genre) => ownGenres.has(genre)).length
    return games
      .filter((item) => item.id !== game.id)
      .map((item) => ({ item, shared: sharedCount(item) }))
      .sort((a, b) => b.shared - a.shared || b.item.reviews - a.item.reviews)
      .slice(0, 4)
      .map(({ item }) => item)
  }, [game, games])

  if (!game) {
    return (
      <div className="page">
        <div className="container">
          <div className="empty-state standalone">
            <EmptyArt variant="search" />
            <h3>Игра не найдена</h3>
            <p>Возможно, ссылка устарела. Посмотрите полный каталог — там больше 100 популярных игр.</p>
            <Link to="/catalog" className="btn btn-primary">
              В каталог <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const saveNickname = () => {
    try {
      localStorage.setItem('ggvault.nickname', nickname.trim())
    } catch {
      /* ignore */
    }
  }

  const handleTypeChange = (type) => {
    const next = new URLSearchParams(searchParams)
    if (type === 'currency') next.delete('type')
    else next.set('type', type)
    setSearchParams(next, { replace: true })
    setSelectedId('')
  }

  const toggleDlc = (product) => {
    if (product.paused) return
    setDlcPicks((prev) => {
      const next = { ...prev }
      if (next[product.id] > 0) delete next[product.id]
      else next[product.id] = 1
      return next
    })
  }

  const changeDlcQty = (productId, delta) => {
    setDlcPicks((prev) => {
      const nextQty = (prev[productId] ?? 0) + delta
      const next = { ...prev }
      if (nextQty > 0) next[productId] = Math.min(nextQty, 99)
      else delete next[productId]
      return next
    })
  }

  const addCurrentToCart = () => {
    if (isDlc) {
      if (dlcSelected.length === 0) return false
      dlcSelected.forEach(({ product, qty: itemQty }) => addToCart(game, product, itemQty))
    } else {
      if (!selected || selected.paused) return false
      addToCart(game, selected, qty)
    }
    saveNickname()
    return true
  }

  const handleAdd = () => {
    addCurrentToCart()
  }

  const handleBuyNow = () => {
    if (!addCurrentToCart()) return
    navigate('/checkout')
  }

  const isStaff = isStaffRole(user?.role)

  const isCurrency = selected?.type === 'currency'
  const isKey = selected?.type === 'key'
  const unitLabel = isCurrency
    ? `${selected.amount.toLocaleString('ru-RU')} ${game.currency}`
    : selected?.label

  // Для DLC считаем сумму по всем выбранным дополнениям, для остальных — по одному товару.
  const dlcQtyTotal = dlcSelected.reduce((sum, { qty: itemQty }) => sum + itemQty, 0)
  const dlcOldTotal = dlcSelected.reduce(
    (sum, { product, qty: itemQty }) => sum + (product.oldPrice ?? 0) * itemQty,
    0,
  )
  const dlcCurrentTotal = dlcSelected.reduce(
    (sum, { product, qty: itemQty }) => sum + product.price * itemQty,
    0,
  )
  const oldTotal = isDlc ? dlcOldTotal : selected?.oldPrice ? selected.oldPrice * qty : 0
  const currentTotal = isDlc ? dlcCurrentTotal : (selected?.price ?? 0) * qty
  const savings = oldTotal > currentTotal ? oldTotal - currentTotal : 0
  const totalLabel = isDlc
    ? dlcSelected.length > 0
      ? `Дополнения · ${dlcQtyTotal} шт.`
      : 'Выберите дополнения'
    : `${unitLabel} × ${qty}`

  return (
    <div className="page game-page">
      <section className="game-hero" style={{ '--accent-a': game.accent[0], '--accent-b': game.accent[1] }}>
        <div
          className="game-hero-bg"
          aria-hidden="true"
          style={
            game.wallpaper
              ? {
                  backgroundImage: `linear-gradient(180deg, rgba(12, 8, 22, 0.5), rgba(12, 8, 22, 0.68)), url(${game.wallpaper})`,
                  backgroundSize: 'cover',
                  backgroundPosition: game.wallpaperFocus || 'center',
                }
              : undefined
          }
        />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <Link to="/catalog">Каталог</Link>
            <span>/</span>
            <span aria-current="page">{game.title}</span>
          </nav>

          <div className="game-hero-inner">
            <div className="game-hero-cover">
              {game.image ? (
                <img className="game-hero-img" src={game.image} alt="" decoding="async" />
              ) : (
                <span className="game-hero-emoji" aria-hidden="true">
                  {game.emoji}
                </span>
              )}
              <span className="game-hero-tag">{game.genres?.[0] ?? game.category}</span>
            </div>
            <div className="game-hero-copy">
              <span className="eyebrow">{game.currency}</span>
              <h1>
                {game.title}
                {game.releaseStatus === 'preorder' && (
                  <span className="preorder-badge">
                    <Icon name="gift" size={14} /> Предзаказ
                  </span>
                )}
              </h1>
              {(game.genres ?? [game.category]).length > 0 && (
                <div className="game-hero-genres" aria-label="Жанры">
                  {(game.genres ?? [game.category]).map((genre) => (
                    <Link key={genre} to={`/catalog?genre=${encodeURIComponent(genre)}`}>
                      {genre}
                    </Link>
                  ))}
                </div>
              )}
              <div className="game-hero-meta">
                <span className="game-rating large">
                  <Icon name="star" size={15} /> {game.rating}
                </span>
                <span>{game.reviews.toLocaleString('ru-RU')} отзывов</span>
                <span className="dot" />
                <span>{game.platform}</span>
                {game.releaseYear ? (
                  <>
                    <span className="dot" />
                    <span>{game.releaseYear} год</span>
                  </>
                ) : null}
              </div>
              <p>{game.description}</p>
              <ul className="game-hero-points">
                {game.features.map((feature) => (
                  <li key={feature}>
                    <Icon name="check" size={15} /> {feature}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section game-body">
        <div className="container game-layout">
          <div className="game-main">
            <div className="panel purchase-panel">
              <div className="panel-head">
                <div>
                  <h2>Выберите товар</h2>
                  <p className="muted">
                    {isDlc
                      ? 'Отметьте нужные дополнения — количество можно задать для каждого.'
                      : 'Цена указана за одну единицу. Скидки уже включены.'}
                  </p>
                  <LiveStatus
                    syncedAt={catalogSyncedAt}
                    label="Цены и наличие обновляются автоматически"
                  />
                </div>
              </div>

              <div className="type-tabs" role="tablist" aria-label="Тип товара">
                {typesInGame.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedType === type.id}
                    className={`type-tab${selectedType === type.id ? ' active' : ''}`}
                    onClick={() => handleTypeChange(type.id)}
                  >
                    <Icon name={type.icon} size={15} />
                    {type.label}
                    <span>{type.count}</span>
                  </button>
                ))}
              </div>

              <div
                className="pack-grid"
                role={isDlc ? 'group' : 'radiogroup'}
                aria-label={isDlc ? 'Дополнения (DLC)' : 'Товары'}
              >
                {typeProducts.map((product) => {
                  const active = isDlc
                    ? dlcSelected.some(({ product: picked }) => picked.id === product.id)
                    : product.id === selected?.id
                  const off = product.oldPrice
                    ? Math.round((1 - product.price / product.oldPrice) * 100)
                    : 0
                  const typeInfo = productTypes.find((type) => type.id === product.type)
                  return (
                    <button
                      key={product.id}
                      type="button"
                      role={isDlc ? 'checkbox' : 'radio'}
                      aria-checked={active}
                      className={`pack-card${active ? ' active' : ''}${
                        product.paused ? ' is-paused' : ''
                      }${isDlc ? ' is-checkbox-card' : ''}`}
                      disabled={product.paused}
                      onClick={() => (isDlc ? toggleDlc(product) : setSelectedId(product.id))}
                    >
                      <span className="pack-top">
                        <span className={`pack-radio${isDlc ? ' is-checkbox' : ''}`}>
                          {active && <Icon name="check" size={12} />}
                        </span>
                        <span className="pack-badges">
                          {product.paused && (
                            <span className="pack-badge paused">Продажа приостановлена</span>
                          )}
                          {product.popular && <span className="pack-badge hot">Хит продаж</span>}
                          {off > 0 && <span className="pack-badge off">−{off}%</span>}
                        </span>
                      </span>
                      {product.image && (
                        <img src={product.image} alt="" loading="lazy" className="pack-image" />
                      )}
                      {product.type === 'currency' ? (
                        <span className="pack-amount">
                          {product.amount.toLocaleString('ru-RU')}
                          <small>{game.currency}</small>
                        </span>
                      ) : (
                        <span className="pack-amount pack-label">{product.label}</span>
                      )}
                      {product.type === 'currency' ? (
                        product.bonus ? (
                          <span className="pack-bonus">
                            <Icon name="gift" size={13} /> +
                            {product.bonus.toLocaleString('ru-RU')} бонус
                          </span>
                        ) : (
                          <span className="pack-bonus muted">Без бонуса</span>
                        )
                      ) : (
                        <span className="pack-bonus muted">
                          <Icon name={typeInfo?.icon ?? 'sparkles'} size={13} /> {typeInfo?.short}
                        </span>
                      )}
                      <span className="pack-price-row">
                        <b>{formatPrice(product.price)}</b>
                        {product.oldPrice && <s>{formatPrice(product.oldPrice)}</s>}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="purchase-fields">
                <label className="field">
                  <span>Ваш игровой ник / ID</span>
                  <input
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    placeholder="Например, PlayerOne#EU"
                  />
                  <small>{nicknameHints[game.id] ?? 'Можно указать позже на этапе оформления.'}</small>
                </label>
                {isDlc ? (
                  <div className="dlc-picks">
                    <span className="dlc-picks-title">Выбранные дополнения</span>
                    {dlcSelected.length === 0 ? (
                      <p className="dlc-picks-empty">
                        Отметьте дополнения выше — здесь появится количество для каждого из них.
                      </p>
                    ) : (
                      <ul className="dlc-picks-list">
                        {dlcSelected.map(({ product, qty: itemQty }) => (
                          <li key={product.id} className="dlc-pick">
                            <span className="dlc-pick-name">{product.label}</span>
                            <div className="qty">
                              <button
                                type="button"
                                onClick={() => changeDlcQty(product.id, -1)}
                                aria-label={`Уменьшить количество: ${product.label}`}
                              >
                                <Icon name="minus" size={13} />
                              </button>
                              <span>{itemQty}</span>
                              <button
                                type="button"
                                onClick={() => changeDlcQty(product.id, 1)}
                                aria-label={`Увеличить количество: ${product.label}`}
                              >
                                <Icon name="plus" size={13} />
                              </button>
                            </div>
                            <span className="dlc-pick-price">
                              {formatPrice(product.price * itemQty)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <div className="qty-field">
                    <span>Количество</span>
                    <div className="qty qty-lg">
                      <button
                        type="button"
                        onClick={() => setQty((value) => Math.max(1, value - 1))}
                        aria-label="Уменьшить количество"
                      >
                        <Icon name="minus" size={15} />
                      </button>
                      <span>{qty}</span>
                      <button
                        type="button"
                        onClick={() => setQty((value) => Math.min(99, value + 1))}
                        aria-label="Увеличить количество"
                      >
                        <Icon name="plus" size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="purchase-footer">
                <div className="purchase-total">
                  <span>{totalLabel}</span>
                  <b>{formatPrice(currentTotal)}</b>
                  {savings > 0 && <em>Выгода {formatPrice(savings)}</em>}
                </div>
                {!isStaff &&
                  (isDlc ? (
                    dlcSelected.length === 0 ? (
                      <p className="purchase-paused" role="status">
                        Отметьте хотя бы одно дополнение — в корзину попадут все выбранные
                      </p>
                    ) : (
                      <div className="purchase-actions">
                        <button type="button" className="btn btn-ghost" onClick={handleAdd}>
                          <Icon name="cart" size={17} /> В корзину
                        </button>
                        <button type="button" className="btn btn-primary" onClick={handleBuyNow}>
                          Купить сейчас <Icon name="arrowRight" size={16} />
                        </button>
                      </div>
                    )
                  ) : selected?.paused ? (
                    <p className="purchase-paused" role="status">
                      Продажа этого товара приостановлена — выберите другой пакет
                    </p>
                  ) : (
                    <div className="purchase-actions">
                      <button type="button" className="btn btn-ghost" onClick={handleAdd}>
                        <Icon name="cart" size={17} /> В корзину
                      </button>
                      <button type="button" className="btn btn-primary" onClick={handleBuyNow}>
                        Купить сейчас <Icon name="arrowRight" size={16} />
                      </button>
                    </div>
                  ))}
              </div>

              <div className="guarantees">
                <span>
                  <Icon name="shield" size={16} /> Безопасно
                </span>
                <span>
                  <Icon name="bolt" size={16} /> Моментально
                </span>
                <span>
                  <Icon name="refresh" size={16} /> Возврат средств
                </span>
              </div>
            </div>

            {game.releaseStatus === 'preorder' && (
              <div className="preorder-note" role="note">
                <Icon name="gift" size={16} />
                <p>
                  <b>Это предзаказ.</b> Игра ещё не вышла — товары становятся доступны сразу
                  после релиза. Ключи и валюта выдаются в обычном порядке, статус игры
                  отмечен бейджем «Предзаказ».
                </p>
              </div>
            )}

            <div className="panel">
              <h2>{isKey ? 'Об игре' : 'Об игре и валюте'}</h2>
              <p className="panel-text">{game.description}</p>
              <div className="info-grid">
                <div>
                  <span>{isKey ? 'Товар' : 'Игровая валюта'}</span>
                  <b>{game.currency}</b>
                </div>
                <div>
                  <span>Платформы</span>
                  <b>{game.platform}</b>
                </div>
                <div>
                  <span>Регион</span>
                  <b>Россия · СНГ</b>
                </div>
              </div>
              <ul className="feature-list">
                {game.features.map((feature) => (
                  <li key={feature}>
                    <Icon name="check" size={16} /> {feature}
                  </li>
                ))}
                <li>
                  <Icon name="check" size={16} /> Круглосуточная поддержка после покупки
                </li>
              </ul>
            </div>

            <div className="panel">
              <h2>Как получить заказ</h2>
              <ol className="receive-steps">
                <li>
                  <span>1</span>
                  <div>
                    <b>Выберите пакет и количество</b>
                    <p>Цена в карточке окончательная — скидки и бонусы уже учтены.</p>
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div>
                    <b>Укажите контактные данные и оплатите</b>
                    <p>Карта, СБП, ЮMoney или криптовалюта. Пароль от аккаунта не нужен.</p>
                  </div>
                </li>
                <li>
                  <span>3</span>
                  <div>
                    <b>{isKey ? 'Получите ключ' : 'Дождитесь зачисления'}</b>
                    <p>
                      {isKey
                        ? 'Ключ активации придёт на почту сразу после оплаты и появится в разделе «Мои заказы» — оператор не нужен.'
                        : 'Валюта появится в игре после оплаты. Статус заказа — в разделе «Мои заказы».'}
                    </p>
                  </div>
                </li>
              </ol>
            </div>
          </div>

          <aside className="game-side">
            <div className="panel seller-card">
              <div className="seller-head">
                <span className="logo-mark">G</span>
                <div>
                  <b>GGVAULT</b>
                  <span className="seller-verified">
                    <Icon name="shield" size={12} /> Проверенный продавец
                  </span>
                </div>
              </div>
              <dl className="seller-stats">
                <div>
                  <dt>{game.rating}</dt>
                  <dd>рейтинг</dd>
                </div>
                <div>
                  <dt>58k+</dt>
                  <dd>заказов</dd>
                </div>
              </dl>
              <ul className="seller-list">
                <li>
                  <Icon name="shield" size={16} /> Без пароля от аккаунта
                </li>
                <li>
                  <Icon name="bolt" size={16} /> Моментальная выдача
                </li>
                <li>
                  <Icon name="refresh" size={16} /> Возврат при неудаче
                </li>
                <li>
                  <Icon name="headset" size={16} /> Поддержка 24/7
                </li>
              </ul>
              <a
                href="https://t.me/ggvault"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-block"
              >
                <Icon name="telegram" size={16} /> Задать вопрос
              </a>
            </div>

            <div className="side-note">
              <Icon name="lock" size={18} />
              <div>
                <b>Гарантия возврата</b>
                <p>Если товар не удалось выдать, вернём 100% суммы в течение 24 часов.</p>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Похожие игры</span>
              <h2>Возможно, вас заинтересует</h2>
            </div>
            <Link to="/catalog" className="btn btn-ghost">
              Весь каталог <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          <div className="games-grid">
            {related.map((item) => (
              <GameCard key={item.id} game={item} type={selectedType} />
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
