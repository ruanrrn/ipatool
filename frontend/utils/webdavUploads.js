/**
 * Reconcile client-side WebDAV upload states against an authoritative server snapshot.
 *
 * The backend keeps WebDAV upload states in memory; if the server restarts mid-upload
 * or an artifact is deleted, those entries disappear from `/api/ipa-files/webdav-uploads`.
 * Replacing the client map authoritatively guarantees stale `uploading` entries do not
 * keep buttons disabled or poll forever, while reporting interrupted uploads to the caller.
 *
 * @param {Record<string, any>} incoming - Authoritative snapshot from server
 * @param {Map<string, string>} watchedNames - Map of artifactId -> display name triggered in this session
 * @returns {{ nextUploads: Record<string, any>, hasActive: boolean, events: Array<{ type: 'completed' | 'failed' | 'interrupted', id: string, appName: string, state?: any }> }}
 */
export function reconcileWebdavUploadsSnapshot(incoming, watchedNames) {
  const nextUploads = {}
  if (incoming && typeof incoming === 'object') {
    for (const [id, state] of Object.entries(incoming)) {
      if (state && typeof state === 'object') {
        nextUploads[id] = state
      }
    }
  }

  const events = []
  if (watchedNames && typeof watchedNames.entries === 'function') {
    for (const [id, appName] of Array.from(watchedNames.entries())) {
      const state = nextUploads[id]
      if (!state) {
        watchedNames.delete(id)
        events.push({ type: 'interrupted', id, appName })
      } else if (state.status === 'completed') {
        watchedNames.delete(id)
        events.push({ type: 'completed', id, appName, state })
      } else if (state.status === 'failed') {
        watchedNames.delete(id)
        events.push({ type: 'failed', id, appName, state })
      }
    }
  }

  const hasActive = Object.values(nextUploads).some(state => state?.status === 'uploading')
  return { nextUploads, hasActive, events }
}
