import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { useStore } from '../store/context.js'

const contactCards = [
  {
    icon: 'telegram',
    title: 'Telegram',
    value: '@ggvault',
    text: 'Самый быстрый канал. Отвечаем в среднем за 2 минуты.',
    href: 'https://t.me/ggvault',
    cta: 'Открыть чат',
  },
  {
    icon: 'mail',
    title: 'E-mail',
    value: 'help@ggvault.ru',
    text: 'Для чеков, возвратов и подробных обращений.',
    href: 'mailto:help@ggvault.ru',
    cta: 'Написать письмо',
  },
  {
    icon: 'discord',
    title: 'Discord',
    value: 'GGVAULT Community',
    text: 'Новости, розыгрыши и общение с другими игроками.',
    href: 'https://discord.com',
    cta: 'Зайти на сервер',
  },
]

const topics = ['Вопрос по заказу', 'Проблема с оплатой', 'Возврат средств', 'Сотрудничество', 'Другое']

export default function Contacts() {
  const { pushToast, openChat } = useStore()
  const [form, setForm] = useState({ name: '', contact: '', topic: topics[0], message: '' })
  const [errors, setErrors] = useState({})
  const [sent, setSent] = useState(false)

  const update = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Укажите ваше имя'
    if (form.contact.trim().length < 3) next.contact = 'Укажите Telegram, e-mail или телефон'
    if (form.message.trim().length < 10) next.message = 'Опишите вопрос хотя бы в 10 символах'
    setErrors(next)
    if (Object.keys(next).length > 0) {
      pushToast('Проверьте заполнение формы', 'error')
      return
    }
    setSent(true)
    pushToast('Сообщение отправлено. Ответим в течение 15 минут!')
    setForm({ name: '', contact: '', topic: topics[0], message: '' })
  }

  return (
    <div className="page">
      <section className="page-head">
        <div className="page-head-bg" aria-hidden="true" />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span>/</span>
            <span aria-current="page">Контакты</span>
          </nav>
          <span className="eyebrow">Поддержка 24/7</span>
          <h1>Свяжитесь с нами</h1>
          <p>
            Поможем с заказом, оплатой и возвратом. Выберите удобный канал — операторы на связи в
            любое время суток.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="contact-grid">
            {contactCards.map((card) => (
              <a
                key={card.title}
                href={card.href}
                target={card.href.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                className="contact-card"
              >
                <span className="contact-icon">
                  <Icon name={card.icon} size={22} />
                </span>
                <h2>{card.title}</h2>
                <b>{card.value}</b>
                <p>{card.text}</p>
                <span className="contact-link">
                  {card.cta} <Icon name="arrowRight" size={15} />
                </span>
              </a>
            ))}
          </div>

          <div className="support-chat-cta">
            <span className="support-chat-cta-icon">
              <Icon name="headset" size={22} />
            </span>
            <div>
              <b>Нужен ответ прямо сейчас?</b>
              <p>
                Откройте онлайн-чат: помощник ответит сразу, а оператор подключится, если
                понадобится.
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openChat}>
              <Icon name="chat" size={16} /> Открыть чат
            </button>
          </div>

          <div className="contact-layout">
            <div className="panel contact-form-panel">
              <div className="panel-head">
                <div>
                  <h2>Оставить сообщение</h2>
                  <p className="muted">Ответим на указанный контакт в течение 15 минут.</p>
                </div>
                <span className="panel-badge">
                  <Icon name="clock" size={13} /> 24/7
                </span>
              </div>

              {sent ? (
                <div className="contact-success">
                  <span className="order-success-icon">
                    <Icon name="check" size={22} />
                  </span>
                  <h3>Сообщение отправлено</h3>
                  <p>
                    Спасибо! Оператор уже получил обращение и скоро свяжется с вами. Если вопрос
                    срочный — напишите в Telegram.
                  </p>
                  <div className="empty-actions">
                    <button type="button" className="btn btn-primary" onClick={() => setSent(false)}>
                      Написать ещё
                    </button>
                    <a
                      href="https://t.me/ggvault"
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost"
                    >
                      <Icon name="telegram" size={16} /> Telegram
                    </a>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate>
                  <div className="form-grid">
                    <label className={`field${errors.name ? ' has-error' : ''}`}>
                      <span>Ваше имя *</span>
                      <input
                        value={form.name}
                        onChange={(event) => update('name', event.target.value)}
                        placeholder="Как к вам обращаться"
                      />
                      {errors.name && <small className="field-error">{errors.name}</small>}
                    </label>
                    <label className={`field${errors.contact ? ' has-error' : ''}`}>
                      <span>Контакт для связи *</span>
                      <input
                        value={form.contact}
                        onChange={(event) => update('contact', event.target.value)}
                        placeholder="@telegram, e-mail или телефон"
                      />
                      {errors.contact && <small className="field-error">{errors.contact}</small>}
                    </label>
                  </div>

                  <label className="field">
                    <span>Тема обращения</span>
                    <div className="select-wrap">
                      <select
                        value={form.topic}
                        onChange={(event) => update('topic', event.target.value)}
                      >
                        {topics.map((topic) => (
                          <option key={topic}>{topic}</option>
                        ))}
                      </select>
                      <Icon name="chevronDown" size={16} />
                    </div>
                  </label>

                  <label className={`field${errors.message ? ' has-error' : ''}`}>
                    <span>Сообщение *</span>
                    <textarea
                      rows={5}
                      value={form.message}
                      onChange={(event) => update('message', event.target.value)}
                      placeholder="Опишите ситуацию. Если есть номер заказа — укажите его."
                    />
                    {errors.message && <small className="field-error">{errors.message}</small>}
                  </label>

                  <button type="submit" className="btn btn-primary">
                    Отправить сообщение <Icon name="arrowRight" size={16} />
                  </button>
                </form>
              )}
            </div>

            <aside className="contact-side">
              <div className="panel">
                <h3>График работы</h3>
                <div className="schedule">
                  <div>
                    <span>Telegram</span>
                    <b>Круглосуточно</b>
                  </div>
                  <div>
                    <span>E-mail</span>
                    <b>Круглосуточно</b>
                  </div>
                  <div>
                    <span>Среднее время ответа</span>
                    <b>2–15 минут</b>
                  </div>
                </div>
              </div>

              <div className="side-note">
                <Icon name="shield" size={18} />
                <div>
                  <b>Безопасность прежде всего</b>
                  <p>
                    Сотрудники GGVAULT никогда не запрашивают пароль, коды из SMS или доступ к
                    почте.
                  </p>
                </div>
              </div>

              <div className="panel contact-order-link">
                <Icon name="gift" size={20} />
                <div>
                  <b>Уже есть заказ?</b>
                  <p>Проверьте его статус в личном кабинете.</p>
                </div>
                <Link to="/orders" className="btn btn-ghost btn-sm">
                  Мои заказы
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </div>
  )
}
