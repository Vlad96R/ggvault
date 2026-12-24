import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import CaptchaField from '../components/CaptchaField.jsx'
import PasswordField from '../components/PasswordField.jsx'
import { isStaffRole } from '../data/staff.js'
import { useStore } from '../store/context.js'

const homeFor = (account) => (isStaffRole(account?.role) ? '/admin' : '/orders')

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, login2FA, pushToast, user } = useStore()
  const [form, setForm] = useState({ email: '', password: '' })
  const [captcha, setCaptcha] = useState(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  // Второй фактор: challenge приходит после верного пароля
  const [challenge, setChallenge] = useState(null)
  const [twoFACode, setTwoFACode] = useState('')

  useEffect(() => {
    if (user && !challenge) navigate(location.state?.from ?? homeFor(user), { replace: true })
  }, [user, navigate, location.state, challenge])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const next = {}
    const email = form.email.trim()
    if (!email) next.email = 'Укажите e-mail'
    if (!form.password) next.password = 'Введите пароль'
    if (!captcha) next.captcha = 'Решите капчу'
    setErrors(next)
    if (Object.keys(next).length > 0) {
      pushToast('Проверьте заполнение формы', 'error')
      return
    }

    setSubmitting(true)
    const result = await login({ ...form, captcha, totpCode: twoFACode })
    setSubmitting(false)

    if (!result.ok) {
      if (result.twoFactorRequired) {
        setChallenge(result.challenge)
        if (result.message) {
          setErrors({ code: result.message })
          pushToast(result.message, 'error')
        } else {
          setErrors({})
        }
        return
      }
      setErrors((prev) => ({ ...prev, [result.field]: result.message }))
      // Капча одноразовая: после любой неудачи нужен новый вопрос
      setCaptcha(null)
      setCaptchaReset((value) => value + 1)
      pushToast(result.message, 'error')
      return
    }

    pushToast(`С возвращением, ${result.user.name}!`)
    const target = location.state?.from ?? homeFor(result.user)
    navigate(target, { replace: true })
  }

  const handle2FA = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    const result = await login2FA({ challenge, code: twoFACode })
    setSubmitting(false)
    if (!result.ok) {
      setErrors({ code: result.message })
      pushToast(result.message, 'error')
      return
    }
    pushToast(`С возвращением, ${result.user.name}!`)
    const target = location.state?.from ?? homeFor(result.user)
    navigate(target, { replace: true })
  }

  return (
    <div className="page">
      <section className="section auth-section">
        <div className="container auth-grid auth-grid-single">
          <Link to="/" className="btn btn-ghost auth-back">
            ← Вернуться на главную
          </Link>
          <div className="auth-head">
            <span className="eyebrow">Личный кабинет</span>
            <h1>Вход в аккаунт</h1>
            <p>
              Войдите, чтобы видеть историю заказов и получать чеки на почту. Достаточно e-mail и
              пароля, которые вы указали при регистрации.
            </p>
          </div>
          {challenge ? (
            <form className="panel auth-panel" onSubmit={handle2FA} noValidate>
              <div className="auth-form">
                <label className={`field${errors.code ? ' has-error' : ''}`}>
                  <span>Код подтверждения *</span>
                  <input
                    value={twoFACode}
                    onChange={(event) => {
                      setTwoFACode(event.target.value)
                      setErrors({})
                    }}
                    placeholder="123456 или XXXX-XXXX"
                    autoComplete="one-time-code"
                    autoFocus
                    aria-invalid={Boolean(errors.code)}
                  />
                  {errors.code ? <small className="field-error">{errors.code}</small> : null}
                </label>
                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={submitting || !twoFACode.trim()}
                >
                  <Icon name="arrowRight" size={17} />
                  {submitting ? 'Проверяем…' : 'Подтвердить вход'}
                </button>
                <p className="auth-switch">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setChallenge(null)
                      setTwoFACode('')
                      setCaptcha(null)
                      setCaptchaReset((value) => value + 1)
                    }}
                  >
                    Войти другим способом
                  </button>
                </p>
              </div>
            </form>
          ) : (
            <form className="panel auth-panel" onSubmit={handleSubmit} noValidate>
              <div className="auth-form">
                <label className={`field${errors.email ? ' has-error' : ''}`}>
                  <span>E-mail *</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    aria-invalid={Boolean(errors.email)}
                  />
                  {errors.email ? <small className="field-error">{errors.email}</small> : null}
                </label>

                <PasswordField
                  id="login-password"
                  label="Пароль *"
                  value={form.password}
                  onChange={(event) => updateField('password', event.target.value)}
                  error={errors.password}
                  placeholder="Ваш пароль"
                  autoComplete="current-password"
                />

                <label className={`field${errors.code ? ' has-error' : ''}`}>
                  <span>Код 2FA</span>
                  <input
                    value={twoFACode}
                    onChange={(event) => {
                      setTwoFACode(
                        event.target.value
                          .toUpperCase()
                          .replace(/[^0-9A-Z-]/g, '')
                          .slice(0, 9),
                      )
                      setErrors((prev) => ({ ...prev, code: undefined }))
                    }}
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="6 цифр или XXXX-XXXX"
                    autoComplete="one-time-code"
                    aria-invalid={Boolean(errors.code)}
                  />
                  {errors.code ? <small className="field-error">{errors.code}</small> : null}
                </label>

                <CaptchaField
                  onChange={setCaptcha}
                  error={errors.captcha}
                  resetSignal={captchaReset}
                />

                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={submitting}
                >
                  <Icon name="arrowRight" size={17} />
                  {submitting ? 'Входим…' : 'Войти в аккаунт'}
                </button>

                <p className="auth-switch">
                  Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
                </p>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
