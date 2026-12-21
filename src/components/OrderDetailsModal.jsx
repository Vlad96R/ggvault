import { useEffect } from 'react'
import Icon from './Icon.jsx'
import OrderKeyList from './OrderKeyList.jsx'
import Stars from './Stars.jsx'
import { productTypes } from '../data/games.js'
import { actionLabels, orderStatuses } from '../data/orderStatuses.js'
import { formatDate, formatPrice, itemName } from '../utils/format.js'

const productTypeBadges = Object.fromEntries(
  productTypes.map((type) => [type.id, { label: type.short, title: type.label }]),
)

// Подписи ролей для таймлайна: у события есть role из history
const eventRoles = {
  user: 'Клиент',
  operator: 'Оператор',
  admin: 'Администратор',
  booster: 'Исполнитель',
}

export default function OrderDetailsModal({ order, onClose }) {
  useEffect(() => {
    document.body.classList.add('no-scroll')
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.classList.remove('no-scroll')
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const status = orderStatuses[order.status] ?? orderStatuses.processing
  const history = order.history ?? []

  return (
    <div className="order-modal-shell" role="dialog" aria-modal="true" aria-label={`Заказ ${order.id}`}>
      <button type="button" className="drawer-overlay" onClick={onClose} aria-label="Закрыть просмотр заказа" />
      <div className="order-modal">
        <header className="order-modal-head">
          <div className="order-modal-title">
            <span className="order-id">{order.id}</span>
            <span className="order-date">от {formatDate(order.createdAt)}</span>
          </div>
          <span className={`status status-${status.tone}`}>{status.customerLabel}</span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className="order-modal-body">
          <section className="order-modal-section">
            <h3>Состав заказа</h3>
            <div className="order-items">
              {order.items.map((item) => {
                const typeBadge = productTypeBadges[item.type]
                return (
                  <article className="order-item" key={item.key}>
                    <span
                      className="summary-item-cover"
                      style={{ '--accent-a': item.accent[0], '--accent-b': item.accent[1] }}
                      aria-hidden="true"
                    >
                      {item.image ? <img src={item.image} alt="" loading="lazy" /> : item.emoji}
                    </span>
                    <div className="order-item-body">
                      <div className="order-item-head">
                        <b>{item.gameTitle}</b>
                        {typeBadge && (
                          <span className="order-item-type" title={typeBadge.title}>
                            {typeBadge.label}
                          </span>
                        )}
                      </div>
                      <span className="order-item-name">{itemName(item)}</span>
                      <div className="order-item-details">
                        <span>
                          Цена за шт.: <b>{formatPrice(item.price)}</b>
                        </span>
                        <span>
                          Количество: <b>{item.qty} шт.</b>
                        </span>
                      </div>
                    </div>
                    <span className="order-item-price">{formatPrice(item.price * item.qty)}</span>
                  </article>
                )
              })}
            </div>

            <dl className="summary order-modal-summary">
              <div>
                <dt>Товары</dt>
                <dd>{formatPrice(order.subtotal)}</dd>
              </div>
              {order.discount > 0 && (
                <div className="summary-discount">
                  <dt>Скидка{order.promo ? ` · ${order.promo}` : ''}</dt>
                  <dd>−{formatPrice(order.discount)}</dd>
                </div>
              )}
              <div className="summary-total">
                <dt>Итого</dt>
                <dd>{formatPrice(order.total)}</dd>
              </div>
              {order.loyaltyEarned > 0 && (
                <div className="summary-loyalty">
                  <dt>Баллы лояльности</dt>
                  <dd>+{order.loyaltyEarned} ({order.loyaltyPercent}%)</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="order-modal-section">
            <h3>Данные заказа</h3>
            <div className="order-modal-grid">
              <div>
                <small>Игровой ник</small>
                <b>{order.nickname}</b>
              </div>
              <div>
                <small>E-mail для чека</small>
                <b>{order.email}</b>
              </div>
              <div>
                <small>Способ оплаты</small>
                <b>{order.payment}</b>
              </div>
              {order.promo && (
                <div>
                  <small>Промокод</small>
                  <b>{order.promo}</b>
                </div>
              )}
              <div>
                <small>Исполнитель</small>
                <b>{order.assignedName ?? 'Ещё не назначен'}</b>
              </div>
              <div>
                <small>Обновлён</small>
                <b>{formatDate(order.updatedAt)}</b>
              </div>
              {order.comment && (
                <div className="order-modal-wide">
                  <small>Комментарий к заказу</small>
                  <b>«{order.comment}»</b>
                </div>
              )}
            </div>
          </section>

          <OrderKeyList order={order} />

          {order.deliveryScreenshots?.length > 0 && (
            <section className="order-modal-section">
              <div className="order-delivery-shots">
                <div className="order-shots-head">
                  <Icon name="camera" size={15} />
                  <b>Скриншоты выполнения</b>
                  {order.deliveryScreenshotsBy && (
                    <small className="order-return-date">
                      {order.deliveryScreenshotsBy} · {formatDate(order.deliveryScreenshotsAt)}
                    </small>
                  )}
                </div>
                <div className="order-shots-grid">
                  {order.deliveryScreenshots.map((shot, index) => (
                    <a
                      className="order-shot"
                      href={shot}
                      target="_blank"
                      rel="noreferrer"
                      key={`${order.id}-modal-shot-${index}`}
                    >
                      <img src={shot} alt={`Скриншот выполнения ${index + 1}`} loading="lazy" />
                    </a>
                  ))}
                </div>
              </div>
            </section>
          )}

          {order.returnReason &&
            (order.status === 'return_requested' || order.status === 'returned') && (
              <section className="order-modal-section">
                <div className={`order-return-note${order.status === 'returned' ? ' is-returned' : ''}`}>
                  <Icon name="refresh" size={15} />
                  <div>
                    <b>{order.status === 'returned' ? 'Возврат оформлен' : 'Возврат на рассмотрении'}</b>
                    <p>{order.returnReasonLabel ?? order.returnReason}</p>
                    {order.returnComment && (
                      <p className="order-return-comment">«{order.returnComment}»</p>
                    )}
                    {order.returnRequestedAt && (
                      <small className="order-return-date">
                        Запрошен {formatDate(order.returnRequestedAt)}
                      </small>
                    )}
                  </div>
                </div>
              </section>
            )}

          {order.returnRejectReasonLabel && (
            <section className="order-modal-section">
              <div className="order-return-note is-rejected">
                <Icon name="close" size={15} />
                <div>
                  <b>Возврат отклонён</b>
                  <p>{order.returnRejectReasonLabel}</p>
                  {order.returnRejectComment && (
                    <p className="order-return-comment">«{order.returnRejectComment}»</p>
                  )}
                  {order.returnRejectedAt && (
                    <small className="order-return-date">
                      Рассмотрен {formatDate(order.returnRejectedAt)}
                    </small>
                  )}
                </div>
              </div>
            </section>
          )}

          {order.review && (
            <section className="order-modal-section">
              <div className="order-review-note">
                <Icon name="star" size={15} />
                <div>
                  <b>Ваш отзыв</b>
                  <Stars value={order.review.rating} size={12} />
                  <p>«{order.review.text}»</p>
                  <small>Оставлен {formatDate(order.review.createdAt)}</small>
                </div>
              </div>
            </section>
          )}

          <section className="order-modal-section">
            <h3>История заказа</h3>
            {history.length > 0 ? (
              <ul className="order-timeline">
                {history.map((event, index) => (
                  <li key={`${order.id}-event-${index}`}>
                    <span
                      className={`order-timeline-dot role-${event.role ?? 'customer'}`}
                      aria-hidden="true"
                    />
                    <div className="order-timeline-main">
                      <b>{actionLabels[event.action] ?? actionLabels.update}</b>
                      <small>
                        {event.by}
                        {eventRoles[event.role] ? ` · ${eventRoles[event.role]}` : ''} ·{' '}
                        {formatDate(event.at)}
                      </small>
                      {event.reason && <p>«{event.reason}»</p>}
                      {event.rejectReason && <p>«{event.rejectReason}»</p>}
                      {event.screenshots?.length > 0 && (
                        <small className="order-return-date">
                          <Icon name="camera" size={12} /> Приложено скриншотов:{' '}
                          {event.screenshots.length}
                        </small>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="order-modal-empty">История пока пуста.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
