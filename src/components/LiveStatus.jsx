import { formatTime } from '../utils/format.js'

// Индикатор «живого» обновления: страница сама перечитывает данные с сервера,
// а бейдж показывает, когда это случилось в последний раз
export default function LiveStatus({ syncedAt, label = 'Обновляется автоматически', className }) {
  return (
    <span
      className={`live-status${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="live-dot" aria-hidden="true" />
      <span className="live-label">{label}</span>
      {syncedAt ? <span className="live-time">· {formatTime(syncedAt)}</span> : null}
    </span>
  )
}
