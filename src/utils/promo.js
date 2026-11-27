// Промокоды: формат кода, срок действия и подписи для админ-панели и корзины.
export const PROMO_CODE_PATTERN = /^[A-Za-z0-9]{3,20}$/

export const PROMO_DISCOUNT_MIN_PERCENT = 1
export const PROMO_DISCOUNT_MAX_PERCENT = 50

// Промокод действует весь день expiresAt включительно (как на сервере)
export const isPromoExpired = (promo, now = new Date()) =>
  Boolean(promo?.expiresAt) && now > new Date(`${promo.expiresAt}T23:59:59`)

export const promoPercent = (promo) => Math.round((promo?.discount ?? 0) * 100)

// "2026-12-31" -> "31.12.2026" для показа в списке
export const formatPromoDate = (isoDate) => {
  const parts = isoDate?.split('-') ?? []
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : isoDate
}

export const promoLink = (promo) => `${window.location.origin}${promo?.link ?? `/?promo=${promo?.code ?? ''}`}`
