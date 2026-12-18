import { session } from './storage'
import { authRealm, isMockPath } from './runtime'

const PREFIX = 'fancyqube-upload:v1:'
const MAX_AGE = 24 * 60 * 60 * 1000
interface SavedUpload { uploadId: string; expiresAt: number }
const memory = new Map<string, SavedUpload>()

async function sampledFingerprint(input: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', input)
    return 'sha256:' + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // HTTP LAN deployments have no Web Crypto. This bounded fingerprint only matches
  // a reselected file to a session; the server verifies the uploaded file separately.
  const hashes = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35]
  const primes = [0x01000193, 0x85ebca77, 0xc2b2ae3d, 0x27d4eb2f]
  for (const byte of input) {
    for (let i = 0; i < hashes.length; i++) hashes[i] = Math.imul(hashes[i]! ^ byte, primes[i]!) >>> 0
  }
  return 'sample128:' + hashes.map((value) => value.toString(16).padStart(8, '0')).join('')
}

/** Only identifiers and bounded file fingerprints are saved; never tokens, URLs or file contents. */
export async function uploadSessionKey(kbId: string, file: File, folder = '', versionDate?: string | null) {
  const saved = session.get<{ user?: { id?: string }; realm?: string; expiresAt?: number }>('fancyqube-token')
  const realm = authRealm()
  const account = saved?.realm === realm && (saved.expiresAt ?? 0) > Date.now() ? saved.user?.id : undefined
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 64 * 1024)).arrayBuffer())
  const metadata = new TextEncoder().encode(JSON.stringify([file.name, file.size, file.lastModified, file.type]))
  const input = new Uint8Array(metadata.length + head.length + tail.length)
  input.set(metadata); input.set(head, metadata.length); input.set(tail, metadata.length + head.length)
  const fingerprint = await sampledFingerprint(input)
  return { key: PREFIX + JSON.stringify([realm, isMockPath('/knowledge') ? 'mock' : 'live', account ?? null, kbId, folder, versionDate ?? '', fingerprint]), persistent: !!account }
}

type Key = Awaited<ReturnType<typeof uploadSessionKey>>
function parse(raw: string | null): SavedUpload | undefined {
  try {
    const value = JSON.parse(raw ?? 'null')
    if (typeof value?.uploadId === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value.uploadId)
      && Number.isFinite(value.expiresAt) && value.expiresAt > Date.now() && value.expiresAt <= Date.now() + MAX_AGE) return value
  } catch { /* damaged or unavailable storage cannot prevent an upload */ }
}

function prune() {
  for (const [key, value] of memory) if (value.expiresAt <= Date.now()) memory.delete(key)
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX) && !parse(localStorage.getItem(key))) localStorage.removeItem(key)
  } catch { /* privacy mode */ }
}

export function readUploadSession(id: Key): SavedUpload | undefined {
  prune()
  let value = memory.get(id.key)
  try { if (!value && id.persistent) value = parse(localStorage.getItem(id.key)) } catch { /* privacy mode */ }
  return value
}

export function saveUploadSession(id: Key, uploadId: string, expiresAt?: string) {
  const expiry = Date.parse(expiresAt ?? '')
  const value = { uploadId, expiresAt: Number.isFinite(expiry) ? Math.min(expiry, Date.now() + MAX_AGE) : Date.now() + MAX_AGE }
  memory.set(id.key, value)
  try { if (id.persistent) localStorage.setItem(id.key, JSON.stringify(value)) } catch { /* memory retry remains available */ }
}

export function removeUploadSession(id: Key) {
  memory.delete(id.key)
  try { localStorage.removeItem(id.key) } catch { /* privacy mode */ }
}
