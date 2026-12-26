import type { OpSource, OpType } from './types'

export const OP_TITLE: Record<OpType, string> = {
  start: 'Старт', supply: 'Поставка', sale: 'Продажа', rent: 'Аренда', upgrade: 'Развитие',
  withdraw: 'Забрал себе', deposit: 'Внёс в кассу', cash_out: 'Перевод из кассы', cash_in: 'Перевод в кассу',
  goods_out: 'Отгрузка на точку', goods_in: 'Приход с точки', price: 'Смена цены',
}

export const SOURCE_TITLE: Record<OpSource, string> = {
  player: 'Игрок', auto: 'Автозаказ', customer: 'Покупатель', system: 'Игра',
}
