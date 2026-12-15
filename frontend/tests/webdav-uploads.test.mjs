import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcileWebdavUploadsSnapshot } from '../utils/webdavUploads.js'

test('empty server snapshot after restart clears stale uploading state and stops polling', () => {
  const watched = new Map([['art-1', 'Minis']])
  const { nextUploads, hasActive, events } = reconcileWebdavUploadsSnapshot({}, watched)

  assert.deepEqual(nextUploads, {})
  assert.equal(hasActive, false)
  assert.equal(watched.size, 0)
  assert.deepEqual(events, [{ type: 'interrupted', id: 'art-1', appName: 'Minis' }])
})

test('partial snapshot reconciles completed, failed, interrupted, and still-uploading entries', () => {
  const watched = new Map([
    ['art-done', 'iSH'],
    ['art-fail', 'Quark'],
    ['art-lost', 'Stash'],
    ['art-run', 'Minis']
  ])
  const incoming = {
    'art-done': { status: 'completed', progress: 100 },
    'art-fail': { status: 'failed', progress: 35, error: 'HTTP 502' },
    'art-run': { status: 'uploading', progress: 60 }
  }

  const { nextUploads, hasActive, events } = reconcileWebdavUploadsSnapshot(incoming, watched)

  assert.equal(hasActive, true)
  assert.deepEqual(Object.keys(nextUploads).sort(), ['art-done', 'art-fail', 'art-run'])
  assert.equal('art-lost' in nextUploads, false)
  assert.deepEqual(Array.from(watched.keys()), ['art-run'])
  assert.deepEqual(
    events.map(e => ({ type: e.type, id: e.id, appName: e.appName })),
    [
      { type: 'completed', id: 'art-done', appName: 'iSH' },
      { type: 'failed', id: 'art-fail', appName: 'Quark' },
      { type: 'interrupted', id: 'art-lost', appName: 'Stash' }
    ]
  )
})

test('unwatched stale uploading entries are also dropped when absent from server snapshot', () => {
  const watched = new Map()
  const { nextUploads, hasActive, events } = reconcileWebdavUploadsSnapshot(
    { 'art-other': { status: 'completed', progress: 100 } },
    watched
  )

  assert.deepEqual(nextUploads, { 'art-other': { status: 'completed', progress: 100 } })
  assert.equal(hasActive, false)
  assert.deepEqual(events, [])
})

test('reconcile preserves skipped flag on completed fast-skipped backup events', () => {
  const watched = new Map([['art-skip', 'iSH']])
  const { nextUploads, hasActive, events } = reconcileWebdavUploadsSnapshot(
    { 'art-skip': { status: 'completed', progress: 100, skipped: true } },
    watched
  )

  assert.equal(hasActive, false)
  assert.equal(watched.size, 0)
  assert.equal(nextUploads['art-skip'].skipped, true)
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'completed')
  assert.equal(events[0].state.skipped, true)
})
