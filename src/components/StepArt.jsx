// Мини-иллюстрации для шагов «Как это работает» — богаче тонких иконок,
// но в тех же цветах плиток шагов: фиолетовый, бирюза, зелёный/золото.
// Вариант = id иконки из данных шага (search / card / bolt).
const searchArt = (
  <>
    {/* Окно каталога с пунктирным списком */}
    <rect x="6" y="8" width="30" height="24" rx="5" fill="rgba(139,92,246,0.14)" stroke="#a78bfa" strokeWidth="1.8" />
    <path d="M6 15h30" stroke="#a78bfa" strokeWidth="1.6" opacity="0.55" />
    <circle cx="11" cy="11.5" r="1.2" fill="#a78bfa" />
    <circle cx="16" cy="11.5" r="1.2" fill="#a78bfa" opacity="0.6" />
    <path d="M11 21h9" stroke="rgba(167,139,250,0.55)" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 3" />
    {/* Лупа поверх */}
    <circle cx="26" cy="26" r="8.5" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" strokeWidth="2.4" />
    <path d="m32.5 32.5 6 6" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
  </>
)

const cardArt = (
  <>
    {/* Карта */}
    <rect x="4" y="10" width="33" height="23" rx="4.5" fill="rgba(34,211,238,0.1)" stroke="#22d3ee" strokeWidth="1.8" />
    <path d="M4 17.5h33" stroke="#22d3ee" strokeWidth="2.6" />
    <path d="M9 26.5h9" stroke="rgba(34,211,238,0.7)" strokeWidth="2" strokeLinecap="round" />
    {/* Золотая монета у карты */}
    <circle cx="37" cy="34" r="7.5" fill="#f5c542" stroke="#b7791f" strokeWidth="1.6" />
    <circle cx="37" cy="34" r="4" fill="none" stroke="#d99a1f" strokeWidth="1.3" />
  </>
)

const boltArt = (
  <>
    <defs>
      <linearGradient id="sa-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f7cf5e" />
        <stop offset="100%" stopColor="#e0a32e" />
      </linearGradient>
    </defs>
    {/* Монета-медальон */}
    <circle cx="24" cy="26" r="14.5" fill="url(#sa-gold)" stroke="#b7791f" strokeWidth="1.8" />
    <circle cx="24" cy="26" r="9.5" fill="none" stroke="#d99a1f" strokeWidth="1.4" opacity="0.85" />
    {/* Бирюзовая молния внутри — зачисление валюты */}
    <path d="M26 16.5 18.5 27h4.8l-1.3 8.5L29.5 25h-4.8l1.3-8.5Z" fill="#22d3ee" stroke="#0ea5b7" strokeWidth="1" strokeLinejoin="round" />
  </>
)

const arts = {
  search: searchArt,
  card: cardArt,
  bolt: boltArt,
}

export default function StepArt({ variant }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
      className="step-art"
    >
      {arts[variant] ?? boltArt}
    </svg>
  )
}
