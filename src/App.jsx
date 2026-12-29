import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import CartDrawer from './components/CartDrawer.jsx'
import ChatAlerts from './components/ChatAlerts.jsx'
import Footer from './components/Footer.jsx'
import Header from './components/Header.jsx'
import ScrollToTop from './components/ScrollToTop.jsx'
import SupportChat from './components/SupportChat.jsx'
import Toasts from './components/Toasts.jsx'
import { isStaffRole } from './data/staff.js'
import Admin from './pages/Admin.jsx'
import Catalog from './pages/Catalog.jsx'
import Checkout from './pages/Checkout.jsx'
import Contacts from './pages/Contacts.jsx'
import Faq from './pages/Faq.jsx'
import Favorites from './pages/Favorites.jsx'
import GamePage from './pages/GamePage.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import NotFound from './pages/NotFound.jsx'
import Orders from './pages/Orders.jsx'
import Favorites from './pages/Favorites.jsx'
import Finder from './pages/Finder.jsx'
import Register from './pages/Register.jsx'
import Reviews from './pages/Reviews.jsx'
import { useStore } from './store/context.js'

const pageTitles = {
  '/': 'GGVAULT — игровая валюта с моментальной доставкой',
  '/catalog': 'Каталог игровых товаров — GGVAULT',
  '/finder': 'Подбор игры для тебя — GGVAULT',
  '/checkout': 'Оформление заказа — GGVAULT',
  '/orders': 'Мои заказы — GGVAULT',
  '/favorites': 'Избранное — GGVAULT',
  '/admin': 'Центр заказов — GGVAULT',
  '/login': 'Вход — GGVAULT',
  '/register': 'Регистрация — GGVAULT',
  '/faq': 'Вопросы и ответы — GGVAULT',
  '/contacts': 'Контакты и поддержка — GGVAULT',
  '/reviews': 'Отзывы клиентов — GGVAULT',
  '/favorites': 'Избранное — GGVAULT',
}

function AuthOnly({ children }) {
  const { user } = useStore()
  const { pathname } = useLocation()
  if (!user) {
    return <Navigate to="/login" replace state={{ from: pathname }} />
  }
  // У сотрудников нет корзины — оформление заказа им недоступно
  if (isStaffRole(user.role)) {
    return <Navigate to="/admin" replace />
  }
  return children
}

function StaffOnly({ children }) {
  const { user } = useStore()
  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/admin' }} />
  }
  if (!isStaffRole(user.role)) {
    return <Navigate to="/orders" replace />
  }
  return children
}

export default function App() {
  const { pathname } = useLocation()
  const { games, user } = useStore()
  // Чат поддержки — клиентский виджет. У сотрудников вместо него панель
  // «Обращения из чата» в центре заказов, поэтому лаунчер им не показываем
  const showSupportChat = !isStaffRole(user?.role)
  // На входе и регистрации — только форма, без шапки и подвала
  const isAuthPage = pathname === '/login' || pathname === '/register'

  useEffect(() => {
    const game = pathname.startsWith('/game/')
      ? games.find((item) => pathname === `/game/${item.id}`)
      : null
    document.title = game
      ? `${game.title} — ${game.currency} | GGVAULT`
      : (pageTitles[pathname] ?? 'Страница не найдена — GGVAULT')
  }, [pathname, games])

  return (
    <>
      <ScrollToTop />
      {!isAuthPage && <Header />}
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/finder" element={<Finder />} />
          <Route path="/game/:id" element={<GamePage />} />
          <Route
            path="/checkout"
            element={
              <AuthOnly>
                <Checkout />
              </AuthOnly>
            }
          />
          <Route path="/orders" element={<Orders />} />
          <Route
            path="/favorites"
            element={
              <AuthOnly>
                <Favorites />
              </AuthOnly>
            }
          />
          <Route
            path="/admin"
            element={
              <StaffOnly>
                <Admin />
              </StaffOnly>
            }
          />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/reviews" element={<Reviews />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {!isAuthPage && <Footer />}
      <CartDrawer />
      {showSupportChat && <SupportChat />}
      {/* Окно уведомлений о новых сообщениях в чате — только для смены */}
      {isStaffRole(user?.role) && <ChatAlerts />}
      <Toasts />
    </>
  )
}
