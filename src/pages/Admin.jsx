import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import {
  actionLabels,
  isFinalStatus,
  orderStatuses,
  orderStatusList,
} from '../data/orderStatuses.js'
import { categories, productTypes } from '../data/games.js'
import { initialsOf, isStaffRole, staffRoles } from '../data/staff.js'
import {
  findReturnRejectReason,
  returnCommentMax,
  returnCommentMin,
  returnRejectReasons,
} from '../data/returnReasons.js'
import { useStore } from '../store/context.js'
import { formatDate, formatPrice, formatTime, itemName } from '../utils/format.js'
import {
  PROMO_CODE_PATTERN,
  PROMO_DISCOUNT_MAX_PERCENT,
  PROMO_DISCOUNT_MIN_PERCENT,
  formatPromoDate,
  isPromoExpired,
  promoLink,
  promoPercent,
} from '../utils/promo.js'
import { compressScreenshot, SCREENSHOT_MAX_COUNT } from '../utils/images.js'

const statusTabs = [{ id: 'all', label: 'Все' }, ...orderStatusList]

// Формы каталога: у игры обязателен первый товар — пустая карточка в каталоге не нужна
const gameCategories = categories.filter((category) => category !== 'Все игры')

const emptyProductForm = {
  gameId: '',
  type: 'currency',
  amount: '',
  bonus: '',
  label: '',
  price: '',
  oldPrice: '',
  popular: false,
}

const emptyGameForm = {
  title: '',
  emoji: '🎮',
  currency: '',
  category: gameCategories[0] ?? '',
  platform: '',
  delivery: '',
  description: '',
  features: '',
  accentA: '#8b5cf6',
  accentB: '#22d3ee',
  firstType: 'currency',
  firstAmount: '',
  firstLabel: '',
  firstPrice: '',
}

const emptyPromoForm = {
  code: '',
  discount: '',
  minTotal: '',
  label: '',
  expiryMode: 'everlasting',
  expiresAt: '',
}

export default function Admin() {
  const {
    orders,
    staff,
    user,
    manageOrder,
    pushToast,
    createGame,
    createProduct,
    createPromo,
    deletePromo,
    games,
    promos,
  } = useStore()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [operatorFilter, setOperatorFilter] = useState('all')
  const [onlyMine, setOnlyMine] = useState(false)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReasonId, setRejectReasonId] = useState('')
  const [rejectComment, setRejectComment] = useState('')
  const [rejectError, setRejectError] = useState('')
  const [rejectErrorField, setRejectErrorField] = useState('')
  const [rejectPending, setRejectPending] = useState(null)
  // Завершение прокачки: исполнитель обязан прикрепить скриншоты выполнения
  const [deliverTarget, setDeliverTarget] = useState(null)
  const [deliverShots, setDeliverShots] = useState([])
  const [deliverError, setDeliverError] = useState('')
  const [deliverPending, setDeliverPending] = useState(false)
  const [productForm, setProductForm] = useState(emptyProductForm)
  const [productErrors, setProductErrors] = useState({})
  const [productBusy, setProductBusy] = useState(false)
  const [gameForm, setGameForm] = useState(emptyGameForm)
  const [gameErrors, setGameErrors] = useState({})
  const [gameBusy, setGameBusy] = useState(false)
  // Промокоды: форма создания и список со ссылками активации
  const [promoForm, setPromoForm] = useState(emptyPromoForm)
  const [promoErrors, setPromoErrors] = useState({})
  const [promoBusy, setPromoBusy] = useState(false)
  // Код, ожидающий подтверждения удаления; сбрасывается через 4 секунды
  const [promoDeleteArm, setPromoDeleteArm] = useState(null)

  useEffect(() => {
    if (!promoDeleteArm) return undefined
    const timer = window.setTimeout(() => setPromoDeleteArm(null), 4000)
    return () => window.clearTimeout(timer)
  }, [promoDeleteArm])

  const selectedRejectReason = findReturnRejectReason(rejectReasonId)
  const rejectCommentRequired = Boolean(selectedRejectReason?.commentRequired)

  const isAdmin = user?.role === 'admin'
  const isBooster = user?.role === 'booster'

  const counts = useMemo(() => {
    const next = {
      all: orders.length,
      processing: 0,
      working: 0,
      delivered: 0,
      return_requested: 0,
      returned: 0,
      cancelled: 0,
    }
    orders.forEach((order) => {
      next[order.status] = (next[order.status] ?? 0) + 1
    })
    return next
  }, [orders])

  const revenue = useMemo(
    () =>
      orders
        .filter((order) => order.status !== 'cancelled' && order.status !== 'returned')
        .reduce((sum, order) => sum + order.total, 0),
    [orders],
  )

  const teamStats = useMemo(
    () =>
      staff.map((member) => {
        const assigned = orders.filter((order) => order.assignedTo === member.id)
        return {
          ...member,
          active: assigned.filter((order) => !isFinalStatus(order.status)).length,
          delivered: assigned.filter((order) => order.status === 'delivered').length,
        }
      }),
    [orders, staff],
  )

  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase()
    return [...orders]
      .filter((order) => {
        if (statusFilter !== 'all' && order.status !== statusFilter) return false
        if (onlyMine && order.assignedTo !== user?.id) return false
        if (operatorFilter === 'unassigned' && order.assignedTo) return false
        if (
          operatorFilter !== 'all' &&
          operatorFilter !== 'unassigned' &&
          order.assignedTo !== operatorFilter
        )
          return false
        if (!query) return true
        const haystack = [
          order.id,
          order.nickname,
          order.email,
          order.assignedName,
          ...(order.items ?? []).map((item) => item.gameTitle),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(query)
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  }, [onlyMine, operatorFilter, orders, search, statusFilter, user?.id])

  const activity = useMemo(
    () =>
      orders
        .flatMap((order) =>
          (order.history ?? []).map((event) => ({ ...event, orderId: order.id })),
        )
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(0, 9),
    [orders],
  )

  if (!user || !isStaffRole(user.role)) return null

  const myActive = orders.filter(
    (order) => order.assignedTo === user.id && !isFinalStatus(order.status),
  ).length

  const runManage = (id, changes, okMessage, tone = 'success') =>
    manageOrder(id, changes)
      .then(() => pushToast(okMessage, tone))
      .catch((error) => pushToast(error.message, 'error'))

  const assignOrder = (order, member) => {
    if (!member) {
      runManage(order.id, {
        assignedTo: null,
        status: order.status === 'working' ? 'processing' : order.status,
        action: 'unassigned',
      }, `Заказ ${order.id} снят с назначения`)
      return
    }
    runManage(order.id, {
      assignedTo: member.id,
      status: order.status === 'processing' ? 'working' : order.status,
      action: 'assigned',
    }, `Заказ ${order.id} назначен: ${member.name}`)
  }

  const resetDeliverForm = () => {
    setDeliverTarget(null)
    setDeliverShots([])
    setDeliverError('')
    setDeliverPending(false)
  }

  const deliverOrder = (order) => {
    // Заказ на прокачку завершается только через форму со скриншотами
    if (order.items.some((item) => item.type === 'boost')) {
      setDeliverTarget(order.id)
      setDeliverShots([])
      setDeliverError('')
      return
    }
    runManage(order.id, { status: 'delivered', action: 'delivered' }, `Заказ ${order.id} доставлен клиенту`)
  }

  const removeDeliverShot = (index) => {
    setDeliverShots((prev) => prev.filter((_, shotIndex) => shotIndex !== index))
    setDeliverError('')
  }

  const addDeliverShots = async (fileList) => {
    const files = [...fileList].slice(0, SCREENSHOT_MAX_COUNT - deliverShots.length)
    if (files.length === 0) {
      setDeliverError(`Можно прикрепить не более ${SCREENSHOT_MAX_COUNT} скриншотов`)
      return
    }
    setDeliverPending(true)
    setDeliverError('')
    try {
      const shots = []
      for (const file of files) {
        shots.push(await compressScreenshot(file))
      }
      setDeliverShots((prev) => [...prev, ...shots])
    } catch (error) {
      setDeliverError(error.message)
    } finally {
      setDeliverPending(false)
    }
  }

  const submitDeliver = (order) => {
    if (deliverShots.length === 0) {
      setDeliverError('Прикрепите хотя бы один скриншот выполнения')
      return
    }
    setDeliverPending(true)
    manageOrder(order.id, {
      status: 'delivered',
      action: 'delivered',
      screenshots: deliverShots,
    })
      .then(() => {
        resetDeliverForm()
        pushToast(`Заказ ${order.id} доставлен клиенту`)
      })
      .catch((error) => {
        setDeliverError(error.message)
        setDeliverPending(false)
      })
  }

  const cancelOrder = (order) => {
    runManage(order.id, { status: 'cancelled', action: 'cancelled' }, `Заказ ${order.id} отменён`, 'error')
  }

  const restoreOrder = (order) => {
    runManage(order.id, {
      status: order.assignedTo ? 'working' : 'processing',
      action: 'restored',
    }, `Заказ ${order.id} возвращён в работу`)
  }

  const approveReturn = (order) => {
    runManage(
      order.id,
      { status: 'returned', action: 'return_approved' },
      `Возврат по заказу ${order.id} подтверждён`,
    )
  }

  // ---------- Каталог: формы добавления товара и игры ----------

  const updateProductField = (field, value) => {
    setProductForm((prev) => ({ ...prev, [field]: value }))
    setProductErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const updateGameField = (field, value) => {
    setGameForm((prev) => ({ ...prev, [field]: value }))
    setGameErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const validatePrice = (value) => Number.isInteger(Number(value)) && Number(value) > 0

  const productPayload = (form) => ({
    type: form.type,
    price: Number(form.price),
    ...(form.type === 'currency'
      ? { amount: Number(form.amount), ...(form.bonus ? { bonus: Number(form.bonus) } : {}) }
      : { label: form.label.trim() }),
    ...(form.oldPrice ? { oldPrice: Number(form.oldPrice) } : {}),
    popular: form.popular,
  })

  const validateProductForm = (form) => {
    const next = {}
    if (!form.gameId) next.gameId = 'Выберите игру'
    if (form.type === 'currency') {
      if (!validatePrice(form.amount)) next.amount = 'Количество — целое число больше нуля'
    } else if (!form.label.trim()) {
      next.label = 'Укажите название товара'
    }
    if (!validatePrice(form.price)) next.price = 'Цена — целое число больше нуля'
    if (
      form.oldPrice &&
      (!validatePrice(form.oldPrice) || Number(form.oldPrice) <= Number(form.price))
    ) {
      next.oldPrice = 'Старая цена должна быть выше новой'
    }
    return next
  }

  const submitProduct = async (event) => {
    event.preventDefault()
    const next = validateProductForm(productForm)
    if (Object.values(next).some(Boolean)) {
      setProductErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setProductBusy(true)
    try {
      const product = await createProduct(productForm.gameId, productPayload(productForm))
      pushToast(`Товар «${product.label ?? product.amount}» добавлен (id: ${product.id})`)
      setProductForm((prev) => ({ ...emptyProductForm, gameId: prev.gameId, type: prev.type }))
      setProductErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setProductBusy(false)
    }
  }

  const validateGameForm = (form) => {
    const next = {}
    if (!form.title.trim()) next.title = 'Укажите название игры'
    if (!form.currency.trim()) next.currency = 'Укажите название валюты'
    if (form.firstType === 'currency') {
      if (!validatePrice(form.firstAmount)) {
        next.firstAmount = 'Количество — целое число больше нуля'
      }
    } else if (!form.firstLabel.trim()) {
      next.firstLabel = 'Укажите название товара'
    }
    if (!validatePrice(form.firstPrice)) next.firstPrice = 'Цена — целое число больше нуля'
    return next
  }

  const submitGame = async (event) => {
    event.preventDefault()
    const next = validateGameForm(gameForm)
    if (Object.values(next).some(Boolean)) {
      setGameErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setGameBusy(true)
    try {
      const game = await createGame({
        title: gameForm.title.trim(),
        emoji: gameForm.emoji.trim() || '🎮',
        currency: gameForm.currency.trim(),
        category: gameForm.category,
        ...(gameForm.platform.trim() ? { platform: gameForm.platform.trim() } : {}),
        ...(gameForm.delivery.trim() ? { delivery: gameForm.delivery.trim() } : {}),
        description: gameForm.description.trim(),
        features: gameForm.features
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        accentA: gameForm.accentA,
        accentB: gameForm.accentB,
        products: [
          {
            type: gameForm.firstType,
            price: Number(gameForm.firstPrice),
            ...(gameForm.firstType === 'currency'
              ? { amount: Number(gameForm.firstAmount) }
              : { label: gameForm.firstLabel.trim() }),
          },
        ],
      })
      pushToast(`Игра «${game.title}» добавлена (id: ${game.id})`)
      setGameForm(emptyGameForm)
      setGameErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameBusy(false)
    }
  }

  const resetRejectForm = () => {
    setRejectTarget(null)
    setRejectReasonId('')
    setRejectComment('')
    setRejectError('')
    setRejectErrorField('')
  }

  // ---------- Промокоды ----------

  const updatePromoField = (field, value) => {
    setPromoForm((prev) => ({ ...prev, [field]: value }))
    setPromoErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const todayIso = new Date().toISOString().slice(0, 10)

  const validatePromoForm = (form) => {
    const next = {}
    if (!PROMO_CODE_PATTERN.test(form.code.trim())) {
      next.code = 'Код — латиница и цифры, от 3 до 20 символов'
    }
    const percent = Number(form.discount)
    if (!Number.isFinite(percent) || percent < 1 || percent > PROMO_DISCOUNT_MAX_PERCENT) {
      next.discount = `Скидка — от ${PROMO_DISCOUNT_MIN_PERCENT} до ${PROMO_DISCOUNT_MAX_PERCENT}%`
    }
    if (form.minTotal && !validatePrice(form.minTotal)) {
      next.minTotal = 'Минимальная сумма — целое число больше нуля'
    }
    if (form.expiryMode === 'dated') {
      if (!form.expiresAt) {
        next.expiresAt = 'Выберите дату окончания'
      } else if (isPromoExpired({ expiresAt: form.expiresAt })) {
        next.expiresAt = 'Эта дата уже прошла'
      }
    }
    return next
  }

  const submitPromo = async (event) => {
    event.preventDefault()
    const next = validatePromoForm(promoForm)
    if (Object.values(next).some(Boolean)) {
      setPromoErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setPromoBusy(true)
    try {
      const { code, promo } = await createPromo({
        code: promoForm.code.trim().toUpperCase(),
        discount: Number(promoForm.discount) / 100,
        minTotal: promoForm.minTotal ? Number(promoForm.minTotal) : null,
        expiresAt: promoForm.expiryMode === 'dated' ? promoForm.expiresAt : null,
        label: promoForm.label.trim() || null,
      })
      pushToast(`Промокод ${code} добавлен: −${promoPercent(promo)}%`)
      setPromoForm(emptyPromoForm)
      setPromoErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setPromoBusy(false)
    }
  }

  const copyPromoLink = async (code, promo) => {
    const url = promoLink({ ...promo, code })
    try {
      await navigator.clipboard.writeText(url)
      pushToast('Ссылка скопирована')
    } catch {
      // clipboard недоступен (приватный режим) — выделяем старый путь копирования
      const helper = document.createElement('textarea')
      helper.value = url
      document.body.appendChild(helper)
      helper.select()
      const copied = document.execCommand('copy')
      document.body.removeChild(helper)
      pushToast(copied ? 'Ссылка скопирована' : url, copied ? 'success' : 'error')
    }
  }

  const removePromoCode = async (code) => {
    setPromoBusy(true)
    try {
      await deletePromo(code)
      pushToast(`Промокод ${code} удалён`, 'error')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setPromoBusy(false)
      setPromoDeleteArm(null)
    }
  }

  const openRejectForm = (order) => {
    setRejectTarget(order.id)
    setRejectReasonId('')
    setRejectComment('')
    setRejectError('')
    setRejectErrorField('')
  }

  const clearRejectError = (field) => {
    if (rejectErrorField === field) {
      setRejectError('')
      setRejectErrorField('')
    }
  }

  const rejectReturn = (order) => {
    const reason = findReturnRejectReason(rejectReasonId)
    if (!reason) {
      setRejectError('Выберите причину отказа')
      setRejectErrorField('reason')
      return
    }
    const comment = rejectComment.trim()
    if (reason.commentRequired && comment.length < returnCommentMin) {
      setRejectError(`Опишите причину отказа — минимум ${returnCommentMin} символов`)
      setRejectErrorField('comment')
      return
    }
    setRejectError('')
    setRejectErrorField('')
    setRejectPending(order.id)
    manageOrder(order.id, {
      status: 'delivered',
      action: 'return_rejected',
      rejectReasonId: reason.id,
      rejectComment: comment,
    })
      .then(() => {
        resetRejectForm()
        pushToast(`Возврат по заказу ${order.id} отклонён: ${reason.label}`, 'error')
      })
      .catch((error) => setRejectError(error.message))
      .finally(() => setRejectPending(null))
  }

  const resetFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setOperatorFilter('all')
    setOnlyMine(false)
  }

  const stats = [
    {
      id: 'processing',
      label: 'Новые заказы',
      value: counts.processing,
      icon: 'gift',
      tone: 'violet',
      note: isBooster ? 'Ждут исполнителя' : 'Ждут оператора',
    },
    {
      id: 'working',
      label: 'В работе',
      value: counts.working,
      icon: 'refresh',
      tone: 'amber',
      note: 'Взяты в обработку',
    },
    {
      id: 'delivered',
      label: 'Доставлено',
      value: counts.delivered,
      icon: 'check',
      tone: 'green',
      note: 'Успешно закрыты',
    },
    {
      id: 'revenue',
      label: 'Оборот',
      value: formatPrice(revenue),
      icon: 'card',
      tone: 'cyan',
      note: 'Без отменённых',
    },
  ]

  return (
    <div className="page admin-page">
      <section className="page-head admin-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Центр заказов</span>
          </nav>
          <span className="eyebrow">Служебная зона</span>
          <h1>Центр заказов</h1>
          <p>
            Следите за оплатами, берите заказы в работу и управляйте сменой. Администратор видит
            всю команду, операторы — очередь заказов, исполнители — заказы на прокачку.
          </p>

          <div className="admin-identity">
            <span className="admin-role-badge">
              <Icon name={isAdmin ? 'shield' : isBooster ? 'fire' : 'headset'} size={14} />
              {staffRoles[user.role]}
            </span>
            <span className="admin-identity-text">
              Вы вошли как <b>{user.name}</b> · {user.email}
            </span>
            <span className="admin-live">
              <span className="admin-live-dot" aria-hidden="true" /> Смена активна
            </span>
          </div>
        </div>
      </section>

      <section className="section admin-section">
        <div className="container">
          <div className="admin-stats">
            {stats.map((stat) => (
              <article className={`admin-stat tone-${stat.tone}`} key={stat.id}>
                <span className="admin-stat-icon">
                  <Icon name={stat.icon} size={19} />
                </span>
                <div>
                  <span className="admin-stat-label">{stat.label}</span>
                  <b>{stat.value}</b>
                  <small>{stat.note}</small>
                </div>
              </article>
            ))}
          </div>

          <div className="panel admin-toolbar">
            <div className="admin-toolbar-row">
              <label className="admin-search">
                <Icon name="search" size={17} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Номер заказа, ник или e-mail"
                  aria-label="Поиск заказов"
                />
                {search && (
                  <button
                    type="button"
                    className="admin-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="Очистить поиск"
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </label>

              {isAdmin && (
                <select
                  className="admin-select"
                  value={operatorFilter}
                  onChange={(event) => setOperatorFilter(event.target.value)}
                  aria-label="Фильтр по оператору"
                >
                  <option value="all">Все сотрудники</option>
                  <option value="unassigned">Без оператора</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className={`admin-mine${onlyMine ? ' active' : ''}`}
                onClick={() => setOnlyMine((value) => !value)}
                aria-pressed={onlyMine}
              >
                <Icon name="user" size={15} /> Мои заказы
                {myActive > 0 && <span className="admin-mine-count">{myActive}</span>}
              </button>
            </div>

            <div className="admin-status-tabs" role="tablist" aria-label="Фильтр по статусу">
              {statusTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  className={`admin-status-tab${statusFilter === tab.id ? ' active' : ''}`}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                  <span>{counts[tab.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="admin-layout">
            <div className="admin-main">
              {visibleOrders.length > 0 ? (
                <div className="admin-orders">
                  {visibleOrders.map((order) => {
                    const status = orderStatuses[order.status] ?? orderStatuses.processing
                    const assignee = order.assignedTo
                      ? staff.find((member) => member.id === order.assignedTo)
                      : null
                    const isMine = order.assignedTo === user.id
                    const isFinal = isFinalStatus(order.status)
                    const hasBoost = order.items.some((item) => item.type === 'boost')
                    const isReturnRequested = order.status === 'return_requested'
                    const canHandleReturn = isReturnRequested && !isBooster
                    const canTake = !isFinal && !isReturnRequested && !order.assignedTo
                    const canDeliver = order.status === 'working' && (isAdmin || isMine)
                    // Исполнитель не отменяет заказы — только берёт в работу и завершает
                    const canCancel =
                      !isFinal && !isBooster && !isReturnRequested && (isAdmin || isMine)
                    const canRestore = isAdmin && isFinal
                    const lastEvent = order.history?.[order.history.length - 1]

                    return (
                      <article className="admin-order" key={order.id}>
                        <header className="admin-order-head">
                          <div className="admin-order-id">
                            <span className="order-id">{order.id}</span>
                            <span className="order-date">{formatDate(order.createdAt)}</span>
                            {hasBoost && (
                              <span className="boost-tag">
                                <Icon name="fire" size={12} /> Прокачка
                              </span>
                            )}
                            {order.assignedName && (
                              <span className="admin-assignee-chip">
                                <Icon name="headset" size={12} /> {order.assignedName}
                              </span>
                            )}
                          </div>
                          <span className={`status status-${status.tone}`}>{status.label}</span>
                        </header>

                        <div className="admin-order-body">
                          <div className="admin-order-items">
                            {order.items.map((item) => (
                              <div className="admin-order-item" key={item.key}>
                                <span
                                  className="admin-item-cover"
                                  style={{
                                    '--accent-a': item.accent?.[0],
                                    '--accent-b': item.accent?.[1],
                                  }}
                                  aria-hidden="true"
                                >
                                  {item.image ? (
                                    <img src={item.image} alt="" loading="lazy" />
                                  ) : (
                                    item.emoji
                                  )}
                                </span>
                                <div>
                                  <b>{item.gameTitle}</b>
                                  <small>
                                    {itemName(item)} × {item.qty}
                                  </small>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="admin-order-customer">
                            <span>
                              <Icon name="user" size={13} /> {order.nickname}
                            </span>
                            <span>
                              <Icon name="mail" size={13} /> {order.email}
                            </span>
                            <span>
                              <Icon name="card" size={13} /> {order.payment}
                            </span>
                            {order.comment && <p>«{order.comment}»</p>}
                          </div>

                          <div className="admin-order-total">
                            <small>Итого</small>
                            <b>{formatPrice(order.total)}</b>
                            <span>
                              {order.items.reduce((sum, item) => sum + item.qty, 0)} шт.
                            </span>
                          </div>
                        </div>

                        {order.returnReason &&
                          (isReturnRequested || order.status === 'returned') && (
                            <div
                              className={`admin-return-note${
                                order.status === 'returned' ? ' is-returned' : ''
                              }`}
                            >
                              <Icon name="refresh" size={14} />
                              <div>
                                <b>
                                  {order.status === 'returned'
                                    ? 'Возврат подтверждён'
                                    : 'Клиент запросил возврат'}
                                </b>
                                <p>{order.returnReasonLabel ?? order.returnReason}</p>
                                {order.returnComment && <p>«{order.returnComment}»</p>}
                                {order.returnRequestedAt && (
                                  <small>
                                    {formatDate(order.returnRequestedAt)}
                                  </small>
                                )}
                              </div>
                            </div>
                          )}

                        {order.returnRejectReasonLabel && (
                          <div className="admin-return-note is-rejected">
                            <Icon name="close" size={14} />
                            <div>
                              <b>Возврат отклонён</b>
                              <p>{order.returnRejectReasonLabel}</p>
                              {order.returnRejectComment && (
                                <p>«{order.returnRejectComment}»</p>
                              )}
                              <small>
                                {order.returnRejectedBy
                                  ? `${order.returnRejectedBy} · `
                                  : ''}
                                {formatDate(order.returnRejectedAt)}
                              </small>
                            </div>
                          </div>
                        )}

                        {order.deliveryScreenshots?.length > 0 && (
                          <div className="admin-deliver-proof">
                            <div className="admin-deliver-proof-head">
                              <Icon name="camera" size={14} />
                              <b>Скриншоты выполнения</b>
                              {order.deliveryScreenshotsBy && (
                                <small>
                                  {order.deliveryScreenshotsBy} ·{' '}
                                  {formatDate(order.deliveryScreenshotsAt)}
                                </small>
                              )}
                            </div>
                            <div className="admin-shots-grid">
                              {order.deliveryScreenshots.map((shot, index) => (
                                <a
                                  className="admin-shot"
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

                        <footer className="admin-order-foot">
                          <div className="admin-order-assign">
                            <span>Исполнитель</span>
                            {isAdmin ? (
                              <select
                                className="admin-select admin-select-sm"
                                value={order.assignedTo ?? ''}
                                onChange={(event) =>
                                  assignOrder(
                                    order,
                                    event.target.value
                                      ? staff.find((member) => member.id === event.target.value)
                                      : null,
                                  )
                                }
                                disabled={isFinal}
                                aria-label={`Назначить оператора на заказ ${order.id}`}
                              >
                                <option value="">Не назначен</option>
                                {staff.map((member) => (
                                  <option key={member.id} value={member.id}>
                                    {member.name} · {staffRoles[member.role]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <b className="admin-assignee-name">
                                {assignee ? assignee.name : 'Не назначен'}
                              </b>
                            )}
                          </div>

                          <div className="admin-order-buttons">
                            {canHandleReturn && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => approveReturn(order)}
                                >
                                  <Icon name="check" size={14} /> Подтвердить возврат
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() =>
                                    rejectTarget === order.id
                                      ? resetRejectForm()
                                      : openRejectForm(order)
                                  }
                                  aria-expanded={rejectTarget === order.id}
                                >
                                  <Icon name="close" size={14} /> Отклонить
                                </button>
                              </>
                            )}
                            {canTake && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => assignOrder(order, user)}
                              >
                                <Icon name="user" size={14} /> Взять в работу
                              </button>
                            )}
                            {canDeliver && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => deliverOrder(order)}
                                aria-expanded={hasBoost && deliverTarget === order.id}
                              >
                                <Icon name="check" size={14} /> Доставлен
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => cancelOrder(order)}
                              >
                                <Icon name="close" size={14} /> Отменить
                              </button>
                            )}
                            {canRestore && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => restoreOrder(order)}
                              >
                                <Icon name="refresh" size={14} /> Вернуть в работу
                              </button>
                            )}
                          </div>
                        </footer>

                        {rejectTarget === order.id && (
                          <form
                            className="admin-reject-form"
                            onSubmit={(event) => {
                              event.preventDefault()
                              rejectReturn(order)
                            }}
                          >
                            <fieldset className="admin-reject-reasons">
                              <legend>Почему отклоняете возврат?</legend>
                              <div className="admin-reject-reason-grid">
                                {returnRejectReasons.map((reason) => (
                                  <label
                                    className={`admin-reject-reason${
                                      rejectReasonId === reason.id ? ' active' : ''
                                    }`}
                                    key={reason.id}
                                  >
                                    <input
                                      type="radio"
                                      name={`reject-reason-${order.id}`}
                                      value={reason.id}
                                      checked={rejectReasonId === reason.id}
                                      onChange={() => {
                                        setRejectReasonId(reason.id)
                                        clearRejectError('reason')
                                      }}
                                      disabled={rejectPending === order.id}
                                    />
                                    <span className="admin-reject-reason-body">
                                      <b>{reason.label}</b>
                                      {reason.hint && <small>{reason.hint}</small>}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            </fieldset>

                            <label htmlFor={`reject-comment-${order.id}`}>
                              Комментарий{rejectCommentRequired ? '' : ' · необязательно'}
                            </label>
                            <textarea
                              id={`reject-comment-${order.id}`}
                              value={rejectComment}
                              onChange={(event) => {
                                setRejectComment(event.target.value)
                                clearRejectError('comment')
                              }}
                              rows={2}
                              maxLength={returnCommentMax}
                              placeholder={
                                rejectCommentRequired
                                  ? 'Опишите причину отказа — клиент увидит её в заказе'
                                  : 'Клиент увидит комментарий в своём заказе'
                              }
                              aria-invalid={rejectErrorField === 'comment'}
                              disabled={rejectPending === order.id}
                            />

                            <div className="admin-reject-foot">
                              <span className="admin-reject-hint">
                                {rejectError ? (
                                  <span className="admin-reject-error">{rejectError}</span>
                                ) : rejectCommentRequired ? (
                                  `От ${returnCommentMin} до ${returnCommentMax} символов`
                                ) : (
                                  'Причина и комментарий будут видны клиенту'
                                )}
                              </span>
                              <div className="admin-reject-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={resetRejectForm}
                                  disabled={rejectPending === order.id}
                                >
                                  Отмена
                                </button>
                                <button
                                  type="submit"
                                  className="btn btn-danger btn-sm"
                                  disabled={rejectPending === order.id}
                                >
                                  {rejectPending === order.id
                                    ? 'Отклоняем…'
                                    : 'Отклонить возврат'}
                                </button>
                              </div>
                            </div>
                          </form>
                        )}

                        {deliverTarget === order.id && (
                          <form
                            className="admin-deliver-form"
                            onSubmit={(event) => {
                              event.preventDefault()
                              submitDeliver(order)
                            }}
                          >
                            <b className="admin-deliver-title">
                              <Icon name="camera" size={15} /> Подтверждение выполнения прокачки
                            </b>
                            <p className="admin-deliver-hint">
                              Приложите скриншоты до и после прокачки — клиент увидит их в своём
                              заказе. До {SCREENSHOT_MAX_COUNT} файлов, каждый сожмётся
                              автоматически.
                            </p>

                            <label className={`admin-deliver-add${deliverPending ? ' busy' : ''}`}>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                onChange={(event) => {
                                  addDeliverShots(event.target.files)
                                  event.target.value = ''
                                }}
                                disabled={deliverPending}
                              />
                              <Icon name="plus" size={15} />
                              {deliverPending ? 'Обрабатываем…' : 'Добавить скриншоты'}
                            </label>

                            {deliverShots.length > 0 && (
                              <div className="admin-shots-grid">
                                {deliverShots.map((shot, index) => (
                                  <div className="admin-shot" key={`new-shot-${index}`}>
                                    <img src={shot} alt={`Скриншот ${index + 1}`} />
                                    <button
                                      type="button"
                                      className="admin-shot-remove"
                                      onClick={() => removeDeliverShot(index)}
                                      aria-label={`Убрать скриншот ${index + 1}`}
                                      disabled={deliverPending}
                                    >
                                      <Icon name="close" size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="admin-reject-foot">
                              <span className="admin-reject-hint">
                                {deliverError ? (
                                  <span className="admin-reject-error">{deliverError}</span>
                                ) : (
                                  `Прикреплено: ${deliverShots.length} из ${SCREENSHOT_MAX_COUNT}`
                                )}
                              </span>
                              <div className="admin-reject-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={resetDeliverForm}
                                  disabled={deliverPending}
                                >
                                  Отмена
                                </button>
                                <button
                                  type="submit"
                                  className="btn btn-primary btn-sm"
                                  disabled={deliverPending || deliverShots.length === 0}
                                >
                                  {deliverPending ? 'Завершаем…' : 'Завершить заказ'}
                                </button>
                              </div>
                            </div>
                          </form>
                        )}

                        {lastEvent && (
                          <div className="admin-order-history">
                            <Icon name="clock" size={13} />
                            {lastEvent.by} · {actionLabels[lastEvent.action] ?? actionLabels.update} ·{' '}
                            {formatTime(lastEvent.at)}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              ) : orders.length === 0 ? (
                <div className="empty-state standalone admin-empty">
                  <span className="empty-icon">
                    <Icon name="shield" size={28} />
                  </span>
                  <h3>Заказов пока нет</h3>
                  <p>
                    {isBooster
                      ? 'Как только клиент оформит заказ на прокачку, он появится здесь.'
                      : 'Как только клиент оформит покупку, заказ появится здесь. Администратор и операторы смогут взять его в работу.'}
                  </p>
                  <div className="empty-actions">
                    <Link to="/catalog" className="btn btn-primary">
                      Открыть каталог <Icon name="arrowRight" size={16} />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="empty-state standalone admin-empty">
                  <span className="empty-icon">
                    <Icon name="search" size={28} />
                  </span>
                  <h3>Ничего не найдено</h3>
                  <p>По выбранным фильтрам заказов нет. Попробуйте изменить условия поиска.</p>
                  <div className="empty-actions">
                    <button type="button" className="btn btn-ghost" onClick={resetFilters}>
                      <Icon name="refresh" size={16} /> Сбросить фильтры
                    </button>
                  </div>
                </div>
              )}
            </div>

            <aside className="admin-side">
              <div className="panel admin-side-panel">
                <div className="panel-head compact">
                  <div>
                    <h2>Команда</h2>
                    <p className="muted">
                      {['admin', 'operator', 'booster']
                        .map((role) => {
                          const count = teamStats.filter((member) => member.role === role).length
                          return count > 0 ? `${count} × ${staffRoles[role]}` : null
                        })
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <span className="step-chip">Смена</span>
                </div>

                <div className="admin-team">
                  {teamStats.map((member) => (
                    <div
                      className={`admin-member${member.id === user.id ? ' current' : ''}`}
                      key={member.id}
                    >
                      <span
                        className="admin-avatar"
                        style={{ '--member-color': member.color }}
                        aria-hidden="true"
                      >
                        {initialsOf(member.name)}
                      </span>
                      <div className="admin-member-meta">
                        <b>
                          {member.name}
                          {member.id === user.id && <span className="admin-you">вы</span>}
                        </b>
                        <small>{staffRoles[member.role]}</small>
                      </div>
                      <span className="admin-member-load">
                        <b>{member.active}</b>
                        <small>в работе</small>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel admin-side-panel">
                <div className="panel-head compact">
                  <div>
                    <h2>Последние действия</h2>
                    <p className="muted">Журнал по всем заказам</p>
                  </div>
                  <span className="admin-live admin-live-small">
                    <span className="admin-live-dot" aria-hidden="true" /> Live
                  </span>
                </div>

                {activity.length > 0 ? (
                  <ul className="admin-activity">
                    {activity.map((event, index) => (
                      <li key={`${event.orderId}-${event.at}-${index}`}>
                        <span
                          className={`admin-activity-dot role-${event.role}`}
                          aria-hidden="true"
                        />
                        <div>
                          <b>{event.by}</b>
                          <small>
                            {actionLabels[event.action] ?? actionLabels.update} · {event.orderId}
                          </small>
                        </div>
                        <time>{formatTime(event.at)}</time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="admin-empty-note">Действия появятся после первого заказа.</p>
                )}
              </div>

              <div className="admin-note">
                <Icon name="lock" size={15} />
                <span>
                  Заказы и сессии хранятся на сервере в SQLite — доступ к центру заказов есть
                  только у сотрудников.
                </span>
              </div>
            </aside>
          </div>

          {isAdmin && (
            <section className="panel admin-catalog-panel">
              <div className="panel-head compact">
                <div>
                  <h2>Каталог</h2>
                  <p className="muted">
                    Новые игры и товары сохраняются в общий каталог и сразу видны клиентам
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitProduct} noValidate>
                  <h3>Новый товар</h3>
                  <div className="form-grid">
                    <label className={`field${productErrors.gameId ? ' has-error' : ''}`}>
                      <span>Игра *</span>
                      <select
                        className="admin-select"
                        value={productForm.gameId}
                        onChange={(event) => updateProductField('gameId', event.target.value)}
                      >
                        <option value="">Выберите игру…</option>
                        {games.map((game) => (
                          <option key={game.id} value={game.id}>
                            {game.title}
                          </option>
                        ))}
                      </select>
                      {productErrors.gameId ? (
                        <small className="field-error">{productErrors.gameId}</small>
                      ) : (
                        <small>Товар появится на странице выбранной игры</small>
                      )}
                    </label>

                    <label className="field">
                      <span>Тип товара</span>
                      <select
                        className="admin-select"
                        value={productForm.type}
                        onChange={(event) => updateProductField('type', event.target.value)}
                      >
                        {productTypes.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    {productForm.type === 'currency' ? (
                      <>
                        <label className={`field${productErrors.amount ? ' has-error' : ''}`}>
                          <span>Количество валюты *</span>
                          <input
                            type="number"
                            min="1"
                            value={productForm.amount}
                            onChange={(event) => updateProductField('amount', event.target.value)}
                            placeholder="2800"
                          />
                          {productErrors.amount ? (
                            <small className="field-error">{productErrors.amount}</small>
                          ) : (
                            <small>Сколько единиц получит клиент</small>
                          )}
                        </label>
                        <label className="field">
                          <span>Бонус</span>
                          <input
                            type="number"
                            min="0"
                            value={productForm.bonus}
                            onChange={(event) => updateProductField('bonus', event.target.value)}
                            placeholder="300"
                          />
                          <small>Необязательно</small>
                        </label>
                      </>
                    ) : (
                      <label className={`field${productErrors.label ? ' has-error' : ''}`}>
                        <span>Название *</span>
                        <input
                          value={productForm.label}
                          onChange={(event) => updateProductField('label', event.target.value)}
                          placeholder={
                            productForm.type === 'subscription'
                              ? 'Подписка на 1 месяц'
                              : productForm.type === 'skin'
                                ? 'Набор «Кибер-самурай»'
                                : 'Прокачка до 30 уровня'
                          }
                        />
                        {productErrors.label ? (
                          <small className="field-error">{productErrors.label}</small>
                        ) : (
                          <small>Как товар называется на странице игры</small>
                        )}
                      </label>
                    )}

                    <label className={`field${productErrors.price ? ' has-error' : ''}`}>
                      <span>Цена, ₽ *</span>
                      <input
                        type="number"
                        min="1"
                        value={productForm.price}
                        onChange={(event) => updateProductField('price', event.target.value)}
                        placeholder="1799"
                      />
                      {productErrors.price ? (
                        <small className="field-error">{productErrors.price}</small>
                      ) : null}
                    </label>

                    <label className={`field${productErrors.oldPrice ? ' has-error' : ''}`}>
                      <span>Старая цена, ₽</span>
                      <input
                        type="number"
                        min="1"
                        value={productForm.oldPrice}
                        onChange={(event) => updateProductField('oldPrice', event.target.value)}
                        placeholder="1999"
                      />
                      {productErrors.oldPrice ? (
                        <small className="field-error">{productErrors.oldPrice}</small>
                      ) : (
                        <small>Показывает размер скидки</small>
                      )}
                    </label>

                    <label className="check-field">
                      <input
                        type="checkbox"
                        checked={productForm.popular}
                        onChange={(event) => updateProductField('popular', event.target.checked)}
                      />
                      <span>Отметить как популярный</span>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={productBusy}>
                    <Icon name="plus" size={16} /> {productBusy ? 'Добавляем…' : 'Добавить товар'}
                  </button>
                </form>

                <form className="admin-catalog-form" onSubmit={submitGame} noValidate>
                  <h3>Новая игра</h3>
                  <div className="form-grid">
                    <label className={`field${gameErrors.title ? ' has-error' : ''}`}>
                      <span>Название игры *</span>
                      <input
                        value={gameForm.title}
                        onChange={(event) => updateGameField('title', event.target.value)}
                        placeholder="War Thunder"
                      />
                      {gameErrors.title ? (
                        <small className="field-error">{gameErrors.title}</small>
                      ) : null}
                    </label>

                    <label className="field">
                      <span>Эмодзи-иконка</span>
                      <input
                        value={gameForm.emoji}
                        onChange={(event) => updateGameField('emoji', event.target.value)}
                      />
                      <small>Картинки нет — карточка покажет эмодзи</small>
                    </label>

                    <label className={`field${gameErrors.currency ? ' has-error' : ''}`}>
                      <span>Валюта *</span>
                      <input
                        value={gameForm.currency}
                        onChange={(event) => updateGameField('currency', event.target.value)}
                        placeholder="Золотые орлы"
                      />
                      {gameErrors.currency ? (
                        <small className="field-error">{gameErrors.currency}</small>
                      ) : null}
                    </label>

                    <label className="field">
                      <span>Категория</span>
                      <select
                        className="admin-select"
                        value={gameForm.category}
                        onChange={(event) => updateGameField('category', event.target.value)}
                      >
                        {gameCategories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field">
                      <span>Платформы</span>
                      <input
                        value={gameForm.platform}
                        onChange={(event) => updateGameField('platform', event.target.value)}
                        placeholder="PC · PlayStation · Xbox"
                      />
                    </label>

                    <label className="field">
                      <span>Доставка</span>
                      <input
                        value={gameForm.delivery}
                        onChange={(event) => updateGameField('delivery', event.target.value)}
                        placeholder="1–3 мин"
                      />
                    </label>

                    <label className="field">
                      <span>Описание</span>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={gameForm.description}
                        onChange={(event) => updateGameField('description', event.target.value)}
                        placeholder="Что клиент получит и как проходит доставка"
                      />
                    </label>

                    <label className="field">
                      <span>Особенности — по одной в строке</span>
                      <textarea
                        rows={2}
                        value={gameForm.features}
                        onChange={(event) => updateGameField('features', event.target.value)}
                        placeholder={'Нужен только ник\nБез пароля от аккаунта'}
                      />
                    </label>

                    <div className="field">
                      <span>Цвета акцента</span>
                      <div className="admin-color-row">
                        <input
                          type="color"
                          value={gameForm.accentA}
                          onChange={(event) => updateGameField('accentA', event.target.value)}
                          aria-label="Первый цвет акцента"
                        />
                        <input
                          type="color"
                          value={gameForm.accentB}
                          onChange={(event) => updateGameField('accentB', event.target.value)}
                          aria-label="Второй цвет акцента"
                        />
                      </div>
                    </div>

                    <label className="field">
                      <span>Тип первого товара</span>
                      <select
                        className="admin-select"
                        value={gameForm.firstType}
                        onChange={(event) => updateGameField('firstType', event.target.value)}
                      >
                        {productTypes.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    {gameForm.firstType === 'currency' ? (
                      <label className={`field${gameErrors.firstAmount ? ' has-error' : ''}`}>
                        <span>Количество валюты *</span>
                        <input
                          type="number"
                          min="1"
                          value={gameForm.firstAmount}
                          onChange={(event) => updateGameField('firstAmount', event.target.value)}
                          placeholder="1000"
                        />
                        {gameErrors.firstAmount ? (
                          <small className="field-error">{gameErrors.firstAmount}</small>
                        ) : null}
                      </label>
                    ) : (
                      <label className={`field${gameErrors.firstLabel ? ' has-error' : ''}`}>
                        <span>Название товара *</span>
                        <input
                          value={gameForm.firstLabel}
                          onChange={(event) => updateGameField('firstLabel', event.target.value)}
                          placeholder="Стартовый набор"
                        />
                        {gameErrors.firstLabel ? (
                          <small className="field-error">{gameErrors.firstLabel}</small>
                        ) : null}
                      </label>
                    )}

                    <label className={`field${gameErrors.firstPrice ? ' has-error' : ''}`}>
                      <span>Цена первого товара, ₽ *</span>
                      <input
                        type="number"
                        min="1"
                        value={gameForm.firstPrice}
                        onChange={(event) => updateGameField('firstPrice', event.target.value)}
                        placeholder="499"
                      />
                      {gameErrors.firstPrice ? (
                        <small className="field-error">{gameErrors.firstPrice}</small>
                      ) : null}
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={gameBusy}>
                    <Icon name="plus" size={16} /> {gameBusy ? 'Добавляем…' : 'Добавить игру'}
                  </button>
                </form>
              </div>
            </section>
          )}

          {isAdmin && (
            <section className="panel admin-catalog-panel">
              <div className="panel-head compact">
                <div>
                  <h2>Промокоды</h2>
                  <p className="muted">
                    Скидка, минимальная сумма, срок действия и ссылка, по которой промокод
                    активируется сразу
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitPromo} noValidate>
                  <h3>Новый промокод</h3>
                  <div className="form-grid">
                    <label className={`field${promoErrors.code ? ' has-error' : ''}`}>
                      <span>Код *</span>
                      <input
                        value={promoForm.code}
                        onChange={(event) => updatePromoField('code', event.target.value.toUpperCase())}
                        placeholder="SPRING25"
                        maxLength={20}
                      />
                      {promoErrors.code ? (
                        <small className="field-error">{promoErrors.code}</small>
                      ) : (
                        <small>Латиница и цифры, 3–20 символов</small>
                      )}
                    </label>

                    <label className={`field${promoErrors.discount ? ' has-error' : ''}`}>
                      <span>Скидка, % *</span>
                      <input
                        type="number"
                        min="1"
                        max={PROMO_DISCOUNT_MAX_PERCENT}
                        value={promoForm.discount}
                        onChange={(event) => updatePromoField('discount', event.target.value)}
                        placeholder="25"
                      />
                      {promoErrors.discount ? (
                        <small className="field-error">{promoErrors.discount}</small>
                      ) : (
                        <small>От 1 до {PROMO_DISCOUNT_MAX_PERCENT}%</small>
                      )}
                    </label>

                    <label className={`field${promoErrors.minTotal ? ' has-error' : ''}`}>
                      <span>Минимальная сумма, ₽</span>
                      <input
                        type="number"
                        min="0"
                        value={promoForm.minTotal}
                        onChange={(event) => updatePromoField('minTotal', event.target.value)}
                        placeholder="3000"
                      />
                      {promoErrors.minTotal ? (
                        <small className="field-error">{promoErrors.minTotal}</small>
                      ) : (
                        <small>Пусто — действует на любую сумму</small>
                      )}
                    </label>

                    <div className="field">
                      <span>Срок действия</span>
                      <div className="admin-promo-expiry">
                        <label className="check-field">
                          <input
                            type="radio"
                            name="promo-expiry"
                            checked={promoForm.expiryMode === 'everlasting'}
                            onChange={() => updatePromoField('expiryMode', 'everlasting')}
                          />
                          <span>Бессрочный</span>
                        </label>
                        <label className="check-field">
                          <input
                            type="radio"
                            name="promo-expiry"
                            checked={promoForm.expiryMode === 'dated'}
                            onChange={() => updatePromoField('expiryMode', 'dated')}
                          />
                          <span>До даты</span>
                        </label>
                        {promoForm.expiryMode === 'dated' && (
                          <input
                            type="date"
                            value={promoForm.expiresAt}
                            min={todayIso}
                            onChange={(event) => updatePromoField('expiresAt', event.target.value)}
                            aria-label="Дата окончания промокода"
                          />
                        )}
                      </div>
                      {promoErrors.expiresAt ? (
                        <small className="field-error">{promoErrors.expiresAt}</small>
                      ) : (
                        <small>Промокод действует весь выбранный день включительно</small>
                      )}
                    </div>

                    <label className="field promo-label-wide">
                      <span>Подпись в корзине</span>
                      <input
                        value={promoForm.label}
                        onChange={(event) => updatePromoField('label', event.target.value)}
                        placeholder="−25% на весенние заказы"
                        maxLength={120}
                      />
                      <small>Клиент увидит её рядом с кодом. Пусто — подставим автоматически</small>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={promoBusy}>
                    <Icon name="plus" size={16} /> {promoBusy ? 'Добавляем…' : 'Добавить промокод'}
                  </button>
                </form>

                <div className="admin-catalog-form">
                  <h3>Все промокоды ({Object.keys(promos).length})</h3>
                  <div className="admin-promo-list">
                    {Object.entries(promos).map(([code, promo]) => {
                      const expired = isPromoExpired(promo)
                      return (
                        <article className={`admin-promo-item${expired ? ' is-expired' : ''}`} key={code}>
                          <div className="admin-promo-item-main">
                            <b className="order-id">{code}</b>
                            <small>{promo.label}</small>
                            <div className="admin-promo-params">
                              <span>−{promoPercent(promo)}%</span>
                              <span>
                                {promo.minTotal ? `от ${formatPrice(promo.minTotal)}` : 'без мин. суммы'}
                              </span>
                              <span>
                                {promo.expiresAt
                                  ? `${expired ? 'истёк' : 'до'} ${formatPromoDate(promo.expiresAt)}`
                                  : 'бессрочный'}
                              </span>
                            </div>
                          </div>
                          <div className="admin-promo-link">
                            <input readOnly value={promoLink({ ...promo, code })} onFocus={(event) => event.target.select()} aria-label={`Ссылка промокода ${code}`} />
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => copyPromoLink(code, promo)}
                            >
                              <Icon name="copy" size={14} /> Копировать
                            </button>
                            {promoDeleteArm === code ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removePromoCode(code)}
                                  disabled={promoBusy}
                                >
                                  <Icon name="trash" size={14} /> Точно удалить
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setPromoDeleteArm(null)}
                                  disabled={promoBusy}
                                >
                                  Отмена
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setPromoDeleteArm(code)}
                                aria-label={`Удалить промокод ${code}`}
                              >
                                <Icon name="trash" size={14} /> Удалить
                              </button>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                  <p className="admin-promo-note">
                    Ссылка ведёт на сайт с параметром ?promo=КОД — промокод активируется сразу при
                    переходе, и скидка подставится в корзине.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </section>
    </div>
  )
}
