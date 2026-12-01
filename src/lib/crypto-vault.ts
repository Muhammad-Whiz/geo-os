import crypto from 'node:crypto'

// Credential vault: AES-256-GCM envelope encryption for camera/NVR secrets.
// The key comes from APP_ENCRYPTION_KEY (32 bytes hex, 64 hex chars).
// Sealed records (cipherText, iv, tag) are stored in the Credential table and
// the plaintext NEVER leaves the server: no API returns it. The future
// integration gateway is the only intended consumer, via seal/unseal here.

function getKey(): Buffer {
  const hex = process.env.APP_ENCRYPTION_KEY
  if (!hex || hex.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(
      'APP_ENCRYPTION_KEY must be 64 hex characters (32 bytes). Generate one with: openssl rand -hex 32'
    )
  }
  return Buffer.from(hex, 'hex')
}

export function sealSecret(plaintext: string): { cipherText: string; iv: string; tag: string } {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv)
  const cipherText = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    cipherText: cipherText.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  }
}

export function openSecret(sealed: { cipherText: string; iv: string; tag: string }): string {
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(sealed.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(sealed.cipherText, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}

// Password hashing: scrypt with per-user salt (node built-in, no extra deps).
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, salt, hash] = parts
  const candidate = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected)
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url')
}
