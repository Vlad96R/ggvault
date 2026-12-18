import { useState } from 'react'
import Icon from './Icon.jsx'
import { useStore } from '../store/context.js'

// Секция безопасности личного кабинета: подтверждение e-mail и двухфакторная
// защита (TOTP-приложение + резервные коды). Показывается клиентам.
export default function SecurityPanel() {
  const { user, verifyEmail, resendVerification, setup2FA, enable2FA, disable2FA, pushToast } =
    useStore()
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [busy, setBusy] = useState(false)
  // Настройка 2FA: загруженный QR + ввод первого кода + резервные коды после
  const [setup, setSetup] = useState(null) // { otpauthUrl, qrSvg }
  const [totpCode, setTotpCode] = useState('')
  const [totpError, setTotpError] = useState('')
  const [backupCodes, setBackupCodes] = useState(null)
  const [disablePassword, setDisablePassword] = useState('')
  const [disableOpen, setDisableOpen] = useState(false)

  if (!user || user.role !== 'user') return null

  const handleVerify = async (event) => {
    event.preventDefault()
    setBusy(true)
    const result = await verifyEmail({ code })
    setBusy(false)
    if (!result.ok) {
      setCodeError(result.message)
      pushToast(result.message, 'error')
      return
    }
    setCode('')
    setCodeError('')
    pushToast('Почта подтверждена — заказы доступны!')
  }

  const handleResend = async () => {
    try {
      const data = await resendVerification()
      if (data.sent) pushToast(`Новый код отправлен на ${data.user.email}`)
    } catch (error) {
      pushToast(error.message, 'error')
    }
  }

  const startSetup = async () => {
    setSetup(null)
    setTotpCode('')
    setTotpError('')
    try {
      const data = await setup2FA()
      setSetup(data)
    } catch (error) {
      pushToast(error.message, 'error')
    }
  }

  const handleEnable = async (event) => {
    event.preventDefault()
    const result = await enable2FA({ code: totpCode })
    if (!result.ok) {
      setTotpError(result.message)
      pushToast(result.message, 'error')
      return
    }
    setSetup(null)
    setTotpCode('')
    setTotpError('')
    setBackupCodes(result.backupCodes)
    pushToast('Двухфакторная защита включена!')
  }

  const handleDisable = async (event) => {
    event.preventDefault()
    const result = await disable2FA({ password: disablePassword })
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    setDisableOpen(false)
    setDisablePassword('')
    pushToast('Двухфакторная защита выключена')
  }

  return (
    <div className="panel security-panel">
      <div className="panel-head">
        <div>
          <h2>Безопасность</h2>
          <p className="muted">Подтверждение почты и второй фактор входа.</p>
        </div>
        <span className={`step-chip ${user.totpEnabled ? 'on' : ''}`}>
          {user.totpEnabled ? '2FA включена' : '2FA выключена'}
        </span>
      </div>

      <div className="security-body">
        {!user.emailVerified && (
          <form className="security-block verify-block" onSubmit={handleVerify}>
            <div className="security-block-head">
              <Icon name="shield" size={17} />
              <b>Подтвердите e-mail</b>
            </div>
            <p className="muted">
              На {user.email} отправлен 6-значный код. Заказы и отзывы откроются после
              подтверждения.
            </p>
            <div className="verify-row">
              <input
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setCodeError('')
                }}
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                autoComplete="one-time-code"
                aria-label="Код из письма"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || code.length !== 6}
              >
                Подтвердить
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleResend}>
                Отправить повторно
              </button>
            </div>
            {codeError && <small className="field-error">{codeError}</small>}
          </form>
        )}

        {user.totpEnabled ? (
          <div className="security-block">
            <div className="security-block-head">
              <Icon name="key" size={17} />
              <b>Приложение-аутентификатор подключено</b>
            </div>
            <p className="muted">
              При входе помимо пароля запрашивается код из приложения. Резервные коды уже
              выданы — при потере доступа войдите одним из них, затем перевыпустите набор.
            </p>
            {disableOpen ? (
              <form className="verify-row" onSubmit={handleDisable}>
                <input
                  type="password"
                  value={disablePassword}
                  onChange={(event) => setDisablePassword(event.target.value)}
                  placeholder="Пароль для отключения 2FA"
                  autoComplete="current-password"
                  aria-label="Пароль для отключения двухфакторной защиты"
                />
                <button type="submit" className="btn btn-danger">
                  Выключить 2FA
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setDisableOpen(false)}
                >
                  Отмена
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDisableOpen(true)}
              >
                <Icon name="shield" size={15} /> Отключить двухфакторную защиту
              </button>
            )}
          </div>
        ) : (
          <div className="security-block">
            <div className="security-block-head">
              <Icon name="key" size={17} />
              <b>Двухфакторная защита выключена</b>
            </div>
            <p className="muted">
              Подключите приложение-аутентификатор (Google Authenticator, Яндекс Ключ,
              1Password): при входе будет запрашиваться 6-значный код. Резервные коды спасут,
              если телефон потеряется.
            </p>
            {!setup ? (
              <button type="button" className="btn btn-primary" onClick={startSetup}>
                <Icon name="key" size={15} /> Подключить аутентификатор
              </button>
            ) : (
              <div className="totp-setup">
                <div
                  className="totp-qr"
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
                />
                <div className="totp-hint">
                  <p className="muted">
                    Отсканируйте QR-код приложением или введите ключ вручную:
                  </p>
                  <code className="totp-url">{setup.otpauthUrl}</code>
                  <form className="verify-row" onSubmit={handleEnable}>
                    <input
                      value={totpCode}
                      onChange={(event) => {
                        setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                        setTotpError('')
                      }}
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      autoComplete="one-time-code"
                      aria-label="Код из приложения"
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={totpCode.length !== 6}
                    >
                      Включить 2FA
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setSetup(null)}
                    >
                      Отмена
                    </button>
                  </form>
                  {totpError && <small className="field-error">{totpError}</small>}
                </div>
              </div>
            )}
          </div>
        )}

        {backupCodes && (
          <div className="security-block backup-block" role="status">
            <div className="security-block-head">
              <Icon name="gift" size={17} />
              <b>Резервные коды — сохраните их</b>
            </div>
            <p className="muted">
              Каждый код срабатывает один раз, если нет доступа к приложению. Показываются
              только сейчас:
            </p>
            <div className="backup-codes">
              {backupCodes.map((item) => (
                <code key={item}>{item}</code>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
