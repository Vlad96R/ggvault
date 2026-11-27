// Роли и подписи сотрудников. Сами сотрудники хранятся в БД (server/), здесь — только справочники.
export const staffRoles = {
  admin: 'Администратор',
  operator: 'Оператор',
  booster: 'Исполнитель',
}

export const isStaffRole = (role) => role === 'admin' || role === 'operator' || role === 'booster'

export const initialsOf = (name) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
