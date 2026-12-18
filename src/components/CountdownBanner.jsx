import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

const parts = [
  { key: 'days', label: 'дней' },
  { key: 'hours', label: 'часов' },
  { key: 'minutes', label: 'минут' },
  { key: 'seconds', label: 'секунд' },
]

const calculate = (target) => {
  const diff = Math.max(0, target - Date.now())
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff / 3_600_000) % 24),
    minutes: Math.floor((diff / 60_000) % 60),
    seconds: Math.floor((diff / 1_000) % 60),
    released: diff === 0,
  }
}

const two = (value) => String(value).padStart(2, '0')

function CountdownTimer({ target, game }) {
  const [time, setTime] = useState(() => calculate(target))

  useEffect(() => {
    const timer = setInterval(() => setTime(calculate(target)), 1000)
    return () => clearInterval(timer)
  }, [target])

  const releaseLabel = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(target))

  return (
    <section className="section countdown-section" id="countdown">
      <div className="container">
        <div className="countdown-banner">
          <div
            className="countdown-art"
            style={{ backgroundImage: `url(${game.image})` }}
            aria-hidden="true"
          />
          <div className="countdown-copy">
            <span className="countdown-label">
              <Icon name="clock" size={15} /> Скоро в GGVAULT
            </span>
            <h2>{game.title}</h2>
            <p>
              {time.released
                ? 'Игра уже доступна в каталоге — забирайте валюту и бонусы.'
                : `Релиз: ${releaseLabel}`}
            </p>
            <div className="countdown-timer" role="timer" aria-live="off">
              {parts.map((part) => (
                <div key={part.key} className="countdown-cell">
                  <b>{part.key === 'days' ? time.days : two(time[part.key])}</b>
                  <span>{part.label}</span>
                </div>
              ))}
            </div>
            <Link to={`/game/${game.id}`} className="btn btn-primary countdown-link">
              {time.released ? 'Смотреть игру' : 'Узнать больше'} <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function CountdownBanner() {
  const { countdown } = useStore()
  const game = countdown?.game
  const releaseAt = countdown?.releaseAt
  const target = releaseAt ? new Date(releaseAt).getTime() : null

  if (!game || !target || Number.isNaN(target)) return null

  // key пересоздаёт таймер при смене игры или даты — состояние не нужно синхронизировать
  return <CountdownTimer key={`${game.id}:${target}`} target={target} game={game} />
}
