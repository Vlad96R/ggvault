import catalog from '../../shared/catalog.json'

// Причины возврата берутся из shared/catalog.json — сервер валидирует те же id.
export const returnReasons = catalog.returnReasons.map((reason) => ({
  id: reason.id,
  label: reason.label,
  hint: reason.hint ?? '',
  commentRequired: Boolean(reason.commentRequired),
}))

export const returnReasonById = Object.fromEntries(
  returnReasons.map((reason) => [reason.id, reason]),
)

export const findReturnReason = (id) => returnReasonById[id] ?? null

export const returnReasonLabel = (id) => returnReasonById[id]?.label ?? ''

export const returnCommentMin = 5
export const returnCommentMax = 500

// Причины отказа сотрудника при рассмотрении заявки на возврат.
export const returnRejectReasons = (catalog.returnRejectReasons ?? []).map((reason) => ({
  id: reason.id,
  label: reason.label,
  hint: reason.hint ?? '',
  commentRequired: Boolean(reason.commentRequired),
}))

export const returnRejectReasonById = Object.fromEntries(
  returnRejectReasons.map((reason) => [reason.id, reason]),
)

export const findReturnRejectReason = (id) => returnRejectReasonById[id] ?? null
