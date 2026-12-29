import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import Stars from '../components/Stars.jsx'
import { reviews as demoReviews } from '../data/games.js'
import { useStore } from '../store/context.js'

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

export default function Reviews() {
  const [reviewSort, setReviewSort] = useState('new')
  const [ratingFilter, setRatingFilter] = useState(null)
  // Звезда под курсором — для подсветки ряда до неё
  const [hoveredStar, setHoveredStar] = useState(null)
  const {
    reviews: liveReviews,
    refreshReviews,
  } = useStore()

  // Сортировку и фильтр по звёздам считает сервер: при смене варианта
  // перечитываем ленту. Демо-отзывы добирают витрину, пока реальных отзывов
  // мало, и всегда идут после них — серверный порядок сохраняется.
  const changeReviewSort = (nextSort) => {
    if (nextSort === reviewSort) return
    setReviewSort(nextSort)
    refreshReviews(nextSort, ratingFilter).catch(() => {})
  }

  const changeRatingFilter = (nextRating) => {
    if (nextRating === ratingFilter) return
    setRatingFilter(nextRating)
    refreshReviews(reviewSort, nextRating).catch(() => {})
  }

  const showcaseReviews = useMemo(() => {
    const demo = ratingFilter ? demoReviews.filter((review) => review.rating === ratingFilter) : demoReviews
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
      ...demo.map((review) => ({ ...review, key: review.name })),
    ]
    return merged.slice(0, MAX_REVIEWS)
  }, [liveReviews, ratingFilter])

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Отзывы</span>
          </nav>
          <span className="eyebrow">Отзывы</span>
          <h1>Что говорят игроки</h1>
          <p>Реальные отзывы клиентов за последнюю неделю.</p>
        </div>
      </section>

      <section className="section section-muted" id="reviews">
        <div className="container">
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
          <div className="reviews-toolbar">
            <span className="reviews-toolbar-label">Оценка</span>
            <div
              className="star-filter"
              role="radiogroup"
              aria-label="Фильтр по оценке"
              onMouseLeave={() => setHoveredStar(null)}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={ratingFilter === value}
                  aria-label={`Отзывы с оценкой ${value} из 5`}
                  title={value === ratingFilter ? `Убрать фильтр: оценка ${value}` : `Отзывы с оценкой ${value}`}
                  className={`star-filter-btn${(hoveredStar ?? ratingFilter ?? 0) >= value ? ' filled' : ''}${
                    ratingFilter === value ? ' active' : ''
                  }`}
                  onMouseEnter={() => setHoveredStar(value)}
                  onClick={() => changeRatingFilter(ratingFilter === value ? null : value)}
                >
                  <Icon name="star" size={22} />
                </button>
              ))}
              {ratingFilter && (
                <button type="button" className="star-filter-reset" onClick={() => changeRatingFilter(null)}>
                  Сбросить
                </button>
              )}
            </div>
          </div>
          <div className="reviews-grid">
            {showcaseReviews.length ? (
              showcaseReviews.map((review) => (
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
              ))
            ) : (
              <p className="reviews-empty">
                Отзывов с такой оценкой пока нет — выберите другую звёздность.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
