import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'
import { formatPrice, itemName } from '../utils/format.js'

export default function CartDrawer() {
  const {
    cart,
    cartCount,
    subtotal,
    discount,
    total,
    appliedPromo,
    changeQty,
    removeItem,
    applyPromo,
    removePromo,
    drawerOpen,
    closeCart,
    pushToast,
  } = useStore()
  const [promoInput, setPromoInput] = useState('')

  useEffect(() => {
    document.body.classList.toggle('no-scroll', drawerOpen)
    return () => document.body.classList.remove('no-scroll')
  }, [drawerOpen])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeCart()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen, closeCart])

  if (!drawerOpen) return null

  const handlePromo = (event) => {
    event.preventDefault()
    const result = applyPromo(promoInput)
    pushToast(result.message, result.ok ? 'success' : 'error')
    if (result.ok) setPromoInput('')
  }

  return (
    <div className="drawer-shell" role="dialog" aria-modal="true" aria-label="Корзина">
      <button type="button" className="drawer-overlay" onClick={closeCart} aria-label="Закрыть корзину" />
      <aside className="drawer">
        <header className="drawer-head">
          <div>
            <span className="eyebrow">Ваш заказ</span>
            <h2>
              Корзина <span className="muted">({cartCount})</span>
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={closeCart} aria-label="Закрыть">
            <Icon name="close" size={20} />
          </button>
        </header>

        {cart.length === 0 ? (
          <div className="drawer-empty">
            <span className="empty-icon">
              <Icon name="cart" size={30} />
            </span>
            <h3>Корзина пока пуста</h3>
            <p>Выберите игру и пакет валюты — доставка займёт пару минут.</p>
            <Link to="/catalog" className="btn btn-primary" onClick={closeCart}>
              Перейти в каталог <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        ) : (
          <>
            <div className="drawer-items">
              {cart.map((item) => (
                <article className="cart-item" key={item.key}>
                  <span
                    className="cart-item-cover"
                    style={{ '--accent-a': item.accent[0], '--accent-b': item.accent[1] }}
                    aria-hidden="true"
                  >
                    {item.image ? <img src={item.image} alt="" loading="lazy" /> : item.emoji}
                  </span>
                  <div className="cart-item-main">
                    <div className="cart-item-top">
                      <div>
                        <h3>{item.gameTitle}</h3>
                        <p>{itemName(item)}</p>
                      </div>
                      <button
                        type="button"
                        className="icon-btn small danger"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Удалить ${item.gameTitle}`}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                    <div className="cart-item-bottom">
                      <div className="qty">
                        <button
                          type="button"
                          onClick={() => changeQty(item.key, -1)}
                          aria-label="Уменьшить количество"
                        >
                          <Icon name="minus" size={14} />
                        </button>
                        <span>{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => changeQty(item.key, 1)}
                          aria-label="Увеличить количество"
                        >
                          <Icon name="plus" size={14} />
                        </button>
                      </div>
                      <b>{formatPrice(item.price * item.qty)}</b>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <div className="drawer-foot">
              <form className="promo-form" onSubmit={handlePromo}>
                <div className="promo-input-wrap">
                  <Icon name="gift" size={16} />
                  <input
                    value={promoInput}
                    onChange={(event) => setPromoInput(event.target.value)}
                    placeholder="Промокод"
                    aria-label="Промокод"
                  />
                  <button type="submit" className="promo-submit" disabled={!promoInput.trim()}>
                    Применить
                  </button>
                </div>
                {appliedPromo && (
                  <div className="promo-applied">
                    <span>
                      <Icon name="check" size={14} /> {appliedPromo.code} · {appliedPromo.label}
                    </span>
                    <button type="button" onClick={removePromo} aria-label="Убрать промокод">
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                )}
              </form>

              <dl className="summary">
                <div>
                  <dt>Товары</dt>
                  <dd>{formatPrice(subtotal)}</dd>
                </div>
                {discount > 0 && (
                  <div className="summary-discount">
                    <dt>Скидка</dt>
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

              <Link to="/checkout" className="btn btn-primary btn-block" onClick={closeCart}>
                Оформить заказ <Icon name="arrowRight" size={16} />
              </Link>
              <p className="drawer-note">
                <Icon name="lock" size={13} /> Безопасная оплата · доставка от 1 минуты
              </p>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
