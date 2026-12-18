import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { useStore } from '../store/context.js'
import { formatPrice, itemName } from '../utils/format.js'

const paymentMethods = [
  { id: 'card', title: 'Банковская карта', text: 'МИР, Visa, Mastercard', badge: '💳' },
  { id: 'sbp', title: 'СБП', text: 'Оплата по QR-коду', badge: '⚡' },
  { id: 'yoomoney', title: 'ЮMoney', text: 'Кошелёк или карта', badge: '🪙' },
  { id: 'crypto', title: 'Криптовалюта', text: 'USDT, BTC, ETH', badge: '₿' },
]

const readProfile = (key) => {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export default function Checkout() {
  const navigate = useNavigate()
  const {
    cart,
    subtotal,
    discount,
    total,
    appliedPromo,
    openCart,
    placeOrder,
    pushToast,
    user,
  } = useStore()

  const [form, setForm] = useState({
    nickname: readProfile('ggvault.nickname') || user?.name || '',
    email: user?.email ?? readProfile('ggvault.email'),
    payment: 'card',
    comment: '',
  })
  const [agree, setAgree] = useState(false)
  const [errors, setErrors] = useState({})

  if (cart.length === 0) {
    return (
      <div className="page">
        <div className="container">
          <div className="empty-state standalone">
            <span className="empty-icon">
              <Icon name="cart" size={28} />
            </span>
            <h3>Корзина пуста</h3>
            <p>Добавьте товар, чтобы перейти к оформлению заказа.</p>
            <div className="empty-actions">
              <Link to="/catalog" className="btn btn-primary">
                Выбрать игру <Icon name="arrowRight" size={16} />
              </Link>
              <Link to="/orders" className="btn btn-ghost">
                Мои заказы
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const validate = () => {
    const next = {}
    if (form.nickname.trim().length < 2) next.nickname = 'Укажите игровой ник или ID'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()))
      next.email = 'Введите корректный e-mail'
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
    try {
      const order = await placeOrder({
        nickname: form.nickname.trim(),
        email: form.email.trim(),
        payment: paymentMethods.find((method) => method.id === form.payment)?.title ?? 'Карта',
        comment: form.comment.trim(),
      })
      try {
        localStorage.setItem('ggvault.nickname', form.nickname.trim())
        localStorage.setItem('ggvault.email', form.email.trim())
      } catch {
        /* ignore */
      }
      const keyOrder = order.items?.some((item) => item.keys?.length > 0)
      pushToast(
        keyOrder
          ? `Заказ ${order.id} оплачен. Ключи активации отправлены на ${order.email}`
          : `Заказ ${order.id} создан. Цифровой товар уже в пути!`,
      )
      navigate('/orders', { state: { orderId: order.id } })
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
            <span aria-current="page">Оформление заказа</span>
          </nav>
          <span className="eyebrow">Остался один шаг</span>
          <h1>Оформление заказа</h1>
          <p>Укажите игровой ник и e-mail — на почту придёт чек и номер заказа.</p>        </div>
      </section>

      <section className="section checkout-section">
        <div className="container checkout-grid">
          <form id="checkout-form" className="checkout-form" onSubmit={handleSubmit} noValidate>
            <div className="panel">
              <div className="panel-head">
                <div>
                  <h2>Данные для доставки</h2>
                  <p className="muted">Пароль от аккаунта не требуется.</p>
                </div>
                <span className="step-chip">Шаг 1</span>
              </div>

              <div className="form-grid">
                <label className={`field${errors.nickname ? ' has-error' : ''}`}>
                  <span>Игровой ник / ID *</span>
                  <input
                    value={form.nickname}
                    onChange={(event) => updateField('nickname', event.target.value)}
                    placeholder="Например, PlayerOne#EU"
                    autoComplete="off"
                  />
                  {errors.nickname ? (
                    <small className="field-error">{errors.nickname}</small>
                  ) : (
                    <small>Точно как в игре — проверьте регистр и символы.</small>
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
                  />
                  {errors.email ? (
                    <small className="field-error">{errors.email}</small>
                  ) : (
                    <small>Отправим чек и уведомление о зачислении.</small>
                  )}
                </label>
              </div>

              <label className="field">
                <span>Комментарий к заказу</span>
                <textarea
                  rows={3}
                  value={form.comment}
                  onChange={(event) => updateField('comment', event.target.value)}
                  placeholder="Сервер, регион или другие уточнения (необязательно)"
                />
              </label>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div>
                  <h2>Способ оплаты</h2>
                  <p className="muted">Все платежи проходят через защищённое соединение.</p>
                </div>
                <span className="step-chip">Шаг 2</span>
              </div>

              <div className="payment-grid" role="radiogroup" aria-label="Способ оплаты">
                {paymentMethods.map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    role="radio"
                    aria-checked={form.payment === method.id}
                    className={`payment-card${form.payment === method.id ? ' active' : ''}`}
                    onClick={() => updateField('payment', method.id)}
                  >
                    <span className="payment-badge">{method.badge}</span>
                    <span className="payment-text">
                      <b>{method.title}</b>
                      <small>{method.text}</small>
                    </span>
                    <span className="pack-radio">{form.payment === method.id && <Icon name="check" size={12} />}</span>
                  </button>
                ))}
              </div>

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
                  Я согласен с <Link to="/faq#rules">правилами сервиса</Link> и подтверждаю, что указал
                  верный игровой ник. Товар не возвращается без уважительной причины, после
                  зачисления возврат невозможен.
                </span>
              </label>
              {errors.agree && <small className="field-error">{errors.agree}</small>}
            </div>

            <div className="checkout-help">
              <Icon name="headset" size={20} />
              <div>
                <b>Возникли сложности с оплатой?</b>
                <p>Поддержка работает круглосуточно и поможет завершить заказ.</p>
              </div>
              <a
                href="https://t.me/ggvault"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
              >
                <Icon name="telegram" size={15} /> Написать
              </a>
            </div>
          </form>

          <aside className="checkout-summary">
            <div className="panel summary-panel">
              <div className="panel-head compact">
                <h2>Ваш заказ</h2>
                <button type="button" className="link-btn" onClick={openCart}>
                  Изменить
                </button>
              </div>

              <div className="summary-items">
                {cart.map((item) => (
                  <div className="summary-item" key={item.key}>
                    <span
                      className="summary-item-cover"
                      style={{ '--accent-a': item.accent[0], '--accent-b': item.accent[1] }}
                      aria-hidden="true"
                    >
                      {item.image ? <img src={item.image} alt="" loading="lazy" /> : item.emoji}
                    </span>
                    <div>
                      <b>{item.gameTitle}</b>
                      <small>
                        {itemName(item)} × {item.qty}
                      </small>
                    </div>
                    <span className="summary-item-price">
                      {formatPrice(item.price * item.qty)}
                    </span>
                  </div>
                ))}
              </div>

              <dl className="summary">
                <div>
                  <dt>Товары</dt>
                  <dd>{formatPrice(subtotal)}</dd>
                </div>
                {appliedPromo && (
                  <div className="summary-discount">
                    <dt>Скидка {appliedPromo.code}</dt>
                    <dd>−{formatPrice(discount)}</dd>
                  </div>
                )}
                <div>
                  <dt>Доставка</dt>
                  <dd className="free">Бесплатно</dd>
                </div>
                <div className="summary-total">
                  <dt>Итого</dt>
                  <dd>{formatPrice(total)}</dd>
                </div>
              </dl>

              <button type="submit" form="checkout-form" className="btn btn-primary btn-block btn-lg">
                <Icon name="lock" size={17} /> Оплатить {formatPrice(total)}
              </button>

              <ul className="summary-notes">
                <li>
                  <Icon name="shield" size={14} /> Безопасная оплата
                </li>
                <li>
                  <Icon name="bolt" size={14} /> Выдача от 1 минуты
                </li>
                <li>
                  <Icon name="refresh" size={14} /> Возврат при неудаче
                </li>
              </ul>
            </div>

            <div className="pay-logos">
              <span>МИР</span>
              <span>VISA</span>
              <span>Mastercard</span>
              <span>СБП</span>
              <span>USDT</span>
            </div>
          </aside>
        </div>
      </section>
    </div>
  )
}
