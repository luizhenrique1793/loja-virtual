import { createInterface } from 'node:readline/promises'
import { loadConfig, type Target } from '../../src/config.ts'

/** Banco alvo pela opção --banco dev|teste (padrão: dev). */
export function targetFrom(value: string | undefined): Target {
  if (value === undefined || value === 'dev') return 'dev'
  if (value === 'teste' || value === 'test') return 'test'
  throw new Error('Use --banco dev ou --banco teste.')
}

export const configFor = (target: Target) => loadConfig(target)

export async function ask(question: string) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question(question)).trim()
  } finally {
    rl.close()
  }
}

/** Lê um segredo do terminal sem exibi-lo. Nunca aceite senhas por argumento de linha de comando. */
export function askHidden(question: string): Promise<string> {
  const stdin = process.stdin
  if (!stdin.isTTY) return Promise.reject(new Error('Execute este comando em um terminal interativo para digitar a senha.'))
  process.stdout.write(question)
  return new Promise((resolve, reject) => {
    let value = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const done = (error?: Error) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', onData)
      process.stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return done()
        if (char === '\u0003') return done(new Error('Cancelado.'))
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1)
        else if (char >= ' ') value += char
      }
    }
    stdin.on('data', onData)
  })
}

export async function run(main: () => Promise<void>) {
  try {
    await main()
  } catch (error) {
    console.error(`\nErro: ${(error as Error).message}`)
    process.exitCode = 1
  }
}
