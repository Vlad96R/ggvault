// Звёзды рейтинга: 5 контурных звёзд + поверх — ряд залитых звёзд,
// обрезанный до процента. Позволяет показывать дробные оценки (4.9 из 5).
const STAR_PATH =
  'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z'

function StarRow() {
  return (
    <span className="stars-row" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((index) => (
        <svg key={index} viewBox="0 0 24 24">
          <path d={STAR_PATH} />
        </svg>
      ))}
    </span>
  )
}

export default function Stars({ value = 0, size = 13, className = '' }) {
  const percent = Math.max(0, Math.min(100, (value / 5) * 100))
  const rounded = Math.round(value * 10) / 10
  return (
    <span
      className={`stars stars-svg${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={`Оценка ${rounded} из 5`}
      style={{ '--star-size': `${size}px` }}
    >
      <StarRow />
      <span className="stars-overlay" style={{ width: `${percent}%` }}>
        <StarRow />
      </span>
    </span>
  )
}
