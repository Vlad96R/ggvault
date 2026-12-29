import { useEffect } from 'react'
import Icon from './Icon.jsx'

// Отдельное окно второго фактора входа: открывается после верного пароля,
// если у аккаунта включена двухэтапная авторизация. Без 2FA окно не
// появляется вовсе — вход завершается сразу после пароля и капчи.
export default function TwoFAModal({
  code,
  onCodeChange,
  error,
  submitting,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    document.body.classList.add('no-scroll')
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.classList.remove('no-scroll')
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onCancel])

  return (
    <div
      className="order-modal-shell"
      role="dialog"
      aria-modal="true"
      aria-label="Двухфакторное подтверждение входа"
    >
      <button
        type="button"
        className="drawer-overlay"
        onClick={onCancel}
        aria-label="Закрыть окно подтверждения"
      />
      <div className="order-modal twofa-modal">
        <header className="order-modal-head">
          <div className="order-modal-title">
            <span className="order-id">Подтверждение входа</span>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Закрыть">
            <Icon name="close" size={20} />
          </button>
        </header>
        <form
          className="order-modal-body"
          onSubmit={(event) => {
            event.preventDefault()
            if (code.trim()) onConfirm()
          }}
          noValidate
        >
          <label className={`field${error ? ' has-error' : ''}`}>
            <span>Код подтверждения *</span>
            <input
              value={code}
              onChange={(event) => onCodeChange(event.target.value)}
              placeholder="123456 или XXXX-XXXX"
              inputMode="numeric"
              maxLength={9}
              autoComplete="one-time-code"
              autoFocus
              aria-invalid={Boolean(error)}
            />
            {error ? (
              <small className="field-error">{error}</small>
            ) : (
              <small>Код из приложения-аутентификатора или один из резервных кодов</small>
            )}
          </label>
          <button
            type="submit"
            className="btn btn-primary btn-block btn-lg"
            disabled={submitting || !code.trim()}
          >
            <Icon name="arrowRight" size={17} />
            {submitting ? 'Проверяем…' : 'Подтвердить вход'}
          </button>
          <p className="auth-switch">
            <button type="button" className="link-btn" onClick={onCancel}>
              Войти другим способом
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
