import { Link } from 'react-router-dom'
import Accordion from '../components/Accordion.jsx'
import Icon from '../components/Icon.jsx'
import { faq } from '../data/games.js'

export default function Faq() {
  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">FAQ</span>
          </nav>
          <span className="eyebrow">Помощь</span>
          <h1>Вопросы и ответы</h1>
          <p>
            Всё о доставке, безопасности и оплате игровой валюты. Если ответа нет — поддержка на
            связи круглосуточно.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container faq-layout">
          <aside className="faq-side">
            <div className="panel support-panel">
              <span className="support-icon">
                <Icon name="headset" size={26} />
              </span>
              <h2>Не нашли ответ?</h2>
              <p>
                Опишите ситуацию и номер заказа — оператор ответит в среднем за 2 минуты.
              </p>
              <a
                href="https://t.me/ggvault"
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-block"
              >
                <Icon name="telegram" size={16} /> Написать в Telegram
              </a>
              <a href="mailto:help@ggvault.ru" className="btn btn-ghost btn-block">
                <Icon name="mail" size={16} /> help@ggvault.ru
              </a>
              <span className="support-meta">
                <Icon name="clock" size={14} /> Ежедневно, 24/7
              </span>
            </div>

            <div className="side-note">
              <Icon name="shield" size={18} />
              <div>
                <b>Мы не запрашиваем пароль</b>
                <p>
                  Если кто-то просит у вас данные аккаунта от имени GGVAULT — это мошенники.
                </p>
              </div>
            </div>

            <div className="panel faq-links">
              <h3>Полезные разделы</h3>
              <Link to="/catalog">
                Каталог игр <Icon name="arrowRight" size={15} />
              </Link>
              <Link to="/orders">
                Мои заказы <Icon name="arrowRight" size={15} />
              </Link>
              <Link to="/contacts">
                Связаться с нами <Icon name="arrowRight" size={15} />
              </Link>
            </div>
          </aside>

          <div className="faq-main">
            <Accordion items={faq} defaultOpen={0} />
            <div className="faq-cta">
              <div>
                <h3>Готовы пополнить валюту или купить ключ?</h3>
                <p>
                  Больше 100 популярных игр, доставка от 1 минуты и скидка 10% по промокоду GG10.
                </p>
              </div>
              <Link to="/catalog" className="btn btn-primary">
                В каталог <Icon name="arrowRight" size={16} />
              </Link>
            </div>

            <div className="panel rules-panel" id="rules">
              <div className="panel-head">
                <div>
                  <span className="eyebrow">Правила</span>
                  <h2>Правила сервиса</h2>
                  <p>Коротко о том, как работает покупка на GGVAULT.</p>
                </div>
              </div>
              <ul className="rules-list">
                <li>
                  <b>Верные данные.</b> Перед оплатой укажите точный игровой ник, UID или тег. Если
                  валюта ушла на неверный аккаунт из-за ошибки в данных, возврат невозможен.
                </li>
                <li>
                  <b>Доставка.</b> Обычно зачисление занимает от 1 до 10 минут после оплаты. При
                  высокой нагрузке на сервера игры срок может увеличиться до 30 минут.
                </li>
                <li>
                  <b>Возврат.</b> До зачисления или при техническом сбое со стороны сервиса деньги
                  возвращаются полностью. После успешной доставки цифровой товар считается
                  использованным.
                </li>
                <li>
                  <b>Безопасность.</b> Мы не просим пароль, коды из SMS или доступ к почте. Оплата
                  проходит через защищённое соединение.
                </li>
                <li>
                  <b>Поддержка.</b> По вопросам заказа пишите в чат или на help@ggvault.ru — укажите
                  номер заказа, чтобы мы быстрее нашли оплату.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
