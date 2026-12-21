import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import ConfettiArt from '../components/ConfettiArt.jsx'
import EmptyArt from '../components/EmptyArt.jsx'
import Icon from '../components/Icon.jsx'
import LiveStatus from '../components/LiveStatus.jsx'
import OrderDetailsModal from '../components/OrderDetailsModal.jsx'
import OrderKeyList from '../components/OrderKeyList.jsx'
import PaymentMethods from '../components/PaymentMethods.jsx'
import SecurityPanel from '../components/SecurityPanel.jsx'
import Stars from '../components/Stars.jsx'
import { productTypes } from '../data/games.js'
import { orderStatuses } from '../data/orderStatuses.js'
import {
  findReturnReason,
  returnCommentMax,
  returnCommentMin,
  returnReasons,
} from '../data/returnReasons.js'
import { useStore } from '../store/context.js'
import { formatDate, formatNumber, formatPrice, itemName } from '../utils/format.js'
import { notificationsState, requestNotifications } from '../utils/notifications.js'

const productTypeBadges = Object.fromEntries(
  productTypes.map((type) => [type.id, { label: type.short, title: type.label }]),
)

const REVIEW_TEXT_MIN = 5
const REVIEW_TEXT_MAX = 600

export default function Orders() {
  const {
    orders,
    user,
    reorder,
    refreshOrder,
    requestReturn,
    submitReview,
    pushToast,
    ordersSyncedAt,
  } = useStore()
  const location = useLocation()
  const highlightedId = location.state?.orderId
  const highlightedOrder = orders.find((order) => order.id === highlightedId)
  const [returnTarget, setReturnTarget] = useState(null)
  const [returnReasonId, setReturnReasonId] = useState('')
  const [returnComment, setReturnComment] = useState('')
  const [returnError, setReturnError] = useState('')
  const [returnErrorField, setReturnErrorField] = useState('')
  const [returnPending, setReturnPending] = useState(null)
  // Полный просмотр заказа: клик по карточке открывает модал со всеми данными
  const [detailsOrderId, setDetailsOrderId] = useState(null)
  const [notifyState, setNotifyState] = useState(() => notificationsState())
  const [reviewTarget, setReviewTarget] = useState(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewText, setReviewText] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewPending, setReviewPending] = useState(null)
  const detailsOrder = orders.find((order) => order.id === detailsOrderId) ?? null

  const selectedReason = findReturnReason(returnReasonId)
  const commentRequired = Boolean(selectedReason?.commentRequired)

  const enableNotifications = async () => {
    const result = await requestNotifications()
    setNotifyState(result)
    if (result === 'granted') {
      pushToast('Уведомления включены — сообщим, когда заказ будет выполнен')
    } else if (result === 'denied') {
      pushToast('Браузер запретил уведомления — разрешите их в настройках сайта', 'error')
    }
  }

  const checkStatus = (order) => {
    refreshOrder(order.id)
      .then((fresh) => {
        const status = orderStatuses[fresh.status] ?? orderStatuses.processing
        pushToast(`Заказ ${fresh.id}: ${status.customerLabel}`)
      })
      .catch((error) => pushToast(error.message, 'error'))
  }

  const resetReturnForm = () => {
    setReturnTarget(null)
    setReturnReasonId('')
    setReturnComment('')
    setReturnError('')
    setReturnErrorField('')
  }

  const openReturnForm = (order) => {
    setReturnTarget(order.id)
    setReturnReasonId('')
    setReturnComment('')
    setReturnError('')
    setReturnErrorField('')
  }

  const resetReviewForm = () => {
    setReviewTarget(null)
    setReviewRating(5)
    setReviewText('')
    setReviewError('')
  }

  const openReviewForm = (order) => {
    setReturnTarget(null)
    setReviewTarget(order.id)
    setReviewRating(5)
    setReviewText('')
    setReviewError('')
  }

  const clearReturnError = (field) => {
    if (returnErrorField === field) {
      setReturnError('')
      setReturnErrorField('')
    }
  }

  const submitReturn = (order) => {
    const reason = findReturnReason(returnReasonId)
    if (!reason) {
      setReturnError('Выберите причину возврата')
      setReturnErrorField('reason')
      return
    }
    const comment = returnComment.trim()
    if (reason.commentRequired && comment.length < returnCommentMin) {
      setReturnError(`Опишите ситуацию — минимум ${returnCommentMin} символов`)
      setReturnErrorField('comment')
      return
    }
    setReturnError('')
    setReturnErrorField('')
    setReturnPending(order.id)
    requestReturn(order.id, { reasonId: reason.id, comment })
      .then(() => {
        resetReturnForm()
        pushToast(`Заявка на возврат по заказу ${order.id} отправлена`)
      })
      .catch((error) => setReturnError(error.message))
      .finally(() => setReturnPending(null))
  }

  const handleReviewSubmit = (order) => {
    const text = reviewText.trim()
    if (text.length < REVIEW_TEXT_MIN) {
      setReviewError(`Напишите отзыв — минимум ${REVIEW_TEXT_MIN} символов`)
      return
    }
    setReviewError('')
    setReviewPending(order.id)
    submitReview(order.id, { rating: reviewRating, text })
      .then(() => {
        resetReviewForm()
        pushToast(`Спасибо! Отзыв по заказу ${order.id} сохранён`)
      })
      .catch((error) => setReviewError(error.message))
      .finally(() => setReviewPending(null))
  }

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Мои заказы</span>
          </nav>
          <span className="eyebrow">Личный кабинет</span>
          <h1>Мои заказы</h1>
          <p>
            Здесь хранится история покупок. Заказы сохраняются на сервере, а аккаунт GGVAULT
            помогает получать чеки на почту и быстрее оформлять новые покупки.
          </p>
        </div>
      </section>

      <section className="section orders-section">
        <div className="container">
          {/* Безопасность: подтверждение почты и двухфакторная защита */}
          <SecurityPanel />

          {user?.role === 'user' && (
            <div className="panel loyalty-panel">
              <div className="loyalty-main">
                <span className="loyalty-icon"><Icon name="gift" size={20} /></span>
                <div>
                  <b>Программа лояльности</b>
                  <p className="muted">
                    За каждую покупку начисляются баллы: от 1% до 5% от суммы заказа (1 балл = 1 ₽).
                    Процент растёт с количеством ваших заказов.
                  </p>
                </div>
              </div>
              <div className="loyalty-balance">
                <span>Ваш баланс</span>
                <strong>{formatNumber(user.loyaltyPoints || 0)} баллов</strong>
              </div>
            </div>
          )}

          {highlightedOrder && (
            <div className="order-success">
              <span className="order-success-icon">
                <Icon name="check" size={22} />
              </span>
              <ConfettiArt />
              <div>
                <h2>Заказ {highlightedOrder.id} оформлен!</h2>
                <p>
                  {highlightedOrder.items.some((item) => item.keys?.length > 0)
                    ? `Ключи активации уже выданы и отправлены на ${highlightedOrder.email}. Их также можно скопировать ниже.`
                    : 'Мы уже передали данные на зачисление. Обычно это занимает 1–10 минут — статус можно проверить ниже.'}
                </p>
                {highlightedOrder.loyaltyEarned > 0 && (
                  <p className="order-success-loyalty">
                    +{formatNumber(highlightedOrder.loyaltyEarned)} баллов начислено ({highlightedOrder.loyaltyPercent}%)
                  </p>
                )}
              </div>
              <Link to="/catalog" className="btn btn-ghost btn-sm">
                Купить ещё
              </Link>
            </div>
          )}

          {user?.role === 'user' && notifyState === 'default' && (
            <div className="notify-banner">
              <span className="notify-banner-icon">
                <Icon name="bell" size={20} />
              </span>
              <div>
                <b>Узнавать о выполнении заказа</b>
                <p>
                  Включите уведомления — браузер сообщит, когда оператор отметит заказ
                  выполненным, даже если вы не на этой странице.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={enableNotifications}
              >
                <Icon name="bell" size={15} /> Включить
              </button>
            </div>
          )}

          {orders.length > 0 && (
            <div className="live-row">
              <LiveStatus
                syncedAt={ordersSyncedAt}
                label="Статусы заказов и возвратов обновляются автоматически"
              />
            </div>
          )}

          {orders.length === 0 ? (
            <div className="empty-state standalone">
              <EmptyArt variant="gift" />
              <h3>Заказов пока нет</h3>
              <p>
                Самое время выбрать игру и пополнить валюту. Первый заказ — со скидкой 10% по
                промокоду GG10.
              </p>
              <Link to="/catalog" className="btn btn-primary">
                Перейти в каталог <Icon name="arrowRight" size={16} />
              </Link>
            </div>
          ) : (
            <div className="orders-list">
              {orders.map((order) => {
                const status = orderStatuses[order.status] ?? orderStatuses.processing
                const isHighlighted = order.id === highlightedId
                return (
                  <article
                    className={`order-card${isHighlighted ? ' highlighted' : ''}`}
                    key={order.id}
                  >
                    <button
                      type="button"
                      className="order-head order-head-btn"
                      onClick={() => setDetailsOrderId(order.id)}
                      aria-label={`Просмотреть заказ ${order.id} полностью`}
                      aria-haspopup="dialog"
                    >
                      <div className="order-head-main">
                        <span className="order-id">{order.id}</span>
                        <span className="order-date">{formatDate(order.createdAt)}</span>
                        {isHighlighted && <span className="order-new">Новый</span>}
                        <span className="order-head-hint">
                          <Icon name="eye" size={13} /> Подробнее
                        </span>
                      </div>
                      <span className={`status status-${status.tone}`}>{status.customerLabel}</span>
                    </button>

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
                            <span className="order-item-price">
                              {formatPrice(item.price * item.qty)}
                            </span>
                          </article>
                        )
                      })}
                    </div>

                    <div className="order-meta">
                      <span>
                        <Icon name="user" size={14} /> {order.nickname}
                      </span>
                      <span>
                        <Icon name="mail" size={14} /> {order.email}
                      </span>
                      <span>
                        <Icon name="card" size={14} /> {order.payment}
                      </span>
                      {order.promo && (
                        <span>
                          <Icon name="gift" size={14} /> {order.promo}
                        </span>
                      )}
                      {order.assignedName && (
                        <span>
                          <Icon name="headset" size={14} /> {order.assignedName}
                        </span>
                      )}
                    </div>

                    {order.returnReason &&
                      (order.status === 'return_requested' || order.status === 'returned') && (
                        <div
                          className={`order-return-note${
                            order.status === 'returned' ? ' is-returned' : ''
                          }`}
                        >
                          <Icon name="refresh" size={15} />
                          <div>
                            <b>
                              {order.status === 'returned'
                                ? 'Возврат оформлен'
                                : 'Возврат на рассмотрении'}
                            </b>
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
                      )}

                    {order.returnRejectReasonLabel && (
                      <div className="order-return-note is-rejected">
                        <Icon name="close" size={15} />
                        <div>
                          <b>Возврат отклонён</b>
                          <p>{order.returnRejectReasonLabel}</p>
                          {order.returnRejectComment && (
                            <p className="order-return-comment">
                              «{order.returnRejectComment}»
                            </p>
                          )}
                          {order.returnRejectedAt && (
                            <small className="order-return-date">
                              Рассмотрен {formatDate(order.returnRejectedAt)}
                            </small>
                          )}
                        </div>
                      </div>
                    )}

                    <OrderKeyList order={order} />

                    {order.deliveryScreenshots?.length > 0 && (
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
                              key={`${order.id}-shot-${index}`}
                            >
                              <img
                                src={shot}
                                alt={`Скриншот выполнения ${index + 1}`}
                                loading="lazy"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    <footer className="order-foot">
                      <div className="order-total">
                        {order.discount > 0 && <small>Скидка {formatPrice(order.discount)}</small>}
                        <span>Итого</span>
                        <b>{formatPrice(order.total)}</b>
                      </div>
                      <div className="order-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setDetailsOrderId(order.id)}
                        >
                          <Icon name="eye" size={15} /> Подробнее
                        </button>
                        {(order.status === 'processing' || order.status === 'working') && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => checkStatus(order)}
                          >
                            <Icon name="refresh" size={15} /> Проверить статус
                          </button>
                        )}
                        {order.status === 'delivered' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              returnTarget === order.id ? resetReturnForm() : openReturnForm(order)
                            }
                            aria-expanded={returnTarget === order.id}
                          >
                            <Icon name="refresh" size={15} /> Оформить возврат
                          </button>
                        )}
                        {order.status === 'delivered' && !order.review && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              reviewTarget === order.id ? resetReviewForm() : openReviewForm(order)
                            }
                            aria-expanded={reviewTarget === order.id}
                          >
                            <Icon name="star" size={15} /> Оставить отзыв
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => reorder(order.items)}
                        >
                          <Icon name="cart" size={15} /> Повторить
                        </button>
                      </div>
                    </footer>

                    {returnTarget === order.id && (
                      <form
                        className="order-return-form"
                        onSubmit={(event) => {
                          event.preventDefault()
                          submitReturn(order)
                        }}
                      >
                        <fieldset className="order-return-reasons">
                          <legend className="order-return-label">
                            Почему возвращаете заказ?
                          </legend>
                          <div className="order-return-reason-grid">
                            {returnReasons.map((reason) => (
                              <label
                                className={`order-return-reason${
                                  returnReasonId === reason.id ? ' active' : ''
                                }`}
                                key={reason.id}
                              >
                                <input
                                  type="radio"
                                  name={`return-reason-${order.id}`}
                                  value={reason.id}
                                  checked={returnReasonId === reason.id}
                                  onChange={() => {
                                    setReturnReasonId(reason.id)
                                    clearReturnError('reason')
                                  }}
                                  disabled={returnPending === order.id}
                                />
                                <span className="order-return-reason-body">
                                  <b>{reason.label}</b>
                                  {reason.hint && <small>{reason.hint}</small>}
                                </span>
                              </label>
                            ))}
                          </div>
                        </fieldset>

                        <label
                          className="order-return-label"
                          htmlFor={`return-comment-${order.id}`}
                        >
                          Комментарий{commentRequired ? '' : ' · необязательно'}
                        </label>
                        <textarea
                          id={`return-comment-${order.id}`}
                          value={returnComment}
                          onChange={(event) => {
                            setReturnComment(event.target.value)
                            clearReturnError('comment')
                          }}
                          rows={3}
                          maxLength={returnCommentMax}
                          placeholder={
                            commentRequired
                              ? 'Опишите ситуацию: что пошло не так'
                              : 'Детали помогут обработать возврат быстрее'
                          }
                          aria-invalid={returnErrorField === 'comment'}
                          disabled={returnPending === order.id}
                        />
                        <div className="order-return-form-foot">
                          <span className="order-return-hint">
                            {returnError ? (
                              <span className="order-return-error">{returnError}</span>
                            ) : commentRequired ? (
                              `Опишите ситуацию — от ${returnCommentMin} до ${returnCommentMax} символов`
                            ) : (
                              'Выберите причину — деньги вернём тем же способом'
                            )}
                          </span>
                          <div className="order-return-form-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={resetReturnForm}
                              disabled={returnPending === order.id}
                            >
                              Отмена
                            </button>
                            <button
                              type="submit"
                              className="btn btn-primary btn-sm"
                              disabled={returnPending === order.id}
                            >
                              {returnPending === order.id ? 'Отправляем…' : 'Отправить заявку'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}

                    {order.review && (
                      <div className="order-review-note">
                        <Icon name="star" size={15} />
                        <div>
                          <b>Ваш отзыв</b>
                          <Stars value={order.review.rating} size={12} />
                          <p>«{order.review.text}»</p>
                          <small>Оставлен {formatDate(order.review.createdAt)}</small>
                        </div>
                      </div>
                    )}

                    {reviewTarget === order.id && (
                      <form
                        className="order-return-form order-review-form"
                        onSubmit={(event) => {
                          event.preventDefault()
                          handleReviewSubmit(order)
                        }}
                      >
                        <label className="order-return-label">Оценка заказа</label>
                        <div className="order-review-rating" role="group" aria-label="Оценка от 1 до 5">
                          {[1, 2, 3, 4, 5].map((value) => (
                            <button
                              type="button"
                              key={value}
                              className={`order-review-star${value <= reviewRating ? ' active' : ''}`}
                              onClick={() => setReviewRating(value)}
                              aria-label={`${value} из 5`}
                              aria-pressed={value === reviewRating}
                              disabled={reviewPending === order.id}
                            >
                              <Icon name="star" size={20} />
                            </button>
                          ))}
                        </div>
                        <label
                          className="order-return-label"
                          htmlFor={`review-text-${order.id}`}
                        >
                          Расскажите о покупке
                        </label>
                        <textarea
                          id={`review-text-${order.id}`}
                          value={reviewText}
                          onChange={(event) => {
                            setReviewText(event.target.value)
                            setReviewError('')
                          }}
                          rows={3}
                          maxLength={REVIEW_TEXT_MAX}
                          placeholder="Что понравилось? Расскажите, как прошла доставка"
                          aria-invalid={Boolean(reviewError)}
                          disabled={reviewPending === order.id}
                        />
                        <div className="order-return-form-foot">
                          <span className="order-return-hint">
                            {reviewError ? (
                              <span className="order-return-error">{reviewError}</span>
                            ) : (
                              `Один отзыв на заказ · от ${REVIEW_TEXT_MIN} символов`
                            )}
                          </span>
                          <div className="order-return-form-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={resetReviewForm}
                              disabled={reviewPending === order.id}
                            >
                              Отмена
                            </button>
                            <button
                              type="submit"
                              className="btn btn-primary btn-sm"
                              disabled={reviewPending === order.id}
                            >
                              {reviewPending === order.id ? 'Отправляем…' : 'Опубликовать отзыв'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}
                  </article>
                )
              })}
            </div>
          )}

          {user && <PaymentMethods />}

          {detailsOrder && (
            <OrderDetailsModal
              order={detailsOrder}
              onClose={() => setDetailsOrderId(null)}
            />
          )}

          <div className="catalog-help">
            <span className="catalog-help-icon">
              <Icon name="headset" size={22} />
            </span>
            <div>
              <b>Заказ задерживается?</b>
              <p>Напишите номер заказа в поддержку — проверим статус вручную.</p>
            </div>
            <a
              href="https://t.me/ggvault"
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
            >
              <Icon name="telegram" size={15} /> В поддержку
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
