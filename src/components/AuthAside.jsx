import Icon from './Icon.jsx'

const content = {
  register: {
    title: 'Зачем создавать аккаунт',
    items: [
      {
        icon: 'mail',
        title: 'Чеки на почту',
        text: 'Номер заказа, чек и уведомление о зачислении придут на e-mail.',
      },
      {
        icon: 'refresh',
        title: 'История покупок',
        text: 'Все заказы и их статусы сохраняются в личном кабинете.',
      },
      {
        icon: 'gift',
        title: 'Промокоды и бонусы',
        text: 'Персональные скидки для постоянных клиентов и быстрый повтор заказа.',
      },
    ],
    note: 'E-mail обязателен: на него придут чек и статус доставки. Пароль от игрового аккаунта не нужен.',
  },
  login: {
    title: 'Ваш аккаунт GGVAULT',
    items: [
      {
        icon: 'bolt',
        title: 'Быстрый вход',
        text: 'Достаточно e-mail и пароля — без кода из SMS и лишних шагов.',
      },
      {
        icon: 'refresh',
        title: 'Заказы под рукой',
        text: 'Проверяйте статус доставки и повторяйте покупки в один клик.',
      },
      {
        icon: 'shield',
        title: 'Безопасно',
        text: 'Пароль хранится в виде хеша и не передаётся третьим лицам.',
      },
    ],
    note: 'Аккаунт и сессия хранятся на сервере. Используйте ту же почту, что указывали при регистрации.',
  },
}

export default function AuthAside({ mode }) {
  const data = content[mode] ?? content.login

  return (
    <aside className="auth-side">
      <div className="panel auth-benefits">
        <h2>{data.title}</h2>
        <ul className="auth-benefits-list">
          {data.items.map((item) => (
            <li key={item.title}>
              <span className="auth-benefit-icon">
                <Icon name={item.icon} size={18} />
              </span>
              <div>
                <b>{item.title}</b>
                <p>{item.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="auth-note">
          <Icon name="lock" size={16} />
          <span>{data.note}</span>
        </div>
      </div>

      <div className="side-note">
        <Icon name="headset" size={18} />
        <div>
          <b>Нужна помощь?</b>
          <p>Поддержка работает 24/7 — поможем со входом и заказами.</p>
        </div>
      </div>
    </aside>
  )
}
