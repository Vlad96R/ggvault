import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { games as staticGames, promoCodes } from '../data/games.js'
import { isStaffRole } from '../data/staff.js'
import { emailPattern, normalizeEmail } from '../utils/auth.js'
import { notifyOrderDelivered } from '../utils/notifications.js'
import { isPromoExpired, promoPercent } from '../utils/promo.js'
import { StoreContext } from './context.js'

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

const request = async (path, { method = 'GET', body } = {}) => {
  const token = readStorage('ggvault.token', null)
  let response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    const error = new Error('Нет связи с сервером — проверьте, запущен ли бэкенд')
    error.status = 0
    throw error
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
  const [appliedPromo, setAppliedPromo] = useState(() => readStorage('ggvault.promo', null))
  // Промокоды: статичные как старт, затем догружаются с сервера —
  // добавленные админом появляются без пересборки фронта
  const [promos, setPromos] = useState(promoCodes)
  const [promosLoaded, setPromosLoaded] = useState(false)
  // Каталог игр и товаров: живёт в БД на сервере, статика — стартовое значение
  const [games, setGames] = useState(staticGames)
  const [user, setUser] = useState(() => readStorage('ggvault.user', null))
  const [staff, setStaff] = useState([])
  const [paymentMethods, setPaymentMethods] = useState([])
  const [theme, setTheme] = useState(() => readStorage('ggvault.theme', 'dark'))
  const [toasts, setToasts] = useState([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatUnread, setChatUnread] = useState(0)
  const toastId = useRef(0)

  useEffect(() => writeStorage('ggvault.cart', cart), [cart])
  useEffect(() => writeStorage('ggvault.promo', appliedPromo), [appliedPromo])
  useEffect(() => writeStorage('ggvault.user', user), [user])
  useEffect(() => writeStorage('ggvault.theme', theme), [theme])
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
  // добавленное админом появляется сразу, без пересборки фронта
  useEffect(() => {
    let cancelled = false
    request('/catalog')
      .then((data) => {
        if (!cancelled) setGames(data.games)
      })
      .catch(() => {
        // остаёмся на статичном каталоге из сборки
      })
    return () => {
      cancelled = true
    }
  }, [])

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

  // Заказы и сотрудники загружаются из БД под текущим пользователем
  const userId = user?.id ?? null
  useEffect(() => {
    if (!userId) {
      setOrders([])
      setStaff([])
      setPaymentMethods([])
      return
    }
    let cancelled = false
    request('/orders')
      .then((data) => {
        if (!cancelled) setOrders(data.orders)
      })
      .catch(() => {
        if (!cancelled) setOrders([])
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

  // Клиенту раз в 30 секунд перечитываем заказы: операторы меняют статусы
  // на своей стороне, и о выполнении приходит браузерное уведомление
  useEffect(() => {
    if (!userId || user?.role !== 'user') return
    let cancelled = false
    const timer = window.setInterval(() => {
      request('/orders')
        .then((data) => {
          if (!cancelled) setOrders(data.orders)
        })
        .catch(() => {})
    }, 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [userId, user])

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
      return order
    },
    [appliedPromo, cart],
  )

  const createGame = useCallback(async (payload) => {
    const data = await request('/games', { method: 'POST', body: payload })
    return data.game
  }, [])

  const createProduct = useCallback(async (gameId, payload) => {
    const data = await request(`/games/${gameId}/products`, { method: 'POST', body: payload })
    return data.product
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

  const register = useCallback(async ({ name, email, password }) => {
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

    try {
      const data = await request('/register', {
        method: 'POST',
        body: { name: name.trim(), email: normalized, password },
      })
      writeStorage('ggvault.token', data.token)
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'email', message: error.message }
    }
  }, [])

  const login = useCallback(async ({ email, password }) => {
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

    try {
      const data = await request('/login', {
        method: 'POST',
        body: { email: normalized, password },
      })
      writeStorage('ggvault.token', data.token)
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch (error) {
      return { ok: false, field: error.field ?? 'email', message: error.message }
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
    setStaff([])
    setPaymentMethods([])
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
    requestReturn,
    manageOrder,
    createGame,
    createProduct,
    createPromo,
    deletePromo,
    games,
    promos,
    activatePromoFromLink,
    staff,
    orders,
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
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
