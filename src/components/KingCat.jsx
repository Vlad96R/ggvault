// Кот-король на сокровищах — маскот страницы «Подбор игры для тебя».
// Нарисован кодом (SVG) в цветах сайта: фиолетовый градиент, бирюза и золото.
// Настроения (mood):
//   idle     — кот покачивается, хвост машет, глаза моргают, корона блестит;
//   thinking — идёт подбор: хвост машет медленно, кот смотрит вверх,
//              над головой подпрыгивают точки, как в индикаторе набора;
//   sad      — ошибка: глаза закрыты, слеза, корона и хвост поникли,
//              блёстки приглушены.
export default function KingCat({ className, mood = 'idle', decorative = false }) {
  const sad = mood === 'sad'
  return (
    <svg
      className={`kc kc-${mood}${className ? ` ${className}` : ''}`}
      viewBox="0 0 320 280"
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': 'Кот-король в короне сидит на сокровищах' })}
    >
      <style>{`
        .kc-bob { animation: kc-bob 4.5s ease-in-out infinite; }
        @keyframes kc-bob {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        .kc-sad .kc-bob { animation-duration: 7s; }
        .kc-tail { transform-origin: 196px 214px; animation: kc-tail 2.8s ease-in-out infinite; }
        @keyframes kc-tail {
          0%, 100% { transform: rotate(6deg); }
          50% { transform: rotate(-10deg); }
        }
        .kc-thinking .kc-tail { animation-duration: 6.5s; }
        .kc-sad .kc-tail { animation: none; transform: rotate(20deg); }
        .kc-eye { transform-box: fill-box; transform-origin: center; animation: kc-blink 4.4s infinite; }
        @keyframes kc-blink {
          0%, 91%, 100% { transform: scaleY(1); }
          94%, 96% { transform: scaleY(0.08); }
        }
        .kc-spark {
          transform-box: fill-box;
          transform-origin: center;
          animation: kc-spark 2.6s ease-in-out infinite;
        }
        @keyframes kc-spark {
          0%, 100% { opacity: 0.25; transform: scale(0.7) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.15) rotate(18deg); }
        }
        .kc-glint { animation: kc-glint 3.2s ease-in-out infinite; }
        @keyframes kc-glint {
          0%, 100% { opacity: 0.2; }
          45% { opacity: 1; }
          55% { opacity: 0.3; }
        }
        .kc-sad .kc-spark, .kc-sad .kc-glint { animation: none; opacity: 0.12; }
        /* Точки «думает» над головой */
        .kc-think { display: none; }
        .kc-thinking .kc-think { display: initial; }
        .kc-think-dot {
          transform-box: fill-box;
          transform-origin: center;
          animation: kc-think-bob 1.2s ease-in-out infinite;
        }
        @keyframes kc-think-bob {
          0%, 100% { transform: translateY(0); opacity: 0.55; }
          50% { transform: translateY(-5px); opacity: 1; }
        }
        /* Слеза при ошибке */
        .kc-tear { display: none; }
        .kc-sad .kc-tear {
          display: initial;
          transform-box: fill-box;
          transform-origin: center;
          animation: kc-tear-fall 1.8s ease-in infinite;
        }
        @keyframes kc-tear-fall {
          0% { opacity: 0; transform: translateY(0); }
          25% { opacity: 1; }
          100% { opacity: 0; transform: translateY(12px); }
        }
        /* Поникшая корона */
        .kc-crown-tilt { transform-box: fill-box; transform-origin: 50% 100%; }
        .kc-sad .kc-crown-tilt { transform: rotate(-10deg); }
        @media (prefers-reduced-motion: reduce) {
          .kc-bob, .kc-tail, .kc-eye, .kc-spark, .kc-glint, .kc-think-dot, .kc-tear {
            animation: none;
          }
        }
      `}</style>

      <defs>
        <radialGradient id="kc-glow">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kc-cape" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
        <linearGradient id="kc-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f7cf5e" />
          <stop offset="100%" stopColor="#e0a32e" />
        </linearGradient>
      </defs>

      {/* Свечение за троном */}
      <circle cx="160" cy="150" r="128" fill="url(#kc-glow)" />

      {/* Тень под горкой */}
      <ellipse cx="160" cy="258" rx="130" ry="14" fill="#0a0a12" opacity="0.35" />

      {/* Сундук слева */}
      <g stroke="#5b3a1c" strokeWidth="1.5">
        <rect x="18" y="214" width="34" height="26" rx="4" fill="#8a5a2b" />
        <path d="M18 224 Q35 208 52 224" fill="#9a6a33" />
        <rect x="32" y="214" width="6" height="26" fill="#f5c542" />
        <circle cx="35" cy="230" r="3" fill="#f5c542" />
      </g>

      {/* Горка золота */}
      <ellipse cx="160" cy="247" rx="122" ry="24" fill="url(#kc-gold)" stroke="#b7791f" strokeWidth="2" />

      {/* Монеты: лежачие */}
      <g stroke="#b7791f" strokeWidth="1.5" fill="#f5c542">
        <ellipse cx="86" cy="244" rx="13" ry="5" />
        <ellipse cx="118" cy="251" rx="14" ry="5.5" />
        <ellipse cx="205" cy="251" rx="14" ry="5.5" />
        <ellipse cx="238" cy="243" rx="12" ry="5" />
      </g>
      {/* Монеты: стопка слева */}
      <g stroke="#b7791f" strokeWidth="1.5">
        <ellipse cx="70" cy="238" rx="11" ry="4" fill="#e0a32e" />
        <ellipse cx="70" cy="232" rx="11" ry="4" fill="#f5c542" />
        <ellipse cx="70" cy="226" rx="11" ry="4" fill="#f7cf5e" />
      </g>
      {/* Монеты: стоячие */}
      <g stroke="#b7791f" strokeWidth="1.5" fill="#f5c542">
        <circle cx="100" cy="233" r="10" />
        <circle cx="132" cy="239" r="11" />
        <circle cx="192" cy="237" r="11" />
        <circle cx="224" cy="231" r="9.5" />
      </g>
      <g fill="none" stroke="#d99a1f" strokeWidth="1.5">
        <circle cx="100" cy="233" r="6" />
        <circle cx="132" cy="239" r="7" />
        <circle cx="192" cy="237" r="7" />
        <circle cx="224" cy="231" r="6" />
      </g>

      {/* Самоцветы */}
      <polygon points="245,226 251,233 245,240 239,233" fill="#22d3ee" stroke="#0ea5b7" strokeWidth="1.5" />
      <polygon points="76,223 81,229 76,235 71,229" fill="#8b5cf6" stroke="#6d28d9" strokeWidth="1.5" />

      {/* Кот-король */}
      <g className="kc-bob">
        {/* Точки «думает» — видны только в этом настроении */}
        <g className="kc-think" fill="#a78bfa">
          <circle className="kc-think-dot" style={{ animationDelay: '0s' }} cx="150" cy="86" r="3.2" />
          <circle className="kc-think-dot" style={{ animationDelay: '0.15s' }} cx="160" cy="81" r="3.8" />
          <circle className="kc-think-dot" style={{ animationDelay: '0.3s' }} cx="170" cy="86" r="3.2" />
        </g>

        {/* Плащ за телом */}
        <path
          d="M112 178 Q108 222 126 238 L194 238 Q212 222 208 178 Q160 166 112 178 Z"
          fill="url(#kc-cape)"
          stroke="#4c1d95"
          strokeWidth="1.5"
        />
        {/* Меховая опушка плаща */}
        <path
          d="M118 182 Q160 206 202 182"
          fill="none"
          stroke="#f4f3fb"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <circle cx="160" cy="192" r="4" fill="#f5c542" stroke="#b7791f" strokeWidth="1" />

        {/* Хвост */}
        <g className="kc-tail">
          <path
            d="M196 214 Q236 210 240 178"
            fill="none"
            stroke="#3b3357"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <circle cx="240" cy="178" r="7" fill="#575080" />
        </g>

        {/* Тело и лапы */}
        <ellipse cx="160" cy="206" rx="40" ry="32" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
        <ellipse cx="160" cy="214" rx="24" ry="20" fill="#575080" />
        <ellipse cx="146" cy="232" rx="11" ry="7" fill="#575080" stroke="#2c2745" strokeWidth="1.5" />
        <ellipse cx="174" cy="232" rx="11" ry="7" fill="#575080" stroke="#2c2745" strokeWidth="1.5" />

        {/* Уши */}
        <g stroke="#2c2745" strokeWidth="2" strokeLinejoin="round">
          <path d="M132 132 L128 104 L152 120 Z" fill="#3b3357" />
          <path d="M188 132 L192 104 L168 120 Z" fill="#3b3357" />
        </g>
        <path d="M136 126 L134 112 L146 121 Z" fill="#575080" />
        <path d="M184 126 L186 112 L174 121 Z" fill="#575080" />

        {/* Голова */}
        <circle cx="160" cy="148" r="34" fill="#3b3357" stroke="#2c2745" strokeWidth="2" />
        {/* Полоски на лбу */}
        <g stroke="#2c2745" strokeWidth="3" strokeLinecap="round">
          <path d="M154 120 v8" />
          <path d="M160 118 v10" />
          <path d="M166 120 v8" />
        </g>

        {/* Глаза: открытые (idle/thinking) или грустно закрытые (sad) */}
        {sad ? (
          <g>
            <path
              d="M140 151 Q147 157 154 151"
              fill="none"
              stroke="#2c2745"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M166 151 Q173 157 180 151"
              fill="none"
              stroke="#2c2745"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              className="kc-tear"
              d="M173 157 C176 162 176 166 173 167.5 C170 166 170 162 173 157 Z"
              fill="#22d3ee"
              stroke="#0ea5b7"
              strokeWidth="0.8"
            />
          </g>
        ) : (
          <g>
            <g className="kc-eye">
              <ellipse cx="147" cy="148" rx="6.5" ry="7.5" fill="#22d3ee" />
              {/* В режиме «думает» зрачки смотрят вверх */}
              <ellipse cx="147" cy={mood === 'thinking' ? 145.5 : 149} rx="2.8" ry="5" fill="#0a0a12" />
              <circle cx="149.2" cy={mood === 'thinking' ? 142 : 145.5} r="1.6" fill="#eafcff" />
            </g>
            <g className="kc-eye">
              <ellipse cx="173" cy="148" rx="6.5" ry="7.5" fill="#22d3ee" />
              <ellipse cx="173" cy={mood === 'thinking' ? 145.5 : 149} rx="2.8" ry="5" fill="#0a0a12" />
              <circle cx="175.2" cy={mood === 'thinking' ? 142 : 145.5} r="1.6" fill="#eafcff" />
            </g>
          </g>
        )}

        {/* Румянец и нос */}
        <ellipse cx="138" cy="158" rx="5" ry="3" fill="#8b5cf6" opacity="0.35" />
        <ellipse cx="182" cy="158" rx="5" ry="3" fill="#8b5cf6" opacity="0.35" />
        <path d="M160 154.5 L156 159.5 L164 159.5 Z" fill="#c084fc" />

        {/* Улыбка или расстроенный ротик */}
        {sad ? (
          <path
            d="M153 165 Q160 159 167 165"
            fill="none"
            stroke="#2c2745"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M160 159.5 v3 M160 162.5 q-4 4 -8 1 M160 162.5 q4 4 8 1"
            fill="none"
            stroke="#2c2745"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}

        {/* Усы */}
        <g stroke="#9a94c0" strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
          <path d="M128 150 h-14" />
          <path d="M130 156 l-13 4" />
          <path d="M130 144 l-13 -4" />
          <path d="M192 150 h14" />
          <path d="M190 156 l13 4" />
          <path d="M190 144 l13 -4" />
        </g>

        {/* Корона */}
        <g transform="rotate(-6 160 112)">
          <g className="kc-crown-tilt">
            <path
              d="M140 118 L140 104 L150 112 L160 98 L170 112 L180 104 L180 118 Z"
              fill="url(#kc-gold)"
              stroke="#b7791f"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="160" cy="112" r="3.5" fill="#8b5cf6" />
            <circle cx="146" cy="115" r="2" fill="#22d3ee" />
            <circle cx="174" cy="115" r="2" fill="#22d3ee" />
            {/* Блеск на короне */}
            <path
              className="kc-glint"
              d="M170 101 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6 Z"
              fill="#fff"
            />
          </g>
        </g>
      </g>

      {/* Блёстки вокруг */}
      <path
        className="kc-spark"
        style={{ animationDelay: '0.3s' }}
        d="M52 115 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6 Z"
        fill="#22d3ee"
      />
      <path
        className="kc-spark"
        style={{ animationDelay: '1.1s' }}
        d="M270 91 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8 Z"
        fill="#a78bfa"
      />
      <path
        className="kc-spark"
        style={{ animationDelay: '1.9s' }}
        d="M252 145 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4 Z"
        fill="#f5c542"
      />
      <path
        className="kc-spark"
        style={{ animationDelay: '0.8s' }}
        d="M70 188 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 Z"
        fill="#22d3ee"
      />
      <path
        className="kc-spark"
        style={{ animationDelay: '1.5s' }}
        d="M98 82 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 Z"
        fill="#f5c542"
      />
    </svg>
  )
}
