import { randomBytes } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'

// argon2id (padrão da biblioteca) com os parâmetros mínimos recomendados pela OWASP.
const options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }

export const passwordRules = 'A senha precisa ter ao menos 12 caracteres, com letras e números.'

export function isAcceptablePassword(password: string) {
  return password.length >= 12 && password.length <= 256 && /\p{L}/u.test(password) && /\d/.test(password)
}

export const hashPassword = (password: string) => hash(password, options)

// Hash de uma senha aleatória, usado quando o e-mail não existe: a conferência leva o mesmo tempo e a
// resposta não revela se o e-mail está cadastrado.
let dummyHash: Promise<string> | undefined
const dummy = () => (dummyHash ??= hashPassword(randomBytes(32).toString('hex')))

export async function verifyPassword(storedHash: string | null | undefined, password: string) {
  const target = storedHash ?? (await dummy())
  try {
    const ok = await verify(target, password)
    return ok && Boolean(storedHash)
  } catch {
    return false
  }
}
