// Конфетти для плашки «Заказ оформлен» — мелкие разноцветные конфетти,
// разлетающиеся вокруг зелёной галочки. Только украшение (aria-hidden).
export default function ConfettiArt({ className = '' }) {
  return (
    <svg
      viewBox="0 0 110 90"
      aria-hidden="true"
      focusable="false"
      className={`confetti-art${className ? ` ${className}` : ''}`}
    >
      <style>{`
        .confetti-art .cf-piece {
          transform-box: fill-box;
          transform-origin: center;
          animation: cf-pop 2.8s ease-in-out infinite;
        }
        @keyframes cf-pop {
          0%, 100% { transform: translateY(1.5px) rotate(0deg); opacity: 0.55; }
          50% { transform: translateY(-2.5px) rotate(14deg); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .confetti-art .cf-piece { animation: none; }
        }
      `}</style>

      <g className="cf-piece" style={{ animationDelay: '0s' }}>
        <rect x="18" y="18" width="7" height="4" rx="1.2" fill="#34d399" transform="rotate(-30 21.5 20)" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '0.5s' }}>
        <rect x="86" y="14" width="7" height="4" rx="1.2" fill="#a78bfa" transform="rotate(24 89.5 16)" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '1s' }}>
        <circle cx="32" cy="44" r="3" fill="#22d3ee" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '1.4s' }}>
        <circle cx="78" cy="48" r="3.2" fill="#f5c542" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '0.8s' }}>
        <path d="M56 12l4 7h-8l4-7Z" fill="#22d3ee" transform="rotate(12 56 15)" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '1.8s' }}>
        <path d="M96 34l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6 1.6-3.6Z" fill="#34d399" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '0.3s' }}>
        <path d="M12 36l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4 1.4-3.2Z" fill="#f5c542" />
      </g>
      <g className="cf-piece" style={{ animationDelay: '1.2s' }}>
        <rect x="52" y="70" width="6" height="3.6" rx="1" fill="#c4b5fd" transform="rotate(-18 55 72)" />
      </g>
    </svg>
  )
}
