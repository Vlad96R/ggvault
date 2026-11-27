import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'

const catalogLinks = [
  { to: '/game/fortnite', label: 'Fortnite' },
  { to: '/game/roblox', label: 'Roblox' },
  { to: '/game/genshin-impact', label: 'Genshin Impact' },
  { to: '/game/valorant', label: 'Valorant' },
  { to: '/catalog', label: 'Все игры' },
]

const helpLinks = [
  { to: '/#how', label: 'Как это работает' },
  { to: '/faq', label: 'Вопросы и ответы' },
  { to: '/orders', label: 'Мои заказы' },
  { to: '/login', label: 'Вход в аккаунт' },
  { to: '/register', label: 'Регистрация' },
  { to: '/#reviews', label: 'Отзывы' },
]

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <Link to="/" className="logo">
            <span className="logo-mark" aria-hidden="true">
              G
            </span>
            <span className="logo-text">
              GG<span>VAULT</span>
              <small>игровая валюта</small>
            </span>
          </Link>
          <p>
            Магазин игровой валюты с 2019 года. Моментальная доставка, официальные методы
            пополнения и поддержка, которая отвечает в любое время.
          </p>
          <div className="footer-socials">
            <a href="https://t.me/ggvault" target="_blank" rel="noreferrer" aria-label="Telegram">
              <Icon name="telegram" size={18} />
            </a>
            <a href="https://discord.com" target="_blank" rel="noreferrer" aria-label="Discord">
              <Icon name="discord" size={18} />
            </a>
            <a href="mailto:help@ggvault.ru" aria-label="Почта">
              <Icon name="mail" size={18} />
            </a>
          </div>
        </div>

        <div className="footer-col">
          <h3>Каталог</h3>
          {catalogLinks.map((link) => (
            <Link key={link.label} to={link.to}>
              {link.label}
            </Link>
          ))}
        </div>

        <div className="footer-col">
          <h3>Покупателям</h3>
          {helpLinks.map((link) => (
            <Link key={link.label} to={link.to}>
              {link.label}
            </Link>
          ))}
        </div>

        <div className="footer-col">
          <h3>Поддержка</h3>
          <a href="https://t.me/ggvault" target="_blank" rel="noreferrer">
            Telegram · @ggvault
          </a>
          <a href="mailto:help@ggvault.ru">help@ggvault.ru</a>
          <span className="footer-muted">Ежедневно, 24/7</span>
          <div className="footer-pay">
            <span>МИР</span>
            <span>VISA</span>
            <span>MC</span>
            <span>СБП</span>
            <span>USDT</span>
          </div>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} GGVAULT. Все права защищены.</span>
        <span>
          Сервис не аффилирован с правообладателями игр. Все товарные знаки принадлежат их
          владельцам.
        </span>
      </div>
    </footer>
  )
}
