import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import PasswordField from '../components/PasswordField.jsx'
import { isStaffRole } from '../data/staff.js'
import { useStore } from '../store/context.js'
import { emailPattern } from '../utils/auth.js'

const homeFor = (account) => (isStaffRole(account?.role) ? '/admin' : '/orders')

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, pushToast, user } = useStore()
  const [form, setForm] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (user) navigate(location.state?.from ?? homeFor(user), { replace: true })
  }, [user, navigate, location.state])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const validate = () => {
    const next = {}
    const email = form.email.trim()

    if (!email) next.email = 'Укажите e-mail'
    else if (!emailPattern.test(email)) next.email = 'Введите корректный e-mail'
    if (!form.password) next.password = 'Введите пароль'

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validate()) {
      pushToast('Проверьте заполнение формы', 'error')
      return
    }

    setSubmitting(true)
    const result = await login(form)
    setSubmitting(false)

    if (!result.ok) {
      setErrors((prev) => ({ ...prev, [result.field]: result.message }))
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
        </div>
      </section>
    </div>
  )
}
