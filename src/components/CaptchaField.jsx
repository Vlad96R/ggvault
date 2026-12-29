import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

// Математическая капча: вопрос с сервера, одноразовый ответ.
// Наверх отдаёт собранный объект { captchaId, captchaAnswer } через onChange.
// Если сервер сообщил disabled: true (тестовый режим) — поле скрыто, а наверх
// уходит { disabled: true }, чтобы валидация форм капчу не требовала.
export default function CaptchaField({ onChange, error, resetSignal = 0 }) {
  const { fetchCaptcha } = useStore()
  const [challenge, setChallenge] = useState(null) // { captchaId, question }
  const [captchaOff, setCaptchaOff] = useState(false)
  const [loading, setLoading] = useState(true)
  // Почему вопроса нет: 'network' — бэкенд не отвечает, 'server' — ответ сервера с ошибкой
  const [loadError, setLoadError] = useState(null)
  // Счётчик загрузок вопроса: авто-повтор при ошибке и ручное обновление
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState('')
  const collectedRef = useRef({ captchaId: null, captchaAnswer: '' })
  // Подряд идущие неудачи: лимит авто-повторов, обнуляется успехом и ручным обновлением
  const failuresRef = useRef(0)

  useEffect(() => {
    let alive = true
    let retryTimer
    setLoading(true)
    setAnswer('')
    collectedRef.current = { captchaId: null, captchaAnswer: '' }
    fetchCaptcha()
      .then((data) => {
        if (!alive) return
        failuresRef.current = 0
        setCaptchaOff(Boolean(data.disabled))
        setLoadError(null)
        if (data.disabled) {
          setChallenge(null)
          return
        }
        setChallenge(data)
        collectedRef.current.captchaId = data.captchaId
      })
      .catch((cause) => {
        if (!alive) return
        failuresRef.current += 1
        setChallenge(null)
        setLoadError(cause?.status === 0 ? 'network' : 'server')
        // Автоповтор: пока вопроса нет, формы всё равно нельзя отправить.
        // Несколько попыток хватает на то, чтобы подождать запуск бэкенда.
        if (failuresRef.current <= 3) {
          retryTimer = setTimeout(() => {
            if (alive) setAttempt((value) => value + 1)
          }, 3000)
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      clearTimeout(retryTimer)
    }
  }, [fetchCaptcha, attempt, resetSignal])

  const reload = useCallback(() => {
    failuresRef.current = 0
    setAttempt((value) => value + 1)
  }, [])

  // Собираем объект наверх при каждом изменении ответа или challenge
  useEffect(() => {
    if (captchaOff) {
      onChange?.({ disabled: true })
      return
    }
    if (answer.trim()) {
      collectedRef.current.captchaAnswer = answer.trim()
    } else {
      collectedRef.current.captchaAnswer = ''
    }
    if (collectedRef.current.captchaId && collectedRef.current.captchaAnswer) {
      onChange?.({ ...collectedRef.current })
    } else {
      onChange?.(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, challenge, captchaOff])

  if (captchaOff) return null

  return (
    <label className={`field captcha-field${error ? ' has-error' : ''}`}>
      <span>Проверка на робота *</span>
      <div className="captcha-row">
        <span className={`captcha-question${loadError && !loading ? ' is-error' : ''}`} aria-live="polite">
          {loading
            ? 'Загружаем вопрос…'
            : challenge?.question ??
              (loadError === 'network'
                ? 'Сервер не отвечает — запустите бэкенд, вопрос появится автоматически'
                : 'Не удалось загрузить вопрос — нажмите «Обновить»')}
        </span>
        <button
          type="button"
          className="icon-btn small"
          onClick={reload}
          disabled={loading}
          aria-label="Обновить вопрос"
          title="Другой вопрос"
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>
      <input
        value={answer}
        onChange={(event) => setAnswer(event.target.value.replace(/[^\d]/g, ''))}
        inputMode="numeric"
        maxLength={3}
        placeholder="Ответ числом"
        autoComplete="off"
        aria-invalid={Boolean(error)}
      />
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  )
}
