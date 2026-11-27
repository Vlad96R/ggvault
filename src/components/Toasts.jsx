import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

export default function Toasts() {
  const { toasts, dismissToast } = useStore()

  if (toasts.length === 0) return null

  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.tone}`}>
          <span className="toast-icon">
            <Icon name={toast.tone === 'error' ? 'close' : 'check'} size={16} />
          </span>
          <p>{toast.message}</p>
          <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Закрыть">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
