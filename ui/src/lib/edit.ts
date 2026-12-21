/** Work area of an inpaint: SDXL's native ~1 MP, never upscaled more than this. */
const AREA = 1024 * 1024
/** a bigger crop is painted at its own size up to this, so the repainted area is not softer than the rest */
const MAX_AREA = 1.5 * AREA
const MAX_SCALE = 4
/** context kept around the strokes, and the smallest crop side, so the model sees what it is painting into */
const MIN_SIDE = 512

/**
 * Crop around the painted pixels (RGBA, alpha > 127: faint eraser residue does not count) with context padding, and the size to paint it at.
 * null when nothing is painted.
 * ponytail: one box around all strokes; two far-apart spots make one big crop (less zoom), split per region if that bites.
 */
export function cropBox(rgba: ArrayLike<number>, W: number, H: number) {
  let [x0, y0, x1, y1] = [W, H, -1, -1]
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (rgba[(y * W + x) * 4 + 3] > 127) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  if (x1 < 0) return null
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.5) + 32
  // one axis: padded span grown to the minimum side, then shifted back inside the image
  const span = (a: number, b: number, size: number) => {
    const len = Math.min(size, Math.max(b - a + 1 + 2 * pad, MIN_SIDE))
    const start = Math.round((a + b + 1) / 2 - len / 2)
    return [Math.max(0, Math.min(start, size - len)), len]
  }
  const [x, cw] = span(x0, x1, W)
  const [y, ch] = span(y0, y1, H)
  const area = cw * ch
  const scale = area > AREA ? Math.min(1, Math.sqrt(MAX_AREA / area)) : Math.min(MAX_SCALE, Math.sqrt(AREA / area))
  const r8 = (n: number) => Math.max(64, Math.round(n / 8) * 8)
  return { x, y, cw, ch, w: r8(cw * scale), h: r8(ch * scale) }
}
