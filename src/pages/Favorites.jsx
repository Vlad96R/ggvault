import { Link } from 'react-router-dom'
import GameCard from '../components/GameCard.jsx'
import Icon from '../components/Icon.jsx'
import { useStore } from '../store/context.js'

export default function Favorites() {
  const { games, favorites } = useStore()
  const favoriteGames = games.filter((game) => favorites.includes(game.id))

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <h1>Избранное</h1>
          <p>
            {favoriteGames.length
              ? `Игр в избранном: ${favoriteGames.length}`
              : 'Здесь появятся игры, которые вы отметили сердечком'}
          </p>
        </div>
      </section>
      <section className="container">
        {favoriteGames.length ? (
          <div className="catalog-grid">
            {favoriteGames.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <Icon name="heart" size={48} />
            <h2>Пока ничего нет</h2>
            <p>Отметьте игры сердечком в каталоге — они соберутся здесь.</p>
            <Link className="btn btn-primary" to="/catalog">
              Перейти в каталог
            </Link>
          </div>
        )}
      </section>
    </div>
  )
}
