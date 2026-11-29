import pg from 'pg'

const { Pool } = pg

function normalizeDatabaseUrl(url) {
    if (!url) return url
    // If it's a Render internal Postgres hostname (dpg-xxxx), convert to external domain when accessed outside Render
    let normalized = url.replace(/@(dpg-[a-z0-9-]+)(:\d+)?\//i, (match, host, port) => {
        return '@' + host + '.oregon-postgres.render.com' + (port || '') + '/'
    })
    if (!normalized.includes('sslmode=') && normalized.includes('render.com')) {
        normalized += (normalized.includes('?') ? '&' : '?') + 'sslmode=require'
    }
    return normalized
}

export function resolveDatabaseUrl() {
    return normalizeDatabaseUrl(process.env.DATABASE_URL)
}

const globalForDb = globalThis

const dbUrl = resolveDatabaseUrl() || ''
const isLocalDb = (dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1')) && !dbUrl.includes('sslmode=require')

export const pool = globalForDb.workflowxPool ?? new Pool({
    connectionString: dbUrl,
    ssl: isLocalDb ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 25000,
    allowExitOnIdle: true,
})

globalForDb.workflowxPool = pool

export async function query(text, params) {
    return pool.query(text, params)
}

export async function withTransaction(callback) {
    const client = await pool.connect()
    try {
        await client.query('BEGIN')
        const result = await callback(client)
        await client.query('COMMIT')
        return result
    } catch (err) {
        await client.query('ROLLBACK')
        throw err
    } finally {
        client.release()
    }
}

export async function ensureMultiTenantSchema() {
    await query(`
        ALTER TABLE "Organization"
        ADD COLUMN IF NOT EXISTS slug TEXT,
        ADD COLUMN IF NOT EXISTS email TEXT,
        ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE',
        ADD COLUMN IF NOT EXISTS "logoUrl" TEXT
    `)
    await query(`
        CREATE UNIQUE INDEX IF NOT EXISTS "Organization_slug_unique"
        ON "Organization" (LOWER(slug))
        WHERE slug IS NOT NULL
    `)
    await query(`
        CREATE TABLE IF NOT EXISTS "PlatformSettings" (
            id TEXT PRIMARY KEY,
            "platformName" TEXT NOT NULL DEFAULT 'WorkFlowX',
            "defaultOrgStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
            "allowSelfRegistration" BOOLEAN NOT NULL DEFAULT true,
            "sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 60,
            "requireMfaForAdmins" BOOLEAN NOT NULL DEFAULT false,
            "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await query(`
        INSERT INTO "PlatformSettings" (id, "platformName")
        VALUES ('default', 'WorkFlowX')
        ON CONFLICT (id) DO NOTHING
    `)
}
