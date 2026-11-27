/* Браузерные уведомления о выполнении заказа (Web Notifications API).

Уведомления приходят, пока вкладка сайта открыта: стор раз в 30 секунд
перечитывает заказы и сравнивает статусы. Для уведомлений в закрытой
вкладке понадобились бы service worker и push-сервер.
*/
import { formatPrice } from './format.js'

export const notificationsState = () => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission // 'default' | 'granted' | 'denied'
}

export const requestNotifications = async () => {
  if (notificationsState() === 'unsupported') return 'unsupported'
  if (Notification.permission === 'granted') return 'granted'
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

export const notifyOrderDelivered = (order) => {
  if (notificationsState() !== 'granted') return
  const first = order.items?.[0]
  try {
    const notification = new Notification(`Заказ ${order.id} выполнен 🎉`, {
      body: `Валюта зачислена. Итого ${formatPrice(order.total)}${
        first ? ` · ${first.gameTitle}` : ''
      }`,
      icon: first?.image || undefined,
      // Повторный опрос не плодит одинаковые уведомления
      tag: `ggvault-order-${order.id}`,
    })
    notification.onclick = () => window.focus()
  } catch {
    // Safari до 16 не умеет конструктор Notification — молча пропускаем
  }
}
