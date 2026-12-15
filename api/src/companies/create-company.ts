import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { DatabaseTarget } from '../config.ts'
import { assertProjectDatabase } from '../database-guard.ts'
import { sqlState, type Pool } from '../db.ts'
import { hashPassword, isAcceptablePassword, passwordRules } from '../auth/password.ts'

export const newCompanyInput = z.object({
  companyName: z.string().trim().min(1).max(120),
  legalName: z.string().trim().max(160).optional().transform((value) => value || undefined),
  document: z.string().transform((value) => value.replace(/\D/g, '')).refine((value) => value === '' || /^(\d{11}|\d{14})$/.test(value), 'CPF ou CNPJ inválido').optional(),
  storeName: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/, 'use letras minúsculas, números e hífen'),
  ownerName: z.string().trim().min(1).max(120),
  ownerEmail: z.string().trim().toLowerCase().max(254).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'e-mail inválido'),
  ownerPassword: z.string().refine(isAcceptablePassword, passwordRules),
})
export type NewCompanyInput = z.input<typeof newCompanyInput>

export interface CreatedCompany {
  companyId: string
  storeId: string
  ownerId: string
}

/**
 * Processo interno: cria empresa, loja e proprietário em uma transação, conectado como owner.
 * A empresa é definida na transação antes das inserções, então as políticas RLS são cumpridas também aqui.
 */
export async function createCompany(ownerPool: Pool, db: DatabaseTarget, input: NewCompanyInput): Promise<CreatedCompany> {
  const data = newCompanyInput.parse(input)
  const passwordHash = await hashPassword(data.ownerPassword)
  const companyId = randomUUID()
  const client = await ownerPool.connect()
  try {
    await assertProjectDatabase(client, db, 'owner')
    await client.query('BEGIN')
    await client.query(`SELECT set_config('app.company_id', $1, true)`, [companyId])
    await client.query(
      'INSERT INTO lojax.companies (id, name, legal_name, document) VALUES ($1, $2, $3, $4)',
      [companyId, data.companyName, data.legalName ?? null, data.document || null],
    )
    const store = await client.query<{ id: string }>(
      'INSERT INTO lojax.stores (company_id, slug, name) VALUES ($1, $2, $3) RETURNING id',
      [companyId, data.slug, data.storeName],
    )
    const owner = await client.query<{ id: string }>(
      `INSERT INTO lojax.users (company_id, email, name, password_hash, role, status)
       VALUES ($1, $2, $3, $4, 'proprietario', 'ativo') RETURNING id`,
      [companyId, data.ownerEmail, data.ownerName, passwordHash],
    )
    await client.query('COMMIT')
    return { companyId, storeId: store.rows[0].id, ownerId: owner.rows[0].id }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    const constraint = (error as { constraint?: string }).constraint
    if (sqlState(error) === '23505' && constraint === 'stores_slug_unique') throw new Error('Este endereço de loja (slug) já está em uso.')
    if (sqlState(error) === '23505' && constraint === 'users_email_unique') throw new Error('Este e-mail já pertence a um usuário da plataforma.')
    if (sqlState(error) === '23514' && constraint === 'stores_slug_reserved') throw new Error('Este endereço de loja é reservado pela plataforma.')
    throw error
  } finally {
    client.release()
  }
}
