import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import Stars from './Stars.jsx'
import { productTypes } from '../data/games.js'
import { isStaffRole } from '../data/staff.js'
import { useStore } from '../store/context.js'
import { formatPrice } from '../utils/format.js'

export default function GameCard({ game, type }) {
  const { addToCart, user, favorites, toggleFavorite, pushToast } = useStore()
  const typedProducts = type ? game.products.filter((product) => product.type === type) : []
  const products = typedProducts.length ? typedProducts : game.products
  const linkType = typedProducts.length && type !== 'currency' ? type : undefined
  // Товары с приостановленной продажей не участвуют в цене «от» и быстром добавлении
  const activeProducts = products.filter((product) => !product.paused)
  const priceProducts = activeProducts.length ? activeProducts : products
  const minPrice = priceProducts.length
    ? Math.min(...priceProducts.map((product) => product.price))
    : 0
  const typeInfo = productTypes.find((item) => item.id === linkType)
  const subtitle = typeInfo && linkType !== 'currency' ? typeInfo.label : game.currency

  // Если в карточке всего один активный товар — добавляем его в корзину плюсиком без перехода на страницу игры
  const singleProduct = products.length === 1 && !products[0].paused ? products[0] : null
  const isStaff = isStaffRole(user?.role)

  const handleQuickAdd = (event) => {
    event.preventDefault()
    event.stopPropagation()
    addToCart(game, singleProduct, 1)
  }

  const isFavorite = favorites.includes(game.id)
  const handleFavorite = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!user) {
      pushToast('Войдите, чтобы добавлять игры в избранное', 'error')
      return
    }
    toggleFavorite(game.id, { silent: true }).then((added) => {
      pushToast(added ? `${game.title} — в избранном` : `${game.title} — убрано из избранного`)
    })
  }

  return (
    <Link
      to={`/game/${game.id}${linkType ? `?type=${linkType}` : ''}`}
      className="game-card"
      style={{ '--accent-a': game.accent[0], '--accent-b': game.accent[1] }}
    >
      <div className="game-cover">
        {game.image ? (
          <img className="game-cover-img" src={game.image} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="game-emoji" aria-hidden="true">
            {game.emoji}
          </span>
        )}
        {game.releaseStatus === 'preorder' && (
          <span className="game-tag preorder-tag">
            <Icon name="gift" size={12} /> Предзаказ
          </span>
        )}
        <button
          type="button"
          className={`fav-toggle${isFavorite ? ' active' : ''}`}
          onClick={handleFavorite}
          aria-label={
            isFavorite
              ? `Убрать ${game.title} из избранного`
              : `Добавить ${game.title} в избранное`
          }
          aria-pressed={isFavorite}
          title={isFavorite ? 'Убрать из избранного' : 'В избранное'}
        >
          <Icon name="heart" size={16} strokeWidth={2} />
        </button>
        <span className="game-tag">{game.genres?.[0] ?? game.category}</span>
        <span className="game-cover-glow" aria-hidden="true" />
      </div>
      <div className="game-body">
        <div className="game-title-wrap">
          <h3>{game.title}</h3>
          <p>{subtitle}</p>
        </div>
        <span className="game-rating">
          <Stars value={game.rating} size={13} />
          <b>{Number(game.rating ?? 0).toFixed(1)}</b>
          {game.reviews ? <small>{game.reviews}</small> : null}
        </span>
      </div>
      <div className="game-foot">
        <span className="game-price-label">
          от <b>{formatPrice(minPrice)}</b>
        </span>
        {singleProduct && !isStaff ? (
          <button
            type="button"
            className="game-quick-add"
            onClick={handleQuickAdd}
            aria-label={`Добавить ${game.title} в корзину`}
            title="Добавить в корзину"
          >
            <Icon name="plus" size={16} />
          </button>
        ) : (
          <span className="game-arrow" aria-hidden="true">
            <Icon name="arrowRight" size={16} />
          </span>
        )}
      </div>
    </Link>
  )
}
