import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

// Математическая капча: вопрос с сервера, одноразовый ответ.
// Наверх отдаёт собранный объект { captchaId, captchaAnswer } через onChange.
export default function CaptchaField({ onChange, error, resetSignal = 0 }) {
  const { fetchCaptcha } = useStore()
  const [challenge, setChallenge] = useState(null) // { captchaId, question }
  const [loading, setLoading] = useState(true)
  const [answer, setAnswer] = useState('')
  const collectedRef = useRef({ captchaId: null, captchaAnswer: '' })

  const reload = useCallback(() => {
    let alive = true
    setLoading(true)
    setAnswer('')
    collectedRef.current = { captchaId: null, captchaAnswer: '' }
    fetchCaptcha()
      .then((data) => {
        if (!alive) return
        setChallenge(data)
        collectedRef.current.captchaId = data.captchaId
      })
      .catch(() => {
        if (alive) setChallenge(null)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [fetchCaptcha])

  useEffect(() => {
    reload()
  }, [reload, resetSignal])

  // Собираем объект наверх при каждом изменении ответа или challenge
  useEffect(() => {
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
  }, [answer, challenge])

  return (
    <label className={`field captcha-field${error ? ' has-error' : ''}`}>
      <span>Проверка на робота *</span>
      <div className="captcha-row">
        <span className="captcha-question" aria-live="polite">
          {loading ? 'Загружаем вопрос…' : challenge?.question ?? 'Не удалось загрузить вопрос'}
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
      {error ? <small className="field-error">{error}</small> : <small>Одноразовый вопрос — после отправки появится новый</small>}
    </label>
  )
}
