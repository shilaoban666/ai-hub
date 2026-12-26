import assert from 'node:assert/strict'
import test from 'node:test'
import { groupSessionsByDay } from '../src/utils/session-groups.js'
import { SHORTCUTS, matchesShortcut, shortcutKeys } from '../src/utils/shortcuts.js'

const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).toISOString()
const labels = groups => groups.map(group => [group.label, group.items.map(item => item.id)])

test('conversations are grouped by day and keep their order', () => {
  const groups = groupSessionsByDay([
    { id: 1, last_message_at: at(2026, 12, 23, 1) },
    { id: 2, last_message_at: at(2026, 12, 22, 23) },
    { id: 3, last_message_at: at(2026, 12, 20) },
    { id: 4, last_message_at: at(2026, 12, 1) },
    { id: 5, last_message_at: at(2026, 6, 1) },
    { id: 6, created_at: at(2026, 12, 23, 0) },
  ], new Date(2026, 11, 23, 9))
  assert.deepEqual(labels(groups), [
    ['今天', [1, 6]], ['昨天', [2]], ['最近 7 天', [3]], ['最近 30 天', [4]], ['更早', [5]],
  ])
})

test('a conversation without any time still shows up', () => {
  assert.deepEqual(labels(groupSessionsByDay([{ id: 9 }])), [['更早', [9]]])
  assert.deepEqual(groupSessionsByDay([]), [])
})

const press = (key, extra = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, isComposing: false, ...extra })

test('shortcuts need the exact modifier keys', () => {
  assert.equal(matchesShortcut(press('k', { ctrlKey: true }), SHORTCUTS.search, false), true)
  assert.equal(matchesShortcut(press('k', { metaKey: true }), SHORTCUTS.search, true), true)
  assert.equal(matchesShortcut(press('k', { ctrlKey: true }), SHORTCUTS.search, true), false)
  assert.equal(matchesShortcut(press('k'), SHORTCUTS.search, false), false)
  assert.equal(matchesShortcut(press('O', { ctrlKey: true, shiftKey: true }), SHORTCUTS.newChat, false), true)
  assert.equal(matchesShortcut(press('o', { ctrlKey: true }), SHORTCUTS.newChat, false), false)
})

test('typing with an input method never triggers a shortcut', () => {
  assert.equal(matchesShortcut(press('k', { ctrlKey: true, isComposing: true }), SHORTCUTS.search, false), false)
})

test('key hints follow the platform', () => {
  assert.deepEqual(shortcutKeys(SHORTCUTS.newChat, false), ['Ctrl', 'Shift', 'O'])
  assert.deepEqual(shortcutKeys(SHORTCUTS.search, true), ['⌘', 'K'])
})
