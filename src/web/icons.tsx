// Рисунки товаров в квадрате 32×32. Используются и на витрине, и в таблицах.
import type { ReactNode } from 'react'
import { product, type ProductId } from '../core/catalog'

const ART: Record<ProductId, ReactNode> = {
  water: <><path d="M13 3h6v4l3 5v15a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V12l3-5z" fill="#9bd8f2" /><rect x="13" y="2" width="6" height="4" fill="#1c6fb3" /><rect x="10" y="15" width="12" height="7" fill="#fff" /><path d="M12 19q2-2 4 0t4 0" stroke="#1c6fb3" strokeWidth="1.5" fill="none" /></>,
  soda: <><rect x="9" y="4" width="14" height="25" rx="3" fill="#d43d2a" /><path d="M9 18q7-7 14-3v6q-7-4-14 3z" fill="#fff" /><rect x="10" y="3" width="12" height="3" rx="1" fill="#b9c4c9" /></>,
  chips: <><path d="M7 4h18l-1 4 1 20H7l1-20z" fill="#f2a516" /><path d="M7 4h18l-1 4H8zM8 25h17v3H7z" fill="#c97f05" /><ellipse cx="16" cy="17" rx="6" ry="4.5" fill="#ffe08a" /><path d="M12 17q4-3 8 0" stroke="#c97f05" fill="none" /></>,
  choco: <><rect x="5" y="9" width="22" height="14" rx="1" fill="#5b2f1c" /><path d="M5 9h9l-2 14H5z" fill="#7a3fb0" /><path d="M20 9v14M14 16h13" stroke="#3d1d0f" /></>,
  gum: <><rect x="4" y="12" width="24" height="9" rx="1" fill="#ef6fa7" /><path d="M4 12h6v9H4z" fill="#fff" /><path d="M13 16.5h12" stroke="#fff" strokeWidth="2" /></>,
  bread: <><path d="M4 14q0-6 7-6h10q7 0 7 6 0 2-2 3v8H6v-8q-2-1-2-3z" fill="#d08a3c" /><path d="M11 12l3 4M16 12l3 4M21 12l3 4" stroke="#f5cf94" strokeWidth="2" /></>,
  milk: <><path d="M9 11l4-7h7l3 7v18H9z" fill="#f7fbfd" stroke="#a9bcc6" /><path d="M9 17h14v7H9z" fill="#3b8fd0" /><path d="M9 11h14" stroke="#a9bcc6" /></>,
  icecream: <><path d="M10 15h12l-6 15z" fill="#d99a4e" /><circle cx="16" cy="10" r="7" fill="#fff4e4" stroke="#e5c9a5" /><path d="M10 12q3 4 6 1t6 0" stroke="#ef6fa7" strokeWidth="2" fill="none" /></>,
  coffee: <><rect x="8" y="5" width="16" height="24" rx="2" fill="#3b2418" /><rect x="8" y="5" width="16" height="4" fill="#c9a227" /><ellipse cx="16" cy="18" rx="4" ry="5.5" fill="#c58b57" /><path d="M16 13q-2 5 0 10" stroke="#3b2418" fill="none" /></>,
  sausage: <><rect x="3" y="11" width="26" height="10" rx="5" fill="#b8483b" /><ellipse cx="25" cy="16" rx="3.4" ry="5" fill="#f0a698" /><path d="M9 11v10M14 11v10" stroke="#8d3026" /></>,
  cheese: <><path d="M3 20L24 7q5 3 5 9v9H3z" fill="#ffd21f" /><path d="M3 20h26" stroke="#d6a400" /><circle cx="11" cy="23" r="1.6" fill="#d6a400" /><circle cx="21" cy="14" r="2" fill="#d6a400" /><circle cx="23" cy="23" r="1.4" fill="#d6a400" /></>,
  tea: <><rect x="5" y="8" width="22" height="19" fill="#2f7d4a" /><path d="M5 8l3-4h16l3 4z" fill="#1f5a34" /><path d="M16 22q-6-4 0-10 6 6 0 10z" fill="#bfe3a5" /></>,
  soap: <><rect x="4" y="12" width="24" height="13" rx="5" fill="#8fd3c8" /><rect x="9" y="15.5" width="14" height="6" rx="3" fill="#c9efe8" /><circle cx="24" cy="8" r="2.5" fill="#c9efe8" /><circle cx="19" cy="6" r="1.6" fill="#c9efe8" /></>,
  battery: <><rect x="6" y="8" width="8" height="20" rx="1" fill="#26343a" /><rect x="18" y="8" width="8" height="20" rx="1" fill="#26343a" /><path d="M6 8h8v6H6zM18 8h8v6h-8z" fill="#e07b1a" /><path d="M8.5 5h3v3h-3zM20.500 5h3v3h-3z" fill="#9aa8ae" /></>,
}

/** Рисунок внутри чужого SVG. */
export function ProductArt({ id }: { id: ProductId }) {
  return ART[id]
}

export function ProductIcon({ id, size = 32 }: { id: ProductId; size?: number }) {
  return <svg className="picon" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={product(id).name}>{ART[id]}</svg>
}
