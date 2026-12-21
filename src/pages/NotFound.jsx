import { Link } from 'react-router-dom'
import EmptyArt from '../components/EmptyArt.jsx'
import Icon from '../components/Icon.jsx'

export default function NotFound() {
  return (
    <div className="page not-found">
      <div className="container">
        <EmptyArt variant="door" className="not-found-art" />
        <span className="eyebrow">Страница не найдена</span>
        <h1>Похоже, этот уровень ещё не открыт</h1>
        <p>
          Проверьте адрес или вернитесь в каталог — там больше 100 популярных игр, валюта и ключи
          активации с доставкой от одной минуты.
        </p>
        <div className="empty-actions">
          <Link to="/" className="btn btn-primary">
            На главную
          </Link>
          <Link to="/catalog" className="btn btn-ghost">
            В каталог <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      </div>
    </div>
  )
}
