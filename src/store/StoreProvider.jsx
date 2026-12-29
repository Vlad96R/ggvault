import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { games as staticGames, promoCodes } from '../data/games.js'
import { isStaffRole } from '../data/staff.js'
import { emailPattern, createId, normalizeEmail } from '../utils/auth.js'
import { notifyOrderDelivered } from '../utils/notifications.js'
import { isPromoExpired, promoPercent } from '../utils/promo.js'
import { StoreContext } from './context.js'

// Живое обновление: каталог и заказы перечитываются, пока вкладка открыта
const CATALOG_SYNC_MS = 20_000
// Заказы, возвраты и статусы — каждые 5 секунд: клиент и оператор видят
// изменения друг друга почти сразу
const ORDERS_SYNC_MS = 5_000
// Чат: опрос идёт только пока есть неотвеченное обращение — не всегда
const CHAT_SYNC_MS = 5_000

// Гость опознаётся по id в localStorage: чат доступен без входа в аккаунт,
// и оператору нужно знать, кому возвращать ответ
const guestId = () => {
  const stored = readStorage('ggvault.guest', null)
  if (stored) return stored
  const created = createId()
  writeStorage('ggvault.guest', created)
  return created
}

// Подпись списка заказов: код, время изменения и статус меняются при любой
// правке на сервере — по ней понимаем, нужна ли перерисовка страниц
const ordersSignature = (list) =>
  list.map((order) => `${order.id}:${order.updatedAt}:${order.status}`).join('|')

const readStorage = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore quota / privacy mode errors */
  }
}

// FastAPI отдаёт detail объектом для своих ошибок и массивом для ошибок валидации —
// без этой развилки любой 422 выглядел как «сервер недоступен».
const describeError = (data, status) => {
  const detail = data?.detail
  if (typeof detail === 'string' && detail) return detail
  if (detail && typeof detail.message === 'string') return detail.message
  if (Array.isArray(detail) && detail.length > 0) {
    return 'Сервер не принял данные запроса — обновите страницу и попробуйте снова'
  }
  if (status >= 500) return 'Сервер временно недоступен, попробуйте позже'
  return 'Не удалось выполнить запрос, попробуйте ещё раз'
}

// Обычным запросам хватает 15 секунд; запрос к нейросети ждёт внешний API,
// поэтому для него таймаут длиннее.
const DEFAULT_TIMEOUT_MS = 15_000
const AI_TIMEOUT_MS = 60_000

const request = async (path, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) => {
  const token = readStorage('ggvault.token', null)
  // Зависший прокси не отвечает вообще (например, бэкенд не запущен) —
  // прерываем fetch по таймауту, иначе промис не резолвится никогда.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch {
    const error = new Error('Нет связи с сервером — проверьте, запущен ли бэкенд')
    error.status = 0
    throw error
  } finally {
    clearTimeout(timeout)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = Array.isArray(data?.detail) ? {} : (data?.detail ?? {})
    const error = new Error(describeError(data, response.status))
    error.status = response.status
    error.field = detail.field
    throw error
  }
  return data
}

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(() => readStorage('ggvault.cart', []))
  const [orders, setOrders] = useState([])
  // Избранные игры: список id с сервера, доступны только авторизованному
  const [favorites, setFavorites] = useState([])
  const [favoritesLoaded, setFavoritesLoaded] = useState(false)
  const [appliedPromo, setAppliedPromo] = useState(() => readStorage('ggvault.promo', null))
  // Промокоды: статичные как старт, затем догружаются с сервера —
  // добавленные админом появляются без пересборки фронта
  const [promos, setPromos] = useState(promoCodes)
  const [promosLoaded, setPromosLoaded] = useState(false)
  // Подключения к нейросетям: видны и управляются только администратором
  const [aiConnections, setAiConnections] = useState([])
  const [aiConnectionsLoaded, setAiConnectionsLoaded] = useState(false)
  // Пул CD-ключей по играм: пополняют исполнители и администратор
  const [keyStock, setKeyStock] = useState([])
  // Отзывы покупателей с сервера — показываются на главной странице
  const [reviews, setReviews] = useState([])
  const [reviewsTotal, setReviewsTotal] = useState(0)
  // Каталог игр и товаров: живёт в БД на сервере, статика — стартовое значение
  const [games, setGames] = useState(staticGames)
  // Баннер отсчёта: администратор выбирает игру и дату релиза на главной
  const [countdown, setCountdown] = useState({ game: null, releaseAt: null })
  const [user, setUser] = useState(() => readStorage('ggvault.user', null))
  const [staff, setStaff] = useState([])
  const [paymentMethods, setPaymentMethods] = useState([])
  const [theme, setTheme] = useState(() => readStorage('ggvault.theme', 'dark'))
  const [toasts, setToasts] = useState([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatUnread, setChatUnread] = useState(0)
  // Время последней синхронизации — показываем в индикаторах «обновлено в …»
  const [catalogSyncedAt, setCatalogSyncedAt] = useState(null)
  const [ordersSyncedAt, setOrdersSyncedAt] = useState(null)
  // Чат: свои обращения (клиент) и очередь обращений (оператор)
  const [myChatRequests, setMyChatRequests] = useState([])
  const [chatRequests, setChatRequests] = useState([])
  const [chatSyncedAt, setChatSyncedAt] = useState(null)
  // Обращение, к которому перешёл сотрудник из окна уведомлений:
  // панель чата в центре заказов сразу откроет на нём форму ответа
  const [chatFocusCode, setChatFocusCode] = useState(null)
  // Сотрудник — любой из смены: клиентский чат ему не нужен, а очередь
  // обращений и уведомления о новых сообщениях получают все
  const isStaff = isStaffRole(user?.role)
  const toastId = useRef(0)

  useEffect(() => writeStorage('ggvault.cart', cart), [cart])
  useEffect(() => writeStorage('ggvault.promo', appliedPromo), [appliedPromo])
  useEffect(() => writeStorage('ggvault.user', user), [user])
  useEffect(() => writeStorage('ggvault.theme', theme), [theme])
  // Избранное хранится только на сервере (syncFavorites), локально не сохраняем
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Восстановление сессии по токену из БД
  useEffect(() => {
    if (!readStorage('ggvault.token', null)) {
      setUser(null)
      return
    }
    request('/me')
      .then((data) => setUser(data.user))
      .catch(() => {
        writeStorage('ggvault.token', null)
        setUser(null)
      })
  }, [])

  // Каталог перечитываем с сервера: игры и товары теперь живут в БД,
  // добавленное админом появляется сразу, без пересборки фронта.
  // Снимок сравниваем, чтобы не перерисовывать страницы без изменений
  const syncCatalog = useCallback(async () => {
    const data = await request('/catalog')
    setGames((prev) => (JSON.stringify(prev) === JSON.stringify(data.games) ? prev : data.games))
    setCountdown((prev) =>
      JSON.stringify(prev) === JSON.stringify(data.countdown) ? prev : data.countdown,
    )
    setCatalogSyncedAt(Date.now())
    return data.games
  }, [])

  useEffect(() => {
    syncCatalog().catch(() => {
      // остаёмся на статичном каталоге из сборки
    })
  }, [syncCatalog])

  // Отзывы покупателей читаем с сервера: на главной показываются реальные,
  // а статичные из сборки остаются запасным вариантом. Сортировку считает
  // сервер — так в ленту попадают лучшие из всей базы, а не из последних 12.
  const syncReviews = useCallback(async (sort = 'new', rating = null) => {
    const params = new URLSearchParams({ sort })
    if (rating) params.set('rating', String(rating))
    const data = await request(`/reviews?${params}`)
    setReviews(data.reviews)
    setReviewsTotal(data.total ?? data.reviews.length)
    return data.reviews
  }, [])

  useEffect(() => {
    syncReviews().catch(() => {
      // без сервера остаются демонстрационные отзывы
    })
  }, [syncReviews])

  // Заказы: тот же приём с подписью — статусы, возвраты и скриншоты
  // приезжают с сервера, но список перерисовывается только при изменениях
  const syncOrders = useCallback(async () => {
    if (!readStorage('ggvault.token', null)) return []
    const data = await request('/orders')
    setOrders((prev) =>
      ordersSignature(prev) === ordersSignature(data.orders) ? prev : data.orders,
    )
    setOrdersSyncedAt(Date.now())
    return data.orders
  }, [])

  // Избранное: перечитываем при входе и по кнопке, чтобы сердечки на
  // карточках совпадали с сервером (например, после покупки с телефона)
  const syncFavorites = useCallback(async () => {
    if (!readStorage('ggvault.token', null)) {
      setFavorites([])
      setFavoritesLoaded(true)
      return []
    }
    const data = await request('/favorites')
    setFavorites(data.gameIds ?? [])
    setFavoritesLoaded(true)
    return data.gameIds ?? []
  }, [])

  // Чат: клиент перечитывает свои обращения, чтобы показать ответ оператора
  const syncMyChatRequests = useCallback(async () => {
    const guest = guestId()
    const data = await request(`/chat/mine?guestId=${encodeURIComponent(guest)}`)
    setMyChatRequests(data.requests)
    return data.requests
  }, [])

  // Чат: очередь обращений для оператора
  const syncChatRequests = useCallback(async () => {
    const data = await request('/chat/requests')
    setChatRequests(data.requests)
    setChatSyncedAt(Date.now())
    return data.requests
  }, [])

  const createChatRequest = useCallback(async ({ text, orderCode }) => {
    const data = await request('/chat/requests', {
      method: 'POST',
      body: { text, orderCode: orderCode ?? null, guestId: guestId() },
    })
    // Повторный запрос оператора возвращает уже открытое обращение —
    // обновляем его в списке, а не добавляем дубликат
    setMyChatRequests((prev) => {
      const index = prev.findIndex((entry) => entry.id === data.request.id)
      if (index === -1) return [...prev, data.request]
      const next = [...prev]
      next[index] = data.request
      return next
    })
    return data.request
  }, [])

  const askAi = useCallback(async ({ text, orderCode = null, history = [] }) => {
    return request('/chat/ask', {
      method: 'POST',
      body: { text, orderCode, history: history.slice(-10) },
      timeoutMs: AI_TIMEOUT_MS,
    })
  }, [])

  const replyChatRequest = useCallback(async (code, payload) => {
    const data = await request(`/chat/requests/${code}`, { method: 'PATCH', body: payload })
    setChatRequests((prev) =>
      prev.map((entry) => (entry.id === data.request.id ? data.request : entry)),
    )
    return data.request
  }, [])

  // Переход из окна уведомлений к конкретному обращению
  const focusChatRequest = useCallback((code) => setChatFocusCode(code), [])
  const clearChatFocus = useCallback(() => setChatFocusCode(null), [])

  // Свои обращения читаем сразу при старте: после перезагрузки страницы
  // ответы оператора должны быть в чате, а не только в момент опроса.
  // Сотрудникам это не нужно — их собственных обращений не существует
  useEffect(() => {
    if (isStaff) {
      setMyChatRequests([])
      return
    }
    syncMyChatRequests().catch(() => {})
  }, [isStaff, syncMyChatRequests])

  // Промокоды перечитываем с сервера при старте
  useEffect(() => {
    let cancelled = false
    request('/promos')
      .then((data) => {
        if (!cancelled) {
          setPromos(data.promos)
          setPromosLoaded(true)
        }
      })
      .catch(() => {
        // остаёмся на статичных промокодах из сборки
        if (!cancelled) setPromosLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Нейросети: список подключений доступен только администратору
  const syncAiConnections = useCallback(async () => {
    if (user?.role !== 'admin') return []
    const data = await request('/ai/connections')
    setAiConnections(data.connections)
    setAiConnectionsLoaded(true)
    return data.connections
  }, [user?.role])

  useEffect(() => {
    if (user?.role !== 'admin') {
      setAiConnections([])
      setAiConnectionsLoaded(false)
      return undefined
    }
    let cancelled = false
    request('/ai/connections')
      .then((data) => {
        if (!cancelled) {
          setAiConnections(data.connections)
          setAiConnectionsLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) setAiConnectionsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [user?.role])

  // Заказы и сотрудники загружаются из БД под текущим пользователем
  const userId = user?.id ?? null
  useEffect(() => {
    if (!userId) {
      setOrders([])
      setStaff([])
      setPaymentMethods([])
      setFavorites([])
      setFavoritesLoaded(false)
      return
    }
    let cancelled = false
    syncOrders()
      .catch(() => {
        if (!cancelled) setOrders([])
      })
    syncFavorites().catch(() => {
      if (!cancelled) setFavoritesLoaded(true)
    })
    request('/payment-methods')
      .then((data) => {
        if (!cancelled) setPaymentMethods(data.methods)
      })
      .catch(() => {
        if (!cancelled) setPaymentMethods([])
      })
    if (isStaffRole(user.role)) {
      request('/staff')
        .then((data) => {
          if (!cancelled) setStaff(data.staff)
        })
        .catch(() => {
          if (!cancelled) setStaff([])
        })
    }
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  // Уведомления клиенту о выполнении заказа: сравниваем статусы заказов
  // при каждом обновлении и сообщаем о переходе «в работе» → «выполнен»
  const orderStatusesRef = useRef(null)
  useEffect(() => {
    if (!user || user.role !== 'user') return
    const previous = orderStatusesRef.current
    if (previous !== null) {
      orders.forEach((order) => {
        const before = previous[order.id]
        if ((before === 'processing' || before === 'working') && order.status === 'delivered') {
          notifyOrderDelivered(order)
        }
      })
    }
    orderStatusesRef.current = Object.fromEntries(
      orders.map((order) => [order.id, order.status]),
    )
  }, [orders, user])

  // Динамическое обновление страниц: пока вкладка открыта, заказы (в том числе
  // заявки на возврат) и каталог перечитываются сами. В фоне опрос замирает,
  // а при возврате на вкладку данные обновляются сразу — без перезагрузки
  useEffect(() => {
    const syncVisible = () => {
      if (document.visibilityState === 'hidden') return
      syncCatalog().catch(() => {})
      if (userId) syncOrders().catch(() => {})
    }
    const ordersTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || !userId) return
      syncOrders().catch(() => {})
    }, ORDERS_SYNC_MS)
    const catalogTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      syncCatalog().catch(() => {})
    }, CATALOG_SYNC_MS)
    document.addEventListener('visibilitychange', syncVisible)
    window.addEventListener('focus', syncVisible)
    return () => {
      window.clearInterval(ordersTimer)
      window.clearInterval(catalogTimer)
      document.removeEventListener('visibilitychange', syncVisible)
      window.removeEventListener('focus', syncVisible)
    }
  }, [syncCatalog, syncOrders, userId])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const pushToast = useCallback(
    (message, tone = 'success') => {
      const id = ++toastId.current
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
      window.setTimeout(() => dismissToast(id), 3600)
    },
    [dismissToast],
  )

  // Добавить/убрать игру из избранного. Оптимистично переключаем сердечко,
  // при ошибке откатываем и сообщаем тостом
  const toggleFavorite = useCallback(
    async (gameId, { silent = false } = {}) => {
      const wasFavorite = favorites.includes(gameId)
      setFavorites((prev) =>
        wasFavorite ? prev.filter((id) => id !== gameId) : [gameId, ...prev],
      )
      try {
        if (wasFavorite) {
          await request(`/favorites/${encodeURIComponent(gameId)}`, { method: 'DELETE' })
        } else {
          await request(`/favorites/${encodeURIComponent(gameId)}`, { method: 'POST' })
        }
        return !wasFavorite
      } catch (error) {
        setFavorites((prev) =>
          wasFavorite ? [gameId, ...prev] : prev.filter((id) => id !== gameId),
        )
        if (!silent) pushToast(error.message, 'error')
        return wasFavorite
      }
    },
    [favorites, pushToast],
  )

  // Чат: очередь обращений, которые клиенты адресовали оператору. Её видит вся
  // смена — и операторы, и исполнители: о новом сообщении сотруднику сообщает
  // всплывающее окно (ChatAlerts), а не исчезающий тост
  const waitingChat = !isStaff && myChatRequests.some((entry) => entry.status === 'new')
  useEffect(() => {
    if (!isStaff) {
      setChatRequests([])
      return undefined
    }
    const pull = () => {
      syncChatRequests().catch(() => {})
    }
    pull()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      pull()
    }, CHAT_SYNC_MS)
    return () => window.clearInterval(timer)
  }, [isStaff, syncChatRequests])

  // Клиент ждёт ответа оператора: опрашиваем только пока есть неотвеченное
  // обращение, чтобы не тратить запросы впустую
  useEffect(() => {
    if (isStaff || !waitingChat) return undefined
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      syncMyChatRequests().catch(() => {})
    }, CHAT_SYNC_MS)
    return () => window.clearInterval(timer)
  }, [isStaff, syncMyChatRequests, waitingChat])

  const addToCart = useCallback(
    (game, product, qty = 1) => {
      const key = `${game.id}:${product.id}`
      setCart((prev) => {
        const existing = prev.find((item) => item.key === key)
        if (existing) {
          return prev.map((item) =>
            item.key === key ? { ...item, qty: Math.min(item.qty + qty, 99) } : item,
          )
        }
        return [
          ...prev,
          {
            key,
            gameId: game.id,
            productId: product.id,
            gameTitle: game.title,
            emoji: game.emoji,
            image: game.image,
            accent: game.accent,
            currency: game.currency,
            type: product.type,
            label: product.label,
            amount: product.amount,
            price: product.price,
            qty,
          },
        ]
      })
      const name = product.label ?? `${product.amount.toLocaleString('ru-RU')} ${game.currency}`
      pushToast(`${game.title} · ${name}`)
    },
    [pushToast],
  )

  const changeQty = useCallback((key, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, qty: Math.min(Math.max(item.qty + delta, 0), 99) } : item,
        )
        .filter((item) => item.qty > 0),
    )
  }, [])

  const removeItem = useCallback((key) => {
    setCart((prev) => prev.filter((item) => item.key !== key))
  }, [])

  const clearCart = useCallback(() => {
    setCart([])
    setAppliedPromo(null)
  }, [])

  const reorder = useCallback(
    (items) => {
      setCart((prev) => {
        const next = [...prev]
        items.forEach((item) => {
          const index = next.findIndex((entry) => entry.key === item.key)
          if (index >= 0) {
            next[index] = { ...next[index], qty: Math.min(next[index].qty + item.qty, 99) }
          } else {
            next.push(item)
          }
        })
        return next
      })
      pushToast('Товары добавлены в корзину')
    },
    [pushToast],
  )

  const applyPromo = useCallback(
    (rawCode) => {
      const code = rawCode.trim().toUpperCase()
      const promo = promos[code]
      if (!promo) {
        return { ok: false, message: 'Промокод не найден' }
      }
      if (isPromoExpired(promo)) {
        return { ok: false, message: 'Срок действия промокода истёк' }
      }
      const currentTotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0)
      if (promo.minTotal && currentTotal < promo.minTotal) {
        return { ok: false, message: `Промокод действует от ${promo.minTotal.toLocaleString('ru-RU')} ₽` }
      }
      setAppliedPromo({ code, ...promo })
      return { ok: true, message: `Промокод ${code} применён: ${promo.label}` }
    },
    [cart, promos],
  )

  // Ссылка вида /?promo=CODE активирует промокод сразу при переходе,
  // даже с пустой корзиной — ограничение по сумме сработает в заказе
  const activatePromoFromLink = useCallback(
    (rawCode) => {
      const code = String(rawCode ?? '').trim().toUpperCase()
      const promo = promos[code]
      if (!code || !promo) {
        return { ok: false, message: 'Промокод по ссылке не найден' }
      }
      if (isPromoExpired(promo)) {
        return { ok: false, message: `Срок действия промокода ${code} истёк` }
      }
      setAppliedPromo({ code, ...promo })
      const min = promo.minTotal
        ? ` (при заказе от ${promo.minTotal.toLocaleString('ru-RU')} ₽)`
        : ''
      return { ok: true, message: `Промокод ${code} активирован: −${promoPercent(promo)}%${min}` }
    },
    [promos],
  )

  // Разбор ссылки при первом рендере; ждём promosLoaded, чтобы не
  // отклонить свежий промокод, который ещё не успел догрузиться
  const linkPromoHandled = useRef(false)
  useEffect(() => {
    if (linkPromoHandled.current || !promosLoaded) return
    linkPromoHandled.current = true
    const code = new URLSearchParams(window.location.search).get('promo')
    if (!code) return
    const result = activatePromoFromLink(code)
    pushToast(result.message, result.ok ? 'success' : 'error')
    if (result.ok) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [activatePromoFromLink, promosLoaded, pushToast])

  const removePromo = useCallback(() => setAppliedPromo(null), [])

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart],
  )
  const discount = useMemo(() => {
    if (!appliedPromo) return 0
    if (appliedPromo.minTotal && subtotal < appliedPromo.minTotal) return 0
    return Math.round(subtotal * appliedPromo.discount)
  }, [appliedPromo, subtotal])
  const total = subtotal - discount
  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.qty, 0), [cart])

  const refreshOrder = useCallback(async (id) => {
    const data = await request(`/orders/${id}`)
    setOrders((prev) => prev.map((order) => (order.id === id ? data.order : order)))
    return data.order
  }, [])

  const manageOrder = useCallback(async (id, changes) => {
    const { action, assignedTo, status, rejectReasonId, rejectComment, screenshots } = changes
    const data = await request(`/orders/${id}`, {
      method: 'PATCH',
      body: {
        ...(status ? { status } : {}),
        ...(assignedTo !== undefined ? { assignedTo: assignedTo ? Number(assignedTo) : null } : {}),
        ...(action ? { action } : {}),
        ...(rejectReasonId ? { rejectReasonId } : {}),
        ...(rejectComment ? { rejectComment } : {}),
        // Скриншоты выполнения — обязательны при завершении заказа на прокачку
        ...(screenshots ? { screenshots } : {}),
      },
    })
    setOrders((prev) => prev.map((order) => (order.id === id ? data.order : order)))
    return data.order
  }, [])

  const requestReturn = useCallback(async (id, { reasonId, comment = '' }) => {
    const data = await request(`/orders/${id}/return`, {
      method: 'POST',
      body: { reasonId, comment },
    })
    setOrders((prev) => prev.map((order) => (order.id === id ? data.order : order)))
    return data.order
  }, [])

  const submitReview = useCallback(async (id, { rating, text }) => {
    const data = await request(`/orders/${id}/review`, {
      method: 'POST',
      body: { rating, text },
    })
    setOrders((prev) => prev.map((order) => (order.id === id ? data.order : order)))
    // Новый отзыв сразу появляется на главной странице
    await syncReviews().catch(() => {})
    return data.order
  }, [syncReviews])

  const placeOrder = useCallback(
    async (details) => {
      const data = await request('/orders', {
        method: 'POST',
        body: {
          nickname: details.nickname,
          email: details.email,
          comment: details.comment ?? '',
          paymentMethod: details.payment ?? 'card',
          promo: appliedPromo?.code ?? null,
          items: cart.map(({ key, ...item }) => ({
            ...item,
            productId: item.productId ?? key.split(':')[1],
          })),
        },
      })
      const order = data.order
      setOrders((prev) => [order, ...prev])
      setCart([])
      setAppliedPromo(null)
      if (typeof data.loyaltyPoints === 'number') {
        setUser((prev) => (prev ? { ...prev, loyaltyPoints: data.loyaltyPoints } : prev))
      }
      return order
    },
    [appliedPromo, cart],
  )

  const createGame = useCallback(async (payload) => {
    const data = await request('/games', { method: 'POST', body: payload })
    // сразу перечитываем каталог: игра появляется на сайте без перезагрузки
    await syncCatalog().catch(() => {})
    return data.game
  }, [syncCatalog])

  // Удаление жанра из каталога: убирается у всех игр. Каталог перечитывается,
  // а жанр сразу убирается и из локального состояния — список жанров в админке
  // обновляется даже если перечитать каталог не удалось
  const deleteGenre = useCallback(async (genre) => {
    const data = await request(`/genres/${encodeURIComponent(genre)}`, { method: 'DELETE' })
    setGames((prev) =>
      prev.map((game) => {
        const genres = (game.genres ?? []).filter((item) => item !== genre)
        if (genres.length === (game.genres ?? []).length && game.category !== genre) return game
        return {
          ...game,
          genres,
          category: game.category === genre ? (genres[0] ?? '') : game.category,
        }
      })
    )
    await syncCatalog().catch(() => {})
    return data
  }, [syncCatalog])

  const createProduct = useCallback(async (gameId, payload) => {
    const data = await request(`/games/${gameId}/products`, { method: 'POST', body: payload })
    // новый товар сразу попадает на страницу игры
    await syncCatalog().catch(() => {})
    return data.product
  }, [syncCatalog])

  const updateGame = useCallback(async (gameId, payload) => {
    const data = await request(`/games/${gameId}`, { method: 'PATCH', body: payload })
    await syncCatalog().catch(() => {})
    return data.game
  }, [syncCatalog])

  const deleteGame = useCallback(async (gameId) => {
    await request(`/games/${gameId}`, { method: 'DELETE' })
    await syncCatalog().catch(() => {})
  }, [syncCatalog])

  const updateProduct = useCallback(async (gameId, productId, payload) => {
    const data = await request(`/games/${gameId}/products/${productId}`, {
      method: 'PATCH',
      body: payload,
    })
    await syncCatalog().catch(() => {})
    return data.product
  }, [syncCatalog])

  const deleteProduct = useCallback(async (gameId, productId) => {
    await request(`/games/${gameId}/products/${productId}`, { method: 'DELETE' })
    await syncCatalog().catch(() => {})
  }, [syncCatalog])

  const setCountdownConfig = useCallback(async (payload) => {
    const data = await request('/countdown', { method: 'PUT', body: payload })
    setCountdown(data)
    return data
  }, [])

  const clearCountdownConfig = useCallback(async () => {
    await request('/countdown', { method: 'DELETE' })
    setCountdown({ game: null, releaseAt: null })
  }, [])

  const createPromo = useCallback(async (payload) => {
    const data = await request('/promos', { method: 'POST', body: payload })
    setPromos((prev) => ({ ...prev, [data.code]: data.promo }))
    return { code: data.code, promo: data.promo }
  }, [])

  const deletePromo = useCallback(async (code) => {
    await request(`/promos/${code}`, { method: 'DELETE' })
    setPromos((prev) => {
      const next = { ...prev }
      delete next[code]
      return next
    })
    // удалённый промокод не должен оставаться применённым в корзине
    setAppliedPromo((prev) => (prev?.code === code ? null : prev))
  }, [])

  const createAiConnection = useCallback(async (payload) => {
    const data = await request('/ai/connections', { method: 'POST', body: payload })
    await syncAiConnections().catch(() => {})
    return data.connection
  }, [syncAiConnections])

  const updateAiConnection = useCallback(async (id, payload) => {
    const data = await request(`/ai/connections/${id}`, { method: 'PATCH', body: payload })
    await syncAiConnections().catch(() => {})
    return data.connection
  }, [syncAiConnections])

  const setActiveAiConnection = useCallback(async (id) => {
    const data = await request(`/ai/connections/${id}`, {
      method: 'PATCH',
      body: { isActive: true },
    })
    await syncAiConnections().catch(() => {})
    return data.connection
  }, [syncAiConnections])

  const deleteAiConnection = useCallback(async (id) => {
    await request(`/ai/connections/${id}`, { method: 'DELETE' })
    await syncAiConnections().catch(() => {})
  }, [syncAiConnections])

  // Просмотр таблиц БД: только администратор
  const listAdminTables = useCallback(async () => {
    const data = await request('/admin/tables')
    return data.tables
  }, [])

  const getAdminTable = useCallback(async (tableId) => {
    return request(`/admin/tables/${encodeURIComponent(tableId)}`)
  }, [])

  // Сотрудники: администратор добавляет аккаунт, список команды обновляем сразу
  const createStaff = useCallback(async (payload) => {
    const data = await request('/staff', { method: 'POST', body: payload })
    const refreshed = await request('/staff').catch(() => null)
    if (refreshed) setStaff(refreshed.staff)
    return data.staff
  }, [])

  // Пул CD-ключей: исполнитель загружает набор ключей для игры
  const syncKeyStock = useCallback(async () => {
    const data = await request('/key-stock')
    setKeyStock(data.keys)
    return data.keys
  }, [])

  const addKeyStock = useCallback(async ({ gameId, codes }) => {
    const data = await request('/key-stock', { method: 'POST', body: { gameId, codes } })
    await syncKeyStock().catch(() => {})
    return data
  }, [syncKeyStock])

  const deleteKeyStock = useCallback(async (id) => {
    await request(`/key-stock/${id}`, { method: 'DELETE' })
    setKeyStock((prev) => prev.filter((entry) => entry.id !== String(id)))
  }, [])

  // Обложка игры из Steam как data URL — для кнопки «Найти обои» в форме игры
  const fetchSteamWallpaper = useCallback(async (title) => {
    const data = await request(`/steam-wallpaper?title=${encodeURIComponent(title)}`)
    return data.wallpaper
  }, [])

  const register = useCallback(async ({ name, email, password, captcha }) => {
    const normalized = normalizeEmail(email)
    if (!normalized) {
      return { ok: false, field: 'email', message: 'Укажите e-mail — он обязателен' }
    }
    if (!emailPattern.test(normalized)) {
      return { ok: false, field: 'email', message: 'Введите корректный e-mail' }
    }
    if (!password || password.length < 8) {
      return { ok: false, field: 'password', message: 'Пароль — минимум 8 символов' }
    }
    // В тестовом режиме сервер присылает captcha = { disabled: true } — капча не нужна
    const captchaReady = captcha && (captcha.disabled || (captcha.captchaId && captcha.captchaAnswer))
    if (!captchaReady) {
      return { ok: false, field: 'captcha', message: 'Решите капчу' }
    }

    try {
      const data = await request('/register', {
        method: 'POST',
        body: {
          name: name.trim(),
          email: normalized,
          password,
          captchaId: captcha.captchaId,
          captchaAnswer: captcha.captchaAnswer,
        },
      })
      writeStorage('ggvault.token', data.token)
      setUser(data.user)
      return { ok: true, user: data.user, verificationRequired: data.verificationRequired, devCode: data.devCode }
    } catch (error) {
      return { ok: false, field: error.field ?? 'email', message: error.message }
    }
  }, [])

  const login = useCallback(async ({ email, password, captcha, totpCode }) => {
    const normalized = normalizeEmail(email)
    if (!normalized) {
      return { ok: false, field: 'email', message: 'Укажите e-mail' }
    }
    if (!emailPattern.test(normalized)) {
      return { ok: false, field: 'email', message: 'Введите корректный e-mail' }
    }
    if (!password) {
      return { ok: false, field: 'password', message: 'Введите пароль' }
    }
    // В тестовом режиме сервер присылает captcha = { disabled: true } — капча не нужна
    const captchaReady = captcha && (captcha.disabled || (captcha.captchaId && captcha.captchaAnswer))
    if (!captchaReady) {
      return { ok: false, field: 'captcha', message: 'Решите капчу' }
    }

    try {
      const data = await request('/login', {
        method: 'POST',
        body: {
          email: normalized,
          password,
          captchaId: captcha.captchaId,
          captchaAnswer: captcha.captchaAnswer,
          ...(totpCode?.trim() ? { totpCode: totpCode.trim() } : {}),
        },
      })
      if (data.twoFactorRequired) {
        return {
          ok: false,
          twoFactorRequired: true,
          challenge: data.challenge,
          field: data.field,
          message: data.error,
        }
      }
      writeStorage('ggvault.token', data.token)
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'email', message: error.message }
    }
  }, [])

  const login2FA = useCallback(async ({ challenge, code }) => {
    if (!challenge) {
      return { ok: false, field: 'code', message: 'Начните вход заново' }
    }
    if (!code.trim()) {
      return { ok: false, field: 'code', message: 'Введите код подтверждения' }
    }
    try {
      const data = await request('/login/2fa', {
        method: 'POST',
        body: { challenge, code: code.trim() },
      })
      writeStorage('ggvault.token', data.token)
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'code', message: error.message }
    }
  }, [])

  // Капча для форм входа и регистрации: вопрос и одноразовый id
  const fetchCaptcha = useCallback(async () => {
    // Капча — лёгкий запрос: короткий таймаут, чтобы форма не ждала мёртвый
    // прокси 15 секунд, а быстро показала «сервер не отвечает»
    return request('/captcha', { timeoutMs: 5000 })
  }, [])

  const verifyEmail = useCallback(async ({ code }) => {
    try {
      const data = await request('/verify-email', { method: 'POST', body: { code: code.trim() } })
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'code', message: error.message }
    }
  }, [])

  const resendVerification = useCallback(async () => {
    const data = await request('/resend-verification', { method: 'POST' })
    if (data.user) setUser(data.user)
    return data
  }, [])

  const setup2FA = useCallback(async () => {
    return request('/2fa/setup', { method: 'POST' })
  }, [])

  const enable2FA = useCallback(async ({ code }) => {
    try {
      const data = await request('/2fa/enable', { method: 'POST', body: { code: code.trim() } })
      if (data.user) setUser(data.user)
      return { ok: true, backupCodes: data.backupCodes ?? [] }
    } catch (error) {
      return { ok: false, field: error.field ?? 'code', message: error.message }
    }
  }, [])

  const disable2FA = useCallback(async ({ password }) => {
    try {
      const data = await request('/2fa/disable', { method: 'POST', body: { password } })
      if (data.user) setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'password', message: error.message }
    }
  }, [])

  const addPaymentMethod = useCallback(async (data) => {
    const result = await request('/payment-methods', { method: 'POST', body: data })
    setPaymentMethods((prev) => [result.method, ...prev])
    return result.method
  }, [])

  const removePaymentMethod = useCallback(async (id) => {
    await request(`/payment-methods/${id}`, { method: 'DELETE' })
    setPaymentMethods((prev) => prev.filter((method) => method.id !== id))
  }, [])

  const logout = useCallback(() => {
    request('/logout', { method: 'POST' }).catch(() => {})
    writeStorage('ggvault.token', null)
    setUser(null)
    setOrders([])
    setOrdersSyncedAt(null)
    setChatRequests([])
    setStaff([])
    setPaymentMethods([])
    setFavorites([])
    setFavoritesLoaded(false)
  }, [])

  const toggleTheme = useCallback(
    () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  )

  const openChat = useCallback(() => {
    setChatOpen(true)
    setChatUnread(0)
  }, [])

  const closeChat = useCallback(() => setChatOpen(false), [])

  // Запрос нейросети на подбор игр: текст, бюджет и история диалога
  const recommendGames = useCallback(async ({ text, budget = null, history = [] }) => {
    return request('/recommend', {
      method: 'POST',
      body: { text, budget, history: history.slice(-10) },
    })
  }, [])

  // Черновик карточки игры от нейросети: форма админа заполнится сама,
  // игру сохраняет администратор после правки
  const generateGameDraft = useCallback(async (prompt) => {
    return request('/games/ai-generate', {
      method: 'POST',
      body: { prompt },
    })
  }, [])

  // Черновик ответа оператора на обращение из чата
  const chatAiDraft = useCallback(async (code) => {
    const data = await request('/chat/ai-draft', { method: 'POST', body: { code } })
    return data.draft
  }, [])

  // Улучшенные тексты карточки игры: описание и преимущества
  const improveGameTexts = useCallback(async ({ title, description, features }) => {
    return request('/games/ai-improve', {
      method: 'POST',
      body: { title, description, features },
    })
  }, [])

  // Скидка на все товары игры в процентах (0 — убрать скидку)
  const setGameDiscount = useCallback(async (gameId, percent) => {
    const data = await request(`/games/${gameId}/discount`, {
      method: 'POST',
      body: { percent },
    })
    setGames((prev) => prev.map((game) => (game.id === gameId ? data.game : game)))
    return data.game
  }, [])

  // Предложение нейросети: какая игра и какой процент скидки под акцию
  const suggestGameDiscount = useCallback(async (prompt) => {
    const data = await request('/discounts/ai-suggest', {
      method: 'POST',
      body: { prompt },
    })
    return data.suggestion
  }, [])

  // Все отзывы для модерации, включая скрытые
  const fetchReviewsModeration = useCallback(async () => {
    const data = await request('/reviews/moderation')
    return data.reviews
  }, [])

  // Вердикт нейросети по отзыву: ok | spam | abuse
  const aiCheckReview = useCallback(async (reviewId) => {
    const data = await request(`/reviews/${reviewId}/ai-check`, { method: 'POST' })
    return data
  }, [])

  // Скрыть отзыв с витрины или вернуть (только админ)
  const setReviewHidden = useCallback(async (reviewId, hidden) => {
    await request(`/reviews/${reviewId}/hidden`, { method: 'POST', body: { hidden } })
  }, [])

  // Идея промокода от нейросети: предзаполняет форму
  const suggestPromo = useCallback(async (prompt) => {
    const data = await request('/promos/ai-suggest', { method: 'POST', body: { prompt } })
    return data.suggestion
  }, [])

  const incrementChatUnread = useCallback(() => {
    setChatUnread((value) => value + 1)
  }, [])

  const value = {
    cart,
    cartCount,
    subtotal,
    discount,
    total,
    appliedPromo,
    user,
    register,
    login,
    login2FA,
    fetchCaptcha,
    verifyEmail,
    resendVerification,
    setup2FA,
    enable2FA,
    disable2FA,
    logout,
    theme,
    toggleTheme,
    addToCart,
    changeQty,
    removeItem,
    clearCart,
    reorder,
    applyPromo,
    removePromo,
    placeOrder,
    refreshOrder,
    refreshCatalog: syncCatalog,
    refreshOrders: syncOrders,
    catalogSyncedAt,
    ordersSyncedAt,
    myChatRequests,
    chatRequests,
    chatSyncedAt,
    createChatRequest,
    askAi,
    replyChatRequest,
    syncMyChatRequests,
    chatFocusCode,
    focusChatRequest,
    clearChatFocus,
    requestReturn,
    submitReview,
    manageOrder,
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
    aiConnectionsLoaded,
    createAiConnection,
    updateAiConnection,
    setActiveAiConnection,
    deleteAiConnection,
    refreshAiConnections: syncAiConnections,
    listAdminTables,
    getAdminTable,
    games,
    promos,
    activatePromoFromLink,
    staff,
    createStaff,
    keyStock,
    refreshKeyStock: syncKeyStock,
    addKeyStock,
    deleteKeyStock,
    fetchSteamWallpaper,
    reviews,
    reviewsTotal,
    refreshReviews: syncReviews,
    orders,
    favorites,
    favoritesLoaded,
    toggleFavorite,
    refreshFavorites: syncFavorites,
    paymentMethods,
    addPaymentMethod,
    removePaymentMethod,
    toasts,
    pushToast,
    dismissToast,
    drawerOpen,
    openCart: () => setDrawerOpen(true),
    closeCart: () => setDrawerOpen(false),
    chatOpen,
    chatUnread,
    openChat,
    closeChat,
    incrementChatUnread,
    recommendGames,
    generateGameDraft,
    chatAiDraft,
    improveGameTexts,
    setGameDiscount,
    suggestGameDiscount,
    fetchReviewsModeration,
    aiCheckReview,
    setReviewHidden,
    suggestPromo,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
