import { useState } from 'react'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

const networks = ['TRC-20', 'ERC-20', 'BTC', 'TON']

const emptyForm = { cardNumber: '', expiry: '', holder: '', wallet: '', network: 'TRC-20' }

export default function PaymentMethods() {
  const { paymentMethods, addPaymentMethod, removePaymentMethod, pushToast } = useStore()
  const [type, setType] = useState('card')
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  const setField = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const switchType = (next) => {
    setType(next)
    setErrors({})
  }

  const validate = () => {
    const next = {}
    if (type === 'card') {
      if (!/^\d{13,19}$/.test(form.cardNumber.replace(/\D/g, '')))
        next.cardNumber = 'Номер карты — 13–19 цифр'
      if (!/^(0[1-9]|1[0-2])\/[0-9]{2}$/.test(form.expiry.trim()))
        next.expiry = 'Срок в формате ММ/ГГ'
    } else if (form.wallet.trim().length < 12) {
      next.wallet = 'Адрес кошелька слишком короткий'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = (event) => {
    event.preventDefault()
    if (!validate() || busy) return
    setBusy(true)
    const payload =
      type === 'card'
        ? {
            type: 'card',
            cardNumber: form.cardNumber,
            expiry: form.expiry.trim(),
            holder: form.holder.trim(),
          }
        : { type: 'crypto', wallet: form.wallet.trim(), network: form.network }
    addPaymentMethod(payload)
      .then((method) => {
        pushToast(
          method.type === 'card'
            ? `Карта ·· ${method.last4} сохранена`
            : `Кошелёк ${method.network} сохранён`,
        )
        setForm((prev) => ({ ...emptyForm, network: prev.network }))
      })
      .catch((error) => {
        if (error.field) setErrors((prev) => ({ ...prev, [error.field]: error.message }))
        pushToast(error.message, 'error')
      })
      .finally(() => setBusy(false))
  }

  const remove = (method) => {
    removePaymentMethod(method.id)
      .then(() => pushToast('Способ оплаты удалён'))
      .catch((error) => pushToast(error.message, 'error'))
  }

  return (
    <div className="panel pm-panel">
      <div className="panel-head compact">
        <div>
          <h2>Способы оплаты</h2>
          <p className="muted">Карта и криптокошелёк для быстрых покупок</p>
        </div>
        <span className="step-chip">
          <Icon name="card" size={13} /> Профиль
        </span>
      </div>

      {paymentMethods.length > 0 ? (
        <div className="pm-list">
          {paymentMethods.map((method) => (
            <div className="pm-card" key={method.id}>
              <span className="pm-badge" aria-hidden="true">
                <Icon name={method.type === 'card' ? 'card' : 'btc'} size={20} />
              </span>
              <div className="pm-meta">
                <b>{method.label}</b>
                <small>
                  {method.type === 'card'
                    ? [method.holder, method.expiry && `до ${method.expiry}`]
                        .filter(Boolean)
                        .join(' · ') || 'Данные карты сохранены'
                    : `Сеть ${method.network}`}
                </small>
              </div>
              <button
                type="button"
                className="pm-remove"
                onClick={() => remove(method)}
                aria-label={`Удалить способ оплаты ${method.label}`}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="pm-empty">Способы оплаты пока не добавлены — сохраните карту или кошелёк.</p>
      )}

      <form className="pm-form" onSubmit={submit} noValidate>
        <div className="pm-type" role="radiogroup" aria-label="Тип способа оплаты">
          <button
            type="button"
            className={`pm-type-btn${type === 'card' ? ' active' : ''}`}
            onClick={() => switchType('card')}
            aria-pressed={type === 'card'}
          >
            <Icon name="card" size={16} /> Карта
          </button>
          <button
            type="button"
            className={`pm-type-btn${type === 'crypto' ? ' active' : ''}`}
            onClick={() => switchType('crypto')}
            aria-pressed={type === 'crypto'}
          >
            <Icon name="btc" size={16} /> Криптовалюта
          </button>
        </div>

        {type === 'card' ? (
          <>
            <label className={`field${errors.cardNumber ? ' has-error' : ''}`}>
              <span>Номер карты *</span>
              <input
                value={form.cardNumber}
                onChange={setField('cardNumber')}
                placeholder="0000 0000 0000 0000"
                inputMode="numeric"
                autoComplete="off"
              />
              {errors.cardNumber ? (
                <small className="field-error">{errors.cardNumber}</small>
              ) : (
                <small>Сохраняются только последние 4 цифры — полный номер не хранится.</small>
              )}
            </label>
            <div className="pm-row">
              <label className={`field${errors.expiry ? ' has-error' : ''}`}>
                <span>Срок действия *</span>
                <input
                  value={form.expiry}
                  onChange={setField('expiry')}
                  placeholder="ММ/ГГ"
                  inputMode="numeric"
                  autoComplete="off"
                />
                {errors.expiry && <small className="field-error">{errors.expiry}</small>}
              </label>
              <label className="field">
                <span>Держатель карты</span>
                <input
                  value={form.holder}
                  onChange={setField('holder')}
                  placeholder="IVAN IVANOV"
                  autoComplete="off"
                />
              </label>
            </div>
          </>
        ) : (
          <>
            <label className={`field${errors.wallet ? ' has-error' : ''}`}>
              <span>Адрес кошелька *</span>
              <input
                value={form.wallet}
                onChange={setField('wallet')}
                placeholder="Адрес для пополнения"
                autoComplete="off"
              />
              {errors.wallet ? (
                <small className="field-error">{errors.wallet}</small>
              ) : (
                <small>Проверьте адрес внимательно — перевод вернуть нельзя.</small>
              )}
            </label>
            <label className={`field${errors.network ? ' has-error' : ''}`}>
              <span>Сеть *</span>
              <select value={form.network} onChange={setField('network')}>
                {networks.map((network) => (
                  <option key={network} value={network}>
                    {network}
                  </option>
                ))}
              </select>
              {errors.network && <small className="field-error">{errors.network}</small>}
            </label>
          </>
        )}

        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          <Icon name="card" size={15} /> {busy ? 'Сохраняем…' : 'Добавить способ оплаты'}
        </button>
      </form>
    </div>
  )
}
