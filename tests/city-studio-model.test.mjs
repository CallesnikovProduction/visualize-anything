import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CityStudioModel, footprint, lotCenter, cityBounds } from '../src/visualization/neon-city/CityStudioModel.ts'
import { CityLocalStore, CITY_LOCAL_KEY } from '../src/visualization/neon-city/CityLocalStore.ts'

const catalog = [
  { id: 'one', footprint: [1, 1], floors: 2 },
  { id: 'wide', footprint: [2, 1], floors: 4 },
]
const stubData = () => {
  const values = new Map()
  return { values, broken: false, getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { if (this.broken) throw new Error('QuotaExceeded'); values.set(key, value) } }
}
const open = (stub = stubData(), seed) => ({ model: new CityStudioModel(catalog, new CityLocalStore(() => stub), seed), stub })
const lotAt = (model, index) => model.snapshot().draft.lots[index]
const editFirst = (model, patch) => model.modify(lotAt(model, 0).id, patch)

test('add places every candidate beside the selected (or last), not on the target, deterministically', () => {
  for (const _ of [1, 2]) {
    const { model } = open()
    assert.equal(model.add('wide'), true)
    assert.equal(model.add('one'), true)
    model.select(lotAt(model, 0).id)
    assert.equal(model.add('one'), true)
    model.select(null)
    assert.equal(model.add('one'), true)
    assert.deepEqual(model.snapshot().draft.lots.map(({ x, z }) => [x, z]), [[-1, 0], [1, 0], [-1, 1], [0, 1]])
    assert.deepEqual(lotCenter(lotAt(model, 0)), [0, .5])
    assert.deepEqual(cityBounds(model.snapshot().draft), { minX: -1, maxX: 2, minZ: 0, maxZ: 2 })
  }
})
test('overlap, invalid size, invalid asset and illegal rotate are refused; edits and undo stay lot-local', () => {
  const { model } = open()
  model.add('wide'); model.add('one')
  assert.equal(editFirst(model, { width: 3 }), false)
  assert.equal(editFirst(model, { floors: 9 }), false)
  assert.equal(editFirst(model, { catalogId: 'made-up' }), false)
  assert.equal(editFirst(model, { orientation: 1, floors: 6, palette: 'amber', emission: 28, x: -12 }), true)
  assert.deepEqual(footprint(lotAt(model, 0)), [1, 2])
  assert.deepEqual([lotAt(model, 0).x, lotAt(model, 0).floors, lotAt(model, 0).palette, lotAt(model, 0).emission], [-1, 6, 'amber', 28])
  assert.deepEqual([lotAt(model, 1).floors, lotAt(model, 1).palette], [2, 'violet'])
  assert.equal(model.undo(), true)
  assert.equal(lotAt(model, 0).orientation, 0)
  assert.equal(model.remove(lotAt(model, 1).id), true)
  assert.equal(model.snapshot().draft.lots.length, 1)
  assert.equal(model.undo(), true)
  assert.equal(model.snapshot().draft.lots.length, 2)
  assert.equal(editFirst(model, { orientation: 7 }), false)
})
test('fully occupied side search does not teleport a lot to an unrelated free cell', () => {
  const { model } = open()
  model.add('one')
  const core = lotAt(model, 0).id
  for (const _ of [1, 2, 3, 4]) { model.select(core); assert.equal(model.add('one'), true) }
  model.select(core)
  assert.equal(model.add('one'), false)
  assert.equal(model.snapshot().draft.lots.length, 5)
  assert.match(model.snapshot().status, /нет места/)
})
test('snapshot persists independently, only explicit publish assigns an immutable altar version', () => {
  const { model, stub } = open()
  model.add('wide')
  assert.equal(model.snapshot().published, null)
  assert.equal(model.snapshot().revision, 0)
  assert.equal(model.publish(), true)
  assert.equal(model.snapshot().revision, 1)
  assert.equal(model.snapshot().dirty, false)
  assert.notStrictEqual(model.snapshot().published.lots[0], model.snapshot().draft.lots[0])
  assert.throws(() => { model.snapshot().published.lots[0].floors = 8 }, TypeError)
  model.modify(lotAt(model, 0).id, { floors: 8 })
  model.add('one')
  const reloaded = open(stub).model
  assert.equal(reloaded.snapshot().published.lots.length, 1)
  assert.equal(reloaded.snapshot().published.lots[0].floors, 4)
  assert.equal(reloaded.snapshot().draft.lots[0].floors, 8)
  assert.equal(reloaded.snapshot().draft.lots.length, 2)
  assert.equal(reloaded.snapshot().revision, 1)
  assert.equal(reloaded.snapshot().dirty, true)
  assert.equal(reloaded.publish(), true)
  assert.equal(reloaded.snapshot().revision, 2)
  assert.equal(reloaded.snapshot().published.lots.length, 2)
  assert.equal(reloaded.publish(), false)
  assert.equal(reloaded.snapshot().revision, 2)
})
test('quota failure preserves previous altar but never blocks editing or undo in the session', () => {
  const { model, stub } = open()
  model.add('one')
  model.publish()
  stub.broken = true
  assert.equal(model.add('one'), true)
  assert.match(model.snapshot().status, /только в этом сеансе/)
  assert.equal(model.publish(), false)
  assert.match(model.snapshot().status, /Алтарь не изменён/)
  assert.equal(model.snapshot().published.lots.length, 1)
  assert.equal(model.snapshot().draft.lots.length, 2)
  assert.equal(model.undo(), true)
  assert.equal(model.snapshot().draft.lots.length, 1)
  assert.equal(open(stub).model.snapshot().published.lots.length, 1)
})
test('malformed draft never discards valid publication; overlapping and duplicate saved rows never reach view', () => {
  const { model, stub } = open()
  model.add('one'); model.publish()
  const saved = JSON.parse(stub.getItem(CITY_LOCAL_KEY))
  saved.draft.lots.push({ ...saved.draft.lots[0], id: 'different' })
  stub.setItem(CITY_LOCAL_KEY, JSON.stringify(saved))
  const reloaded = open(stub).model
  assert.deepEqual(reloaded.snapshot().draft, reloaded.snapshot().published)
  assert.equal(reloaded.snapshot().revision, 1)
  stub.setItem(CITY_LOCAL_KEY, 'malformed')
  assert.equal(open(stub).model.snapshot().published, null)
})

test('a stale open tab cannot overwrite an existing approval with either draft autosave or another approval', () => {
  const { model: first, stub } = open()
  const stale = open(stub).model
  first.add('one')
  assert.equal(first.publish(), true)
  const approved = stub.getItem(CITY_LOCAL_KEY)
  assert.equal(stale.add('wide'), true)
  assert.match(stale.snapshot().status, /Другая вкладка/)
  assert.equal(stale.snapshot().draft.lots[0].catalogId, 'wide')
  assert.equal(stale.publish(), false)
  assert.equal(stub.getItem(CITY_LOCAL_KEY), approved)
  const current = open(stub).model
  assert.equal(current.snapshot().revision, 1)
  assert.equal(current.snapshot().published.lots[0].catalogId, 'one')
  assert.equal(current.add('wide'), true)
  assert.equal(current.publish(), true)
  assert.equal(open(stub).model.snapshot().revision, 2)
})
