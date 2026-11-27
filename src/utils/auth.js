export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const normalizeEmail = (email) => email.trim().toLowerCase()

export const createId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

const fallbackHash = (value) => {
  let a = 0x811c9dc5
  let b = 0x1000193
  for (let index = 0; index < value.length; index += 1) {
    a ^= value.charCodeAt(index)
    a = Math.imul(a, 16777619) >>> 0
    b = Math.imul(b ^ a, 2654435761) >>> 0
  }
  return `${a.toString(16)}${b.toString(16)}`.padStart(16, '0')
}

export const hashPassword = async (password, salt) => {
  const value = `${salt}:${password}`
  if (globalThis.crypto?.subtle) {
    try {
      const data = new TextEncoder().encode(value)
      const digest = await crypto.subtle.digest('SHA-256', data)
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
    } catch {
      /* fall back to the local hash below */
    }
  }
  return fallbackHash(value)
}
