import { useState } from 'react'
import Icon from './Icon.jsx'
import { itemName } from '../utils/format.js'

// Ключи активации, выданные автоматически. Показываем только те позиции,
// для которых сервер вернул ключи: заказ на валюту их не имеет.
export default function OrderKeyList({ order }) {
  const [copied, setCopied] = useState('')
  const items = (order.items ?? []).filter((item) => item.keys?.length > 0)
  if (items.length === 0) return null

  const copyKey = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(code)
    } catch {
      // clipboard недоступен (приватный режим) — выделяем старый путь копирования
      const field = document.createElement('textarea')
      field.value = code
      document.body.appendChild(field)
      field.select()
      document.execCommand('copy')
      document.body.removeChild(field)
      setCopied(code)
    }
    window.setTimeout(() => setCopied(''), 2000)
  }

  return (
    <div className="order-keys">
      <div className="order-shots-head">
        <Icon name="key" size={15} />
        <b>Ключи активации</b>
        <small className="order-return-date">Выданы автоматически и отправлены на {order.email}</small>
      </div>
      <ul className="order-keys-list">
        {items.map((item) => (
          <li key={item.key} className="order-keys-item">
            <span className="order-keys-title">
              {item.gameTitle} · {itemName(item)}
            </span>
            <ul className="order-keys-codes">
              {item.keys.map((code) => (
                <li key={code}>
                  <code className="order-key">{code}</code>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copyKey(code)}
                    aria-label={`Скопировать ключ ${code}`}
                  >
                    <Icon name="copy" size={13} />
                    {copied === code ? 'Скопировано' : 'Копировать'}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}
