import assert from 'node:assert/strict'
import test from 'node:test'
import { viewportGrid } from '../src/engine/rendering/ViewportRenderer.ts'

test('pixel grid differs by preset and Retina displays the same visible pixel size', () => {
  const base = viewportGrid(1120, 700, 1, 'balanced')
  assert.equal(base.width, 560)
  assert.equal(base.height, 350)
  assert.equal(base.cssPixelsPerSampleX, 2)
  const retina = viewportGrid(1120, 700, 2, 'balanced')
  assert.equal(retina.width, base.width)
  assert.equal(retina.height, base.height)
  assert.equal(retina.devicePixelRatio * retina.cssPixelsPerSampleX, 4)
  assert.ok(viewportGrid(1120, 700, 1, 'low').width < base.width)
  assert.ok(viewportGrid(1120, 700, 1, 'high').width > base.width)
})

test('extreme viewports preserve aspect in CSS, respect hardware and fill budgets', () => {
  const a = viewportGrid(8192, 4000, 3, 'high')
  assert.ok(a.width * a.height <= 1_500_000)
  assert.ok(a.width <= 2048)
  assert.ok(a.height <= 2048)
  assert.equal(a.cssWidth / a.cssHeight, 8192 / 4000)
  const capped = viewportGrid(2400, 1080, 1, 'high', [510, 660])
  assert.equal(capped.width, 510)
  assert.ok(capped.height < 660)
  const tiny = viewportGrid(0, 0, 0, 'low')
  assert.equal(tiny.width, 1)
  assert.equal(tiny.height, 1)
  assert.equal(tiny.devicePixelRatio, 1)
})
