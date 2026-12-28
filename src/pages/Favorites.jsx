import { Link } from 'react-router-dom'
import EmptyArt from '../components/EmptyArt.jsx'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import { plural } from '../utils/format.js'
import { useStore } from '../store/context.js'

export default function Favorites() {
  const { games, favorites, favoritesLoaded } = useStore()
  const favoriteGames = favorites
    .map((id) => games.find((game) => game.id === id))
    .filter(Boolean)

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Избранное</span>
          </nav>
          <h1>Избранное</h1>
          <p>
            Игры, которые вы отметили сердечком. Добавляйте сюда понравившееся, чтобы
            вернуться к покупке в удобный момент.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          {favoriteGames.length > 0 ? (
            <>
              <p className="catalog-meta">
                <span>
                  {favoriteGames.length}{' '}
                  {plural(favoriteGames.length, 'игра', 'игры', 'игр')} в избранном
                </span>
              </p>
              <div className="games-grid">
                {favoriteGames.map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <EmptyArt variant="search" />
              <h3>
                {favoritesLoaded ? 'В избранном пока пусто' : 'Загружаем избранное…'}
              </h3>
              <p>
                {favoritesLoaded
                  ? 'Нажмите на сердечко на карточке игры в каталоге — она появится здесь.'
                  : 'Проверяем, какие игры вы отметили сердечком.'}
              </p>
              <div className="empty-actions">
                <Link to="/catalog" className="btn btn-primary">
                  В каталог <Icon name="arrowRight" size={15} />
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
