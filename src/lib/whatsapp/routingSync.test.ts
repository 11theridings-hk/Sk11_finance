import assert from 'node:assert/strict'
import test from 'node:test'
import { excludeConflictingGroups } from './routingConflict'

test('excludeConflictingGroups keeps non-conflicting groups', () => {
  const groups = [
    { jid: '111@g.us', label: 'a' },
    { jid: '222@g.us', label: 'b' },
  ]
  const { kept, skipped } = excludeConflictingGroups(groups, [
    { kind: 'group', value: '111@g.us', existingProjectId: 'sk11' },
  ])
  assert.deepEqual(kept, [{ jid: '222@g.us', label: 'b' }])
  assert.deepEqual(skipped, [{ jid: '111@g.us', existingProjectId: 'sk11' }])
})

test('excludeConflictingGroups without details skips all groups (phones-only retry)', () => {
  const groups = [
    { jid: '120363410686846136@g.us', label: 'shared' },
  ]
  const { kept, skipped } = excludeConflictingGroups(groups, undefined)
  assert.deepEqual(kept, [])
  assert.deepEqual(skipped, [{ jid: '120363410686846136@g.us' }])
})

test('excludeConflictingGroups treats @g.us values without kind as groups', () => {
  const groups = [{ jid: '333@g.us' }]
  const { kept, skipped } = excludeConflictingGroups(groups, [
    { kind: '', value: '333@g.us', existingProjectId: 'other' },
  ])
  assert.deepEqual(kept, [])
  assert.deepEqual(skipped, [{ jid: '333@g.us', existingProjectId: 'other' }])
})
