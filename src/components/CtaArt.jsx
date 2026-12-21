// Декор CTA-баннера: подарок с золотой лентой и россыпью монет.
// Стоит в правом углу фиолетового баннера, aria-hidden — только украшение.
export default function CtaArt({ className = '' }) {
  return (
    <svg
      viewBox="0 0 200 170"
      aria-hidden="true"
      focusable="false"
      className={`cta-art${className ? ` ${className}` : ''}`}
    >
      <style>{`
        .cta-art .ca-float { animation: ca-float 3.8s ease-in-out infinite; }
        @keyframes ca-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        .cta-art .ca-spark {
          transform-box: fill-box;
          transform-origin: center;
          animation: ca-spark 2.6s ease-in-out infinite;
        }
        @keyframes ca-spark {
          0%, 100% { opacity: 0.3; transform: scale(0.75); }
          50% { opacity: 1; transform: scale(1.1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .cta-art .ca-float, .cta-art .ca-spark { animation: none; }
        }
      `}</style>

      <defs>
        <linearGradient id="ca-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f7cf5e" />
          <stop offset="100%" stopColor="#e0a32e" />
        </linearGradient>
        <linearGradient id="ca-box" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f4f3fb" />
          <stop offset="100%" stopColor="#c4b5fd" />
        </linearGradient>
      </defs>

      <ellipse cx="96" cy="152" rx="74" ry="10" fill="#1e0a3c" opacity="0.45" />

      {/* Подарочная коробка */}
      <rect x="52" y="88" width="88" height="62" rx="9" fill="url(#ca-box)" stroke="#4c1d95" strokeWidth="2.5" />
      <rect x="44" y="66" width="104" height="24" rx="8" fill="#fff" stroke="#4c1d95" strokeWidth="2.5" />
      <rect x="87" y="66" width="18" height="84" fill="#f5c542" stroke="#b7791f" strokeWidth="2" />
      <g fill="#f5c542" stroke="#b7791f" strokeWidth="2">
        <ellipse cx="82" cy="57" rx="14" ry="8.5" transform="rotate(-24 82 57)" />
        <ellipse cx="110" cy="57" rx="14" ry="8.5" transform="rotate(24 110 57)" />
        <circle cx="96" cy="60" r="6" />
      </g>

      {/* Монеты: лежат стопкой и валяются рядом */}
      <g className="ca-float" style={{ animationDelay: '0.2s' }}>
        <circle cx="30" cy="120" r="12" fill="url(#ca-gold)" stroke="#b7791f" strokeWidth="2" />
        <circle cx="30" cy="120" r="7" fill="none" stroke="#d99a1f" strokeWidth="1.6" />
      </g>
      <g className="ca-float" style={{ animationDelay: '1s' }}>
        <circle cx="166" cy="128" r="13" fill="url(#ca-gold)" stroke="#b7791f" strokeWidth="2" />
        <circle cx="166" cy="128" r="7.6" fill="none" stroke="#d99a1f" strokeWidth="1.6" />
      </g>
      <g fill="url(#ca-gold)" stroke="#b7791f" strokeWidth="1.8">
        <ellipse cx="160" cy="146" rx="12" ry="4.6" />
        <ellipse cx="36" cy="146" rx="11" ry="4.4" />
      </g>

      {/* Самоцвет */}
      <polygon points="96,24 104,34 96,44 88,34" fill="#22d3ee" stroke="#0ea5b7" strokeWidth="1.6" className="ca-float" style={{ animationDelay: '1.6s' }} />

      {/* Блёстки */}
      <path className="ca-spark" style={{ animationDelay: '0.4s' }} d="M24 66l1.7 3.8 3.8 1.7-3.8 1.7-1.7 3.8-1.7-3.8-3.8-1.7 3.8-1.7 1.7-3.8Z" fill="#fff" />
      <path className="ca-spark" style={{ animationDelay: '1.4s' }} d="M176 84l1.5 3.4 3.4 1.5-3.4 1.5-1.5 3.4-1.5-3.4-3.4-1.5 3.4-1.5 1.5-3.4Z" fill="#22d3ee" />
      <path className="ca-spark" style={{ animationDelay: '2s' }} d="M172 34l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3 1.3-3Z" fill="#f5c542" />
    </svg>
  )
}
