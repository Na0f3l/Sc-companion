// Panneau Command : disposition des touches d'une page pour remplir la place disponible.
export const GAP = 10 // écart entre deux touches (px)
export const KEY_MAX = { w: 280, h: 240 } // au-delà (grand écran), les touches restent groupées au centre
const HOLE = 0.08 // une case vide coûte 8 % de la taille : 2 × 5 plutôt que 3 × 4 pour 10 touches

/**
 * Colonnes et lignes qui donnent les plus grandes touches dans w × h.
 * Écran en largeur (wide) : jamais plus de 2 lignes, et toujours 2 à partir de 5 touches (6 = 3 × 2, 14 = 7 × 2).
 */
export function gridFor(n: number, w: number, h: number, wide = w > h): { cols: number; rows: number } {
  let best = { cols: Math.max(1, Math.ceil(n / 2)), rows: n > 1 ? 2 : 1 }
  if (n < 1 || w <= 0 || h <= 0 || (wide && n >= 5)) return best
  let top = -1
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    if (wide && rows > 2) continue
    const side = Math.min(KEY_MAX.w, KEY_MAX.h, (w - GAP * (cols - 1)) / cols, (h - GAP * (rows - 1)) / rows)
    const score = side * (1 - HOLE * (cols * rows - n))
    if (score > top) {
      top = score
      best = { cols, rows }
    }
  }
  return best
}
