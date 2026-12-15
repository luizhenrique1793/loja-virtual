import { createHash, randomBytes } from 'node:crypto'

/** Token de sessão: 32 bytes aleatórios no cookie; o banco guarda apenas o SHA-256. */
export const newSessionToken = () => randomBytes(32).toString('base64url')

export const tokenHash = (token: string) => createHash('sha256').update(token, 'utf8').digest()

export const isTokenShaped = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
