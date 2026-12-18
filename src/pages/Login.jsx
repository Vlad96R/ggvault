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
    const result = await login({ ...form, captcha })
    setSubmitting(false)

    if (!result.ok) {
      if (result.twoFactorRequired) {
        setChallenge(result.challenge)
        setErrors({})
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
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Вход</span>
          </nav>
          <span className="eyebrow">Личный кабинет</span>
          <h1>Вход в аккаунт</h1>
          <p>
            Войдите, чтобы видеть историю заказов и получать чеки на почту. Достаточно e-mail и
            пароля, которые вы указали при регистрации.
          </p>
        </div>
      </section>

      <section className="section auth-section">
        <div className="container auth-grid auth-grid-single">
          {challenge ? (
            <form className="panel auth-panel" onSubmit={handle2FA} noValidate>
              <div className="panel-head">
                <div>
                  <h2>Подтверждение входа</h2>
                  <p className="muted">
                    Пароль принят. Введите 6-значный код из приложения-аутентификатора или
                    один из резервных кодов.
                  </p>
                </div>
                <span className="step-chip">Шаг 2 из 2</span>
              </div>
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
                  {errors.code ? <small className="field-error">{errors.code}</small> : <small>Код действует 30 секунд — дождитесь нового, если не успели</small>}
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
              <div className="panel-head">
                <div>
                  <h2>Войти</h2>
                  <p className="muted">Введите почту и пароль от аккаунта GGVAULT.</p>
                </div>
                <span className="step-chip">Постоянный клиент</span>
              </div>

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
                  {errors.email ? (
                    <small className="field-error">{errors.email}</small>
                  ) : (
                    <small>Та же почта, что при регистрации.</small>
                  )}
                </label>

                <PasswordField
                  id="login-password"
                  label="Пароль *"
                  value={form.password}
                  onChange={(event) => updateField('password', event.target.value)}
                  error={errors.password}
                  hint="Минимум 8 символов."
                  placeholder="Ваш пароль"
                  autoComplete="current-password"
                />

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

                <p className="auth-staff-note">
                  <Icon name="shield" size={15} />
                  Сотрудник GGVAULT? Войдите рабочей почтой — откроется центр заказов.
                </p>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
