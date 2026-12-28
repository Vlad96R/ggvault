import { useRef, useState } from 'react'
import Icon from './Icon.jsx'

/**
 * Загрузка картинки кликом или перетаскиванием файла в зону.
 * Файл сжимает вызывающая сторона через compressWallpaper / compressScreenshot.
 */
export default function ImageDropzone({ value, onPick, onClear, label = 'Выбрать картинку', hint = 'PNG или JPG — можно перетащить файл', previewClass = '' }) {
  const inputRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)

  const openPicker = () => inputRef.current?.click()

  const handleDrop = (event) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer?.files?.[0]
    if (file) onPick(file)
  }

  return (
    <div className="image-dropzone-wrap">
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) onPick(file)
      }} />
      {value ? (
        <div className="image-dropzone-preview">
          <img src={value} alt={label} className={previewClass} />
          <div className="image-dropzone-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={openPicker}>
              Заменить
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>
              Убрать
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`image-dropzone${dragOver ? ' drag-over' : ''}`}
          onClick={openPicker}
          onDragOver={(event) => {
            event.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <Icon name="camera" size={20} />
          <span>{label}</span>
          <small>{hint}</small>
        </button>
      )}
    </div>
  )
}
