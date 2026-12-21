// Плашки платёжных систем: узнаваемые знаки, нарисованные кодом (SVG).
// Вордмарки (VISA, СБП) заливаются currentColor — цвет задаёт CSS и
// подстраивается под тему; фирменные знаки (МИР, Mastercard, USDT) — цветные.
const wordmark = {
  fontWeight: 900,
  fontSize: 11,
  letterSpacing: '0.06em',
  fontFamily: "'Segoe UI', Arial, sans-serif",
}

const mir = (
  <svg viewBox="0 0 52 18" role="img" aria-label="МИР">
    {/* Флажок-росчерк над буквами — намёк на фирменный знак МИР */}
    <path
      d="M20.5 4.4c3-1.5 6-1.5 9 0"
      fill="none"
      stroke="#2ecc8f"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <text
      x="26"
      y="14.5"
      textAnchor="middle"
      fill="#2ecc8f"
      style={wordmark}
    >
      МИР
    </text>
  </svg>
)

const visa = (
  <svg viewBox="0 0 52 18" role="img" aria-label="VISA">
    <text
      x="26"
      y="14"
      textAnchor="middle"
      fill="currentColor"
      style={{ ...wordmark, fontStyle: 'italic', letterSpacing: '0.14em' }}
    >
      VISA
    </text>
  </svg>
)

const mastercard = (
  <svg viewBox="0 0 34 20" role="img" aria-label="Mastercard">
    <circle cx="13" cy="10" r="8.4" fill="#EB001B" />
    <circle cx="21" cy="10" r="8.4" fill="#F79E1B" />
    {/* Пересечение кругов — фирменный оранжевый «лепесток» */}
    <path d="M17 3.1a8.4 8.4 0 0 1 0 13.8 8.4 8.4 0 0 1 0-13.8Z" fill="#FF5F00" />
  </svg>
)

const sbp = (
  <svg viewBox="0 0 52 18" role="img" aria-label="СБП">
    {/* Стрелки СБП — четыре треугольника по кругу */}
    <g>
      <path d="M5.2 4.2 10 6.6 5.2 9V4.2Z" fill="#22d3ee" />
      <path d="M10.4 9.4 15.2 11.8 10.4 14.2V9.4Z" fill="#a78bfa" />
      <path d="M10 1.4 5.2 3.8v.4L10 6.6V1.4Z" fill="#f5c542" />
      <path d="M5.2 9.4v4.8L10 11.8 5.2 9.4Z" fill="#34d399" />
    </g>
    <text x="33" y="13.5" textAnchor="middle" fill="currentColor" style={wordmark}>
      СБП
    </text>
  </svg>
)

const usdt = (
  <svg viewBox="0 0 20 20" role="img" aria-label="USDT">
    <circle cx="10" cy="10" r="9" fill="#26A17B" />
    <g stroke="#fff" strokeWidth="1.5" strokeLinecap="round" fill="none">
      <path d="M5.6 6.2h8.8" />
      <path d="M5.6 8.6h8.8" />
      <path d="M10 8.6v7.2" />
    </g>
  </svg>
)

const logos = {
  mir,
  visa,
  mastercard,
  sbp,
  usdt,
}

const defaultSet = ['mir', 'visa', 'mastercard', 'sbp', 'usdt']

// Один бейдж: <span className="pay-logo"><svg …/></span>
export function PayLogo({ name }) {
  const logo = logos[name]
  if (!logo) return null
  return <span className="pay-logo">{logo}</span>
}

// Набор для строк «мы принимаем»: Checkout и подвал.
export default function PayLogos({ names = defaultSet }) {
  return (
    <>
      {names.map((name) => (
        <PayLogo key={name} name={name} />
      ))}
    </>
  )
}
