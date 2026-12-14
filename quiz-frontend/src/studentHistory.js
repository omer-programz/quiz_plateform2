export function createHistoryCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
export function normalizeHistoryCode(value) { return value.trim().toLowerCase() }
export function validHistoryCode(value) { return /^[a-f0-9]{32}$/.test(normalizeHistoryCode(value)) }
