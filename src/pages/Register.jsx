import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthAside from '../components/AuthAside.jsx'
import Icon from '../components/Icon.jsx'
import CaptchaField from '../components/CaptchaField.jsx'
import PasswordField from '../components/PasswordField.jsx'
import { isStaffRole } from '../data/staff.js'
import { useStore } from '../store/context.js'
import { emailPattern } from '../utils/auth.js'

export default function Register() {
  const navigate = useNavigate()
  const {
    register,
    verifyEmail,
    resendVerification,
    pushToast,
    user,
  } = useStore()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [agree, setAgree] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  // Шаг подтверждения почты: ждём код из письма
  const [awaitingCode, setAwaitingCode] = useState(false)
  const [devCode, setDevCode] = useState(null) // демо-режим без SMTP
  const [code, setCode] = useState('')

  useEffect(() => {
    if (user && !awaitingCode) navigate(isStaffRole(user.role) ? '/admin' : '/orders', { replace: true })
  }, [user, navigate, awaitingCode])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const validate = () => {
    const next = {}
    const email = form.email.trim()

    if (form.name.trim().length < 2) next.name = 'Укажите имя или игровой ник'
    if (!email) next.email = 'Почта обязательна'
    else if (!emailPattern.test(email)) next.email = 'Введите корректный e-mail'
    if (form.password.length < 8) next.password = 'Пароль должен быть не короче 8 символов'
    if (form.confirm !== form.password) next.confirm = 'Пароли не совпадают'
    if (!agree) next.agree = 'Подтвердите согласие с правилами'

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
    const result = await register(form)
    setSubmitting(false)

    if (!result.ok) {
      setErrors((prev) => ({ ...prev, [result.field]: result.message }))
      pushToast(result.message, 'error')
      return
    }

    if (result.verificationRequired) {
      setAwaitingCode(true)
      setDevCode(result.devCode ?? null)
      pushToast(`Аккаунт создан. Код подтверждения отправлен на ${result.user.email}`)
      return
    }
    pushToast(`Аккаунт создан. Добро пожаловать, ${result.user.name}!`)
  }

  const handleVerify = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    const result = await verifyEmail({ code })
    setSubmitting(false)
    if (!result.ok) {
      setErrors({ code: result.message })
      pushToast(result.message, 'error')
      return
    }
    pushToast('Почта подтверждена — заказы доступны!')
    navigate(isStaffRole(result.user.role) ? '/admin' : '/orders', { replace: true })
  }

  const handleResend = async () => {
    try {
      const data = await resendVerification()
      if (data.sent) {
        setDevCode(data.devCode ?? null)
        pushToast(`Новый код отправлен на ${data.user.email}`)
      }
    } catch (error) {
      pushToast(error.message, 'error')
    }
  }

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Регистрация</span>
          </nav>
          <span className="eyebrow">Личный кабинет</span>
          <h1>Регистрация</h1>
          <p>
            Создайте аккаунт, чтобы получать чеки на почту и хранить историю заказов. Почта
            обязательна, пароль от игрового аккаунта не нужен.
          </p>
        </div>
      </section>

      <section className="section auth-section">
        <div className="container auth-grid">
          {awaitingCode ? (
            <form className="panel auth-panel" onSubmit={handleVerify} noValidate>
              <div className="panel-head">
                <div>
                  <h2>Подтвердите почту</h2>
                  <p className="muted">
                    На {user?.email} отправлен 6-значный код. Он действует 15 минут, заказы
                    откроются сразу после подтверждения.
                  </p>
                </div>
                <span className="step-chip">Шаг 2 из 2</span>
              </div>
              <div className="auth-form">
                {devCode && (
                  <p className="dev-code-note" role="status">
                    <Icon name="gift" size={15} /> Демо-режим (SMTP не настроен): ваш код{' '}
                    <b>{devCode}</b>
                  </p>
                )}
                <label className={`field${errors.code ? ' has-error' : ''}`}>
                  <span>Код из письма *</span>
                  <input
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                      setErrors((prev) => ({ ...prev, code: undefined }))
                    }}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    autoComplete="one-time-code"
                    autoFocus
                    aria-invalid={Boolean(errors.code)}
                  />
                  {errors.code ? <small className="field-error">{errors.code}</small> : <small>Проверьте папку «Спам», если письма нет.</small>}
                </label>
                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={submitting || code.length !== 6}
                >
                  <Icon name="arrowRight" size={17} />
                  {submitting ? 'Проверяем…' : 'Подтвердить почту'}
                </button>
                <p className="auth-switch">
                  Письмо не пришло?{' '}
                  <button type="button" className="link-btn" onClick={handleResend}>
                    Отправить код повторно
                  </button>
                </p>
                <p className="auth-switch">
                  <Link to="/orders">Продолжить без подтверждения</Link> — заказы будут
                  недоступны до подтверждения почты.
                </p>
              </div>
            </form>
          ) : (
            <>
              <form className="panel auth-panel" onSubmit={handleSubmit} noValidate>
                <div className="panel-head">
                  <div>
                    <h2>Создать аккаунт</h2>
                    <p className="muted">E-mail обязателен — на него придут чек и статус заказа.</p>
                  </div>
                  <span className="step-chip">Новый клиент</span>
                </div>

                <div className="auth-form">
                  <div className="form-grid">
                    <label className={`field${errors.name ? ' has-error' : ''}`}>
                      <span>Имя или ник *</span>
                      <input
                        value={form.name}
                        onChange={(event) => updateField('name', event.target.value)}
                        placeholder="Например, PlayerOne"
                        autoComplete="name"
                        aria-invalid={Boolean(errors.name)}
                      />
                      {errors.name ? (
                        <small className="field-error">{errors.name}</small>
                      ) : (
                        <small>Так к вам будут обращаться в личном кабинете.</small>
                      )}
                    </label>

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
                        <small>Обязательное поле — на почту придут чек и уведомления.</small>
                      )}
                    </label>
                  </div>

                  <div className="form-grid">
                    <PasswordField
                      id="register-password"
                      label="Пароль *"
                      value={form.password}
                      onChange={(event) => updateField('password', event.target.value)}
                      error={errors.password}
                      hint="Минимум 8 символов."
                      placeholder="Придумайте пароль"
                      autoComplete="new-password"
                    />
                    <PasswordField
                      id="register-confirm"
                      label="Повторите пароль *"
                      value={form.confirm}
                      onChange={(event) => updateField('confirm', event.target.value)}
                      error={errors.confirm}
                      hint="Пароли должны совпадать."
                      placeholder="Ещё раз"
                      autoComplete="new-password"
                    />
                  </div>

                  <CaptchaField
                    onChange={(value) => {
                      setForm((prev) => ({ ...prev, captcha: value }))
                      setErrors((prev) => ({ ...prev, captcha: undefined }))
                    }}
                    error={errors.captcha}
                  />

                  <label className={`check-field${errors.agree ? ' has-error' : ''}`}>
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(event) => {
                        setAgree(event.target.checked)
                        setErrors((prev) => ({ ...prev, agree: undefined }))
                      }}
                    />
                    <span>
                      Я согласен с <Link to="/faq#rules">правилами сервиса</Link> и обработкой персональных
                      данных.
                    </span>
                  </label>
                  {errors.agree && <small className="field-error">{errors.agree}</small>}

                  <button
                    type="submit"
                    className="btn btn-primary btn-block btn-lg"
                    disabled={submitting}
                  >
                    <Icon name="user" size={17} />
                    {submitting ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
                  </button>

                  <p className="auth-switch">
                    Уже есть аккаунт? <Link to="/login">Войти</Link>
                  </p>
                </div>
              </form>

              <AuthAside mode="register" />
            </>
          )}
        </div>
      </section>
    </div>
  )
}
