// Улица с точкой: здание по формату, витрина с настоящими остатками, погода и покупатели.
import { useEffect, useState } from 'react'
import { FORMATS, type ProductId, type StoreKind, type Weather } from '../core/catalog'
import type { Store, Visit } from '../core/types'
import { rub } from './format'
import { ProductArt } from './icons'

interface Walker extends Visit { key: number; delay: number; coat: string; lane: number }

const COATS = ['#c4472f', '#2f6db0', '#7b4a9c', '#cf8a1d', '#3a7a4a', '#4a5a66', '#b2447a']
/** Больше на экран не выводим: остальные покупатели всё равно учтены в журнале. */
const MAX_WALKERS = 8
let nextKey = 0

export function Scene({ store, hour, weather, visits, tick, truck }: {
  store: Store; hour: number; weather: Weather; visits: Visit[]; tick: number; truck: boolean
}) {
  const [walkers, setWalkers] = useState<Walker[]>([])

  useEffect(() => {
    const here = visits.filter((v) => v.storeId === store.id).slice(0, 3)
    if (here.length === 0) return
    setWalkers((old) => [...old, ...here.map((v, i) => ({
      ...v, key: nextKey++, delay: i * 700, coat: COATS[nextKey % COATS.length]!, lane: nextKey % 3,
    }))].slice(-MAX_WALKERS))
    // Новая порция приходит вместе с часом (tick), сам массив visits меняется тогда же.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  useEffect(() => setWalkers([]), [store.id])

  const evening = hour >= 18
  const title = `${FORMATS[store.kind].title} «${store.name}», ${evening ? 'вечер' : 'день'}`
  return (
    <svg className={`scene ${evening ? 'evening' : ''} ${weather}`} viewBox="0 0 900 360" preserveAspectRatio="xMidYMax slice" role="img" aria-label={title}>
      <rect className="sky" width="900" height="300" />
      {weather !== 'rain' && <circle className="sun" cx={230 + (hour - 9) * 36} cy={evening ? 116 : 92} r={weather === 'heat' ? 34 : 24} />}
      <City evening={evening} />
      <rect y="292" width="900" height="68" className="pavement" />
      <path d="M0 292h900" className="curb" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${i * 80 + 10} 292l-22 68`} className="tile" />)}
      <Building store={store} evening={evening} />
      {truck && <Truck />}
      {walkers.map((w) => (
        <Person key={w.key} w={w} onGone={() => setWalkers((old) => old.filter((x) => x.key !== w.key))} />
      ))}
      {weather === 'rain' && <g className="drops" aria-hidden="true">
        {Array.from({ length: 46 }, (_, i) => <path key={i} d={`M${(i * 197) % 900} ${(i * 83) % 300 - 40}l-6 22`} style={{ animationDelay: `${-(i % 9) * 90}ms` }} />)}
      </g>}
    </svg>
  )
}

function City({ evening }: { evening: boolean }) {
  const blocks = [[0, 150, 110], [118, 190, 74], [560, 130, 96], [664, 176, 120], [792, 112, 108]] as const
  return (
    <g className="city">
      {blocks.map(([x, y, w], b) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={292 - y} />
          {Array.from({ length: Math.floor((w - 12) / 22) * Math.floor((280 - y) / 26) }, (_, i) => {
            const cols = Math.floor((w - 12) / 22)
            const lit = evening && (i * 7 + b) % 3 === 0
            return <rect key={i} className={lit ? 'lit' : 'pane'} x={x + 10 + (i % cols) * 22} y={y + 12 + Math.floor(i / cols) * 26} width="11" height="14" />
          })}
        </g>
      ))}
    </g>
  )
}

const SHAPE: Record<StoreKind, { x: number; w: number; top: number; cols: number; rows: number; cell: number }> = {
  kiosk: { x: 318, w: 218, top: 128, cols: 5, rows: 1, cell: 38 },
  shop: { x: 232, w: 340, top: 96, cols: 7, rows: 2, cell: 38 },
  branch: { x: 232, w: 340, top: 96, cols: 7, rows: 2, cell: 38 },
}

function Building({ store, evening }: { store: Store; evening: boolean }) {
  const { x, w, top, cols, rows, cell } = SHAPE[store.kind]
  const goods = Object.entries(store.stock) as [ProductId, { qty: number; price: number }][]
  const rowH = 58
  const windowTop = top + 58
  const door = x + w - 50
  const winW = cols * cell + 8
  const stripes = Math.round(w / 28)
  return (
    <g className={`building ${store.kind}`}>
      <rect x={x} y={top} width={w} height={296 - top} className="wall" />
      {store.kind !== 'kiosk' && <rect x={x - 8} y={top - 10} width={w + 16} height="12" className="cornice" />}
      <rect x={x + 10} y={top + 8} width={w - 20} height="26" className="sign" />
      <text x={x + w / 2} y={top + 27} textAnchor="middle" className="signText">{FORMATS[store.kind].title} «{store.name}»</text>

      {Array.from({ length: stripes }, (_, i) => {
        const sw = (w + 16) / stripes
        return <path key={i} d={`M${x - 8 + i * sw} ${top + 38}h${sw}v14q${-sw / 2} 10 ${-sw} 0z`} className={i % 2 ? 'stripeB' : 'stripeA'} />
      })}

      <rect x={x + 10} y={windowTop} width={winW} height={rows * rowH} className={evening ? 'window glow' : 'window'} />
      {goods.slice(0, cols * rows).map(([id, l], i) => {
        const gx = x + 14 + (i % cols) * cell
        const gy = windowTop + Math.floor(i / cols) * rowH
        const shown = Math.min(3, Math.ceil(l.qty / 12))
        return (
          <g key={id}>
            {l.qty === 0
              ? <g className="ghost" transform={`translate(${gx + 4} ${gy + 9})`}><ProductArt id={id} /></g>
              : Array.from({ length: shown }, (_, n) => <g key={n} transform={`translate(${gx + 1 + n * 4} ${gy + 5 + n * 2.5}) scale(.88)`}><ProductArt id={id} /></g>)}
            <rect x={gx + 1} y={gy + 41} width={cell - 4} height="14" className={l.qty === 0 ? 'priceTag out' : 'priceTag'} />
            <text x={gx + cell / 2 - 1} y={gy + 51.500} textAnchor="middle" className="priceText">{l.qty === 0 ? 'нет' : l.price}</text>
          </g>
        )
      })}
      {store.kind === 'kiosk'
        ? <><rect x={x + 10} y={windowTop + rowH} width={w - 20} height="8" className="counter" /><path d={`M${x + 24} ${windowTop + rowH + 22}h${w - 48}v24h${-(w - 48)}z`} className="panel" /></>
        : <><rect x={door + 12} y="196" width="32" height="96" className="door" /><circle cx={door + 18} cy="246" r="2.5" className="knob" /></>}
    </g>
  )
}

function Truck() {
  return (
    <g className="truck" aria-label="Машина поставщика">
      <rect x="584" y="216" width="104" height="66" className="cargo" />
      <text x="636" y="255" textAnchor="middle" className="cargoText">ПОСТАВКА</text>
      <path d="M688 236h26l18 22v24h-44z" className="cab" />
      <path d="M696 242h16l11 15h-27z" className="glass" />
      {[610, 708].map((cx) => <g key={cx}><circle cx={cx} cy="284" r="12" className="tyre" /><circle cx={cx} cy="284" r="5" className="hub" /></g>)}
    </g>
  )
}

function Person({ w, onGone }: { w: Walker; onGone: () => void }) {
  const lost = w.missed.length > 0 ? w.missed[0] : w.refused[0]
  const text = w.sum > 0 ? `+${rub(w.sum)}` : w.missed.length > 0 ? 'нет в продаже' : w.refused.length > 0 ? 'дорого' : ''
  const icons = w.sum > 0 ? [...new Set(w.bought)].slice(0, 3) : lost ? [lost] : []
  const width = text.length * 7.4 + icons.length * 20 + 18
  return (
    <g className="walker" style={{ animationDelay: `${w.delay}ms` }} onAnimationEnd={(e) => { if (e.animationName === 'walk') onGone() }}>
      <g transform={`translate(${(w.lane - 1) * 62} ${w.lane * 9})`}>
        <g className="step">
          <path d="M-5 312l-3 24M5 312l4 24" className="legs" />
          <path d="M-11 316v-24q0-12 11-12t11 12v24z" fill={w.coat} />
          <circle cy="270" r="9.500" className="face" />
          <path d="M-10 268q0-11 10-11t10 11z" className="hat" />
        </g>
        {text && (
          <g className={`bubble ${w.sum > 0 ? 'good' : 'bad'}`} style={{ animationDelay: `${w.delay}ms` }}>
            <rect x={-width / 2} y="222" width={width} height="26" rx="4" />
            <path d="M-5 247h10l-5 7z" />
            {icons.map((id, i) => <g key={id} transform={`translate(${-width / 2 + 6 + i * 20} 226) scale(.56)`}><ProductArt id={id} /></g>)}
            <text x={-width / 2 + 9 + icons.length * 20} y="240">{text}</text>
          </g>
        )}
      </g>
    </g>
  )
}
