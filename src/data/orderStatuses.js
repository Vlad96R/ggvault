export const orderStatuses = {
  processing: {
    label: 'Новый',
    customerLabel: 'Обрабатывается',
    tone: 'processing',
  },
  working: {
    label: 'В работе',
    customerLabel: 'В работе',
    tone: 'working',
  },
  delivered: {
    label: 'Доставлен',
    customerLabel: 'Доставлен',
    tone: 'delivered',
  },
  return_requested: {
    label: 'Возврат запрошен',
    customerLabel: 'Возврат оформляется',
    tone: 'return',
  },
  returned: {
    label: 'Возвращён',
    customerLabel: 'Возвращён',
    tone: 'returned',
  },
  cancelled: {
    label: 'Отменён',
    customerLabel: 'Отменён',
    tone: 'cancelled',
  },
}

export const orderStatusList = Object.entries(orderStatuses).map(([id, status]) => ({
  id,
  ...status,
}))

export const finalStatuses = ['delivered', 'cancelled', 'returned']

export const isFinalStatus = (status) => finalStatuses.includes(status)

export const actionLabels = {
  created: 'Заказ создан',
  assigned: 'Назначен оператор',
  unassigned: 'Снято назначение',
  delivered: 'Заказ доставлен',
  cancelled: 'Заказ отменён',
  restored: 'Возвращён в работу',
  return_requested: 'Клиент запросил возврат',
  return_approved: 'Возврат подтверждён',
  return_rejected: 'Возврат отклонён',
  keys_issued: 'Ключи выданы автоматически',
  keys_sent: 'Ключи отправлены на почту',
  update: 'Статус обновлён',
}
