import { expect, test } from 'vitest'
import { cropBox } from './edit'

const painted = (W: number, H: number, x0: number, y0: number, x1: number, y1: number) => {
  const a = new Uint8Array(W * H * 4)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) a[(y * W + x) * 4 + 3] = 255
  return a
}

test('nothing painted (or only faint eraser residue): no crop', () => {
  expect(cropBox(new Uint8Array(16 * 16 * 4), 16, 16)).toBeNull()
  expect(cropBox(new Uint8Array(16 * 16 * 4).fill(100), 16, 16)).toBeNull()
})

test('a small spot gets a padded crop inside the image, painted at ~1 MP', () => {
  const b = cropBox(painted(1344, 768, 1300, 10, 1339, 49), 1344, 768)!
  expect(b.x).toBeGreaterThanOrEqual(0)
  expect(b.y).toBe(0)
  expect(b.x + b.cw).toBe(1344) // shifted back inside at the right edge
  expect([b.cw, b.ch]).toEqual([512, 512]) // grown to the minimum side
  expect(b.x).toBeLessThanOrEqual(1300)
  expect([b.w, b.h]).toEqual([1024, 1024])
})

test('a big area covers the whole image and is painted at its own size up to ~1.5 MP', () => {
  const b = cropBox(painted(1344, 768, 100, 100, 1200, 700), 1344, 768)!
  expect(b).toMatchObject({ x: 0, y: 0, cw: 1344, ch: 768 })
  expect(b.w * b.h).toBeLessThan(1.1 * 1024 * 1024)
  const t = cropBox(painted(1248, 1824, 100, 100, 1100, 1700), 1248, 1824)!
  expect(t).toMatchObject({ cw: 1248, ch: 1824 })
  expect(t.w % 8 + (t.h % 8)).toBe(0)
  expect(t.w * t.h).toBeGreaterThan(1.4 * 1024 * 1024)
  expect(t.w * t.h).toBeLessThan(1.55 * 1024 * 1024)
})
