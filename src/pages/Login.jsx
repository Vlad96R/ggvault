import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import CaptchaField from '../components/CaptchaField.jsx'
import PasswordField from '../components/PasswordField.jsx'
import TwoFAModal from '../components/TwoFAModal.jsx'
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
  // Второй фактор: отдельное окно открывается только когда сервер после верного
  // пароля сообщил challenge — у аккаунта включена двухэтапная авторизация.
  // Без неё окно не появляется: вход завершается сразу после пароля и капчи
  const [challenge, setChallenge] = useState(null)
  const [twoFACode, setTwoFACode] = useState('')

  useEffect(() => {
    if (user && !challenge) navigate(location.state?.from ?? homeFor(user), { replace: true })
  }, [user, navigate, location.state, challenge])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const resetTwoFA = () => {
    setChallenge(null)
    setTwoFACode('')
    // Капча одноразовая: она потрачена на первый шаг входа
    setCaptcha(null)
    setCaptchaReset((value) => value + 1)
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
        // У аккаунта включён второй фактор — открываем отдельное окно ввода кода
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

  const handle2FA = async () => {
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

          {challenge && (
            <TwoFAModal
              code={twoFACode}
              onCodeChange={(value) => {
                setTwoFACode(
                  value
                    .toUpperCase()
                    .replace(/[^0-9A-Z-]/g, '')
                    .slice(0, 9),
                )
                setErrors({})
              }}
              error={errors.code}
              submitting={submitting}
              onConfirm={handle2FA}
              onCancel={resetTwoFA}
            />
          )}
        </div>
      </section>
    </div>
  )
}
