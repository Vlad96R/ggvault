import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import EmptyArt from '../components/EmptyArt.jsx'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import { productTypes } from '../data/games.js'
import { plural } from '../utils/format.js'
import { useStore } from '../store/context.js'

const sortOptions = [
  { id: 'popular', label: 'По популярности' },
  { id: 'new', label: 'Сначала новые' },
  { id: 'price', label: 'Сначала дешёвые' },
  { id: 'rating', label: 'По рейтингу' },
]

const allTypes = {
  id: 'all',
  label: 'Все товары',
  short: 'Все',
  icon: 'cart',
  hint: 'Валюта, подписки, скины, ключи и DLC',
}

const typeOptions = [allTypes, ...productTypes]

// Сколько карточек показываем сразу, остальное — кнопкой «Показать ещё»
const PAGE_SIZE = 12

const minPriceFor = (game, type) => {
  const typed = type === 'all' ? game.products : game.products.filter((product) => product.type === type)
  const list = typed.length ? typed : game.products
  // Приостановленные товары не участвуют в цене «от» — как на карточках игр
  const active = list.filter((product) => !product.paused)
  const pool = active.length ? active : list
  return pool.length ? Math.min(...pool.map((product) => product.price)) : 0
}

export default function Catalog() {
  const { games } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''
  const requestedType = searchParams.get('type') ?? 'all'
  const activeType = typeOptions.some((option) => option.id === requestedType)
    ? requestedType
    : 'all'
  // Стандартные жанры + свои, добавленные через админку (подхватываются сами)
  // Жанры фильтра — только те, что реально есть у игр каталога:
  // удалённый админом жанр сразу исчезает из фильтра
  const genreOptions = useMemo(() => {
    const set = new Set()
    games.forEach((game) => {
      ;(game.genres ?? []).forEach((genre) => {
        if (genre) set.add(genre)
      })
    })
    return [...set].sort((a, b) => a.localeCompare(b, 'ru', { sensitivity: 'base' }))
  }, [games])
  // Жанры можно выбирать несколькими: genre=RPG,MMO (старый одиночный тоже работает)
  const genreParam = searchParams.get('genre') ?? ''
  const activeGenres = useMemo(
    () =>
      genreParam
        .split(',')
        .map((item) => item.trim())
        .filter(
          (item, index, list) =>
            genreOptions.includes(item) && list.indexOf(item) === index,
        ),
    [genreParam, genreOptions],
  )
  const years = useMemo(
    () =>
      [...new Set(games.map((game) => game.releaseYear).filter(Boolean))].sort(
        (a, b) => b - a,
      ),
    [games],
  )
  const parseYear = (value) => {
    const year = Number(value)
    return years.includes(year) ? year : null
  }
  const yearFrom = parseYear(searchParams.get('yearFrom'))
  const yearTo = parseYear(searchParams.get('yearTo'))
  // Статус релиза: all — все игры, released — только вышедшие, preorder — предзаказы
  const requestedStatus = searchParams.get('status') ?? 'all'
  const activeStatus = ['all', 'released', 'preorder'].includes(requestedStatus)
    ? requestedStatus
    : 'all'
  const [sort, setSort] = useState('popular')
  const [filtersOpen, setFiltersOpen] = useState(false)
  // Показываем первые PAGE_SIZE карточек, остальное — «Показать ещё».
  // Ключ фильтров храним в состоянии: при смене фильтров счётчик сбрасывается
  // во время рендера, без эффекта
  const [pageState, setPageState] = useState({ key: '', count: PAGE_SIZE })
  const filterKey = [query, activeType, genreParam, activeStatus, yearFrom, yearTo, sort].join('|')
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE
  const showMore = () =>
    setPageState({ key: filterKey, count: visibleCount + PAGE_SIZE })

  const { filteredGames, typeCounts, genreCounts, genreBaseCount } = useMemo(() => {
    const search = query.trim().toLowerCase()
    const searchMatches = games.filter((game) => {
      if (!search) return true
      return [
        game.title,
        game.currency,
        game.category,
        ...(game.genres ?? []),
        ...game.products.map((product) => product.label ?? ''),
      ]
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
    // Статус релиза: у игр из сида поле может отсутствовать — считаем их вышедшими
    const statusGames =
      activeStatus === 'all'
        ? typedGames
        : typedGames.filter((game) => (game.releaseStatus ?? 'released') === activeStatus)
    // Год выхода: можно задать диапазон «от–до» или выбрать один год
    // (одинаковые значения в обоих полях)
    const yearGames = statusGames.filter((game) => {
      if (yearFrom === null && yearTo === null) return true
      if (!game.releaseYear) return false
      if (yearFrom !== null && game.releaseYear < yearFrom) return false
      if (yearTo !== null && game.releaseYear > yearTo) return false
      return true
    })
    const genreBaseCount = yearGames.length

    const genreCounts = genreOptions.reduce((acc, genre) => {
      acc[genre] = yearGames.filter((game) => (game.genres ?? [game.category]).includes(genre))
        .length
      return acc
    }, {})

    const result = yearGames
      .filter(
        (game) =>
          activeGenres.length === 0 ||
          activeGenres.some((genre) =>
            (game.genres ?? [game.category]).includes(genre),
          ),
      )
      .sort((a, b) => {
        if (sort === 'new') {
          // Игры из сида без даты сохраняют исходный порядок каталога
          const dateA = a.createdAt ?? ''
          const dateB = b.createdAt ?? ''
          if (dateA !== dateB) return dateB.localeCompare(dateA)
          return 0
        }
        if (sort === 'price') return minPriceFor(a, activeType) - minPriceFor(b, activeType)
        if (sort === 'rating') return b.rating - a.rating
        return b.reviews - a.reviews
      })

    return { filteredGames: result, typeCounts: counts, genreCounts, genreBaseCount }
  }, [activeGenres, activeStatus, activeType, games, genreOptions, query, sort, yearFrom, yearTo])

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

  const toggleGenre = (genre) => {
    const nextGenres = activeGenres.includes(genre)
      ? activeGenres.filter((item) => item !== genre)
      : [...activeGenres, genre]
    const next = new URLSearchParams(searchParams)
    if (nextGenres.length) next.set('genre', nextGenres.join(','))
    else next.delete('genre')
    setSearchParams(next, { replace: true })
  }

  const handleStatusChange = (status) => {
    const next = new URLSearchParams(searchParams)
    if (status === 'all') next.delete('status')
    else next.set('status', status)
    setSearchParams(next, { replace: true })
  }

  const handleYearChange = (field, value) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(field, value)
    else next.delete(field)
    // Не даём выставить перевёрнутый диапазон: «от» больше «до»
    const from = Number(next.get('yearFrom') || 0)
    const to = Number(next.get('yearTo') || 0)
    if (from && to && from > to) {
      if (field === 'yearFrom') next.set('yearTo', String(from))
      else next.set('yearFrom', String(to))
    }
    setSearchParams(next, { replace: true })
  }

  const resetFilters = () => {
    setSort('popular')
    setSearchParams({}, { replace: true })
    setFiltersOpen(false)
  }

  const filtersActive =
    query.trim() !== '' ||
    activeType !== 'all' ||
    activeGenres.length > 0 ||
    activeStatus !== 'all' ||
    yearFrom !== null ||
    yearTo !== null ||
    sort !== 'popular'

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
            {games.length} игр · валюта, ключи и DLC
          </span>
          <h1>Каталог игровых товаров</h1>
          <p>
            Выберите игру и нужный товар: игровая валюта, подписки, скины, лицензионные ключи
            активации и дополнения (DLC). Цены фиксированные, доставка — от 1 минуты, оплата картой,
            СБП или криптовалютой.
          </p>
          <Link to="/finder" className="btn btn-primary finder-cta">
            <Icon name="sparkles" size={16} /> Не знаете, что выбрать? Подберёт нейросеть
          </Link>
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
                  <span className="filter-label">
                    Жанр{activeGenres.length > 1 ? ` · выбрано ${activeGenres.length}` : ''}
                  </span>
                  <div className="filter-options" role="group" aria-label="Жанр игры">
                    <button
                      type="button"
                      aria-pressed={activeGenres.length === 0}
                      className={`filter-option${activeGenres.length === 0 ? ' active' : ''}`}
                      onClick={() =>
                        setSearchParams(
                          (current) => {
                            const next = new URLSearchParams(current)
                            next.delete('genre')
                            return next
                          },
                          { replace: true },
                        )
                      }
                    >
                      <span>Все жанры</span>
                      <span className="filter-count">{genreBaseCount}</span>
                    </button>
                    {genreOptions.map((genre) => {
                      const active = activeGenres.includes(genre)
                      return (
                        <button
                          key={genre}
                          type="button"
                          aria-pressed={active}
                          className={`filter-option${active ? ' active' : ''}`}
                          onClick={() => toggleGenre(genre)}
                        >
                          <span>{genre}</span>
                          <span className="filter-count">{genreCounts[genre] ?? 0}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">
                    Год выхода
                    {yearFrom !== null && yearFrom === yearTo ? ` · ${yearFrom}` : ''}
                  </span>
                  <div className="year-filter">
                    <label className="sort-select side">
                      <select
                        aria-label="Год выхода от"
                        value={yearFrom ?? ''}
                        onChange={(event) => handleYearChange('yearFrom', event.target.value)}
                      >
                        <option value="">От</option>
                        {years.map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                      <Icon name="chevronDown" size={16} />
                    </label>
                    <label className="sort-select side">
                      <select
                        aria-label="Год выхода до"
                        value={yearTo ?? ''}
                        onChange={(event) => handleYearChange('yearTo', event.target.value)}
                      >
                        <option value="">До</option>
                        {years.map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                      <Icon name="chevronDown" size={16} />
                    </label>
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Статус релиза</span>
                  <div className="filter-options" role="radiogroup" aria-label="Статус релиза">
                    {[
                      { id: 'all', label: 'Все игры' },
                      { id: 'released', label: 'Вышедшие' },
                      { id: 'preorder', label: 'Предзаказы' },
                    ].map((option) => {
                      const active = activeStatus === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          className={`filter-option${active ? ' active' : ''}`}
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleStatusChange(option.id)}
                        >
                          {option.label}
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
                <>
                  <div className="games-grid">
                    {filteredGames.slice(0, visibleCount).map((game) => (
                      <GameCard key={game.id} game={game} type={activeType} />
                    ))}
                  </div>
                  {visibleCount < filteredGames.length && (
                    <div className="load-more">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={showMore}
                      >
                        Показать ещё{' '}
                        <small>
                          (
                          {Math.min(
                            PAGE_SIZE,
                            filteredGames.length - visibleCount,
                          )}{' '}
                          из {filteredGames.length - visibleCount})
                        </small>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="empty-state">
                  <EmptyArt variant="search" />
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
