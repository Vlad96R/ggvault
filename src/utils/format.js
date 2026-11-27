export const formatPrice = (value) =>
  `${new Intl.NumberFormat('ru-RU').format(value)} ₽`

export const formatNumber = (value) => new Intl.NumberFormat('ru-RU').format(value)

export const itemName = (item) =>
  item.label ??
  (item.amount != null
    ? `${formatNumber(item.amount)} ${item.currency}`.trim()
    : item.currency || item.gameTitle)

export const plural = (count, one, few, many) => {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

export const formatDate = (iso) =>
  new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

export const formatTime = (iso) =>
  new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
