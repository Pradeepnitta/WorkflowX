import { createServer } from 'node:http'
import dns from 'node:dns'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

if (dns.setDefaultResultOrder) {
    dns.setDefaultResultOrder('ipv4first')
}

const serverDir = path.dirname(fileURLToPath(import.meta.url))
for (const envPath of [
    path.resolve(serverDir, '../../.env'),
    path.resolve(serverDir, '../../../.env'),
]) {
    try {
        process.loadEnvFile(envPath)
    } catch {
        // optional .env file
    }
}

import { createApp } from './app.js'
import { initSocketServer } from './sockets/socketServer.js'
import { initQueue } from './jobs/taskQueue.js'
import { startWorker } from './jobs/emailWorker.js'

if (!process.env.AUTH_ACCESS_TOKEN_SECRET) {
    throw new Error('AUTH_ACCESS_TOKEN_SECRET must be configured before starting the API')
}

const port = Number(process.env.PORT || 3001)
const app = createApp()

// Pass the Express app to HTTP server for Socket.IO integration
const server = createServer(app)


initSocketServer(server)
initQueue()
startWorker()

import { ensureMultiTenantSchema, pool } from './config/db.js'
import { hydrateDeactivatedUsers, hydrateSuspendedOrganizations } from './middleware/authenticate.js'

async function checkDatabase() {
    try {
        await pool.query('SELECT 1')
        await ensureMultiTenantSchema()
        const inactive = await pool.query(`SELECT id FROM "User" WHERE "accountStatus" <> 'ACTIVE'`)
        hydrateDeactivatedUsers(inactive.rows.map((r) => r.id))
        const suspendedOrgs = await pool.query(`SELECT id FROM "Organization" WHERE status <> 'ACTIVE'`)
        hydrateSuspendedOrganizations(suspendedOrgs.rows.map((r) => r.id))
        console.log('✅ PostgreSQL database connected successfully')
    } catch (err) {
        console.warn('⚠️ PostgreSQL connection notice:', err.message)
    }
}

server.listen(port, async () => {
    console.log(`🚀 WorkFlowX Backend API running at http://localhost:${port}`)
    console.log('📡 Socket.IO server initialized')
    await checkDatabase()
})

export { app, server }
export default server

