// Иллюстрации пустых состояний в стилистике маскота KingCat:
// тёмный кот (#3b3357), золото, бирюза и фиолетовый сайта.
// Варианты (variant):
//   chest  — открытый пустой сундук, из-за него выглядывает кот (корзина пуста);
//   search — кот с грустной мордочкой в линзе лупы поверх карточек (ничего не нашлось);
//   gift   — кот выглядывает из-за коробки-подарка (заказов пока нет);
//   door   — закрытая дверь уровня с табличкой 404, кот смотрит на неё (страница не найдена).
const labels = {
  chest: 'Открытый пустой сундук, из-за него выглядит кот',
  search: 'Грустный кот в линзе лупы ищет игру',
  gift: 'Кот выглядывает из-за коробки-подарка',
  door: 'Кот смотрит на закрытую дверь уровня 404',
}

const spark = (
  <>
    {/* Четырёхлучевые блёстки, как у маскота */}
    <path
      className="ea-spark"
      style={{ animationDelay: '0.3s' }}
      d="M56 38l1.6 3.6 3.6 1.6-3.6 1.6L56 48.4l-1.6-3.6-3.6-1.6 3.6-1.6L56 38Z"
      fill="#22d3ee"
    />
    <path
      className="ea-spark"
      style={{ animationDelay: '1.1s' }}
      d="M170 44l1.7 3.8 3.8 1.7-3.8 1.7-1.7 3.8-1.7-3.8-3.8-1.7 3.8-1.7 1.7-3.8Z"
      fill="#f5c542"
    />
    <path
      className="ea-spark"
      style={{ animationDelay: '1.9s' }}
      d="M176 96l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3 1.3-3Z"
      fill="#a78bfa"
    />
  </>
)

const chestArt = (
  <g>
    <ellipse cx="110" cy="140" rx="78" ry="9" fill="#0a0a12" opacity="0.35" />
    {/* Открытая крышка — откинута назад влево */}
    <g transform="rotate(-24 68 86)">
      <rect x="62" y="62" width="96" height="26" rx="9" fill="#9a6a33" stroke="#5b3a1c" strokeWidth="2" />
      <rect x="100" y="62" width="10" height="26" fill="#f5c542" stroke="#5b3a1c" strokeWidth="1.5" />
    </g>
    {/* Кот выглядывает из-за сундука справа */}
    <g stroke="#2c2745" strokeWidth="2" strokeLinejoin="round">
      <path d="M158 84 L153 66 L168 76 Z" fill="#3b3357" />
      <path d="M178 78 L188 66 L189 82 Z" fill="#3b3357" />
    </g>
    <circle cx="172" cy="92" r="13" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
    <ellipse cx="167" cy="88" rx="3" ry="3.6" fill="#22d3ee" />
    <ellipse cx="178" cy="88" rx="3" ry="3.6" fill="#22d3ee" />
    {/* Корпус сундука — пустой внутри */}
    <rect x="64" y="84" width="92" height="50" rx="8" fill="#8a5a2b" stroke="#5b3a1c" strokeWidth="2" />
    <rect x="72" y="84" width="76" height="12" rx="4" fill="#3d2a12" />
    <rect x="100" y="84" width="10" height="50" fill="#f5c542" stroke="#5b3a1c" strokeWidth="1.5" />
    <circle cx="105" cy="114" r="6" fill="#f5c542" stroke="#b7791f" strokeWidth="1.5" />
    <circle cx="105" cy="112.5" r="1.4" fill="#5b3a1c" />
    {/* Одинокая монета над сундуком */}
    <g className="ea-float">
      <circle cx="108" cy="36" r="9" fill="#f5c542" stroke="#b7791f" strokeWidth="1.6" />
      <circle cx="108" cy="36" r="5.4" fill="none" stroke="#d99a1f" strokeWidth="1.3" />
    </g>
    {spark}
  </g>
)

const searchArt = (
  <g>
    <ellipse cx="108" cy="140" rx="72" ry="9" fill="#0a0a12" opacity="0.35" />
    {/* Стопка карточек игр пунктиром */}
    <rect x="58" y="32" width="76" height="52" rx="9" transform="rotate(-8 96 58)" fill="rgba(255,255,255,0.03)" stroke="rgba(167,139,250,0.4)" strokeWidth="1.6" strokeDasharray="5 5" />
    <rect x="82" y="46" width="76" height="52" rx="9" transform="rotate(6 120 72)" fill="rgba(255,255,255,0.03)" stroke="rgba(34,211,238,0.35)" strokeWidth="1.6" strokeDasharray="5 5" />
    <defs>
      <clipPath id="ea-lens-clip">
        <circle cx="106" cy="74" r="26" />
      </clipPath>
    </defs>
    {/* Грустный кот в линзе */}
    <g clipPath="url(#ea-lens-clip)">
      <circle cx="106" cy="80" r="18" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
      <path d="M92 72 L88 55 L102 63 Z" fill="#3b3357" stroke="#2c2745" strokeWidth="2" strokeLinejoin="round" />
      <path d="M120 72 L124 55 L110 63 Z" fill="#3b3357" stroke="#2c2745" strokeWidth="2" strokeLinejoin="round" />
      <path d="M96 80 Q100 84 104 80" fill="none" stroke="#2c2745" strokeWidth="2" strokeLinecap="round" />
      <path d="M108 80 Q112 84 116 80" fill="none" stroke="#2c2745" strokeWidth="2" strokeLinecap="round" />
      <path d="M103 88 L109 88" fill="none" stroke="#2c2745" strokeWidth="1.8" strokeLinecap="round" />
    </g>
    {/* Лупа */}
    <circle cx="106" cy="74" r="30" fill="rgba(34,211,238,0.08)" stroke="#22d3ee" strokeWidth="3.5" />
    <circle cx="106" cy="74" r="25.5" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.2" />
    <path d="M128 97 L152 122" stroke="#22d3ee" strokeWidth="6" strokeLinecap="round" />
    <path d="M130 99 L148 117" stroke="rgba(255,255,255,0.5)" strokeWidth="1.6" strokeLinecap="round" />
    {spark}
    <path
      className="ea-spark"
      style={{ animationDelay: '0.7s' }}
      d="M52 96l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4 1.4-3.2Z"
      fill="#a78bfa"
    />
  </g>
)

const giftArt = (
  <g>
    <ellipse cx="110" cy="140" rx="72" ry="9" fill="#0a0a12" opacity="0.35" />
    {/* Кот прячется за коробкой: видны уши, макушка и глаза */}
    <circle cx="110" cy="60" r="16" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
    <g stroke="#2c2745" strokeWidth="2" strokeLinejoin="round">
      <path d="M98 50 L95 34 L108 43 Z" fill="#3b3357" />
      <path d="M122 50 L125 34 L112 43 Z" fill="#3b3357" />
    </g>
    <ellipse cx="104" cy="58" rx="3" ry="3.6" fill="#22d3ee" />
    <ellipse cx="116" cy="58" rx="3" ry="3.6" fill="#22d3ee" />
    {/* Коробка-подарок */}
    <rect x="78" y="84" width="64" height="50" rx="6" fill="#6d28d9" stroke="#4c1d95" strokeWidth="2" />
    <rect x="72" y="66" width="76" height="18" rx="6" fill="#7c3aed" stroke="#4c1d95" strokeWidth="2" />
    <rect x="103" y="66" width="14" height="68" fill="#f5c542" stroke="#b7791f" strokeWidth="1.5" />
    <g fill="#f5c542" stroke="#b7791f" strokeWidth="1.5">
      <ellipse cx="99" cy="59" rx="10" ry="6" transform="rotate(-22 99 59)" />
      <ellipse cx="121" cy="59" rx="10" ry="6" transform="rotate(22 121 59)" />
      <circle cx="110" cy="61" r="4.5" />
    </g>
    {/* Монетки по бокам */}
    <g className="ea-float" style={{ animationDelay: '0.5s' }}>
      <circle cx="56" cy="98" r="6.5" fill="#f5c542" stroke="#b7791f" strokeWidth="1.5" />
    </g>
    <g className="ea-float" style={{ animationDelay: '1.3s' }}>
      <circle cx="168" cy="90" r="7.5" fill="#f5c542" stroke="#b7791f" strokeWidth="1.5" />
      <circle cx="168" cy="90" r="4.2" fill="none" stroke="#d99a1f" strokeWidth="1.2" />
    </g>
    {spark}
  </g>
)

const doorArt = (
  <g>
    <ellipse cx="112" cy="140" rx="76" ry="9" fill="#0a0a12" opacity="0.35" />
    {/* Дверь уровня со свечением */}
    <ellipse cx="130" cy="86" rx="52" ry="58" fill="rgba(139,92,246,0.14)" />
    <path d="M96 132 V64 a34 34 0 0 1 68 0 V132" fill="#1d1b32" stroke="#8b5cf6" strokeWidth="2.5" />
    <path d="M104 132 V66 a26 26 0 0 1 52 0 V132" fill="none" stroke="rgba(167,139,250,0.45)" strokeWidth="1.4" />
    {/* Табличка 404 */}
    <rect x="111" y="54" width="38" height="19" rx="5" fill="#0a0a12" stroke="#8b5cf6" strokeWidth="1.6" />
    <text
      x="130"
      y="68"
      textAnchor="middle"
      fill="#c4b5fd"
      style={{ fontWeight: 900, fontSize: 12, letterSpacing: '0.05em', fontFamily: "'Segoe UI', Arial, sans-serif" }}
    >
      404
    </text>
    {/* Замок */}
    <circle cx="130" cy="98" r="7.5" fill="#0a0a12" stroke="#f5c542" strokeWidth="1.8" />
    <circle cx="130" cy="96" r="1.8" fill="#f5c542" />
    <path d="M130 97.5v3.5" stroke="#f5c542" strokeWidth="1.8" strokeLinecap="round" />
    {/* Кот спиной смотрит на дверь */}
    <g className="ea-tail">
      <path d="M52 124 Q38 120 40 104" fill="none" stroke="#3b3357" strokeWidth="7" strokeLinecap="round" />
    </g>
    <ellipse cx="60" cy="114" rx="16" ry="18" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
    <circle cx="60" cy="88" r="13" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
    <g stroke="#2c2745" strokeWidth="2" strokeLinejoin="round">
      <path d="M50 80 L47 66 L59 74 Z" fill="#3b3357" />
      <path d="M70 80 L73 66 L61 74 Z" fill="#3b3357" />
    </g>
    {/* Кот чуть повернул голову — виден краешек глаза */}
    <ellipse cx="67" cy="88" rx="2.4" ry="3" fill="#22d3ee" />
    {spark}
    <path
      className="ea-spark"
      style={{ animationDelay: '1.5s' }}
      d="M186 60l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4 1.4-3.2Z"
      fill="#22d3ee"
    />
  </g>
)

const variants = {
  chest: chestArt,
  search: searchArt,
  gift: giftArt,
  door: doorArt,
}

export default function EmptyArt({ variant = 'chest', className = '' }) {
  return (
    <svg
      viewBox="0 0 220 160"
      role="img"
      aria-label={labels[variant] ?? labels.chest}
      className={`empty-art-svg${className ? ` ${className}` : ''}`}
    >
      <style>{`
        .ea-float { animation: ea-float 3.6s ease-in-out infinite; }
        @keyframes ea-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-5px); }
        }
        .ea-spark {
          transform-box: fill-box;
          transform-origin: center;
          animation: ea-spark 2.8s ease-in-out infinite;
        }
        @keyframes ea-spark {
          0%, 100% { opacity: 0.25; transform: scale(0.7); }
          50% { opacity: 1; transform: scale(1.12); }
        }
        .ea-tail { transform-origin: 52px 124px; animation: ea-tail 3.4s ease-in-out infinite; }
        @keyframes ea-tail {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(9deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .ea-float, .ea-spark, .ea-tail { animation: none; }
        }
      `}</style>
      {variants[variant] ?? variants.chest}
    </svg>
  )
}
