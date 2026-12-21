// Знак логотипа GGVAULT — дверца сейфа (vault) с золотым замком-ступицей.
// Рисуется кодом в цветах сайта: белые штрихи на фиолетовом градиенте плитки.
// Плитка с градиентом и тенью остаётся на .logo-mark (см. index.css).
export default function LogoMark() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="12.5" fill="none" stroke="#fff" strokeWidth="2.4" opacity="0.95" />
      <circle cx="20" cy="20" r="7.6" fill="none" stroke="#fff" strokeWidth="1.3" opacity="0.4" />
      {/* Спицы ручки сейфа по диагоналям */}
      <g stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.95">
        <path d="M25.4 14.6l2.7-2.7" />
        <path d="M25.4 25.4l2.7 2.7" />
        <path d="M14.6 14.6l-2.7-2.7" />
        <path d="M14.6 25.4l-2.7 2.7" />
      </g>
      {/* Золотая ступица-замок */}
      <circle cx="20" cy="20" r="2.6" fill="#f5c542" stroke="#b7791f" strokeWidth="1" />
      <circle cx="20" cy="20" r="0.8" fill="#b7791f" />
      {/* Блик */}
      <path
        d="M11.5 14.2a10 10 0 0 1 6-4.9"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  )
}
