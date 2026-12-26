import type { ProductId, Stage, StoreKind, Weather } from './catalog'

/** Все деньги целые, в рублях: так итоги сходятся без ошибок округления. */
export interface StockLine {
  qty: number
  /** Сколько стоил этот остаток при закупке (на всю партию, а не за штуку). */
  value: number
  price: number
  /** Вес спроса: 1 в начале игры, дальше меняется адаптацией. */
  weight: number
}

export interface Store {
  id: number
  name: string
  kind: StoreKind
  cash: number
  stock: Partial<Record<ProductId, StockLine>>
}

export type RuleMode = 'fixed' | 'sales'

export interface Rule {
  id: number
  storeId: number
  productId: ProductId
  enabled: boolean
  mode: RuleMode
  /** fixed: заказать, когда остаток вместе с товаром в пути ниже этого числа. */
  min: number
  /** fixed: до скольких штук пополнять. */
  target: number
  /** sales: на сколько дней продаж держать запас. */
  days: number
}

export interface Delivery {
  id: number
  storeId: number
  source: 'player' | 'auto'
  /** День, в который машина приезжает к открытию. */
  arrivesDay: number
  items: { productId: ProductId; qty: number; unitCost: number }[]
}

export type OpType =
  | 'start' | 'supply' | 'sale' | 'rent' | 'upgrade' | 'withdraw' | 'deposit'
  | 'cash_out' | 'cash_in' | 'goods_out' | 'goods_in' | 'price'

export type OpSource = 'player' | 'auto' | 'customer' | 'system'

export interface OpItem {
  productId: ProductId
  /** Изменение остатка: плюс при поставке, минус при продаже. */
  qty: number
  /** Цена за штуку: закупочная в поставке, розничная в продаже. */
  unitPrice: number
  /** Изменение стоимости запаса по закупочным ценам. */
  valueDelta: number
  qtyBefore: number
  qtyAfter: number
}

/** Запись журнала. После проведения её никто не меняет. */
export interface Operation {
  id: number
  day: number
  hour: number
  storeId: number
  type: OpType
  source: OpSource
  cashDelta: number
  cashBefore: number
  cashAfter: number
  /** Изменение кармана владельца. */
  ownerDelta: number
  note: string
  items: OpItem[]
}

export type AutoKind = 'ordered' | 'received' | 'short'

export interface AutoEvent {
  day: number
  hour: number
  storeId: number
  productId: ProductId
  kind: AutoKind
  text: string
  /** Операция, которую вызвала автоматизация, если она уже проведена. */
  opId: number | null
}

/** Строка дневника адаптации: по каким данным и как изменился спрос. */
export interface AdaptEvent {
  day: number
  storeId: number
  productId: ProductId
  sold: number
  missed: number
  refused: number
  before: number
  after: number
}

/** Счётчики дня по товару. */
export interface DayCount { sold: number; missed: number; refused: number }

export interface GameState {
  seed: number
  rng: number
  day: number
  hour: number
  stage: Stage
  weather: Weather
  /** Прогноз на завтра, всегда сбывается: на него можно опираться при заказе. */
  tomorrow: Weather
  pocket: number
  totalWithdrawn: number
  totalRevenue: number
  stores: Store[]
  rules: Rule[]
  deliveries: Delivery[]
  /** Счётчики спроса за текущий день, ключ «точка:товар». */
  today: Record<string, DayCount>
  /** Продажи в штуках за последние 7 дней, ключ «точка:товар», свежий день последний. */
  history: Record<string, number[]>
  nextId: { op: number; rule: number; delivery: number; store: number }
}

export type Command =
  | { type: 'advance'; hours: number }
  | { type: 'order'; storeId: number; items: { productId: ProductId; qty: number }[]; express: boolean }
  | { type: 'accept'; deliveryId: number }
  | { type: 'reject'; deliveryId: number }
  | { type: 'price'; storeId: number; productId: ProductId; price: number }
  | { type: 'withdraw'; storeId: number; amount: number }
  | { type: 'deposit'; storeId: number; amount: number }
  | { type: 'rule_save'; rule: Omit<Rule, 'id'> & { id?: number } }
  | { type: 'rule_delete'; ruleId: number }
  | { type: 'upgrade' }
  | { type: 'branch'; fromStoreId: number }
  | { type: 'move_cash'; fromStoreId: number; toStoreId: number; amount: number }
  | { type: 'move_goods'; fromStoreId: number; toStoreId: number; productId: ProductId; qty: number }
  | { type: 'adapt_reset' }

/** Что случилось за команду: этим живут анимации и подсказки. */
export interface Visit {
  storeId: number
  hour: number
  bought: ProductId[]
  missed: ProductId[]
  refused: ProductId[]
  sum: number
}

export interface Outcome {
  state: GameState
  ops: Operation[]
  auto: AutoEvent[]
  adapt: AdaptEvent[]
  visits: Visit[]
}

/** Ошибка правил игры: её текст показываем игроку как есть. */
export class GameError extends Error {}
