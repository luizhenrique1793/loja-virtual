/**
 * Limite de tentativas em memória, por chave e janela. Suficiente para um processo único da API.
 * Com mais de uma instância, mover para o banco ou para um armazenamento compartilhado.
 */
export class AttemptLimiter {
  private readonly hits = new Map<string, number[]>()
  private readonly sweeper: NodeJS.Timeout

  constructor(private readonly limit: number, private readonly windowMs: number) {
    this.sweeper = setInterval(() => this.sweep(), windowMs)
    this.sweeper.unref()
  }

  private recent(key: string, now = Date.now()) {
    const list = (this.hits.get(key) ?? []).filter((time) => now - time < this.windowMs)
    if (list.length) this.hits.set(key, list)
    else this.hits.delete(key)
    return list
  }

  blocked(key: string) {
    return this.recent(key).length >= this.limit
  }

  record(key: string) {
    const list = this.recent(key)
    list.push(Date.now())
    this.hits.set(key, list)
  }

  clear(key: string) {
    this.hits.delete(key)
  }

  private sweep() {
    for (const key of this.hits.keys()) this.recent(key)
  }

  close() {
    clearInterval(this.sweeper)
  }
}
