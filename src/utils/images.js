// Скриншоты выполнения прокачки отправляются в JSON вместе с заказом,
// а API принимает тело не больше 1 МБ — поэтому каждый файл заранее
// ужимается на canvas до JPEG с плавным снижением качества и размера.
const MAX_EDGE = 1280
const TARGET_BYTES = 150 * 1024

// Качество и размер уменьшаются ступенями, пока data URL не уложится в лимит
const COMPRESSION_STEPS = [
  [MAX_EDGE, 0.72],
  [MAX_EDGE, 0.55],
  [1024, 0.5],
  [900, 0.42],
  [640, 0.4],
]

const readImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Не удалось прочитать изображение'))
    }
    image.src = url
  })

const drawToDataUrl = (image, maxEdge, quality) => {
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}

// Приблизительный размер данных в байтах из длины base64-строки
const dataUrlBytes = (dataUrl) => {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.ceil((base64.length * 3) / 4)
}

export const SCREENSHOT_MAX_COUNT = 3

export async function compressScreenshot(file, { targetBytes = TARGET_BYTES } = {}) {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Можно прикреплять только изображения')
  }
  const image = await readImage(file)
  let last = ''
  for (const [maxEdge, quality] of COMPRESSION_STEPS) {
    last = drawToDataUrl(image, maxEdge, quality)
    if (dataUrlBytes(last) <= targetBytes) return last
  }
  throw new Error('Скриншот слишком большой — выберите файл поменьше')
}

// Обои игры: картинка шире и качественнее скриншота — ужимаем мягче
const WALLPAPER_STEPS = [
  [1920, 0.72],
  [1920, 0.55],
  [1600, 0.55],
  [1280, 0.5],
]

export async function compressWallpaper(file, { targetBytes = 450 * 1024 } = {}) {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Можно прикреплять только изображения')
  }
  const image = await readImage(file)
  let last = ''
  for (const [maxEdge, quality] of WALLPAPER_STEPS) {
    last = drawToDataUrl(image, maxEdge, quality)
    if (dataUrlBytes(last) <= targetBytes) return last
  }
  throw new Error('Обои слишком большие — выберите файл поменьше')
}
