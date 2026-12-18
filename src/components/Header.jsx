import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import Icon from './Icon.jsx'
import { isStaffRole, staffRoles } from '../data/staff.js'
import { useStore } from '../store/context.js'

const navLinks = [
  { to: '/catalog', label: 'Каталог' },
  { to: '/finder', label: 'Подбор игры для тебя' },
  { to: '/#how', label: 'Как это работает' },
  { to: '/#reviews', label: 'Отзывы' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contacts', label: 'Контакты' },
]

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { cartCount, openCart, user, logout, pushToast, theme, toggleTheme } = useStore()

  useEffect(() => {
    document.body.classList.toggle('no-scroll', menuOpen)
    return () => document.body.classList.remove('no-scroll')
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  const handleLogout = () => {
    logout()
    closeMenu()
    pushToast('Вы вышли из аккаунта')
  }

  const initial = user?.name?.trim()?.[0]?.toUpperCase() ?? '?'
  const isStaff = isStaffRole(user?.role)
  const accountHome = isStaff ? '/admin' : '/orders'
  const accountSubtitle = isStaff ? staffRoles[user.role] : user?.email

  return (
    <>
      <header className="site-header">
      <div className="top-strip">
        <div className="container top-strip-inner">
          <span>
            <Icon name="bolt" size={14} /> Доставка от 1 минуты
          </span>
          <span className="top-strip-promo">
            <Icon name="gift" size={14} /> Промокод <b>GG10</b> — скидка 10% на первый заказ
          </span>
          <span className="top-strip-rating">
            <Icon name="star" size={14} /> 4.9 / 5 — 58 000+ заказов
          </span>
        </div>
      </div>

      <div className="container header-inner">
        <Link to="/" className="logo">
          <span className="logo-mark" aria-hidden="true">
            G
          </span>
          <span className="logo-text">
            GG<span>VAULT</span>
            <small>игровая валюта</small>
          </span>
        </Link>

        <nav className="main-nav" aria-label="Основная навигация">
          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="header-actions">
          <div className="account-area desktop-only">
            {user ? (
              <>
                <Link to={accountHome} className="account-chip" title={user.email}>
                  <span className="account-avatar" aria-hidden="true">
                    {initial}
                  </span>
                  <span className="account-meta">
                    <b>{user.name}</b>
                    <small>{accountSubtitle}</small>
                  </span>
                  {isStaff && <span className="account-staff-badge">Staff</span>}
                </Link>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleLogout}
                  aria-label="Выйти из аккаунта"
                  title="Выйти"
                >
                  <Icon name="logout" size={18} />
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Войти
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
          {!isStaff && (
            <button
              type="button"
              className="cart-btn"
              onClick={openCart}
              aria-label={cartCount > 0 ? `Корзина, товаров: ${cartCount}` : 'Корзина'}
            >
              <Icon name="cart" size={20} />
              <span className="cart-btn-label">Корзина</span>
              {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
            </button>
          )}
          <button
            type="button"
            className="burger"
            onClick={() => setMenuOpen((value) => !value)}
            aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={menuOpen}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </div>

      </header>

      {menuOpen && (
        <div className="mobile-menu">
          <div className="mobile-account">
            {user ? (
              <>
                <Link to={accountHome} className="mobile-account-info" onClick={closeMenu}>
                  <span className="account-avatar" aria-hidden="true">
                    {initial}
                  </span>
                  <div>
                    <b>{user.name}</b>
                    <small>{isStaff ? `${staffRoles[user.role]} · ${user.email}` : user.email}</small>
                  </div>
                </Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout}>
                  <Icon name="logout" size={15} /> Выйти
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm" onClick={closeMenu}>
                  Войти
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm" onClick={closeMenu}>
                  Регистрация
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm mobile-theme-toggle"
            onClick={toggleTheme}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
            {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          </button>

          <nav aria-label="Мобильная навигация">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="mobile-nav-link"
                onClick={closeMenu}
              >
                {link.label}
                <Icon name="arrowRight" size={16} />
              </Link>
            ))}
            <Link to="/orders" className="mobile-nav-link" onClick={closeMenu}>
              Мои заказы
              <Icon name="arrowRight" size={16} />
            </Link>
            {isStaff && (
              <Link to="/admin" className="mobile-nav-link" onClick={closeMenu}>
                Центр заказов
                <span className="mobile-nav-badge">Staff</span>
                <Icon name="arrowRight" size={16} />
              </Link>
            )}
          </nav>
          <div className="mobile-menu-footer">
            <span>Поддержка 24/7</span>
            <a href="https://t.me/ggvault" target="_blank" rel="noreferrer">
              <Icon name="telegram" size={16} /> @ggvault
            </a>
          </div>
        </div>
      )}
    </>
  )
}
