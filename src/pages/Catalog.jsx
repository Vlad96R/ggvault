import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import { categories, productTypes } from '../data/games.js'
import { plural } from '../utils/format.js'
import { useStore } from '../store/context.js'

const sortOptions = [
  { id: 'popular', label: 'По популярности' },
  { id: 'price', label: 'Сначала дешёвые' },
  { id: 'rating', label: 'По рейтингу' },
]

const allTypes = {
  id: 'all',
  label: 'Все товары',
  short: 'Все',
  icon: 'cart',
  hint: 'Валюта, подписки, скины и ключи',
}

const typeOptions = [allTypes, ...productTypes]

const minPriceFor = (game, type) => {
  const typed = type === 'all' ? game.products : game.products.filter((product) => product.type === type)
  const list = typed.length ? typed : game.products
  return list.length ? Math.min(...list.map((product) => product.price)) : 0
}

export default function Catalog() {
  const { games } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''
  const requestedType = searchParams.get('type') ?? 'all'
  const activeType = typeOptions.some((option) => option.id === requestedType)
    ? requestedType
    : 'all'
  const [category, setCategory] = useState('Все игры')
  const [sort, setSort] = useState('popular')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const { filteredGames, typeCounts, categoryCounts } = useMemo(() => {
    const search = query.trim().toLowerCase()
    const searchMatches = games.filter((game) => {
      if (!search) return true
      return [game.title, game.currency, game.category, ...game.products.map((product) => product.label ?? '')]
        .join(' ')
        .toLowerCase()
        .includes(search)
    })

    const hasType = (game, type) =>
      type === 'all' || game.products.some((product) => product.type === type)

    const counts = typeOptions.reduce((acc, option) => {
      acc[option.id] = searchMatches.filter((game) => hasType(game, option.id)).length
      return acc
    }, {})

    const typedGames = searchMatches.filter((game) => hasType(game, activeType))

    const catCounts = categories.reduce((acc, item) => {
      acc[item] =
        item === 'Все игры'
          ? typedGames.length
          : typedGames.filter((game) => game.category === item).length
      return acc
    }, {})

    const result = typedGames
      .filter((game) => category === 'Все игры' || game.category === category)
      .sort((a, b) => {
        if (sort === 'price') return minPriceFor(a, activeType) - minPriceFor(b, activeType)
        if (sort === 'rating') return b.rating - a.rating
        return b.reviews - a.reviews
      })

    return { filteredGames: result, typeCounts: counts, categoryCounts: catCounts }
  }, [activeType, category, games, query, sort])

  const handleQueryChange = (value) => {
    const next = new URLSearchParams(searchParams)
    if (value.trim()) next.set('q', value)
    else next.delete('q')
    setSearchParams(next, { replace: true })
  }

  const handleTypeChange = (type) => {
    const next = new URLSearchParams(searchParams)
    if (type === 'all') next.delete('type')
    else next.set('type', type)
    setSearchParams(next, { replace: true })
    setFiltersOpen(false)
  }

  const handleCategoryChange = (item) => {
    setCategory(item)
    setFiltersOpen(false)
  }

  const resetFilters = () => {
    setCategory('Все игры')
    setSort('popular')
    setSearchParams({}, { replace: true })
    setFiltersOpen(false)
  }

  const filtersActive =
    query.trim() !== '' || activeType !== 'all' || category !== 'Все игры' || sort !== 'popular'

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Каталог</span>
          </nav>
          <span className="eyebrow">
            {games.length} игр · валюта, подписки и скины
          </span>
          <h1>Каталог игровых товаров</h1>
          <p>
            Выберите игру и нужный товар: игровая валюта, подписки, скины или лицензионные ключи
            активации. Цены фиксированные, доставка — от 1 минуты, оплата картой, СБП или
            криптовалютой.
          </p>
        </div>
      </section>

      <section className="section catalog-section">
        <div className="container">
          <div className="catalog-layout">
            <aside
              className={`catalog-side${filtersOpen ? ' open' : ''}`}
              id="catalog-filters"
            >
              <div className="filter-panel">
                <div className="filter-head">
                  <b>
                    <Icon name="filter" size={16} /> Фильтры
                  </b>
                  {filtersActive && (
                    <button type="button" className="link-btn" onClick={resetFilters}>
                      <Icon name="refresh" size={14} /> Сбросить
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn small filter-close"
                    onClick={() => setFiltersOpen(false)}
                    aria-label="Закрыть фильтры"
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Тип товара</span>
                  <div className="filter-options" role="radiogroup" aria-label="Тип товара">
                    {typeOptions.map((option) => {
                      const active = activeType === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`type-option${active ? ' active' : ''}`}
                          onClick={() => handleTypeChange(option.id)}
                        >
                          <Icon name={option.icon} size={16} />
                          <span className="type-option-copy">
                            <span>{option.label}</span>
                            <small>{option.hint}</small>
                          </span>
                          <span className="filter-count">{typeCounts[option.id] ?? 0}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Категория</span>
                  <div className="filter-options" role="radiogroup" aria-label="Категория игры">
                    {categories.map((item) => {
                      const active = category === item
                      return (
                        <button
                          key={item}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`filter-option${active ? ' active' : ''}`}
                          onClick={() => handleCategoryChange(item)}
                        >
                          <span>{item}</span>
                          <span className="filter-count">{categoryCounts[item] ?? 0}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Сортировка</span>
                  <label className="sort-select side">
                    <Icon name="filter" size={16} />
                    <select value={sort} onChange={(event) => setSort(event.target.value)}>
                      {sortOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevronDown" size={16} />
                  </label>
                </div>
              </div>
            </aside>

            <div className="catalog-main">
              <h2 className="sr-only">Игры в каталоге</h2>
              <div className="catalog-toolbar">
                <div className="catalog-search">
                  <Icon name="search" size={18} />
                  <input
                    value={query}
                    onChange={(event) => handleQueryChange(event.target.value)}
                    placeholder="Поиск по игре, валюте или товару"
                    aria-label="Поиск по каталогу"
                  />
                  {query && (
                    <button
                      type="button"
                      className="clear-search"
                      onClick={() => handleQueryChange('')}
                      aria-label="Очистить поиск"
                    >
                      <Icon name="close" size={15} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className={`filter-toggle${filtersOpen ? ' active' : ''}`}
                  onClick={() => setFiltersOpen((value) => !value)}
                  aria-expanded={filtersOpen}
                  aria-controls="catalog-filters"
                >
                  <Icon name={filtersOpen ? 'close' : 'filter'} size={16} />
                  {filtersOpen ? 'Скрыть' : 'Фильтры'}
                </button>
              </div>

              <div className="catalog-meta">
                <span>
                  Найдено: {filteredGames.length}{' '}
                  {plural(filteredGames.length, 'игра', 'игры', 'игр')}
                </span>
                {filtersActive && (
                  <button type="button" className="link-btn" onClick={resetFilters}>
                    <Icon name="refresh" size={14} /> Сбросить фильтры
                  </button>
                )}
              </div>

              {filteredGames.length > 0 ? (
                <div className="games-grid">
                  {filteredGames.map((game) => (
                    <GameCard key={game.id} game={game} type={activeType} />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span className="empty-icon">
                    <Icon name="search" size={28} />
                  </span>
                  <h3>Ничего не нашлось</h3>
                  <p>
                    Попробуйте изменить запрос или выбрать другой тип товара. Если игры нет в
                    каталоге — напишите нам, скорее всего, мы сможем её добавить.
                  </p>
                  <div className="empty-actions">
                    <button type="button" className="btn btn-primary" onClick={resetFilters}>
                      Сбросить фильтры
                    </button>
                    <a
                      href="https://t.me/ggvault"
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost"
                    >
                      <Icon name="telegram" size={16} /> Написать в поддержку
                    </a>
                  </div>
                </div>
              )}

              <div className="catalog-help">
                <span className="catalog-help-icon">
                  <Icon name="headset" size={22} />
                </span>
                <div>
                  <b>Не нашли нужную игру или товар?</b>
                  <p>Добавим в каталог в течение дня и предложим персональную цену.</p>
                </div>
                <Link to="/contacts" className="btn btn-ghost btn-sm">
                  Связаться <Icon name="arrowRight" size={15} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
