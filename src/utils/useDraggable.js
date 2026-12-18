import { useCallback, useEffect, useRef, useState } from 'react'

// Отступ от края экрана, за который элемент не должен уезжать
const DRAG_MARGIN = 8
// Сдвиг в пикселях, после которого считаем жест перетаскиванием, а не кликом
const DRAG_THRESHOLD = 3

const clampValue = (value, min, max) => Math.min(Math.max(value, min), max)

const loadState = (storageKey) => {
  try {
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { position: { x: parsed.x, y: parsed.y }, moved: parsed.moved === true }
    }
  } catch {
    /* ignore broken storage */
  }
  return { position: { x: 0, y: 0 }, moved: false }
}

/**
 * Перетаскивание элемента за любую его часть.
 *
 * Возвращает ref для перемещаемого контейнера, текущее смещение, флаг
 * перетаскивания, обработчики Pointer Events и consumeClick() — им нужно
 * гасить клик, который браузер присылает после перетаскивания.
 *
 * moved — элемент хоть раз перетащили (запоминается вместе с позицией):
 * по нему показывают кнопку возврата на исходное место. Сравнивать position
 * с нулём нельзя: элемент выше окна браузера сам сдвигается вверх, чтобы
 * поместиться в видимую область.
 *
 * resetPosition() возвращает элемент туда, где он был при загрузке страницы.
 *
 * clampKey — любое значение, при изменении которого размеры элемента могли
 * поменяться (например, раскрытие панели): позиция заново ограничивается
 * видимой областью.
 */
export function useDraggable(storageKey, { clampKey } = {}) {
  const [initial] = useState(() => loadState(storageKey))
  const [position, setPosition] = useState(initial.position)
  const [moved, setMoved] = useState(initial.moved)
  const [dragging, setDragging] = useState(false)
  const ref = useRef(null)
  const dragRef = useRef(null)
  const suppressClickRef = useRef(false)
  // Фактически применённое смещение — нужно для пересчёта координат элемента
  const positionRef = useRef(position)

  useEffect(() => {
    positionRef.current = position
  }, [position])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...position, moved }))
    } catch {
      /* ignore quota errors */
    }
  }, [storageKey, position, moved])

  // Ограничивает смещение так, чтобы элемент оставался в видимой области
  const clampToView = useCallback((candidate) => {
    const element = ref.current
    if (!element) return candidate
    const applied = positionRef.current
    const rect = element.getBoundingClientRect()
    const baseLeft = rect.left - applied.x
    const baseTop = rect.top - applied.y
    const baseRight = rect.right - applied.x
    const baseBottom = rect.bottom - applied.y
    const minX = DRAG_MARGIN - baseLeft
    const maxX = Math.max(minX, window.innerWidth - DRAG_MARGIN - baseRight)
    const minY = DRAG_MARGIN - baseTop
    const maxY = Math.max(minY, window.innerHeight - DRAG_MARGIN - baseBottom)
    return {
      x: clampValue(candidate.x, minX, maxX),
      y: clampValue(candidate.y, minY, maxY),
    }
  }, [])

  useEffect(() => {
    const keepInView = () => {
      if (!ref.current) return
      setPosition((current) => {
        const next = clampToView(current)
        return next.x === current.x && next.y === current.y ? current : next
      })
    }
    keepInView()
    window.addEventListener('resize', keepInView)
    return () => window.removeEventListener('resize', keepInView)
  }, [clampKey, clampToView])

  const startDrag = (event) => {
    if (event.button !== 0) return
    // Ссылки, поля и кнопки внутри заголовка должны работать как обычно.
    // Сам перемещаемый элемент может быть кнопкой — её тащим.
    const interactive = event.target.closest(
      'button, a, input, textarea, select, [data-no-drag]',
    )
    if (interactive && interactive !== event.currentTarget) return
    const element = ref.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPosition: position,
      baseLeft: rect.left - position.x,
      baseTop: rect.top - position.y,
      baseRight: rect.right - position.x,
      baseBottom: rect.bottom - position.y,
      // Клик после перетаскивания гасим только для самой кнопки-переключателя,
      // иначе он «съел» бы следующий обычный клик по другой части окна.
      isButton: event.currentTarget.tagName === 'BUTTON',
    }
    suppressClickRef.current = false
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDragging(true)
    event.preventDefault()
  }

  const moveDrag = (event) => {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    const shifted =
      Math.abs(event.clientX - drag.startX) > DRAG_THRESHOLD ||
      Math.abs(event.clientY - drag.startY) > DRAG_THRESHOLD
    if (shifted) {
      setMoved(true)
      if (drag.isButton) suppressClickRef.current = true
    }
    const minX = DRAG_MARGIN - drag.baseLeft
    const maxX = Math.max(minX, window.innerWidth - DRAG_MARGIN - drag.baseRight)
    const minY = DRAG_MARGIN - drag.baseTop
    const maxY = Math.max(minY, window.innerHeight - DRAG_MARGIN - drag.baseBottom)
    setPosition({
      x: clampValue(drag.startPosition.x + event.clientX - drag.startX, minX, maxX),
      y: clampValue(drag.startPosition.y + event.clientY - drag.startY, minY, maxY),
    })
  }

  const endDrag = (event) => {
    const drag = dragRef.current
    if (!drag) return
    if (event.pointerId != null && event.pointerId !== drag.pointerId) return
    dragRef.current = null
    setDragging(false)
    try {
      event.currentTarget.releasePointerCapture?.(drag.pointerId)
    } catch {
      /* pointer capture уже отпущен */
    }
    // Страховка: если браузер не прислал click после перетаскивания,
    // снимаем подавление, чтобы следующий обычный клик сработал.
    if (suppressClickRef.current) {
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 400)
    }
  }

  // Возвращает true и сбрасывает флаг, если только что было перетаскивание.
  const consumeClick = () => {
    if (!suppressClickRef.current) return false
    suppressClickRef.current = false
    return true
  }

  // Возврат на исходное место: элемент встаёт туда, где был при загрузке
  // страницы (с учётом того же ограничения видимой областью), и сохранённая
  // позиция перезаписывается
  const resetPosition = () => {
    dragRef.current = null
    setDragging(false)
    setMoved(false)
    setPosition(clampToView({ x: 0, y: 0 }))
  }

  return {
    ref,
    position,
    moved,
    dragging,
    consumeClick,
    resetPosition,
    dragHandlers: {
      onPointerDown: startDrag,
      onPointerMove: moveDrag,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: endDrag,
    },
  }
}
