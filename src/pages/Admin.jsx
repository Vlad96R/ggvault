import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import LiveStatus from '../components/LiveStatus.jsx'
import {
  actionLabels,
  isFinalStatus,
  orderStatuses,
  orderStatusList,
} from '../data/orderStatuses.js'
import { genres, productTypes } from '../data/games.js'
import { initialsOf, isStaffRole, isSupportRole, staffRoles } from '../data/staff.js'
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
const gameGenres = genres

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
  genres: [gameGenres[0]],
  releaseYear: '',
  releaseStatus: 'released',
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

const emptyAiForm = {
  name: '',
  apiKey: '',
  baseUrl: '',
  modelId: '',
  prompt: '',
  isActive: true,
}

const emptyStaffForm = {
  name: '',
  email: '',
  password: '',
  role: 'operator',
  title: '',
  color: '#22d3ee',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Admin() {
  const {
    orders,
    staff,
    user,
    manageOrder,
    pushToast,
    createGame,
    createProduct,
    countdown,
    setCountdownConfig,
    clearCountdownConfig,
    createPromo,
    deletePromo,
    aiConnections,
    createAiConnection,
    updateAiConnection,
    setActiveAiConnection,
    deleteAiConnection,
    createStaff,
    keyStock,
    refreshKeyStock,
    addKeyStock,
    deleteKeyStock,
    games,
    promos,
    ordersSyncedAt,
    chatRequests,
    replyChatRequest,
    chatFocusCode,
    clearChatFocus,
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
  // Отсчёт до релиза: админ выбирает игру и дату релиза для баннера на главной
  // Пока пользователь не менял поля, форма отражает настройки с сервера
  const [countdownEdits, setCountdownEdits] = useState(null)
  const [countdownError, setCountdownError] = useState('')
  const [countdownBusy, setCountdownBusy] = useState(false)

  const toLocalInput = (iso) => {
    if (!iso) return ''
    const date = new Date(iso)
    const offset = date.getTimezoneOffset() * 60_000
    return new Date(date.getTime() - offset).toISOString().slice(0, 16)
  }
  const savedCountdownForm = {
    gameId: countdown?.game?.id || '',
    releaseAt: toLocalInput(countdown?.releaseAt),
  }
  const countdownForm = countdownEdits ?? savedCountdownForm

  // Промокоды: форма создания и список со ссылками активации
  const [promoForm, setPromoForm] = useState(emptyPromoForm)
  const [promoErrors, setPromoErrors] = useState({})
  const [promoBusy, setPromoBusy] = useState(false)
  // Код, ожидающий подтверждения удаления; сбрасывается через 4 секунды
  const [promoDeleteArm, setPromoDeleteArm] = useState(null)
  // Нейросети: подключения к API языковых моделей
  const [aiForm, setAiForm] = useState(emptyAiForm)
  const [aiErrors, setAiErrors] = useState({})
  const [aiBusy, setAiBusy] = useState(false)
  const [aiDeleteArm, setAiDeleteArm] = useState(null)
  // Редактирование промпта у уже добавленного подключения
  const [aiPromptEdit, setAiPromptEdit] = useState(null)
  const [aiPromptDraft, setAiPromptDraft] = useState('')
  // Активный раздел админки: заказы, сотрудники, товары, игры, промокоды, нейросети
  const [adminTab, setAdminTab] = useState('orders')
  // Сотрудники: форма добавления аккаунта оператора, исполнителя или админа
  const [staffForm, setStaffForm] = useState(emptyStaffForm)
  const [staffErrors, setStaffErrors] = useState({})
  const [staffBusy, setStaffBusy] = useState(false)
  // Пул CD-ключей по играм: исполнитель выбирает игру и вставляет ключи
  const [keyGameId, setKeyGameId] = useState('')
  const [keyCodesText, setKeyCodesText] = useState('')
  const [keyError, setKeyError] = useState('')
  const [keyBusy, setKeyBusy] = useState(false)
  const [keyFilterGame, setKeyFilterGame] = useState('all')
  // Чат поддержки: обращение, на которое оператор сейчас пишет ответ
  const [chatReplyTarget, setChatReplyTarget] = useState(null)
  const [chatReplyText, setChatReplyText] = useState('')
  const [chatReplyError, setChatReplyError] = useState('')
  const [chatReplyPending, setChatReplyPending] = useState(false)

  useEffect(() => {
    if (!promoDeleteArm) return undefined
    const timer = window.setTimeout(() => setPromoDeleteArm(null), 4000)
    return () => window.clearTimeout(timer)
  }, [promoDeleteArm])

  useEffect(() => {
    if (!aiDeleteArm) return undefined
    const timer = window.setTimeout(() => setAiDeleteArm(null), 4000)
    return () => window.clearTimeout(timer)
  }, [aiDeleteArm])

  const selectedRejectReason = findReturnRejectReason(rejectReasonId)
  const rejectCommentRequired = Boolean(selectedRejectReason?.commentRequired)

  const isAdmin = user?.role === 'admin'
  const isBooster = user?.role === 'booster'
  // Пул ключей доступен исполнителю и администратору — читаем при входе
  useEffect(() => {
    if (!isAdmin && !isBooster) return
    refreshKeyStock().catch(() => {})
  }, [isAdmin, isBooster, refreshKeyStock])
  // Отвечают операторы и администратор; исполнитель получает уведомление
  // о новом сообщении (ChatAlerts), но очередь в центре заказов ему не нужна
  const isSupport = isSupportRole(user?.role)

  // Очередь чата: неотвеченные сверху, дальше — по времени создания
  const chatQueue = useMemo(() => {
    const rank = (entry) => (entry.status === 'new' ? 0 : 1)
    return [...chatRequests].sort(
      (a, b) => rank(a) - rank(b) || new Date(b.createdAt) - new Date(a.createdAt),
    )
  }, [chatRequests])
  const chatWaiting = chatRequests.filter((entry) => entry.status === 'new').length

  // Переход из окна уведомлений (ChatAlerts): сразу открываем форму ответа
  // на это обращение и прокручиваем панель чата в поле зрения. Сама панель
  // закреплена в центре заказов — перетаскивать можно только маленькое окно
  // уведомлений.
  const chatPanelRef = useRef(null)
  const activeChatCode = chatReplyTarget ?? chatFocusCode
  useEffect(() => {
    if (!activeChatCode) return
    chatPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeChatCode])

  const openChatReply = (entry) => {
    setChatReplyTarget(entry.id)
    setChatReplyText('')
    setChatReplyError('')
  }

  const resetChatReply = () => {
    setChatReplyTarget(null)
    setChatReplyText('')
    setChatReplyError('')
    // фокус из окна уведомлений снимаем вместе с формой, иначе она откроется снова
    clearChatFocus()
  }

  const submitChatReply = (entry) => {
    const reply = chatReplyText.trim()
    if (!reply) {
      setChatReplyError('Введите текст ответа')
      return
    }
    setChatReplyPending(true)
    replyChatRequest(entry.id, { reply, status: 'answered' })
      .then(() => {
        resetChatReply()
        pushToast(`Ответ по обращению ${entry.id} отправлен клиенту`)
      })
      .catch((error) => setChatReplyError(error.message))
      .finally(() => setChatReplyPending(false))
  }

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

  // Игры, у которых есть товар-ключ: для них исполнитель загружает ключи
  const keyGames = useMemo(
    () => games.filter((game) => game.products?.some((product) => product.type === 'key')),
    [games],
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

  const toggleGameGenre = (genre) => {
    setGameForm((prev) => ({
      ...prev,
      genres: prev.genres.includes(genre)
        ? prev.genres.filter((item) => item !== genre)
        : [...prev.genres, genre],
    }))
    setGameErrors((prev) => ({ ...prev, genres: undefined }))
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
    if (!form.genres.length) next.genres = 'Выберите хотя бы один жанр'
    if (form.releaseYear.trim()) {
      const year = Number(form.releaseYear)
      if (!Number.isInteger(year) || year < 1970 || year > 2100) {
        next.releaseYear = 'Год выхода — целое число от 1970 до 2100'
      }
    }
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
        category: gameForm.genres[0],
        genres: gameForm.genres,
        ...(gameForm.releaseYear.trim() ? { releaseYear: Number(gameForm.releaseYear) } : {}),
        releaseStatus: gameForm.releaseStatus,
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

  // ---------- Отсчёт до релиза ----------

  const updateCountdownField = (field, value) => {
    setCountdownEdits((prev) => ({ ...(prev ?? savedCountdownForm), [field]: value }))
    setCountdownError('')
  }

  const saveCountdown = async (event) => {
    event.preventDefault()
    if (!countdownForm.gameId || !countdownForm.releaseAt) {
      setCountdownError('Выберите игру и дату релиза')
      return
    }
    setCountdownBusy(true)
    try {
      await setCountdownConfig({
        gameId: countdownForm.gameId,
        releaseAt: new Date(countdownForm.releaseAt).toISOString(),
      })
      pushToast('Баннер отсчёта обновлён')
      setCountdownEdits(null)
      setCountdownError('')
    } catch (error) {
      setCountdownError(error.message)
      pushToast(error.message, 'error')
    } finally {
      setCountdownBusy(false)
    }
  }

  const removeCountdown = async () => {
    setCountdownBusy(true)
    try {
      await clearCountdownConfig()
      setCountdownEdits(null)
      pushToast('Баннер отсчёта убран с главной')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setCountdownBusy(false)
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
      pushToast(`Промокод ${code} удалён`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setPromoBusy(false)
      setPromoDeleteArm(null)
    }
  }

  // ---------- Нейросети ----------

  const updateAiField = (field, value) => {
    setAiForm((prev) => ({ ...prev, [field]: value }))
    setAiErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const isHttpUrl = (value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  }

  const validateAiForm = (form) => {
    const next = {}
    if (!form.apiKey.trim()) next.apiKey = 'Укажите API-ключ'
    if (!form.baseUrl.trim()) {
      next.baseUrl = 'Укажите базовый адрес API'
    } else if (!isHttpUrl(form.baseUrl.trim())) {
      next.baseUrl = 'Адрес должен начинаться с http:// или https://'
    }
    if (!form.modelId.trim()) {
      next.modelId = 'Укажите id модели'
    } else if (/\s/.test(form.modelId.trim())) {
      next.modelId = 'id модели не должен содержать пробелов'
    }
    return next
  }

  const submitAi = async (event) => {
    event.preventDefault()
    const next = validateAiForm(aiForm)
    if (Object.values(next).some(Boolean)) {
      setAiErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setAiBusy(true)
    try {
      const connection = await createAiConnection({
        name: aiForm.name.trim(),
        apiKey: aiForm.apiKey.trim(),
        baseUrl: aiForm.baseUrl.trim().replace(/\/+$/, ''),
        modelId: aiForm.modelId.trim(),
        prompt: aiForm.prompt.trim(),
        isActive: aiForm.isActive,
      })
      pushToast(`Нейросеть «${connection.name}» добавлена`)
      setAiForm(emptyAiForm)
      setAiErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setAiBusy(false)
    }
  }

  const openAiPrompt = (connection) => {
    setAiPromptEdit(connection.id)
    setAiPromptDraft(connection.prompt ?? '')
  }

  const cancelAiPrompt = () => {
    setAiPromptEdit(null)
    setAiPromptDraft('')
  }

  const saveAiPrompt = async (connection) => {
    setAiBusy(true)
    try {
      await updateAiConnection(connection.id, { prompt: aiPromptDraft.trim() })
      pushToast(`Промпт для «${connection.name}» сохранён`)
      cancelAiPrompt()
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setAiBusy(false)
    }
  }

  const activateAi = async (connection) => {
    setAiBusy(true)
    try {
      await setActiveAiConnection(connection.id)
      pushToast(`Активная нейросеть: ${connection.name}`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setAiBusy(false)
    }
  }

  const removeAi = async (connection) => {
    setAiBusy(true)
    try {
      await deleteAiConnection(connection.id)
      pushToast(`Нейросеть «${connection.name}» удалена`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setAiBusy(false)
      setAiDeleteArm(null)
    }
  }

  const updateStaffField = (field, value) => {
    setStaffForm((prev) => ({ ...prev, [field]: value }))
    setStaffErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const validateStaffForm = (form) => {
    const next = {}
    if (!form.name.trim()) next.name = 'Укажите имя и фамилию'
    if (!form.email.trim()) {
      next.email = 'Укажите e-mail'
    } else if (!EMAIL_RE.test(form.email.trim())) {
      next.email = 'Введите корректный e-mail'
    }
    if (!form.password) {
      next.password = 'Укажите пароль'
    } else if (form.password.length < 8) {
      next.password = 'Пароль — минимум 8 символов'
    }
    if (!staffRoles[form.role]) next.role = 'Выберите роль'
    return next
  }

  const submitStaff = async (event) => {
    event.preventDefault()
    const next = validateStaffForm(staffForm)
    if (Object.values(next).some(Boolean)) {
      setStaffErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setStaffBusy(true)
    try {
      const member = await createStaff({
        name: staffForm.name.trim(),
        email: staffForm.email.trim().toLowerCase(),
        password: staffForm.password,
        role: staffForm.role,
        title: staffForm.title.trim(),
        color: staffForm.color,
      })
      pushToast(`${member.name} добавлен(а) в команду · ${staffRoles[member.role]}`)
      setStaffForm((prev) => ({ ...emptyStaffForm, role: prev.role }))
      setStaffErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
      if (error.field) setStaffErrors({ [error.field]: error.message })
    } finally {
      setStaffBusy(false)
    }
  }

  // Пул ключей: исполнитель выбирает игру и вставляет ключи (по одному в строке)
  const submitKeyStock = async (event) => {
    event.preventDefault()
    if (!keyGameId) {
      setKeyError('Выберите игру')
      return
    }
    if (!keyCodesText.trim()) {
      setKeyError('Вставьте ключи — по одному в строке')
      return
    }
    setKeyError('')
    setKeyBusy(true)
    try {
      const result = await addKeyStock({ gameId: keyGameId, codes: keyCodesText })
      const skipped = result.skipped?.length ?? 0
      pushToast(
        skipped > 0
          ? `Добавлено ключей: ${result.added}, пропущено дублей и ошибок: ${skipped}`
          : `Добавлено ключей: ${result.added}`,
      )
      setKeyCodesText('')
      setKeyFilterGame(keyGameId)
    } catch (error) {
      setKeyError(error.message)
    } finally {
      setKeyBusy(false)
    }
  }

  const removeStockKey = (entry) => {
    deleteKeyStock(entry.id)
      .then(() => pushToast(`Ключ ${entry.code} удалён из пула`))
      .catch((error) => pushToast(error.message, 'error'))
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

  // Игры, у которых есть товар-ключ: для них исполнитель загружает ключи
  const visibleStock = keyStock.filter(
    (entry) => keyFilterGame === 'all' || entry.gameId === keyFilterGame,
  )

  // Вкладки админки: каждая группа управления вынесена в отдельный раздел
  const adminTabs = [
    {
      id: 'orders',
      label: 'Заказы',
      icon: 'clock',
      badge: counts.processing + counts.return_requested,
    },
    { id: 'staff', label: 'Сотрудники', icon: 'user', badge: staff.length },
    { id: 'products', label: 'Товары', icon: 'cart' },
    { id: 'games', label: 'Игры', icon: 'gift', badge: games.length },
    {
      id: 'promos',
      label: 'Промокоды',
      icon: 'bolt',
      badge: Object.keys(promos).length,
    },
    { id: 'ai', label: 'Нейросети', icon: 'sparkles', badge: aiConnections.length },
    {
      id: 'keys',
      label: 'Ключи',
      icon: 'key',
      badge: keyStock.filter((entry) => entry.status === 'available').length,
    },
  ]
  // Исполнитель видит очередь прокачки и пул ключей, оператор — только заказы
  const keysTab = adminTabs.find((tab) => tab.id === 'keys')
  const visibleTabs = isAdmin
    ? adminTabs
    : isBooster
      ? [{ id: 'orders', label: 'Прокачка', icon: 'fire' }, keysTab]
      : []
  const hasTabs = visibleTabs.length > 0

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
            <LiveStatus syncedAt={ordersSyncedAt} label="Очередь обновляется автоматически" />
            <span className="admin-live">
              <span className="admin-live-dot" aria-hidden="true" /> Смена активна
            </span>
          </div>
        </div>
      </section>

      <section className="section admin-section">
        <div className="container">
          {hasTabs && (
            <div
              className="type-tabs admin-tabs"
              role="tablist"
              aria-label="Разделы админки"
            >
              {visibleTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`admin-tab-${tab.id}`}
                  aria-selected={adminTab === tab.id}
                  aria-controls={`admin-panel-${tab.id}`}
                  className={`type-tab${adminTab === tab.id ? ' active' : ''}`}
                  onClick={() => setAdminTab(tab.id)}
                >
                  <Icon name={tab.icon} size={15} />
                  {tab.label}
                  {tab.badge > 0 && <span>{tab.badge}</span>}
                </button>
              ))}
            </div>
          )}

          {adminTab === 'orders' && (
            <div
              id={hasTabs ? 'admin-panel-orders' : undefined}
              role={hasTabs ? 'tabpanel' : undefined}
              aria-labelledby={hasTabs ? 'admin-tab-orders' : undefined}
            >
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
              {isSupport && (
                <div className="panel admin-side-panel admin-chat-panel" ref={chatPanelRef}>
                  <div className="panel-head compact">
                    <div>
                      <h2>Обращения из чата</h2>
                      <p className="muted">
                        {chatWaiting > 0
                          ? `${chatWaiting} ждут ответа · всего ${chatRequests.length}`
                          : chatRequests.length > 0
                            ? `Всего ${chatRequests.length}, все отвечены`
                            : 'Сюда попадают только вопросы, которые скрипт не понял'}
                      </p>
                    </div>
                    <div className="admin-chat-head-actions">
                      <span className={`step-chip${chatWaiting > 0 ? ' is-waiting' : ''}`}>
                        {chatWaiting > 0 ? chatWaiting : 'ок'}
                      </span>
                    </div>
                  </div>

                  {chatQueue.length === 0 ? (
                    <p className="admin-chat-empty">
                      <Icon name="headset" size={15} /> Новых вопросов нет — клиенты
                      пока не просили связаться с оператором.
                    </p>
                  ) : (
                    <ul className="admin-chat-list">
                      {chatQueue.map((entry) => {
                        const isOpen = activeChatCode === entry.id
                        return (
                          <li
                            className={`admin-chat-item${
                              entry.status === 'new' ? ' is-new' : ''
                            }`}
                            key={entry.id}
                          >
                            <div className="admin-chat-head">
                              <b>{entry.name || 'Гость'}</b>
                              <span className="admin-chat-code">{entry.id}</span>
                              <time>{formatDate(entry.createdAt)}</time>
                            </div>
                            {entry.email && <small className="admin-chat-mail">{entry.email}</small>}
                            <p className="admin-chat-text">{entry.text}</p>
                            {entry.orderCode && (
                              <small className="admin-chat-order">
                                <Icon name="gift" size={12} /> {entry.orderCode}
                              </small>
                            )}

                            {entry.reply && !isOpen && (
                              <div className="admin-chat-reply">
                                <b>
                                  <Icon name="check" size={12} /> Ответ{' '}
                                  {entry.repliedBy ?? 'оператора'}
                                </b>
                                <p>{entry.reply}</p>
                              </div>
                            )}

                            {isOpen ? (
                              <form
                                className="admin-chat-form"
                                onSubmit={(event) => {
                                  event.preventDefault()
                                  submitChatReply(entry)
                                }}
                              >
                                <textarea
                                  value={chatReplyText}
                                  onChange={(event) => {
                                    setChatReplyText(event.target.value)
                                    setChatReplyError('')
                                  }}
                                  rows={3}
                                  maxLength={1000}
                                  placeholder="Ответ клиенту — придёт в чат на сайте"
                                  aria-label={`Ответ на обращение ${entry.id}`}
                                  aria-invalid={Boolean(chatReplyError)}
                                  disabled={chatReplyPending}
                                  autoFocus
                                />
                                {chatReplyError && (
                                  <small className="admin-chat-error">{chatReplyError}</small>
                                )}
                                <div className="admin-chat-actions">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={resetChatReply}
                                    disabled={chatReplyPending}
                                  >
                                    Отмена
                                  </button>
                                  <button
                                    type="submit"
                                    className="btn btn-primary btn-sm"
                                    disabled={chatReplyPending || !chatReplyText.trim()}
                                  >
                                    {chatReplyPending ? 'Отправляем…' : 'Отправить ответ'}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="admin-chat-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => openChatReply(entry)}
                                >
                                  <Icon name="send" size={13} />{' '}
                                  {entry.reply ? 'Ответить снова' : 'Ответить'}
                                </button>
                                <span
                                  className={`admin-chat-status${
                                    entry.status === 'new' ? ' is-new' : ''
                                  }`}
                                >
                                  {entry.status === 'new' ? 'Ждёт ответа' : 'Отвечено'}
                                </span>
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}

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
            </div>
          )}

          {(isAdmin || isBooster) && adminTab === 'keys' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-keys"
              role="tabpanel"
              aria-labelledby="admin-tab-keys"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Пул CD-ключей</h2>
                  <p className="muted">
                    Загруженные ключи автоматически уходят покупателям при заказе ключа
                    этой игры — оператор не нужен
                  </p>
                </div>
                <span className="step-chip">
                  {keyStock.filter((entry) => entry.status === 'available').length} свободно
                </span>
              </div>

              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitKeyStock} noValidate>
                  <h3>Загрузить ключи</h3>
                  <label className="field">
                    <span>Игра *</span>
                    <select
                      className="admin-select"
                      value={keyGameId}
                      onChange={(event) => {
                        setKeyGameId(event.target.value)
                        setKeyError('')
                      }}
                    >
                      <option value="">Выберите игру…</option>
                      {keyGames.map((game) => (
                        <option key={game.id} value={game.id}>
                          {game.title}
                        </option>
                      ))}
                    </select>
                    <small>Показаны игры, где продаётся ключ активации</small>
                  </label>

                  <label className={`field${keyError ? ' has-error' : ''}`}>
                    <span>Ключи *</span>
                    <textarea
                      rows={7}
                      value={keyCodesText}
                      onChange={(event) => {
                        setKeyCodesText(event.target.value)
                        setKeyError('')
                      }}
                      placeholder={'STEAM-XXXXX-XXXXX\nSTEAM-YYYYY-YYYYY'}
                      maxLength={50000}
                      disabled={keyBusy}
                    />
                    {keyError ? (
                      <small className="field-error">{keyError}</small>
                    ) : (
                      <small>
                        По одному ключу в строке или через запятую. Дубли и уже
                        выданные ключи пропускаются.
                      </small>
                    )}
                  </label>

                  <button type="submit" className="btn btn-primary" disabled={keyBusy}>
                    <Icon name="key" size={16} />
                    {keyBusy ? 'Загружаем…' : 'Добавить ключи'}
                  </button>
                </form>

                <div className="admin-stock-list">
                  <h3>Ключи в пуле ({visibleStock.length})</h3>
                  <label className="field">
                    <span>Фильтр по игре</span>
                    <select
                      className="admin-select"
                      value={keyFilterGame}
                      onChange={(event) => setKeyFilterGame(event.target.value)}
                    >
                      <option value="all">Все игры</option>
                      {keyGames.map((game) => (
                        <option key={game.id} value={game.id}>
                          {game.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  {visibleStock.length === 0 ? (
                    <p className="muted">
                      Ключей пока нет — выберите игру и вставьте набор слева.
                    </p>
                  ) : (
                    <ul className="admin-stock-keys">
                      {visibleStock.map((entry) => (
                        <li
                          className={`admin-stock-key is-${entry.status}`}
                          key={entry.id}
                        >
                          <div>
                            <code className="order-key">{entry.code}</code>
                            <small>
                              {entry.gameTitle} ·{' '}
                              {entry.status === 'available'
                                ? 'свободен'
                                : `выдан по заказу ${entry.orderId}`}
                              {entry.addedBy ? ` · загрузил ${entry.addedBy}` : ''}
                            </small>
                          </div>
                          {entry.status === 'available' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => removeStockKey(entry)}
                            >
                              Удалить
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}

          {isAdmin && adminTab === 'staff' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-staff"
              role="tabpanel"
              aria-labelledby="admin-tab-staff"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Сотрудники</h2>
                  <p className="muted">
                    Новый аккаунт сразу сможет войти в центр заказов со своей почтой и паролем
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitStaff} noValidate>
                  <h3>Новый сотрудник</h3>
                  <div className="form-grid">
                    <label className={`field${staffErrors.name ? ' has-error' : ''}`}>
                      <span>Имя и фамилия *</span>
                      <input
                        value={staffForm.name}
                        onChange={(event) => updateStaffField('name', event.target.value)}
                        placeholder="Иван Петров"
                        maxLength={120}
                        autoComplete="off"
                      />
                      {staffErrors.name ? (
                        <small className="field-error">{staffErrors.name}</small>
                      ) : null}
                    </label>

                    <label className={`field${staffErrors.email ? ' has-error' : ''}`}>
                      <span>E-mail *</span>
                      <input
                        type="email"
                        value={staffForm.email}
                        onChange={(event) => updateStaffField('email', event.target.value)}
                        placeholder="ivan@ggvault.ru"
                        maxLength={180}
                        autoComplete="off"
                      />
                      {staffErrors.email ? (
                        <small className="field-error">{staffErrors.email}</small>
                      ) : (
                        <small>По этой почте сотрудник будет входить в систему</small>
                      )}
                    </label>

                    <label className={`field${staffErrors.password ? ' has-error' : ''}`}>
                      <span>Пароль *</span>
                      <input
                        type="password"
                        value={staffForm.password}
                        onChange={(event) => updateStaffField('password', event.target.value)}
                        placeholder="Минимум 8 символов"
                        maxLength={128}
                        autoComplete="new-password"
                      />
                      {staffErrors.password ? (
                        <small className="field-error">{staffErrors.password}</small>
                      ) : (
                        <small>Передайте пароль сотруднику — он понадобится для входа</small>
                      )}
                    </label>

                    <label className={`field${staffErrors.role ? ' has-error' : ''}`}>
                      <span>Роль *</span>
                      <select
                        className="admin-select"
                        value={staffForm.role}
                        onChange={(event) => updateStaffField('role', event.target.value)}
                      >
                        {Object.entries(staffRoles).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {staffErrors.role ? (
                        <small className="field-error">{staffErrors.role}</small>
                      ) : (
                        <small>Оператор отвечает в чате, исполнитель берёт прокачку</small>
                      )}
                    </label>

                    <label className="field">
                      <span>Должность</span>
                      <input
                        value={staffForm.title}
                        onChange={(event) => updateStaffField('title', event.target.value)}
                        placeholder="Оператор поддержки"
                        maxLength={120}
                        autoComplete="off"
                      />
                      <small>Необязательно — показывается в карточке сотрудника</small>
                    </label>

                    <div className="field">
                      <span>Цвет аватара</span>
                      <div className="admin-color-row">
                        <input
                          type="color"
                          value={staffForm.color}
                          onChange={(event) => updateStaffField('color', event.target.value)}
                          aria-label="Цвет аватара сотрудника"
                        />
                      </div>
                    </div>
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={staffBusy}>
                    <Icon name="plus" size={16} />{' '}
                    {staffBusy ? 'Добавляем…' : 'Добавить сотрудника'}
                  </button>
                </form>

                <div className="admin-catalog-form">
                  <h3>Команда ({staff.length})</h3>
                  {staff.length > 0 ? (
                    <div className="admin-team">
                      {staff.map((member) => (
                        <div className="admin-member" key={member.id}>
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
                            <small>{member.email}</small>
                          </div>
                          <span className="step-chip">{staffRoles[member.role]}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="admin-empty-note">Сотрудников пока нет.</p>
                  )}
                  <p className="admin-promo-note">
                    Роль «Администратор» даёт доступ к этому разделу, товарам, промокодам и
                    настройке нейросетей.
                  </p>
                </div>
              </div>
            </section>
          )}

          {isAdmin && adminTab === 'products' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-products"
              role="tabpanel"
              aria-labelledby="admin-tab-products"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Товары</h2>
                  <p className="muted">
                    Новый товар сразу появится на странице выбранной игры
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid admin-catalog-grid-single">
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
                                : productForm.type === 'key'
                                  ? 'Ключ активации Steam'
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
              </div>
            </section>
          )}

          {isAdmin && adminTab === 'games' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-games"
              role="tabpanel"
              aria-labelledby="admin-tab-games"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Игры</h2>
                  <p className="muted">
                    Новая игра и её первый товар появятся в общем каталоге
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid admin-catalog-grid-single">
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

                    <div className={`field${gameErrors.genres ? ' has-error' : ''}`}>
                      <span>Жанры *</span>
                      <div className="admin-genre-options" role="group" aria-label="Жанры игры">
                        {gameGenres.map((genre) => {
                          const active = gameForm.genres.includes(genre)
                          return (
                            <button
                              key={genre}
                              type="button"
                              aria-pressed={active}
                              className={`admin-genre-option${active ? ' active' : ''}`}
                              onClick={() => toggleGameGenre(genre)}
                            >
                              {genre}
                            </button>
                          )
                        })}
                      </div>
                      {gameErrors.genres ? (
                        <small className="field-error">{gameErrors.genres}</small>
                      ) : (
                        <small>Можно выбрать несколько — по ним работает фильтр каталога</small>
                      )}
                    </div>

                    <label className={`field${gameErrors.releaseYear ? ' has-error' : ''}`}>
                      <span>Год выхода</span>
                      <input
                        type="number"
                        min="1970"
                        max="2100"
                        value={gameForm.releaseYear}
                        onChange={(event) => updateGameField('releaseYear', event.target.value)}
                        placeholder="2025"
                      />
                      {gameErrors.releaseYear ? (
                        <small className="field-error">{gameErrors.releaseYear}</small>
                      ) : null}
                    </label>

                    <label className="field">
                      <span>Статус релиза</span>
                      <div className="select-wrap">
                        <select
                          value={gameForm.releaseStatus}
                          onChange={(event) => updateGameField('releaseStatus', event.target.value)}
                        >
                          <option value="released">Игра вышла</option>
                          <option value="preorder">Предзаказ — ещё не вышла</option>
                        </select>
                      </div>
                      <small>У предзаказа на карточках и странице будет бейдж «Предзаказ»</small>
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

              <form
                className="admin-catalog-form countdown-admin-form"
                onSubmit={saveCountdown}
                noValidate
              >
                <h3>Отсчёт до релиза на главной</h3>
                <p className="muted">
                  Выберите игру из каталога и дату релиза — на главной появится баннер с живым
                  таймером.
                </p>
                <div className="form-grid">
                  <label className="field">
                    <span>Игра для баннера *</span>
                    <select
                      className="admin-select"
                      value={countdownForm.gameId}
                      onChange={(event) => updateCountdownField('gameId', event.target.value)}
                    >
                      <option value="">— выберите игру —</option>
                      {games.map((game) => (
                        <option key={game.id} value={game.id}>
                          {game.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Дата и время релиза *</span>
                    <input
                      type="datetime-local"
                      value={countdownForm.releaseAt}
                      onChange={(event) => updateCountdownField('releaseAt', event.target.value)}
                    />
                    <small>Время указывается в вашем часовом поясе</small>
                  </label>
                </div>
                {countdownError ? <small className="field-error">{countdownError}</small> : null}
                <div className="countdown-admin-actions">
                  <button type="submit" className="btn btn-primary" disabled={countdownBusy}>
                    <Icon name="clock" size={16} />{' '}
                    {countdownBusy ? 'Сохраняем…' : 'Сохранить баннер'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={removeCountdown}
                    disabled={countdownBusy || !countdown?.game}
                  >
                    Убрать с главной
                  </button>
                </div>
              </form>
            </section>
          )}

          {isAdmin && adminTab === 'promos' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-promos"
              role="tabpanel"
              aria-labelledby="admin-tab-promos"
            >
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

          {isAdmin && adminTab === 'ai' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-ai"
              role="tabpanel"
              aria-labelledby="admin-tab-ai"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Нейросети</h2>
                  <p className="muted">
                    Подключения к API языковых моделей: ключ, базовый адрес и id модели.
                    Активной может быть одна нейросеть — она выбрана по умолчанию.
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitAi} noValidate>
                  <h3>Новая нейросеть</h3>
                  <div className="form-grid">
                    <label className="field">
                      <span>Название</span>
                      <input
                        value={aiForm.name}
                        onChange={(event) => updateAiField('name', event.target.value)}
                        placeholder="OpenAI GPT-4o mini"
                        maxLength={80}
                        autoComplete="off"
                      />
                      <small>Необязательно — для удобства в списке</small>
                    </label>

                    <label className={`field${aiErrors.baseUrl ? ' has-error' : ''}`}>
                      <span>Базовый адрес API *</span>
                      <input
                        value={aiForm.baseUrl}
                        onChange={(event) => updateAiField('baseUrl', event.target.value)}
                        placeholder="https://api.openai.com/v1"
                        inputMode="url"
                        autoComplete="off"
                      />
                      {aiErrors.baseUrl ? (
                        <small className="field-error">{aiErrors.baseUrl}</small>
                      ) : (
                        <small>Например, https://api.openai.com/v1</small>
                      )}
                    </label>

                    <label className={`field${aiErrors.modelId ? ' has-error' : ''}`}>
                      <span>ID модели *</span>
                      <input
                        value={aiForm.modelId}
                        onChange={(event) => updateAiField('modelId', event.target.value)}
                        placeholder="gpt-4o-mini"
                        maxLength={120}
                        autoComplete="off"
                      />
                      {aiErrors.modelId ? (
                        <small className="field-error">{aiErrors.modelId}</small>
                      ) : (
                        <small>Как модель называется в API провайдера</small>
                      )}
                    </label>

                    <label className={`field promo-label-wide${aiErrors.apiKey ? ' has-error' : ''}`}>
                      <span>API-ключ *</span>
                      <input
                        type="password"
                        value={aiForm.apiKey}
                        onChange={(event) => updateAiField('apiKey', event.target.value)}
                        placeholder="sk-…"
                        maxLength={512}
                        autoComplete="new-password"
                      />
                      {aiErrors.apiKey ? (
                        <small className="field-error">{aiErrors.apiKey}</small>
                      ) : (
                        <small>Ключ хранится на сервере и клиенту не отдаётся</small>
                      )}
                    </label>

                    <label className="field promo-label-wide">
                      <span>Промпт для нейросети</span>
                      <textarea
                        rows={5}
                        maxLength={4000}
                        value={aiForm.prompt}
                        onChange={(event) => updateAiField('prompt', event.target.value)}
                        placeholder="Например: Ты — вежливый консультант магазина GGVAULT. Отвечай кратко, помогай с выбором товара и не обещай скидок без промокода."
                      />
                      <small>
                        Системная инструкция: роль, тон и правила ответов. Пусто — используется
                        стандартный промпт поддержки
                      </small>
                    </label>

                    <label className="check-field promo-label-wide">
                      <input
                        type="checkbox"
                        checked={aiForm.isActive}
                        onChange={(event) => updateAiField('isActive', event.target.checked)}
                      />
                      <span>Сделать активной после добавления</span>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={aiBusy}>
                    <Icon name="sparkles" size={16} />{' '}
                    {aiBusy ? 'Добавляем…' : 'Добавить нейросеть'}
                  </button>
                </form>

                <div className="admin-catalog-form">
                  <h3>Подключения ({aiConnections.length})</h3>
                  {aiConnections.length > 0 ? (
                    <div className="admin-promo-list">
                      {aiConnections.map((connection) => (
                        <article
                          className={`admin-promo-item${
                            connection.isActive ? ' is-active' : ''
                          }`}
                          key={connection.id}
                        >
                          <div className="admin-promo-item-main">
                            <div className="admin-ai-title">
                              <b>{connection.name}</b>
                              {connection.isActive && <span className="step-chip">Активна</span>}
                            </div>
                            <small>{connection.baseUrl}</small>
                            <div className="admin-promo-params">
                              <span>{connection.modelId}</span>
                              <span>{connection.apiKeyPreview}</span>
                              <span>{formatDate(connection.createdAt)}</span>
                            </div>
                          </div>
                          {aiPromptEdit === connection.id ? (
                            <div className="admin-ai-prompt">
                              <textarea
                                rows={4}
                                maxLength={4000}
                                value={aiPromptDraft}
                                onChange={(event) => setAiPromptDraft(event.target.value)}
                                placeholder="Системная инструкция для этой нейросети"
                                aria-label={`Промпт для ${connection.name}`}
                              />
                              <div className="admin-ai-prompt-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => saveAiPrompt(connection)}
                                  disabled={aiBusy}
                                >
                                  <Icon name="check" size={14} /> Сохранить промпт
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={cancelAiPrompt}
                                  disabled={aiBusy}
                                >
                                  Отмена
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="admin-ai-prompt">
                              {connection.prompt ? (
                                <p className="admin-ai-prompt-text">{connection.prompt}</p>
                              ) : (
                                <p className="admin-ai-prompt-empty">
                                  Промпт не задан — используется стандартный промпт поддержки.
                                </p>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => openAiPrompt(connection)}
                                disabled={aiBusy}
                              >
                                <Icon name="sparkles" size={14} />{' '}
                                {connection.prompt ? 'Изменить промпт' : 'Задать промпт'}
                              </button>
                            </div>
                          )}
                          <div className="admin-promo-link">
                            {!connection.isActive && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => activateAi(connection)}
                                disabled={aiBusy}
                              >
                                <Icon name="check" size={14} /> Сделать активной
                              </button>
                            )}
                            {aiDeleteArm === connection.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removeAi(connection)}
                                  disabled={aiBusy}
                                >
                                  <Icon name="trash" size={14} /> Точно удалить
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setAiDeleteArm(null)}
                                  disabled={aiBusy}
                                >
                                  Отмена
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setAiDeleteArm(connection.id)}
                                aria-label={`Удалить нейросеть ${connection.name}`}
                              >
                                <Icon name="trash" size={14} /> Удалить
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="admin-empty-note">
                      Подключений пока нет. Добавьте ключ, базовый адрес и id модели — они
                      сохранятся на сервере.
                    </p>
                  )}
                  <p className="admin-promo-note">
                    API-ключ показывается только маской. Активной может быть одна нейросеть —
                    она выбрана по умолчанию.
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
