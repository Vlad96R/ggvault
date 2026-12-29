import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import EmptyArt from '../components/EmptyArt.jsx'
import Icon from '../components/Icon.jsx'
import ImageDropzone from '../components/ImageDropzone.jsx'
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
import { compressScreenshot, compressWallpaper, SCREENSHOT_MAX_COUNT } from '../utils/images.js'

const statusTabs = [{ id: 'all', label: 'Все' }, ...orderStatusList]

// Свой жанр всегда сохраняется с заглавной буквы
const capitalizeGenre = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value)

// Формы каталога: у игры обязателен первый товар — пустая карточка в каталоге не нужна
const gameGenres = genres

// Частые платформы: выбираются кнопками в любом сочетании, можно вписать свою
const gamePlatforms = [
  'PC',
  'Steam',
  'Epic Games',
  'EA App',
  'Ubisoft',
  'GOG',
  'Microsoft Store',
  'Rockstar',
  'PlayStation',
  'Xbox',
  'Nintendo Switch',
  'Mobile',
  'iOS',
  'Android',
]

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
  wallpaper: '',
  wallpaperFocus: '50% 50%',
  currency: '',
  genres: [gameGenres[0]],
  releaseYear: '',
  releaseStatus: 'released',
  platforms: [],
  description: '',
  features: '',
  accentA: '#8b5cf6',
  accentB: '#22d3ee',
  firstType: 'currency',
  firstAmount: '',
  firstLabel: '',
  firstPrice: '',
  firstKeys: '',
}

// Фокус обрезки обоев: 9 позиций как CSS background-position
const wallpaperFocusOptions = [
  ['0% 0%', 'Слева сверху'],
  ['50% 0%', 'Сверху'],
  ['100% 0%', 'Справа сверху'],
  ['0% 50%', 'Слева'],
  ['50% 50%', 'По центру'],
  ['100% 50%', 'Справа'],
  ['0% 100%', 'Слева снизу'],
  ['50% 100%', 'Снизу'],
  ['100% 100%', 'Справа снизу'],
]

// Черновик формы добавления DLC в редакторе игры
const emptyGameEditDlc = { label: '', price: '', oldPrice: '' }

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

const formatDbCell = (value) => {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  return String(value)
}

// Выбор фокуса обрезки обоев: сетка 3×3, активная точка — текущий фокус
function WallpaperFocusPicker({ value, onChange }) {
  return (
    <div className="focus-picker" role="radiogroup" aria-label="Фокус обрезки обоев">
      {wallpaperFocusOptions.map(([pos, label]) => (
        <button
          key={pos}
          type="button"
          role="radio"
          aria-checked={value === pos}
          aria-label={label}
          title={label}
          className={`focus-dot${value === pos ? ' active' : ''}`}
          onClick={() => onChange(pos)}
        />
      ))}
    </div>
  )
}

export default function Admin() {
  const {
    orders,
    staff,
    user,
    manageOrder,
    pushToast,
    createGame,
    deleteGenre,
    createProduct,
    updateGame,
    deleteGame,
    updateProduct,
    deleteProduct,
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
    listAdminTables,
    getAdminTable,
    createStaff,
    keyStock,
    refreshKeyStock,
    addKeyStock,
    deleteKeyStock,
    fetchSteamWallpaper,
    setGameDiscount,
    suggestGameDiscount,
    fetchReviewsModeration,
    aiCheckReview,
    setReviewHidden,
    suggestPromo,
    games,
    promos,
    ordersSyncedAt,
    chatRequests,
    replyChatRequest,
    chatAiDraft,
    improveGameTexts,
    chatFocusCode,
    clearChatFocus,
    generateGameDraft,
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
  // Модальное окно добавления товара (открывается кнопкой «Добавить товар»)
  const [productCreateOpen, setProductCreateOpen] = useState(false)
  // Поиск игры в поле «Игра»: ввод фильтрует выпадающий список
  const [productGameSearch, setProductGameSearch] = useState('')
  const [productGameOpen, setProductGameOpen] = useState(false)
  const [gameForm, setGameForm] = useState(emptyGameForm)
  const [gameErrors, setGameErrors] = useState({})
  const [gameBusy, setGameBusy] = useState(false)
  // Модальное окно добавления игры (открывается кнопкой «Добавить игру»)
  const [gameCreateOpen, setGameCreateOpen] = useState(false)
  // Генерация черновика игры нейросетью: запрос админа и состояние запроса
  const [aiGamePrompt, setAiGamePrompt] = useState('')
  const [aiGameBusy, setAiGameBusy] = useState(false)
  // Удаление игры в блоке нейросети: выбранный id и подтверждение вторым кликом
  const [aiGameDeleteId, setAiGameDeleteId] = useState('')
  const [aiGameDeleteArm, setAiGameDeleteArm] = useState(false)
  // Поиск обоев в Steam по названию игры
  const [steamWallBusy, setSteamWallBusy] = useState(false)
  // Улучшение текстов карточки нейросетью: описание и особенности в черновик формы
  const [gameAiBusy, setGameAiBusy] = useState(false)
  // Скидки на игры: ручная установка и предложение нейросети
  const [discountGameId, setDiscountGameId] = useState('')
  const [discountPercent, setDiscountPercent] = useState('')
  const [discountBusy, setDiscountBusy] = useState(false)
  const [discountAiPrompt, setDiscountAiPrompt] = useState('')
  const [discountAiBusy, setDiscountAiBusy] = useState(false)
  const [discountSuggestion, setDiscountSuggestion] = useState(null)
  // Модерация отзывов: список, вердикты нейросети и занятость запросов
  const [reviewsList, setReviewsList] = useState([])
  const [reviewVerdicts, setReviewVerdicts] = useState({})
  const [reviewCheckBusy, setReviewCheckBusy] = useState(null)
  const [reviewsBusy, setReviewsBusy] = useState(false)
  // Идея промокода от нейросети: запрос и предзаполнение формы
  const [promoAiPrompt, setPromoAiPrompt] = useState('')
  const [promoAiBusy, setPromoAiBusy] = useState(false)
  // Редактирование и удаление существующих игр (только админ)
  const [gameListQuery, setGameListQuery] = useState('')
  const [gameEdit, setGameEdit] = useState(null)
  // Ввод своего жанра: можно выбрать из списка или вписать новый
  const [gameGenreDraft, setGameGenreDraft] = useState('')
  // Результат поиска жанра по кнопке «Найти»
  const [gameGenreFound, setGameGenreFound] = useState(null)
  // Жанр, у которого нажали «удалить из каталога» — второй клик подтверждает
  const [genreDeleteArm, setGenreDeleteArm] = useState(null)
  const [gameEditGenreDraft, setGameEditGenreDraft] = useState('')
  const [gameEditErrors, setGameEditErrors] = useState({})
  const [gameDeleteArm, setGameDeleteArm] = useState(null)
  const [gameListBusy, setGameListBusy] = useState(false)
  // Добавление DLC прямо в редакторе игры: черновик формы, ошибки и подтверждение удаления
  const [gameEditDlcDraft, setGameEditDlcDraft] = useState(emptyGameEditDlc)
  const [gameEditDlcErrors, setGameEditDlcErrors] = useState({})
  const [gameEditDlcBusy, setGameEditDlcBusy] = useState(false)
  const [gameEditDlcDeleteArm, setGameEditDlcDeleteArm] = useState(null)
  // Редактирование и удаление существующих товаров (только админ)
  const [productListQuery, setProductListQuery] = useState('')
  const [productEdit, setProductEdit] = useState(null)
  const [productEditErrors, setProductEditErrors] = useState({})
  const [productDeleteArm, setProductDeleteArm] = useState(null)
  const [productListBusy, setProductListBusy] = useState(false)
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
  // Замена API-ключа у активного подключения
  const [aiKeyEdit, setAiKeyEdit] = useState(null)
  const [aiKeyDraft, setAiKeyDraft] = useState('')
  const [aiKeyError, setAiKeyError] = useState('')
  // Активный раздел админки: заказы, сотрудники, товары, игры, промокоды, нейросети.
  // Держим его в URL (?tab=games): после обновления страницы сотрудник
  // остаётся на своей вкладке, а ссылку на раздел можно отправить коллеге.
  const [searchParams, setSearchParams] = useSearchParams()
  const [adminTab, setAdminTabState] = useState(() => searchParams.get('tab') ?? 'orders')
  const setAdminTab = (id) => {
    setAdminTabState(id)
    const next = new URLSearchParams(searchParams)
    if (id === 'orders') next.delete('tab') // вкладка по умолчанию — адрес короче
    else next.set('tab', id)
    setSearchParams(next, { replace: true })
  }
  // Просмотр таблиц БД (только админ): список таблиц и содержимое выбранной
  const [dbTables, setDbTables] = useState([])
  const [dbTableId, setDbTableId] = useState('')
  const [dbTableData, setDbTableData] = useState(null)
  const [dbTablesBusy, setDbTablesBusy] = useState(false)
  const [dbTablesError, setDbTablesError] = useState('')
  // Подробная информация о выбранной записи таблицы (модальное окно)
  const [dbRecord, setDbRecord] = useState(null)
  // Поиск, фильтры по столбцам и выбор отображаемых столбцов
  const [dbSearch, setDbSearch] = useState('')
  const [dbColumnFilters, setDbColumnFilters] = useState({})
  const [dbHiddenColumns, setDbHiddenColumns] = useState([])
  const [dbColumnsOpen, setDbColumnsOpen] = useState(false)
  // Фильтр по датам: столбец и диапазон «с — по» (ISO-даты YYYY-MM-DD)
  const [dbDateColumn, setDbDateColumn] = useState('')
  const [dbDateFrom, setDbDateFrom] = useState('')
  const [dbDateTo, setDbDateTo] = useState('')
  // Сортировка: столбец и направление (asc — по возрастанию/А→Я, desc — наоборот)
  const [dbSort, setDbSort] = useState(null)
  // Сотрудники: форма добавления аккаунта оператора, исполнителя или админа.
  // Форма скрыта по умолчанию — открывается кнопкой в шапке раздела
  const [staffFormOpen, setStaffFormOpen] = useState(false)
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
  // Черновик ответа нейросети: одна кнопка на открытую форму за раз
  const [chatAiBusy, setChatAiBusy] = useState(false)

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

  useEffect(() => {
    if (!gameDeleteArm) return undefined
    const timer = window.setTimeout(() => setGameDeleteArm(null), 4000)
    return () => window.clearTimeout(timer)
  }, [gameDeleteArm])

  useEffect(() => {
    if (!productDeleteArm) return undefined
    const timer = window.setTimeout(() => setProductDeleteArm(null), 4000)
    return () => window.clearTimeout(timer)
  }, [productDeleteArm])

  // Вкладка «Таблицы»: при первом открытии загружаем список таблиц БД
  useEffect(() => {
    if (adminTab !== 'tables' || user?.role !== 'admin' || dbTables.length > 0) return undefined
    let alive = true
    const load = async () => {
      setDbTablesBusy(true)
      setDbTablesError('')
      try {
        const tables = await listAdminTables()
        if (!alive) return
        setDbTables(tables)
        setDbTableId((prev) => prev || tables[0]?.id || '')
      } catch (error) {
        if (alive) setDbTablesError(error.message)
      } finally {
        if (alive) setDbTablesBusy(false)
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [adminTab, user?.role, dbTables.length, listAdminTables])

  // Содержимое выбранной таблицы
  useEffect(() => {
    if (adminTab !== 'tables' || user?.role !== 'admin' || !dbTableId) return undefined
    let alive = true
    const load = async () => {
      setDbTablesBusy(true)
      setDbTablesError('')
      setDbTableData(null)
      try {
        const data = await getAdminTable(dbTableId)
        if (alive) setDbTableData(data)
      } catch (error) {
        if (alive) setDbTablesError(error.message)
      } finally {
        if (alive) setDbTablesBusy(false)
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [adminTab, user?.role, dbTableId, getAdminTable])

  // Отзывы для модерации: перечитываем при входе на вкладку
  useEffect(() => {
    if (adminTab !== 'reviews' || user?.role !== 'admin') return
    let alive = true
    const load = async () => {
      setReviewsBusy(true)
      try {
        const reviews = await fetchReviewsModeration()
        if (alive) setReviewsList(reviews)
      } catch {
        // витрина отзывов не критична для работы панели — показываем пусто
      } finally {
        if (alive) setReviewsBusy(false)
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [adminTab, user?.role, fetchReviewsModeration])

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

  // Черновик ответа от нейросети: подставляется в поле — оператор правит и шлёт
  const requestChatAiDraft = async (entry) => {
    setChatAiBusy(true)
    try {
      const draft = await chatAiDraft(entry.id)
      setChatReplyText(draft)
      setChatReplyError('')
    } catch (error) {
      setChatReplyError(error.message)
    } finally {
      setChatAiBusy(false)
    }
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

  // Свободные ключи по каждой игре — для сигнала «пул кончается»
  const availableKeysByGame = useMemo(() => {
    const counts = {}
    for (const entry of keyStock) {
      if (entry.status !== 'available') continue
      counts[entry.gameId] = (counts[entry.gameId] || 0) + 1
    }
    return counts
  }, [keyStock])

  // Игры с товаром-ключом, у которых свободных ключей не осталось или ≤3
  const lowKeyGames = useMemo(
    () =>
      keyGames
        .map((game) => ({
          game,
          available: availableKeysByGame[game.id] ?? 0,
        }))
        .filter(({ available }) => available <= 3),
    [keyGames, availableKeysByGame],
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

  const handleProductGameInput = (value) => {
    setProductGameSearch(value)
    setProductGameOpen(true)
    const match = games.find(
      (game) => game.title.toLowerCase() === value.trim().toLowerCase(),
    )
    setProductForm((prev) => ({ ...prev, gameId: match ? match.id : '' }))
    setProductErrors((prev) => ({ ...prev, gameId: undefined }))
  }

  const selectProductGame = (game) => {
    setProductGameSearch(game.title)
    setProductGameOpen(false)
    setProductForm((prev) => ({ ...prev, gameId: game.id }))
    setProductErrors((prev) => ({ ...prev, gameId: undefined }))
  }

  const updateGameField = (field, value) => {
    setGameForm((prev) => ({ ...prev, [field]: value }))
    setGameErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  // Черновик игры от нейросети: предзаполняем форму, обои и картинку
  // администратор по-прежнему добавляет сам — игру сохраняет submitGame
  const handleAiGameGenerate = async () => {
    const prompt = aiGamePrompt.trim()
    if (prompt.length < 3) {
      pushToast('Опишите игру хотя бы парой слов', 'error')
      return
    }
    setAiGameBusy(true)
    try {
      const { draft } = await generateGameDraft(prompt)
      const first = draft.products?.[0] ?? {}
      setGameForm((prev) => ({
        ...prev,
        title: draft.title ?? prev.title,
        emoji: draft.emoji || prev.emoji,
        wallpaper: draft.wallpaper || prev.wallpaper,
        wallpaperFocus: draft.wallpaper ? '50% 50%' : prev.wallpaperFocus,
        currency: draft.currency ?? prev.currency,
        genres:
          Array.isArray(draft.genres) && draft.genres.length
            ? draft.category && !draft.genres.includes(draft.category)
              ? [draft.category, ...draft.genres]
              : draft.genres
            : prev.genres,
        releaseYear: draft.releaseYear ? String(draft.releaseYear) : prev.releaseYear,
        releaseStatus: draft.releaseStatus || prev.releaseStatus,
        platforms: draft.platform
          ? draft.platform.split('·').map((item) => item.trim()).filter(Boolean)
          : prev.platforms,
        description: draft.description ?? prev.description,
        features: Array.isArray(draft.features) ? draft.features.join('\n') : prev.features,
        accentA: draft.accentA || prev.accentA,
        accentB: draft.accentB || prev.accentB,
        firstType: first.type || 'currency',
        firstAmount: first.amount != null ? String(first.amount) : '',
        firstLabel: first.label ?? '',
        firstPrice: first.price != null ? String(first.price) : '',
      }))
      setGameErrors({})
      setAiGamePrompt('')
      // Черновик заполняет форму — открываем её для проверки и сохранения
      setGameCreateOpen(true)
      pushToast(
        draft.wallpaper
          ? 'Черновик готов, обои подтянуты из Steam — проверьте поля'
          : 'Черновик готов — проверьте поля и добавьте обои',
      )
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setAiGameBusy(false)
    }
  }

  // Удаление игры из блока нейросети: тот же removeGame с подтверждением
  const handleAiGameDelete = async () => {
    const game = games.find((item) => item.id === aiGameDeleteId)
    if (!game) {
      pushToast('Выберите игру для удаления', 'error')
      return
    }
    if (!aiGameDeleteArm) {
      setAiGameDeleteArm(true)
      return
    }
    setAiGameDeleteArm(false)
    await removeGame(game)
  }

  // Обои игры: выбирается файл или перетаскивается в зону, сжимается до data URL
  const handleGameWallpaper = async (file) => {
    if (!file) return
    try {
      updateGameField('wallpaper', await compressWallpaper(file))
    } catch (error) {
      pushToast(error.message, 'error')
    }
  }

  const clearGameWallpaper = () => updateGameField('wallpaper', '')

  // Обои из Steam по названию игры — и для новой игры, и для редактирования
  const findSteamWallpaper = async (title, apply) => {
    const name = (title || '').trim()
    if (!name) {
      pushToast('Сначала укажите название игры', 'error')
      return
    }
    setSteamWallBusy(true)
    try {
      const wallpaper = await fetchSteamWallpaper(name)
      apply(wallpaper)
      pushToast('Обои найдены в Steam')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setSteamWallBusy(false)
    }
  }

  const handleGameSteamWallpaper = () =>
    findSteamWallpaper(gameForm.title, (wallpaper) => {
      updateGameField('wallpaper', wallpaper)
      updateGameField('wallpaperFocus', '50% 50%')
    })

  const handleGameEditSteamWallpaper = () => {
    if (!gameEdit) return
    findSteamWallpaper(gameEdit.form.title, (wallpaper) => {
      updateGameEditField('wallpaper', wallpaper)
      updateGameEditField('wallpaperFocus', '50% 50%')
    })
  }

  // Улучшение текстов карточки нейросетью: описание и особенности в черновик формы
  const handleGameEditImproveTexts = async () => {
    if (!gameEdit) return
    setGameAiBusy(true)
    try {
      const result = await improveGameTexts({
        title: gameEdit.form.title,
        description: gameEdit.form.description,
        features: gameEdit.form.features
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
      })
      if (result.description) updateGameEditField('description', result.description)
      if (result.features?.length) updateGameEditField('features', result.features.join('\n'))
      pushToast('Тексты обновлены — проверьте и сохраните игру')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameAiBusy(false)
    }
  }

  // Скидка на игру: процент 0 снимает скидку со всех товаров
  const applyGameDiscount = async (gameId, percent) => {
    if (!gameId) {
      pushToast('Выберите игру', 'error')
      return
    }
    setDiscountBusy(true)
    try {
      const game = await setGameDiscount(gameId, percent)
      pushToast(
        percent > 0
          ? `Скидка ${percent}% поставлена на «${game.title}»`
          : `Скидка с «${game.title}» снята`,
      )
      setDiscountPercent('')
      setDiscountSuggestion(null)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setDiscountBusy(false)
    }
  }

  // Нейросеть подбирает игру и процент под описание акции — применяет смена
  const requestDiscountSuggestion = async () => {
    const prompt = discountAiPrompt.trim()
    if (prompt.length < 3) {
      pushToast('Опишите акцию хотя бы парой слов', 'error')
      return
    }
    setDiscountAiBusy(true)
    try {
      const suggestion = await suggestGameDiscount(prompt)
      setDiscountSuggestion(suggestion)
      setDiscountGameId(suggestion.gameId)
      setDiscountPercent(String(suggestion.percent))
      setDiscountAiPrompt('')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setDiscountAiBusy(false)
    }
  }

  // Модерация отзывов: загрузка, вердикт нейросети и скрытие
  const loadReviewsModeration = async () => {
    setReviewsBusy(true)
    try {
      setReviewsList(await fetchReviewsModeration())
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setReviewsBusy(false)
    }
  }

  const handleReviewCheck = async (review) => {
    setReviewCheckBusy(review.id)
    try {
      const { verdict, reason } = await aiCheckReview(review.id)
      setReviewVerdicts((prev) => ({ ...prev, [review.id]: { verdict, reason } }))
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setReviewCheckBusy(null)
    }
  }

  const handleReviewHidden = async (review, hidden) => {
    setReviewsBusy(true)
    try {
      await setReviewHidden(review.id, hidden)
      setReviewsList((prev) =>
        prev.map((item) => (item.id === review.id ? { ...item, hidden } : item)),
      )
      pushToast(hidden ? `Отзыв #${review.id} скрыт с витрины` : `Отзыв #${review.id} вернулся на витрину`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setReviewsBusy(false)
    }
  }

  // Идея промокода: нейросеть заполняет форму «Новый промокод»
  const requestPromoSuggestion = async () => {
    const prompt = promoAiPrompt.trim()
    if (prompt.length < 3) {
      pushToast('Опишите акцию хотя бы парой слов', 'error')
      return
    }
    setPromoAiBusy(true)
    try {
      const suggestion = await suggestPromo(prompt)
      setPromoForm((prev) => ({
        ...prev,
        code: suggestion.code || prev.code,
        discount: String(suggestion.percent ?? prev.discount),
        minTotal: suggestion.minTotal != null ? String(suggestion.minTotal) : prev.minTotal,
        expiryMode: suggestion.expiresAt ? 'dated' : prev.expiryMode,
        expiresAt: suggestion.expiresAt || prev.expiresAt,
        label: suggestion.label || prev.label,
      }))
      setPromoErrors({})
      setPromoAiPrompt('')
      pushToast('Идея готова — проверьте поля и добавьте промокод')
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setPromoAiBusy(false)
    }
  }

  const handleGameEditWallpaper = async (file) => {
    if (!gameEdit || !file) return
    try {
      updateGameEditField('wallpaper', await compressWallpaper(file))
    } catch (error) {
      pushToast(error.message, 'error')
    }
  }

  const toggleGamePlatform = (platform) => {
    setGameForm((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(platform)
        ? prev.platforms.filter((item) => item !== platform)
        : [...prev.platforms, platform],
    }))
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

  // Свой жанр: добавляется в выбранные и дальше сохраняется в каталоге,
  // после сохранения игры появляется в общем списке жанров
  const addGameGenre = (raw) => {
    const value = capitalizeGenre(typeof raw === 'string' ? raw : gameGenreDraft.trim())
    if (!value) return
    setGameForm((prev) => ({
      ...prev,
      genres: prev.genres.includes(value) ? prev.genres : [...prev.genres, value],
    }))
    setGameGenreDraft('')
    setGameGenreFound(null)
    setGameErrors((prev) => ({ ...prev, genres: undefined }))
  }

  // Поиск похожих жанров вместо слепого добавления: точное совпадение,
  // похожие (подстрока в обе стороны) или рекомендация добавить новый.
  // Поле после поиска очищается — результат остаётся под ним
  const findGameGenre = () => {
    const value = gameGenreDraft.trim()
    setGameGenreDraft('')
    if (!value) return
    const q = value.toLowerCase()
    const exact = createGenreOptions.find((genre) => genre.toLowerCase() === q)
    const similar = exact
      ? []
      : createGenreOptions.filter((genre) => {
          const g = genre.toLowerCase()
          return g.includes(q) || q.includes(g)
        })
    setGameGenreFound({ value: capitalizeGenre(value), exact: exact ?? null, similar })
  }

  // Удаление жанра из каталога: убирается у всех игр. Первый клик по крестику
  // подсвечивает подтверждение, второй — удаляет
  const handleGenreDelete = async (genre) => {
    if (genreDeleteArm !== genre) {
      setGenreDeleteArm(genre)
      return
    }
    setGenreDeleteArm(null)
    setGameGenreFound(null)
    try {
      const data = await deleteGenre(genre)
      setGameForm((prev) => ({ ...prev, genres: prev.genres.filter((item) => item !== genre) }))
      pushToast(`Жанр «${genre}» удалён из каталога (затронуто игр: ${data.games})`)
    } catch (error) {
      pushToast(error.message, 'error')
    }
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
    paused: Boolean(form.paused),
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
      setProductCreateOpen(false)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setProductBusy(false)
    }
  }

  const validateGameForm = (form) => {
    const next = {}
    if (!form.title.trim()) next.title = 'Укажите название игры'
    // Название валюты нужно только играм, торгующим валютой
    if (form.firstType === 'currency' && !form.currency.trim()) {
      next.currency = 'Укажите название валюты'
    }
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
        wallpaper: gameForm.wallpaper,
        wallpaperFocus: gameForm.wallpaperFocus || '50% 50%',
        currency: gameForm.currency.trim(),
        category: gameForm.genres[0],
        genres: gameForm.genres,
        ...(gameForm.releaseYear.trim() ? { releaseYear: Number(gameForm.releaseYear) } : {}),
        releaseStatus: gameForm.releaseStatus,
        ...(gameForm.platforms.length ? { platform: gameForm.platforms.join(' · ') } : {}),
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
      // Ключи из формы сразу уходят в пул CD-ключей новой игры
      const keysText = gameForm.firstKeys.trim()
      if (gameForm.firstType === 'key' && keysText) {
        try {
          const stock = await addKeyStock({ gameId: game.id, codes: keysText })
          const skipped = stock.skipped?.length ?? 0
          pushToast(
            skipped > 0
              ? `Ключей загружено: ${stock.added}, пропущено дублей: ${skipped}`
              : `Ключей загружено в пул: ${stock.added}`,
          )
        } catch (keysError) {
          pushToast(
            `Игра добавлена, но ключи не загрузились: ${keysError.message}. Загрузите их на вкладке «Ключи»`,
            'error',
          )
        }
      }
      setGameForm(emptyGameForm)
      setGameGenreDraft('')
      setGameErrors({})
      setGameCreateOpen(false)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameBusy(false)
    }
  }

  // ---------- Редактирование и удаление игр и товаров (админ) ----------

  const gameToEditForm = (game) => ({
    title: game.title,
    emoji: game.emoji || '🎮',
    currency: game.currency,
    genres: game.genres?.length ? game.genres : [game.category || gameGenres[0]],
    releaseYear: game.releaseYear ? String(game.releaseYear) : '',
    releaseStatus: game.releaseStatus || 'released',
    platform: game.platform || '',
    description: game.description || '',
    wallpaper: game.wallpaper || '',
    wallpaperFocus: game.wallpaperFocus || '50% 50%',
    features: (game.features || []).join('\n'),
    accentA: game.accent?.[0] || '#8b5cf6',
    accentB: game.accent?.[1] || '#22d3ee',
  })

  const startEditGame = (game) => {
    setGameEdit({ id: game.id, form: gameToEditForm(game) })
    setGameEditErrors({})
    setGameEditGenreDraft('')
    setGameEditDlcDraft(emptyGameEditDlc)
    setGameEditDlcErrors({})
    setGameEditDlcDeleteArm(null)
    setGameDeleteArm(null)
  }

  // Дублирование игры: карточка и первый товар уходят в форму добавления
  const startDuplicateGame = (game) => {
    const product = game.products?.[0]
    setGameForm({
      ...emptyGameForm,
      ...gameToEditForm(game),
      firstType: product?.type || 'currency',
      firstAmount:
        product?.type === 'currency' && product?.amount != null ? String(product.amount) : '',
      firstLabel: product?.label || '',
      firstPrice: product?.price != null ? String(product.price) : '',
      firstKeys: '',
    })
    setGameGenreDraft('')
    setGameErrors({})
    setGameCreateOpen(true)
  }

  // Закрытие редактора игры вместе с черновиком DLC-формы
  const closeGameEdit = () => {
    setGameEdit(null)
    setGameEditDlcDraft(emptyGameEditDlc)
    setGameEditDlcErrors({})
    setGameEditDlcDeleteArm(null)
  }

  const updateGameEditDlcField = (field, value) => {
    setGameEditDlcDraft((prev) => ({ ...prev, [field]: value }))
    setGameEditDlcErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const addGameEditDlc = async () => {
    if (!gameEdit) return
    const form = {
      ...gameEditDlcDraft,
      oldPrice: gameEditDlcDraft.oldPrice.trim(),
    }
    const next = {}
    if (!form.label.trim()) next.label = 'Укажите название дополнения'
    if (!validatePrice(form.price)) next.price = 'Цена — целое число больше нуля'
    if (form.oldPrice && !validatePrice(form.oldPrice)) {
      next.oldPrice = 'Старая цена — целое число больше нуля'
    }
    if (Object.values(next).some(Boolean)) {
      setGameEditDlcErrors(next)
      return
    }
    setGameEditDlcBusy(true)
    try {
      const product = await createProduct(gameEdit.id, {
        type: 'dlc',
        label: form.label.trim(),
        price: Number(form.price),
        ...(form.oldPrice ? { oldPrice: Number(form.oldPrice) } : {}),
      })
      pushToast(`Дополнение «${product.label}» добавлено`)
      setGameEditDlcDraft(emptyGameEditDlc)
      setGameEditDlcErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameEditDlcBusy(false)
    }
  }

  const removeGameEditDlc = async (product) => {
    if (!gameEdit) return
    setGameEditDlcBusy(true)
    try {
      await deleteProduct(gameEdit.id, product.id)
      pushToast(`Дополнение «${product.label}» удалено`)
      setGameEditDlcDeleteArm(null)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameEditDlcBusy(false)
    }
  }

  // Секция DLC в редакторе игры: список дополнений редактируемой игры
  const gameEditDlcList = (() => {
    if (!gameEdit) return []
    const game = games.find((item) => item.id === gameEdit.id)
    return (game?.products ?? []).filter((product) => product.type === 'dlc')
  })()

  const updateGameEditField = (field, value) => {
    setGameEdit((prev) => (prev ? { ...prev, form: { ...prev.form, [field]: value } } : prev))
    setGameEditErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const toggleGameEditGenre = (genre) => {
    setGameEdit((prev) => {
      if (!prev) return prev
      const genres = prev.form.genres.includes(genre)
        ? prev.form.genres.filter((item) => item !== genre)
        : [...prev.form.genres, genre]
      return { ...prev, form: { ...prev.form, genres } }
    })
    setGameEditErrors((prev) => ({ ...prev, genres: undefined }))
  }

  const addGameEditGenre = () => {
    const value = gameEditGenreDraft.trim()
    if (!value) return
    setGameEdit((prev) => {
      if (!prev) return prev
      const genres = prev.form.genres.includes(value)
        ? prev.form.genres
        : [...prev.form.genres, value]
      return { ...prev, form: { ...prev.form, genres } }
    })
    setGameEditGenreDraft('')
    setGameEditErrors((prev) => ({ ...prev, genres: undefined }))
  }

  const validateGameEditForm = (form) => {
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
    return next
  }

  const saveGameEdit = async (event) => {
    event.preventDefault()
    if (!gameEdit) return
    const next = validateGameEditForm(gameEdit.form)
    if (Object.values(next).some(Boolean)) {
      setGameEditErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setGameListBusy(true)
    const form = gameEdit.form
    try {
      const updated = await updateGame(gameEdit.id, {
        title: form.title.trim(),
        emoji: form.emoji.trim() || '🎮',
        currency: form.currency.trim(),
        category: form.genres[0],
        genres: form.genres,
        ...(form.releaseYear.trim() ? { releaseYear: Number(form.releaseYear) } : {}),
        releaseStatus: form.releaseStatus,
        platform: form.platform.trim(),
        description: form.description.trim(),
        features: form.features
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        accentA: form.accentA,
        accentB: form.accentB,
        wallpaper: form.wallpaper || '',
        wallpaperFocus: form.wallpaperFocus || '50% 50%',
      })
      pushToast(`Игра «${updated.title}» сохранена`)
      setGameEdit(null)
      setGameEditErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameListBusy(false)
    }
  }

  const removeGame = async (game) => {
    setGameListBusy(true)
    try {
      await deleteGame(game.id)
      pushToast(`Игра «${game.title}» удалена`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setGameListBusy(false)
      setGameDeleteArm(null)
    }
  }

  const productToEditForm = (gameId, product) => ({
    gameId,
    type: product.type,
    amount: product.type === 'currency' ? String(product.amount ?? '') : '',
    label: product.label || '',
    price: String(product.price ?? ''),
    oldPrice: product.oldPrice ? String(product.oldPrice) : '',
    bonus: product.bonus ? String(product.bonus) : '',
    popular: Boolean(product.popular),
    paused: Boolean(product.paused),
  })

  const startEditProduct = (game, product) => {
    setProductEdit({
      gameId: game.id,
      productId: product.id,
      gameTitle: game.title,
      form: productToEditForm(game.id, product),
    })
    setProductEditErrors({})
    setProductDeleteArm(null)
  }

  const updateProductEditField = (field, value) => {
    setProductEdit((prev) =>
      prev ? { ...prev, form: { ...prev.form, [field]: value } } : prev,
    )
    setProductEditErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const saveProductEdit = async (event) => {
    event.preventDefault()
    if (!productEdit) return
    const next = validateProductForm(productEdit.form)
    if (Object.values(next).some(Boolean)) {
      setProductEditErrors(next)
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setProductListBusy(true)
    try {
      const updated = await updateProduct(
        productEdit.gameId,
        productEdit.productId,
        productPayload(productEdit.form),
      )
      pushToast(`Товар «${updated.label ?? updated.amount}» сохранён`)
      setProductEdit(null)
      setProductEditErrors({})
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setProductListBusy(false)
    }
  }

  const toggleProductPaused = async (gameId, product) => {
    setProductListBusy(true)
    try {
      const form = { ...productToEditForm(gameId, product), paused: !product.paused }
      const updated = await updateProduct(gameId, product.id, productPayload(form))
      const title = updated.label ?? updated.amount
      pushToast(
        product.paused
          ? `Продажа «${title}» возобновлена`
          : `Продажа «${title}» приостановлена`,
      )
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setProductListBusy(false)
    }
  }

  const removeProduct = async (gameId, product) => {
    setProductListBusy(true)
    try {
      await deleteProduct(gameId, product.id)
      pushToast(`Товар «${product.label ?? product.amount}» удалён`)
    } catch (error) {
      pushToast(error.message, 'error')
    } finally {
      setProductListBusy(false)
      setProductDeleteArm(null)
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

  const openAiKey = (connection) => {
    setAiKeyEdit(connection.id)
    setAiKeyDraft('')
    setAiKeyError('')
  }

  const cancelAiKey = () => {
    setAiKeyEdit(null)
    setAiKeyDraft('')
    setAiKeyError('')
  }

  const saveAiKey = async (connection) => {
    if (!aiKeyDraft.trim()) {
      setAiKeyError('Укажите новый API-ключ')
      return
    }
    setAiBusy(true)
    try {
      await updateAiConnection(connection.id, { apiKey: aiKeyDraft.trim() })
      pushToast(`API-ключ для «${connection.name}» обновлён`)
      cancelAiKey()
    } catch (error) {
      setAiKeyError(error.message)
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
      setStaffFormOpen(false)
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

  // Просмотр таблиц БД: видимые столбцы и отфильтрованные строки
  const dbColumns = dbTableData?.columns ?? []
  const dbVisibleColumns = dbColumns.filter((column) => !dbHiddenColumns.includes(column))
  const dbSearchQuery = dbSearch.trim().toLowerCase()
  // Столбцы с датами/временем: значения в формате YYYY-MM-DD...
  const dbDateColumns = dbColumns.filter((column, index) =>
    (dbTableData?.rows ?? []).some(
      (row) => typeof row[index] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(row[index]),
    ),
  )
  const dbActiveDateColumn = dbDateColumns.includes(dbDateColumn)
    ? dbDateColumn
    : (dbDateColumns.includes('created_at')
        ? 'created_at'
        : dbDateColumns[0] ?? '')
  const dbDateIndex = dbColumns.indexOf(dbActiveDateColumn)
  const dbDateActive = Boolean(dbActiveDateColumn && (dbDateFrom || dbDateTo))
  const dbHasActiveFilters =
    Boolean(dbSearchQuery) ||
    Object.values(dbColumnFilters).some((value) => value.trim()) ||
    dbHiddenColumns.length > 0 ||
    dbDateActive ||
    Boolean(dbSort)

  const dbFilteredRows = (dbTableData?.rows ?? []).filter((row) => {
    if (
      dbSearchQuery &&
      !row.some((cell) => formatDbCell(cell).toLowerCase().includes(dbSearchQuery))
    ) {
      return false
    }
    const byColumns = dbColumns.every((column, index) => {
      const query = (dbColumnFilters[column] ?? '').trim().toLowerCase()
      return !query || formatDbCell(row[index]).toLowerCase().includes(query)
    })
    if (!byColumns) return false
    if (dbDateActive) {
      const raw = row[dbDateIndex]
      const day = typeof raw === 'string' ? raw.slice(0, 10) : ''
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
      if (dbDateFrom && day < dbDateFrom) return false
      if (dbDateTo && day > dbDateTo) return false
    }
    return true
  })

  // Сортировка: числа и даты — по значению, текст — по алфавиту (русская локаль)
  const dbSortIndex = dbSort ? dbColumns.indexOf(dbSort.column) : -1
  const dbRows =
    dbSort && dbSortIndex >= 0
      ? [...dbFilteredRows].sort((left, right) => {
          const a = left[dbSortIndex]
          const b = right[dbSortIndex]
          if (a === b) return 0
          if (a === null || a === undefined) return 1
          if (b === null || b === undefined) return -1
          let diff
          if (typeof a === 'number' && typeof b === 'number') {
            diff = a - b
          } else if (/^-?\d+(\.\d+)?$/.test(String(a)) && /^-?\d+(\.\d+)?$/.test(String(b))) {
            diff = Number(a) - Number(b)
          } else {
            diff = String(a).localeCompare(String(b), 'ru', {
              numeric: true,
              sensitivity: 'base',
            })
          }
          return dbSort.dir === 'desc' ? -diff : diff
        })
      : dbFilteredRows

  const toggleDbSort = (column) => {
    setDbSort((prev) => {
      if (!prev || prev.column !== column) return { column, dir: 'asc' }
      if (prev.dir === 'asc') return { column, dir: 'desc' }
      return null
    })
  }

  const resetDbFilters = () => {
    setDbSearch('')
    setDbColumnFilters({})
    setDbHiddenColumns([])
    setDbColumnsOpen(false)
    setDbDateColumn('')
    setDbDateFrom('')
    setDbDateTo('')
    setDbSort(null)
  }

  const toggleDbColumn = (column) => {
    setDbHiddenColumns((prev) => {
      if (prev.includes(column)) return prev.filter((item) => item !== column)
      // Не даём скрыть последний отображаемый столбец
      if (dbVisibleColumns.length <= 1) return prev
      return [...prev, column]
    })
  }

  // Фильтр списка игр по тому, что введено в поле «Игра» у ассортимента
  const productGameQuery = productGameSearch.trim().toLowerCase()
  const filteredProductGames = games
    .filter((game) => !productGameQuery || game.title.toLowerCase().includes(productGameQuery))
    .slice(0, 8)

  // Список жанров: стандартные + уже сохранённые в каталоге (свои жанры
  // подхватываются автоматически после первого сохранения игры)
  // Жанры — только те, что реально есть у игр каталога (удалённый жанр
  // исчезает из списка сразу), плюс выбранные в текущей форме
  const genreExtras = new Set()
  games.forEach((game) => {
    ;(game.genres ?? []).forEach((genre) => {
      if (genre) genreExtras.add(genre)
    })
  })
  const availableGenres = [...genreExtras].sort((a, b) => a.localeCompare(b, 'ru', { sensitivity: 'base' }))
  const createGenreOptions = Array.from(new Set([...availableGenres, ...gameForm.genres]))
  const editGenreOptions = gameEdit
    ? Array.from(new Set([...availableGenres, ...gameEdit.form.genres]))
    : availableGenres

  // Списки для редактирования: поиск по названию/id игры и по товарам
  const adminGameQuery = gameListQuery.trim().toLowerCase()
  const adminGameList = games.filter(
    (game) =>
      !adminGameQuery ||
      game.title.toLowerCase().includes(adminGameQuery) ||
      game.id.toLowerCase().includes(adminGameQuery),
  )
  const adminProductQuery = productListQuery.trim().toLowerCase()
  const adminProductList = games
    .flatMap((game) => (game.products ?? []).map((product) => ({ game, product })))
    .filter(({ game, product }) => {
      if (!adminProductQuery) return true
      const title =
        product.type === 'currency'
          ? `${product.amount} ${game.currency}`
          : product.label || ''
      return (
        game.title.toLowerCase().includes(adminProductQuery) ||
        game.id.toLowerCase().includes(adminProductQuery) ||
        title.toLowerCase().includes(adminProductQuery) ||
        product.id.toLowerCase().includes(adminProductQuery)
      )
    })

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
    { id: 'games', label: 'Игры', icon: 'gift', badge: games.length },
    { id: 'assortment', label: 'Ассортимент', icon: 'cart' },
    {
      id: 'promos',
      label: 'Скидки и промокоды',
      icon: 'bolt',
      badge: Object.keys(promos).length,
    },
    {
      id: 'reviews',
      label: 'Отзывы',
      icon: 'heart',
    },
    { id: 'ai', label: 'Нейросети', icon: 'sparkles', badge: aiConnections.length },
    { id: 'tables', label: 'Таблицы', icon: 'menu' },
    {
      id: 'keys',
      label: 'Ключи',
      icon: 'key',
      badge: keyStock.filter((entry) => entry.status === 'available').length,
    },
  ]
  // Игры и ассортимент доступны всем сотрудникам: админу, оператору и исполнителю
  const keysTab = adminTabs.find((tab) => tab.id === 'keys')
  const gamesTab = adminTabs.find((tab) => tab.id === 'games')
  const assortmentTab = adminTabs.find((tab) => tab.id === 'assortment')
  const promosTab = adminTabs.find((tab) => tab.id === 'promos')
  const ordersTab = adminTabs.find((tab) => tab.id === 'orders')
  const visibleTabs = isAdmin
    ? adminTabs
    : isBooster
      ? [{ id: 'orders', label: 'Прокачка', icon: 'fire' }, gamesTab, assortmentTab, keysTab]
      : [
          { ...ordersTab, label: 'Заказы', icon: 'clock' },
          gamesTab,
          assortmentTab,
          promosTab,
        ]
  const hasTabs = visibleTabs.length > 0

  // Вкладка из URL может быть недоступна этой роли (например ?tab=promos
  // у оператора) — показываем первую доступную, состояние не трогаем
  const activeTab =
    hasTabs && visibleTabs.some((tab) => tab.id === adminTab) ? adminTab : 'orders'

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
        <div
          className={`container${isAdmin && activeTab === 'tables' ? ' admin-tables-page' : ''}`}
        >
          {hasTabs && (
            <div className="admin-tabs-wrap">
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
                  aria-selected={activeTab === tab.id}
                  aria-controls={`admin-panel-${tab.id}`}
                  className={`type-tab${activeTab === tab.id ? ' active' : ''}`}
                  onClick={() => setAdminTab(tab.id)}
                >
                  <Icon name={tab.icon} size={15} />
                  {tab.label}
                  {tab.badge > 0 && <span>{tab.badge}</span>}
                </button>
              ))}
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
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
                  <EmptyArt variant="gift" />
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
                  <EmptyArt variant="search" />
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
                                    onClick={() => requestChatAiDraft(entry)}
                                    disabled={chatAiBusy || chatReplyPending}
                                  >
                                    <Icon name="sparkles" size={13} />
                                    {chatAiBusy ? 'Придумываем…' : 'Черновик от ИИ'}
                                  </button>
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

          {(isAdmin || isBooster) && activeTab === 'keys' && (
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

              {lowKeyGames.length > 0 && (
                <div className="key-stock-warning">
                  <b>Ключи кончаются:</b>
                  <ul>
                    {lowKeyGames.map(({ game, available }) => (
                      <li key={game.id}>
                        {game.emoji} {game.title} —{' '}
                        {available > 0 ? `осталось ${available} шт.` : 'пул пуст'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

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
                          {game.title} — {availableKeysByGame[game.id] ?? 0} свободно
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

          {isAdmin && activeTab === 'staff' && (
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
                    Вся смена: администраторы, операторы и исполнители. Новый аккаунт сразу
                    сможет войти в центр заказов со своей почтой и паролем
                  </p>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${staffFormOpen ? 'btn-ghost' : 'btn-primary'}`}
                  onClick={() => setStaffFormOpen((open) => !open)}
                >
                  {staffFormOpen ? (
                    'Скрыть форму'
                  ) : (
                    <>
                      <Icon name="plus" size={14} /> Добавить сотрудника
                    </>
                  )}
                </button>
              </div>

              {staffFormOpen && (
                <div className="admin-catalog-grid admin-catalog-grid-single">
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
                </div>
              )}

              <div className="admin-team-block">
                <h3>Все сотрудники ({staff.length})</h3>
                {staff.length > 0 ? (
                  <div className="admin-team">
                    {staff.map((member) => (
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
                          <small>
                            {member.email}
                            {member.title ? ` · ${member.title}` : ''}
                          </small>
                        </div>
                        <span className="step-chip">{staffRoles[member.role]}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="admin-empty-note">
                    Сотрудников пока нет — нажмите «Добавить сотрудника», чтобы создать аккаунт
                  </p>
                )}
                <p className="admin-promo-note">
                  Роль «Администратор» даёт доступ к этому разделу, товарам, промокодам и
                  настройке нейросетей.
                </p>
              </div>
            </section>
          )}

          {activeTab === 'games' && (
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
                <span className="step-chip">{staffRoles[user.role]}</span>
              </div>

              <form
                className="admin-catalog-form countdown-admin-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  handleAiGameGenerate()
                }}
                noValidate
              >
                <h3>Добавление нейросетью</h3>
                <p className="muted">
                  Опишите игру — черновик с описанием, ценами и обоями из Steam заполнит форму
                  добавления, останется проверить и сохранить
                </p>
                <div className="ai-game-generate">
                  <input
                    value={aiGamePrompt}
                    onChange={(event) => setAiGamePrompt(event.target.value)}
                    placeholder="Опишите игру, например: Genshin Impact, кристаллы происхождения"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        handleAiGameGenerate()
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleAiGameGenerate}
                    disabled={aiGameBusy}
                  >
                    {aiGameBusy ? 'Генерируем…' : 'Сгенерировать нейросетью'}
                  </button>
                </div>
                {isAdmin && (
                  <div className="ai-game-delete">
                    <label className="field">
                      <span>Удалить игру из каталога</span>
                      <select
                        className="admin-select"
                        value={aiGameDeleteId}
                        onChange={(event) => {
                          setAiGameDeleteId(event.target.value)
                          setAiGameDeleteArm(false)
                        }}
                      >
                        <option value="">— выберите игру —</option>
                        {games.map((game) => (
                          <option key={game.id} value={game.id}>
                            {game.emoji} {game.title} ({game.id})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className={`btn btn-sm ${aiGameDeleteArm ? 'btn-danger' : 'btn-ghost'}`}
                      onClick={handleAiGameDelete}
                      disabled={gameListBusy || !aiGameDeleteId}
                    >
                      <Icon name="trash" size={14} />
                      {aiGameDeleteArm ? 'Точно удалить' : 'Удалить'}
                    </button>
                  </div>
                )}
              </form>

<div className="admin-catalog-form admin-entity-list">
                <div className="admin-entity-head">
                  <h3>Игры в каталоге ({games.length})</h3>
                    <input
                      className="admin-entity-search"
                      value={gameListQuery}
                      onChange={(event) => setGameListQuery(event.target.value)}
                      placeholder="Поиск игры по названию или id"
                      aria-label="Поиск игры"
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setGameCreateOpen(true)}
                    >
                      <Icon name="plus" size={14} /> Добавить игру
                    </button>
                  </div>
                  {adminGameList.length > 0 ? (
                    <ul className="admin-entity-items">
                      {adminGameList.map((game) => (
                        <li key={game.id} className="admin-entity-item">
                          <div className="admin-entity-info">
                            <b>
                              {game.emoji} {game.title}
                            </b>
                            <small>
                              {game.id} · товаров: {game.products?.length ?? 0} ·{' '}
                              {game.currency}
                            </small>
                          </div>
                          {isAdmin && (
                          <div className="admin-entity-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => startEditGame(game)}
                              disabled={gameListBusy}
                            >
                              <Icon name="eye" size={14} /> Редактировать
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => startDuplicateGame(game)}
                              disabled={gameListBusy}
                            >
                              <Icon name="plus" size={14} /> Дублировать
                            </button>
                            {gameDeleteArm === game.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => removeGame(game)}
                                  disabled={gameListBusy}
                                >
                                  <Icon name="trash" size={14} /> Точно удалить
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setGameDeleteArm(null)}
                                  disabled={gameListBusy}
                                >
                                  Отмена
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setGameDeleteArm(game.id)}
                                disabled={gameListBusy}
                                aria-label={`Удалить игру ${game.title}`}
                              >
                                <Icon name="trash" size={14} /> Удалить
                              </button>
                            )}
                          </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="admin-empty-note">Игры не найдены</p>
                  )}
                </div>

              {isAdmin && (
                <>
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
                </>
              )}
            </section>
          )}

          {activeTab === 'assortment' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-assortment"
              role="tabpanel"
              aria-labelledby="admin-tab-assortment"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Ассортимент</h2>
                  <p className="muted">
                    Новый товар сразу появится на странице выбранной игры
                  </p>
                </div>
                <span className="step-chip">{staffRoles[user.role]}</span>
              </div>

              <div className="admin-catalog-form admin-entity-list">
                <div className="admin-entity-head">
                  <h3>Товары в каталоге ({adminProductList.length})</h3>
                    <input
                      className="admin-entity-search"
                      value={productListQuery}
                      onChange={(event) => setProductListQuery(event.target.value)}
                      placeholder="Поиск по игре, товару или id"
                      aria-label="Поиск товара"
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setProductCreateOpen(true)}
                    >
                      <Icon name="plus" size={14} /> Добавить товар
                    </button>
                  </div>
                  {adminProductList.length > 0 ? (
                    <ul className="admin-entity-items">
                      {adminProductList.map(({ game, product }) => {
                        const armKey = `${game.id}:${product.id}`
                        const title =
                          product.type === 'currency'
                            ? `${product.amount} ${game.currency}`
                            : product.label || product.type
                        return (
                          <li key={armKey} className="admin-entity-item">
                            <div className="admin-entity-info">
                              <b>{title}</b>
                              <small>
                                {game.title} ({game.id}) · {product.type} ·{' '}
                                {formatPrice(product.price)} · {product.id}
                                {product.paused ? ' · продажа приостановлена' : ''}
                              </small>
                            </div>
                            {isAdmin && (
                            <div className="admin-entity-actions">
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => toggleProductPaused(game.id, product)}
                                disabled={productListBusy}
                                aria-label={
                                  product.paused
                                    ? `Возобновить продажу ${title}`
                                    : `Приостановить продажу ${title}`
                                }
                              >
                                <Icon name={product.paused ? 'refresh' : 'lock'} size={14} />{' '}
                                {product.paused ? 'Возобновить продажу' : 'Приостановить продажу'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => startEditProduct(game, product)}
                                disabled={productListBusy}
                              >
                                <Icon name="eye" size={14} /> Редактировать
                              </button>
                              {productDeleteArm === armKey ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => removeProduct(game.id, product)}
                                    disabled={productListBusy}
                                  >
                                    <Icon name="trash" size={14} /> Точно удалить
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setProductDeleteArm(null)}
                                    disabled={productListBusy}
                                  >
                                    Отмена
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setProductDeleteArm(armKey)}
                                  disabled={productListBusy}
                                  aria-label={`Удалить товар ${title}`}
                                >
                                  <Icon name="trash" size={14} /> Удалить
                                </button>
                              )}
                            </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="admin-empty-note">Товары не найдены</p>
                  )}
                </div>
            </section>
          )}

          {isSupportRole(user.role) && activeTab === 'promos' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-promos"
              role="tabpanel"
              aria-labelledby="admin-tab-promos"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Скидки и промокоды</h2>
                  <p className="muted">
                    Скидки уценивают товары игры, промокоды — сумму заказа; для промокодов
                    задаётся минимальная сумма, срок и ссылка активации
                  </p>
                </div>
                <span className="step-chip">{staffRoles[user.role]}</span>
              </div>

              <form
                className="admin-catalog-form countdown-admin-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  applyGameDiscount(discountGameId, Math.max(0, Math.min(70, Number(discountPercent) || 0)))
                }}
                noValidate
              >
                <h3>Скидки на игры</h3>
                <p className="muted">
                  Скидка уценивает все товары игры — базовая цена показывается зачёркнутой
                </p>
                <div className="ai-game-generate">
                  <input
                    value={discountAiPrompt}
                    onChange={(event) => setDiscountAiPrompt(event.target.value)}
                    placeholder="Опишите акцию, например: новогодняя скидка на Cyberpunk"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        requestDiscountSuggestion()
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={requestDiscountSuggestion}
                    disabled={discountAiBusy}
                  >
                    {discountAiBusy ? 'Придумываем…' : 'Предложить нейросетью'}
                  </button>
                </div>
                {discountSuggestion && (
                  <div className="discount-suggestion">
                    <b>
                      {discountSuggestion.emoji} {discountSuggestion.title} — −
                      {discountSuggestion.percent}%
                    </b>
                    {discountSuggestion.comment && <p className="muted">{discountSuggestion.comment}</p>}
                    <div className="admin-chat-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          applyGameDiscount(discountSuggestion.gameId, discountSuggestion.percent)
                        }
                        disabled={discountBusy}
                      >
                        Применить
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setDiscountSuggestion(null)}
                        disabled={discountBusy}
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
                <div className="ai-game-delete">
                  <label className="field">
                    <span>Игра</span>
                    <select
                      className="admin-select"
                      value={discountGameId}
                      onChange={(event) => setDiscountGameId(event.target.value)}
                    >
                      <option value="">— выберите игру —</option>
                      {games.map((game) => (
                        <option key={game.id} value={game.id}>
                          {game.emoji} {game.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Скидка, %</span>
                    <input
                      type="number"
                      min="0"
                      max="70"
                      value={discountPercent}
                      onChange={(event) => setDiscountPercent(event.target.value)}
                      placeholder="30"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      applyGameDiscount(
                        discountGameId,
                        Math.max(0, Math.min(70, Number(discountPercent) || 0)),
                      )
                    }
                    disabled={discountBusy || !discountGameId}
                  >
                    Поставить скидку
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => applyGameDiscount(discountGameId, 0)}
                    disabled={discountBusy || !discountGameId}
                  >
                    Убрать скидку
                  </button>
                </div>
              </form>

              {isAdmin && (
              <div className="admin-catalog-grid">
                <form className="admin-catalog-form" onSubmit={submitPromo} noValidate>
                  <h3>Новый промокод</h3>
                  <div className="ai-game-generate">
                    <input
                      value={promoAiPrompt}
                      onChange={(event) => setPromoAiPrompt(event.target.value)}
                      placeholder="Опишите акцию, например: распродажа к Новому году, 20% до 15 января"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          requestPromoSuggestion()
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={requestPromoSuggestion}
                      disabled={promoAiBusy}
                    >
                      {promoAiBusy ? 'Придумываем…' : 'Придумать промокод'}
                    </button>
                  </div>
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
              )}
            </section>
          )}

          {isAdmin && activeTab === 'reviews' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-reviews"
              role="tabpanel"
              aria-labelledby="admin-tab-reviews"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Отзывы</h2>
                  <p className="muted">
                    Нейросеть проверяет отзыв на спам и оскорбления — скрыть или вернуть на
                    витрину решаете вы
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={loadReviewsModeration}
                  disabled={reviewsBusy}
                >
                  <Icon name="clock" size={14} /> Обновить
                </button>
              </div>

              <div className="admin-catalog-form admin-entity-list">
                <div className="admin-entity-head">
                  <h3>Все отзывы ({reviewsList.length})</h3>
                </div>
                {reviewsList.length === 0 ? (
                  <p className="admin-empty-note">
                    {reviewsBusy ? 'Загружаем…' : 'Отзывов пока нет'}
                  </p>
                ) : (
                  <ul className="admin-entity-items">
                    {reviewsList.map((review) => {
                      const verdict = reviewVerdicts[review.id]
                      const verdictLabel =
                        verdict?.verdict === 'ok'
                          ? 'Можно публиковать'
                          : verdict?.verdict === 'spam'
                            ? 'Спам'
                            : verdict?.verdict === 'abuse'
                              ? 'Оскорбления'
                              : null
                      return (
                        <li
                          key={review.id}
                          className={`admin-entity-item${review.hidden ? ' is-hidden-review' : ''}`}
                        >
                          <div className="admin-entity-info">
                            <b>
                              {'★'.repeat(review.rating)} {review.author}
                            </b>
                            <small>
                              {review.orderId ? `заказ ${review.orderId}` : 'витринный'} ·{' '}
                              {formatDate(review.createdAt)}
                              {review.hidden ? ' · скрыт' : ''}
                            </small>
                            <p className="admin-review-text">{review.text}</p>
                            {verdict && (
                              <small
                                className={`admin-review-verdict${
                                  verdict.verdict !== 'ok' ? ' is-bad' : ''
                                }`}
                              >
                                Нейросеть: {verdictLabel}
                                {verdict.reason ? ` — ${verdict.reason}` : ''}
                              </small>
                            )}
                          </div>
                          <div className="admin-entity-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleReviewCheck(review)}
                              disabled={reviewCheckBusy === review.id}
                            >
                              <Icon name="sparkles" size={14} />
                              {reviewCheckBusy === review.id ? 'Проверяем…' : 'Проверить ИИ'}
                            </button>
                            {review.hidden ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleReviewHidden(review, false)}
                                disabled={reviewsBusy}
                              >
                                <Icon name="eye" size={14} /> Вернуть
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleReviewHidden(review, true)}
                                disabled={reviewsBusy}
                              >
                                <Icon name="close" size={14} /> Скрыть
                              </button>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </section>
          )}

          {isAdmin && activeTab === 'ai' && (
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
                          {connection.isActive && (
                            <div className="admin-ai-prompt">
                              {aiKeyEdit === connection.id ? (
                                <>
                                  <label className={`field${aiKeyError ? ' has-error' : ''}`}>
                                    <span>Новый API-ключ</span>
                                    <input
                                      type="password"
                                      value={aiKeyDraft}
                                      onChange={(event) => {
                                        setAiKeyDraft(event.target.value)
                                        setAiKeyError('')
                                      }}
                                      placeholder="sk-…"
                                      maxLength={512}
                                      autoComplete="new-password"
                                      autoFocus
                                    />
                                    {aiKeyError && (
                                      <small className="field-error">{aiKeyError}</small>
                                    )}
                                  </label>
                                  <div className="admin-ai-prompt-actions">
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => saveAiKey(connection)}
                                      disabled={aiBusy}
                                    >
                                      <Icon name="check" size={14} /> Сохранить ключ
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={cancelAiKey}
                                      disabled={aiBusy}
                                    >
                                      Отмена
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => openAiKey(connection)}
                                  disabled={aiBusy}
                                >
                                  <Icon name="shield" size={14} /> Сменить API-ключ
                                </button>
                              )}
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

          {isAdmin && activeTab === 'tables' && (
            <section
              className="panel admin-catalog-panel admin-tab-panel"
              id="admin-panel-tables"
              role="tabpanel"
              aria-labelledby="admin-tab-tables"
            >
              <div className="panel-head compact">
                <div>
                  <h2>Таблицы базы данных</h2>
                  <p className="muted">
                    Просмотр таблиц сайта: заказы, сотрудники и пользователи, товары, игры и
                    другие. Секретные поля (пароли, токены, ключи API) скрыты.
                  </p>
                </div>
                <span className="step-chip">Admin</span>
              </div>

              {dbTablesError ? <p className="admin-empty-note">{dbTablesError}</p> : null}

              <div className="admin-tables-layout">
                <div className="admin-tables-list" role="tablist" aria-label="Таблицы БД">
                  {dbTables.map((table) => (
                    <button
                      key={table.id}
                      type="button"
                      role="tab"
                      aria-selected={dbTableId === table.id}
                      className={`admin-tables-btn${dbTableId === table.id ? ' active' : ''}`}
                      onClick={() => {
                        setDbTableId(table.id)
                        setDbRecord(null)
                        resetDbFilters()
                      }}
                    >
                      <span>{table.label}</span>
                      <small>{table.id}</small>
                    </button>
                  ))}
                  {dbTablesBusy && dbTables.length === 0 ? (
                    <p className="admin-empty-note">Загружаем таблицы…</p>
                  ) : null}
                </div>

                <div className="admin-table-panel">
                  {dbTableData ? (
                    <>
                      <div className="admin-table-meta">
                        <b>{dbTableData.label}</b>
                        <span>
                          {dbTableData.id} · строк: {dbTableData.total}
                          {dbTableData.total > dbTableData.rows.length
                            ? ` (показано ${dbTableData.rows.length})`
                            : ''}
                          {dbRows.length !== dbTableData.rows.length
                            ? ` · найдено: ${dbRows.length}`
                            : ''}
                          {' · '}нажмите на строку для подробностей
                        </span>
                      </div>

                      <div className="admin-table-toolbar">
                        <label className="admin-table-search">
                          <Icon name="search" size={15} />
                          <input
                            value={dbSearch}
                            onChange={(event) => setDbSearch(event.target.value)}
                            placeholder="Поиск по всем столбцам"
                            aria-label="Поиск по таблице"
                          />
                        </label>

                        <div className="admin-table-columns-wrap">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setDbColumnsOpen((open) => !open)}
                            aria-expanded={dbColumnsOpen}
                          >
                            <Icon name="filter" size={14} /> Столбцы (
                            {dbVisibleColumns.length}/{dbColumns.length})
                          </button>
                          {dbColumnsOpen && (
                            <div
                              className="admin-table-columns"
                              role="group"
                              aria-label="Отображаемые столбцы"
                            >
                              <div className="admin-table-columns-head">
                                <b>Отображаемые столбцы</b>
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() => setDbHiddenColumns([])}
                                >
                                  Показать все
                                </button>
                              </div>
                              <div className="admin-table-columns-list">
                                {dbColumns.map((column) => {
                                  const checked = !dbHiddenColumns.includes(column)
                                  return (
                                    <label key={column} className="admin-table-column-option">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleDbColumn(column)}
                                        disabled={checked && dbVisibleColumns.length <= 1}
                                      />
                                      <span>{column}</span>
                                    </label>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {dbHasActiveFilters && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={resetDbFilters}
                          >
                            <Icon name="refresh" size={14} /> Сбросить
                          </button>
                        )}
                      </div>

                      {dbDateColumns.length > 0 && (
                        <div className="admin-table-date-filter">
                          <span>Дата:</span>
                          <select
                            value={dbActiveDateColumn}
                            onChange={(event) => setDbDateColumn(event.target.value)}
                            aria-label="Столбец даты"
                          >
                            {dbDateColumns.map((column) => (
                              <option key={column} value={column}>
                                {column}
                              </option>
                            ))}
                          </select>
                          <input
                            type="date"
                            value={dbDateFrom}
                            onChange={(event) => setDbDateFrom(event.target.value)}
                            aria-label="Дата с"
                            title="С даты"
                          />
                          <span>—</span>
                          <input
                            type="date"
                            value={dbDateTo}
                            onChange={(event) => setDbDateTo(event.target.value)}
                            aria-label="Дата по"
                            title="По дату"
                          />
                        </div>
                      )}

                      <div className="admin-table-wrap">
                        {dbVisibleColumns.length > 0 ? (
                          <table className="admin-table">
                            <thead>
                              <tr>
                                {dbVisibleColumns.map((column) => (
                                  <th key={column}>
                                    <button
                                      type="button"
                                      className={`admin-table-sort${
                                        dbSort?.column === column ? ' active' : ''
                                      }`}
                                      onClick={() => toggleDbSort(column)}
                                      title="Сортировать"
                                      aria-label={`Сортировать по столбцу ${column}`}
                                    >
                                      {column}
                                      <span aria-hidden="true">
                                        {dbSort?.column === column
                                          ? dbSort.dir === 'asc'
                                            ? '↑'
                                            : '↓'
                                          : '↕'}
                                      </span>
                                    </button>
                                  </th>
                                ))}
                              </tr>
                              <tr className="admin-table-filters">
                                {dbVisibleColumns.map((column) => (
                                  <th key={column}>
                                    <input
                                      value={dbColumnFilters[column] ?? ''}
                                      onChange={(event) =>
                                        setDbColumnFilters((prev) => ({
                                          ...prev,
                                          [column]: event.target.value,
                                        }))
                                      }
                                      placeholder="Фильтр"
                                      aria-label={`Фильтр по столбцу ${column}`}
                                    />
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {dbRows.length > 0 ? (
                                dbRows.map((row, rowIndex) => (
                                  <tr
                                    key={rowIndex}
                                    className="admin-table-row"
                                    tabIndex={0}
                                    onClick={() =>
                                      setDbRecord({
                                        id: dbTableData.id,
                                        label: dbTableData.label,
                                        columns: dbTableData.columns,
                                        row,
                                      })
                                    }
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault()
                                        setDbRecord({
                                          id: dbTableData.id,
                                          label: dbTableData.label,
                                          columns: dbTableData.columns,
                                          row,
                                        })
                                      }
                                    }}
                                  >
                                    {dbVisibleColumns.map((column) => {
                                      const index = dbColumns.indexOf(column)
                                      return (
                                        <td key={column}>{formatDbCell(row[index])}</td>
                                      )
                                    })}
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={dbVisibleColumns.length}>
                                    {dbTableData.rows.length > 0
                                      ? 'Ничего не найдено'
                                      : 'Таблица пуста'}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        ) : (
                          <p className="admin-empty-note">Нет выбранных столбцов</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="admin-empty-note">
                      {dbTablesBusy ? 'Загружаем данные…' : 'Выберите таблицу'}
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </section>

      {gameCreateOpen && (
        <div
          className="order-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-label="Новая игра"
        >
          <button
            type="button"
            className="drawer-overlay"
            onClick={() => setGameCreateOpen(false)}
            aria-label="Закрыть добавление игры"
          />
          <form className="order-modal admin-edit-modal" onSubmit={submitGame} noValidate>
            <header className="order-modal-head">
              <div className="order-modal-title">
                <b>Новая игра</b>
                <span>Игра и первый товар</span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => setGameCreateOpen(false)}
                aria-label="Закрыть"
              >
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="order-modal-body">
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

                    <div className="field">
                      <span>Обои игры</span>
                      <ImageDropzone
                        value={gameForm.wallpaper}
                        onPick={handleGameWallpaper}
                        onClear={clearGameWallpaper}
                        label="Загрузить обои"
                        hint="Фон страницы игры — можно перетащить файл, сжимается автоматически"
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleGameSteamWallpaper}
                        disabled={steamWallBusy}
                      >
                        <Icon name="sparkles" size={14} />
                        {steamWallBusy ? 'Ищем в Steam…' : 'Найти обои в Steam'}
                      </button>
                      {gameForm.wallpaper && (
                        <div className="focus-row">
                          <small>Какая часть обоев важнее:</small>
                          <WallpaperFocusPicker
                            value={gameForm.wallpaperFocus}
                            onChange={(pos) => updateGameField('wallpaperFocus', pos)}
                          />
                        </div>
                      )}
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
                      <small>У игр с типом «Валюта» дополнительно указывается название и количество валюты</small>
                    </label>

                    {gameForm.firstType === 'currency' ? (
                      <>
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
                      </>
                    ) : (
                      <>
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
                        {gameForm.firstType === 'key' ? (
                          <label className="field">
                            <span>CD-ключи</span>
                            <textarea
                              rows={5}
                              value={gameForm.firstKeys}
                              onChange={(event) => updateGameField('firstKeys', event.target.value)}
                              placeholder={'STEAM-XXXXX-XXXXX\nSTEAM-YYYYY-YYYYY'}
                              maxLength={50000}
                              disabled={gameBusy}
                            />
                            <small>
                              Необязательно: ключи можно загрузить и позже на вкладке «Ключи». По
                              одному в строке или через запятую — они сразу попадут в пул игры.
                            </small>
                          </label>
                        ) : null}
                      </>
                    )}

                    <div className={`field${gameErrors.genres ? ' has-error' : ''}`}>
                      <span>Жанры *</span>
                      <div className="admin-genre-options" role="group" aria-label="Жанры игры">
                        {createGenreOptions.map((genre) => {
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
                              <span
                                className={`genre-delete${genreDeleteArm === genre ? ' armed' : ''}`}
                                role="button"
                                tabIndex={0}
                                title="Удалить жанр из каталога (у всех игр)"
                                aria-label={`Удалить жанр ${genre} из каталога`}
                                onClick={(event) => {
                                  event.preventDefault()
                                  event.stopPropagation()
                                  handleGenreDelete(genre)
                                }}
                              >
                                {genreDeleteArm === genre ? '?' : <Icon name="close" size={9} />}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <div className="admin-genre-custom">
                        <input
                          value={gameGenreDraft}
                          onChange={(event) => {
                            setGameGenreDraft(event.target.value)
                            setGameGenreFound(null)
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              findGameGenre()
                            }
                          }}
                          placeholder="Свой жанр — впишите и нажмите «Найти»"
                          maxLength={40}
                          aria-label="Свой жанр"
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={findGameGenre}
                          disabled={!gameGenreDraft.trim()}
                        >
                          Найти
                        </button>
                      </div>
                      {gameGenreFound && (
                        <div className="admin-genre-found">
                          {gameGenreFound.exact ? (
                            <small>
                              У вас уже есть жанр «{gameGenreFound.exact}» — выберите его кнопкой выше
                            </small>
                          ) : gameGenreFound.similar.length ? (
                            <>
                              <small>Похожие жанры:</small>
                              {gameGenreFound.similar.map((genre) => (
                                <button
                                  key={genre}
                                  type="button"
                                  className="admin-genre-option"
                                  onClick={() => toggleGameGenre(genre)}
                                >
                                  {genre}
                                </button>
                              ))}
                            </>
                          ) : (
                            <>
                              <small>Похожего жанра нет — рекомендуем добавить</small>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => addGameGenre(gameGenreFound.value)}
                              >
                                Добавить «{gameGenreFound.value}»
                              </button>
                            </>
                          )}
                        </div>
                      )}
                      {gameErrors.genres ? (
                        <small className="field-error">{gameErrors.genres}</small>
                      ) : (
                        <small>Можно выбрать несколько или вписать свой жанр — он сохранится в каталоге</small>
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

                    <div className="field">
                      <span>Платформы</span>
                      <div className="admin-genre-options" role="group" aria-label="Платформы игры">
                        {gamePlatforms.map((platform) => {
                          const active = gameForm.platforms.includes(platform)
                          return (
                            <button
                              key={platform}
                              type="button"
                              aria-pressed={active}
                              className={`admin-genre-option${active ? ' active' : ''}`}
                              onClick={() => toggleGamePlatform(platform)}
                            >
                              {platform}
                            </button>
                          )
                        })}
                      </div>
                      <small>Можно выбрать несколько — на странице игры они перечислятся через точку</small>
                    </div>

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
              <div className="admin-ai-prompt-actions">
                <button type="submit" className="btn btn-primary" disabled={gameBusy}>
                  <Icon name="plus" size={14} />{' '}
                  {gameBusy ? 'Добавляем…' : 'Добавить игру'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setGameCreateOpen(false)}
                  disabled={gameBusy}
                >
                  Отмена
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {gameEdit && (
        <div
          className="order-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-label={`Редактирование игры ${gameEdit.id}`}
        >
          <button
            type="button"
            className="drawer-overlay"
            onClick={closeGameEdit}
            aria-label="Закрыть редактирование игры"
          />
          <form className="order-modal admin-edit-modal" onSubmit={saveGameEdit} noValidate>
            <header className="order-modal-head">
              <div className="order-modal-title">
                <b>Редактирование игры</b>
                <span>{gameEdit.id}</span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={closeGameEdit}
                aria-label="Закрыть"
              >
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="order-modal-body">
              <div className="form-grid">
                <label className={`field${gameEditErrors.title ? ' has-error' : ''}`}>
                  <span>Название игры *</span>
                  <input
                    value={gameEdit.form.title}
                    onChange={(event) => updateGameEditField('title', event.target.value)}
                  />
                  {gameEditErrors.title ? (
                    <small className="field-error">{gameEditErrors.title}</small>
                  ) : null}
                </label>

                <label className="field">
                  <span>Эмодзи-иконка</span>
                  <input
                    value={gameEdit.form.emoji}
                    onChange={(event) => updateGameEditField('emoji', event.target.value)}
                  />
                </label>

                <label className={`field${gameEditErrors.currency ? ' has-error' : ''}`}>
                  <span>Валюта *</span>
                  <input
                    value={gameEdit.form.currency}
                    onChange={(event) => updateGameEditField('currency', event.target.value)}
                  />
                  {gameEditErrors.currency ? (
                    <small className="field-error">{gameEditErrors.currency}</small>
                  ) : null}
                </label>

                <div className={`field${gameEditErrors.genres ? ' has-error' : ''}`}>
                  <span>Жанры *</span>
                  <div className="admin-genre-options" role="group" aria-label="Жанры игры">
                    {editGenreOptions.map((genre) => {
                      const active = gameEdit.form.genres.includes(genre)
                      return (
                        <button
                          key={genre}
                          type="button"
                          aria-pressed={active}
                          className={`admin-genre-option${active ? ' active' : ''}`}
                          onClick={() => toggleGameEditGenre(genre)}
                        >
                          {genre}
                        </button>
                      )
                    })}
                  </div>
                  <div className="admin-genre-custom">
                    <input
                      value={gameEditGenreDraft}
                      onChange={(event) => setGameEditGenreDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          addGameEditGenre()
                        }
                      }}
                      placeholder="Свой жанр — впишите и нажмите «Добавить»"
                      maxLength={40}
                      aria-label="Свой жанр"
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={addGameEditGenre}
                      disabled={!gameEditGenreDraft.trim()}
                    >
                      Добавить
                    </button>
                  </div>
                  {gameEditErrors.genres ? (
                    <small className="field-error">{gameEditErrors.genres}</small>
                  ) : (
                    <small>Новый жанр сохранится в игре и появится в общем списке жанров</small>
                  )}
                </div>

                <label className={`field${gameEditErrors.releaseYear ? ' has-error' : ''}`}>
                  <span>Год выхода</span>
                  <input
                    type="number"
                    min="1970"
                    max="2100"
                    value={gameEdit.form.releaseYear}
                    onChange={(event) => updateGameEditField('releaseYear', event.target.value)}
                  />
                  {gameEditErrors.releaseYear ? (
                    <small className="field-error">{gameEditErrors.releaseYear}</small>
                  ) : null}
                </label>

                <label className="field">
                  <span>Статус релиза</span>
                  <select
                    className="admin-select"
                    value={gameEdit.form.releaseStatus}
                    onChange={(event) =>
                      updateGameEditField('releaseStatus', event.target.value)
                    }
                  >
                    <option value="released">Игра вышла</option>
                    <option value="preorder">Предзаказ — ещё не вышла</option>
                  </select>
                </label>

                <label className="field">
                  <span>Платформы</span>
                  <input
                    value={gameEdit.form.platform}
                    onChange={(event) => updateGameEditField('platform', event.target.value)}
                  />
                </label>

                <div className="field">
                  <span>Цвета акцента</span>
                  <div className="admin-color-row">
                    <input
                      type="color"
                      value={gameEdit.form.accentA}
                      onChange={(event) => updateGameEditField('accentA', event.target.value)}
                      aria-label="Первый цвет акцента"
                    />
                    <input
                      type="color"
                      value={gameEdit.form.accentB}
                      onChange={(event) => updateGameEditField('accentB', event.target.value)}
                      aria-label="Второй цвет акцента"
                    />
                  </div>
                </div>

                <label className="field promo-label-wide">
                  <span>Описание</span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={gameEdit.form.description}
                    onChange={(event) => updateGameEditField('description', event.target.value)}
                  />
                </label>

                <div className="ai-improve-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleGameEditImproveTexts()}
                    disabled={gameAiBusy}
                  >
                    <Icon name="sparkles" size={13} />
                    {gameAiBusy ? 'Придумываем…' : 'Улучшить тексты нейросетью'}
                  </button>
                  <small className="muted">
                    Описание и особенности перепишутся — правьте и сохраняйте
                  </small>
                </div>

                <label className="field promo-label-wide">
                  <span>Особенности — по одной в строке</span>
                  <textarea
                    rows={3}
                    value={gameEdit.form.features}
                    onChange={(event) => updateGameEditField('features', event.target.value)}
                  />
                </label>

                <div className="field promo-label-wide">
                  <span>Обои игры</span>
                  <ImageDropzone
                    value={gameEdit.form.wallpaper}
                    onPick={handleGameEditWallpaper}
                    onClear={() => updateGameEditField('wallpaper', '')}
                    label="Загрузить обои"
                    hint="Фон страницы игры — можно перетащить файл, сжимается автоматически"
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleGameEditSteamWallpaper}
                    disabled={steamWallBusy}
                  >
                    <Icon name="sparkles" size={14} />
                    {steamWallBusy ? 'Ищем в Steam…' : 'Найти обои в Steam'}
                  </button>
                  {gameEdit.form.wallpaper && (
                    <div className="focus-row">
                      <small>Какая часть обоев важнее:</small>
                      <WallpaperFocusPicker
                        value={gameEdit.form.wallpaperFocus}
                        onChange={(pos) => updateGameEditField('wallpaperFocus', pos)}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="field promo-label-wide admin-dlc-section">
                <span>Дополнения (DLC)</span>
                {gameEditDlcList.length > 0 ? (
                  <ul className="admin-dlc-list">
                    {gameEditDlcList.map((product) => (
                      <li key={product.id} className="admin-dlc-item">
                        <div className="admin-dlc-info">
                          <b>{product.label}</b>
                          <small>
                            {formatPrice(product.price)}
                            {product.oldPrice ? ` · было ${formatPrice(product.oldPrice)}` : ''}
                          </small>
                        </div>
                        {gameEditDlcDeleteArm === product.id ? (
                          <span className="admin-dlc-actions">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => removeGameEditDlc(product)}
                              disabled={gameEditDlcBusy}
                            >
                              <Icon name="trash" size={14} /> Удалить
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setGameEditDlcDeleteArm(null)}
                              disabled={gameEditDlcBusy}
                            >
                              Отмена
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setGameEditDlcDeleteArm(product.id)}
                            disabled={gameEditDlcBusy}
                            aria-label={`Удалить дополнение ${product.label}`}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <small>Дополнений пока нет — добавьте первое ниже</small>
                )}
                <div className="admin-dlc-add">
                  <label className={`field${gameEditDlcErrors.label ? ' has-error' : ''}`}>
                    <span>Название *</span>
                    <input
                      value={gameEditDlcDraft.label}
                      onChange={(event) => updateGameEditDlcField('label', event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          addGameEditDlc()
                        }
                      }}
                      placeholder="Shadow of the Erdtree"
                    />
                    {gameEditDlcErrors.label ? (
                      <small className="field-error">{gameEditDlcErrors.label}</small>
                    ) : null}
                  </label>
                  <label className={`field${gameEditDlcErrors.price ? ' has-error' : ''}`}>
                    <span>Цена, ₽ *</span>
                    <input
                      type="number"
                      min="1"
                      value={gameEditDlcDraft.price}
                      onChange={(event) => updateGameEditDlcField('price', event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          addGameEditDlc()
                        }
                      }}
                      placeholder="1799"
                    />
                    {gameEditDlcErrors.price ? (
                      <small className="field-error">{gameEditDlcErrors.price}</small>
                    ) : null}
                  </label>
                  <label className={`field${gameEditDlcErrors.oldPrice ? ' has-error' : ''}`}>
                    <span>Старая цена, ₽</span>
                    <input
                      type="number"
                      min="1"
                      value={gameEditDlcDraft.oldPrice}
                      onChange={(event) => updateGameEditDlcField('oldPrice', event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          addGameEditDlc()
                        }
                      }}
                      placeholder="2199"
                    />
                    {gameEditDlcErrors.oldPrice ? (
                      <small className="field-error">{gameEditDlcErrors.oldPrice}</small>
                    ) : (
                      <small>Для зачёркнутой цены — необязательно</small>
                    )}
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={addGameEditDlc}
                    disabled={gameEditDlcBusy}
                  >
                    <Icon name="plus" size={14} />{' '}
                    {gameEditDlcBusy ? 'Добавляем…' : 'Добавить DLC'}
                  </button>
                </div>
                {!Object.values(gameEditDlcErrors).some(Boolean) && (
                  <small>Появится в категории «Дополнения (DLC)» на странице игры и в каталоге</small>
                )}
              </div>

              <div className="admin-ai-prompt-actions">
                <button type="submit" className="btn btn-primary" disabled={gameListBusy}>
                  <Icon name="check" size={14} />{' '}
                  {gameListBusy ? 'Сохраняем…' : 'Сохранить игру'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={closeGameEdit}
                  disabled={gameListBusy}
                >
                  Отмена
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {productCreateOpen && (
        <div
          className="order-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-label="Новый товар"
        >
          <button
            type="button"
            className="drawer-overlay"
            onClick={() => setProductCreateOpen(false)}
            aria-label="Закрыть добавление товара"
          />
          <form className="order-modal admin-edit-modal" onSubmit={submitProduct} noValidate>
            <header className="order-modal-head">
              <div className="order-modal-title">
                <b>Новый товар</b>
                <span>Появится на странице выбранной игры</span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => setProductCreateOpen(false)}
                aria-label="Закрыть"
              >
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="order-modal-body">
                  <div className="form-grid">
                    <div className={`field${productErrors.gameId ? ' has-error' : ''}`}>
                      <label htmlFor="product-game-search">Игра *</label>
                      <div className="product-game-combo">
                        <input
                          id="product-game-search"
                          value={productGameSearch}
                          onChange={(event) => handleProductGameInput(event.target.value)}
                          onFocus={() => setProductGameOpen(true)}
                          onBlur={() => setProductGameOpen(false)}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') setProductGameOpen(false)
                          }}
                          placeholder="Начните вводить название игры"
                          autoComplete="off"
                          role="combobox"
                          aria-expanded={productGameOpen}
                          aria-controls="product-game-list"
                          aria-autocomplete="list"
                        />
                        {productGameOpen && (
                          <ul id="product-game-list" className="product-game-list" role="listbox">
                            {filteredProductGames.length > 0 ? (
                              filteredProductGames.map((game) => (
                                <li key={game.id}>
                                  <button
                                    type="button"
                                    role="option"
                                    aria-selected={productForm.gameId === game.id}
                                    className={productForm.gameId === game.id ? 'active' : ''}
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => selectProductGame(game)}
                                  >
                                    {game.title}
                                  </button>
                                </li>
                              ))
                            ) : (
                              <li className="product-game-empty">Игра не найдена</li>
                            )}
                          </ul>
                        )}
                      </div>
                      {productErrors.gameId ? (
                        <small className="field-error">{productErrors.gameId}</small>
                      ) : (
                        <small>Начните вводить название — список отфильтруется</small>
                      )}
                    </div>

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
                                  : productForm.type === 'dlc'
                                    ? 'Дополнение «Shadow of the Erdtree»'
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
              <div className="admin-ai-prompt-actions">
                <button type="submit" className="btn btn-primary" disabled={productBusy}>
                  <Icon name="plus" size={14} />{' '}
                  {productBusy ? 'Добавляем…' : 'Добавить товар'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setProductCreateOpen(false)}
                  disabled={productBusy}
                >
                  Отмена
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {productEdit && (
        <div
          className="order-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-label={`Редактирование товара ${productEdit.productId}`}
        >
          <button
            type="button"
            className="drawer-overlay"
            onClick={() => setProductEdit(null)}
            aria-label="Закрыть редактирование товара"
          />
          <form className="order-modal admin-edit-modal" onSubmit={saveProductEdit} noValidate>
            <header className="order-modal-head">
              <div className="order-modal-title">
                <b>Редактирование товара</b>
                <span>
                  {productEdit.gameTitle} · {productEdit.productId}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => setProductEdit(null)}
                aria-label="Закрыть"
              >
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="order-modal-body">
              <div className="form-grid">
                <label className="field">
                  <span>Тип товара</span>
                  <select
                    className="admin-select"
                    value={productEdit.form.type}
                    onChange={(event) =>
                      updateProductEditField('type', event.target.value)
                    }
                  >
                    {productTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </label>

                {productEdit.form.type === 'currency' ? (
                  <>
                    <label
                      className={`field${productEditErrors.amount ? ' has-error' : ''}`}
                    >
                      <span>Количество валюты *</span>
                      <input
                        type="number"
                        min="1"
                        value={productEdit.form.amount}
                        onChange={(event) =>
                          updateProductEditField('amount', event.target.value)
                        }
                      />
                      {productEditErrors.amount ? (
                        <small className="field-error">{productEditErrors.amount}</small>
                      ) : null}
                    </label>
                    <label className="field">
                      <span>Бонус</span>
                      <input
                        type="number"
                        min="0"
                        value={productEdit.form.bonus}
                        onChange={(event) =>
                          updateProductEditField('bonus', event.target.value)
                        }
                      />
                    </label>
                  </>
                ) : (
                  <label
                    className={`field${productEditErrors.label ? ' has-error' : ''}`}
                  >
                    <span>Название *</span>
                    <input
                      value={productEdit.form.label}
                      onChange={(event) =>
                        updateProductEditField('label', event.target.value)
                      }
                    />
                    {productEditErrors.label ? (
                      <small className="field-error">{productEditErrors.label}</small>
                    ) : null}
                  </label>
                )}

                <label className={`field${productEditErrors.price ? ' has-error' : ''}`}>
                  <span>Цена, ₽ *</span>
                  <input
                    type="number"
                    min="1"
                    value={productEdit.form.price}
                    onChange={(event) =>
                      updateProductEditField('price', event.target.value)
                    }
                  />
                  {productEditErrors.price ? (
                    <small className="field-error">{productEditErrors.price}</small>
                  ) : null}
                </label>

                <label className={`field${productEditErrors.oldPrice ? ' has-error' : ''}`}>
                  <span>Старая цена, ₽</span>
                  <input
                    type="number"
                    min="1"
                    value={productEdit.form.oldPrice}
                    onChange={(event) =>
                      updateProductEditField('oldPrice', event.target.value)
                    }
                  />
                  {productEditErrors.oldPrice ? (
                    <small className="field-error">{productEditErrors.oldPrice}</small>
                  ) : null}
                </label>

                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={productEdit.form.popular}
                    onChange={(event) =>
                      updateProductEditField('popular', event.target.checked)
                    }
                  />
                  <span>Отметить как популярный</span>
                </label>

                <label className="check-field promo-label-wide">
                  <input
                    type="checkbox"
                    checked={productEdit.form.paused}
                    onChange={(event) =>
                      updateProductEditField('paused', event.target.checked)
                    }
                  />
                  <span>
                    Приостановить продажу — товар останется в каталоге, но купить его
                    будет нельзя
                  </span>
                </label>
              </div>
              <div className="admin-ai-prompt-actions">
                <button type="submit" className="btn btn-primary" disabled={productListBusy}>
                  <Icon name="check" size={14} />{' '}
                  {productListBusy ? 'Сохраняем…' : 'Сохранить товар'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setProductEdit(null)}
                  disabled={productListBusy}
                >
                  Отмена
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {dbRecord && (
        <div
          className="order-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-label={`Запись таблицы ${dbRecord.id}`}
        >
          <button
            type="button"
            className="drawer-overlay"
            onClick={() => setDbRecord(null)}
            aria-label="Закрыть подробности записи"
          />
          <div className="order-modal db-record-modal">
            <header className="order-modal-head">
              <div className="order-modal-title">
                <b>{dbRecord.label}</b>
                <span>{dbRecord.id}</span>
              </div>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => setDbRecord(null)}
                aria-label="Закрыть"
              >
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="order-modal-body">
              <dl className="db-record-list">
                {dbRecord.columns.map((column, index) => (
                  <div key={column}>
                    <dt>{column}</dt>
                    <dd>{formatDbCell(dbRecord.row[index])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
