import { query, withTransaction } from '../config/db.js'
import { randomUUID } from 'node:crypto'

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
let orgColumnsEnsured = false

export async function ensureOrganizationPlatformColumns() {
    if (orgColumnsEnsured) return
    await query(`
        ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS slug TEXT;
        ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS email TEXT;
        ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';
        CREATE UNIQUE INDEX IF NOT EXISTS idx_organization_slug_unique
            ON "Organization"(LOWER(slug)) WHERE slug IS NOT NULL;
    `)
    await query(`
        UPDATE "Organization"
        SET slug = LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(name), ''), 'org'), '[^a-zA-Z0-9]+', '-', 'g'))
                   || '-' || SUBSTRING(id::text FROM 1 FOR 6)
        WHERE slug IS NULL OR TRIM(slug) = ''
    `).catch(() => {})
    orgColumnsEnsured = true
}
const accountFields = {
    name: 'name',
    email: 'email',
    systemRole: 'systemRole',
    accountStatus: 'accountStatus',
}

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

async function assertAdminWithClient(client, actorUserId) {
    if (!uuidRegex.test(actorUserId || '')) throw serviceError('Authenticated user is required', 401)
    const result = await client.query(
        `SELECT "systemRole", "accountStatus" FROM "User" WHERE id = $1`,
        [actorUserId]
    )
    const actor = result.rows[0]
    if (!actor || actor.systemRole !== 'ADMIN' || actor.accountStatus !== 'ACTIVE') {
        throw serviceError('System administrator permission required', 403)
    }
}

export async function assertSystemAdmin(actorUserId) {
    await assertAdminWithClient({ query }, actorUserId)
}

export async function getGlobalOverview({ registeredSince }) {
    await ensureOrganizationPlatformColumns()
    const result = await query(
        `SELECT
            (SELECT COUNT(*)::int FROM "Organization") AS "totalOrganizations",
            (SELECT COUNT(*)::int FROM "Organization" WHERE COALESCE(status, 'ACTIVE') = 'ACTIVE') AS "activeOrganizations",
            (SELECT COUNT(*)::int FROM "Organization" WHERE status = 'SUSPENDED') AS "suspendedOrganizations",
            (SELECT COUNT(*)::int FROM "Organization" WHERE status = 'PENDING') AS "pendingOrganizations",
            (SELECT COUNT(*)::int FROM "User") AS "totalUsers",
            (SELECT COUNT(*)::int FROM "User" WHERE "systemRole" = 'ADMIN') AS "totalAdmins",
            (SELECT COUNT(DISTINCT "userId")::int FROM "OrganizationMember" WHERE role = 'ADMIN') AS "totalOrgAdmins",
            (SELECT COUNT(DISTINCT "userId")::int FROM "OrganizationMember" WHERE role = 'MANAGER') AS "totalManagers",
            (SELECT COUNT(DISTINCT "userId")::int FROM "OrganizationMember" WHERE role = 'MEMBER') AS "totalDevelopers",
            (SELECT COUNT(*)::int FROM "User" WHERE "accountStatus" = 'ACTIVE') AS "activeUsers",
            (SELECT COUNT(*)::int FROM "User" WHERE "accountStatus" <> 'ACTIVE') AS "inactiveUsers",
            (SELECT COUNT(*)::int FROM "User" WHERE "createdAt" >= $1) AS "newRegistrations",
            (SELECT COUNT(*)::int FROM "Project" WHERE status <> 'ARCHIVED') AS "totalProjects",
            (SELECT COUNT(*)::int FROM "Project" WHERE status = 'ACTIVE') AS "activeProjects",
            (SELECT COUNT(*)::int FROM "Project" WHERE status = 'COMPLETED') AS "completedProjects",
            (SELECT COUNT(*)::int FROM "Project" WHERE "dueDate" < CURRENT_TIMESTAMP AND status NOT IN ('COMPLETED', 'ARCHIVED')) AS "delayedProjects",
            (SELECT COUNT(*)::int FROM "Team") AS "totalTeams",
            (SELECT COUNT(*)::int FROM "Task") AS "totalTasks",
            (SELECT COUNT(*)::int FROM "Task" WHERE status = 'TODO') AS "pendingTasks",
            (SELECT COUNT(*)::int FROM "Task" WHERE status = 'IN_PROGRESS') AS "inProgressTasks",
            (SELECT COUNT(*)::int FROM "Task" WHERE status = 'IN_REVIEW') AS "tasksUnderReview",
            (SELECT COUNT(*)::int FROM "Task" WHERE status = 'COMPLETED') AS "completedTasks",
            (SELECT COUNT(*)::int FROM "Task"
             WHERE "dueDate" < CURRENT_TIMESTAMP AND status <> 'COMPLETED') AS "overdueTasks"`,
        [registeredSince]
    )
    const recentOrgsRes = await query(
        `SELECT id, name, slug, email, COALESCE(status, 'ACTIVE') AS status, "createdAt"
         FROM "Organization"
         ORDER BY "createdAt" DESC
         LIMIT 5`
    ).catch(() => ({ rows: [] }))

    const sinceFilter = registeredSince ? `WHERE "createdAt" >= $1::timestamptz` : ''
    const sinceParams = registeredSince ? [registeredSince] : []
    const orgGrowthRes = await query(
        `SELECT TO_CHAR(DATE_TRUNC('day', "createdAt"), 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
         FROM "Organization"
         ${sinceFilter}
         GROUP BY 1
         ORDER BY 1 ASC`,
        sinceParams
    ).catch(() => ({ rows: [] }))

    const userGrowthRes = await query(
        `SELECT TO_CHAR(DATE_TRUNC('day', "createdAt"), 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
         FROM "User"
         ${sinceFilter}
         GROUP BY 1
         ORDER BY 1 ASC`,
        sinceParams
    ).catch(() => ({ rows: [] }))

    return {
        ...result.rows[0],
        recentOrganizations: recentOrgsRes.rows,
        organizationGrowth: orgGrowthRes.rows,
        userGrowth: userGrowthRes.rows,
    }
}

export async function listUsers({ search, role, accountStatus, limit, offset }) {
    const conditions = []
    const values = []
    const addValue = (value) => {
        values.push(value)
        return `$${values.length}`
    }

    if (search) {
        const parameter = addValue(`%${search}%`)
        conditions.push(`(
            u.name ILIKE ${parameter}
            OR u.email ILIKE ${parameter}
            OR EXISTS (
                SELECT 1 FROM "OrganizationMember" searchMembership
                JOIN "Organization" searchOrg ON searchOrg.id = searchMembership."organizationId"
                WHERE searchMembership."userId" = u.id
                  AND (searchOrg.name ILIKE ${parameter} OR searchOrg.slug ILIKE ${parameter})
            )
        )`)
    }
    if (accountStatus) {
        conditions.push(`u."accountStatus" = ${addValue(accountStatus)}`)
    }
    if (role === 'ADMIN') {
        conditions.push(`(u."systemRole" = 'ADMIN' OR EXISTS (
            SELECT 1 FROM "OrganizationMember" filterMembership
            WHERE filterMembership."userId" = u.id AND filterMembership.role = 'ADMIN'
        ))`)
    } else if (role) {
        conditions.push(`EXISTS (
            SELECT 1 FROM "OrganizationMember" filterMembership
            WHERE filterMembership."userId" = u.id AND filterMembership.role = ${addValue(role)}
        )`)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const countValues = [...values]
    const countResult = await query(
        `SELECT COUNT(DISTINCT u.id)::int AS count
         FROM "User" u ${where}`,
        countValues
    )
    const limitParameter = addValue(limit)
    const offsetParameter = addValue(offset)
    const usersResult = await query(
        `SELECT u.id, u.name, u.email, u."avatarUrl", u."systemRole", u."accountStatus",
                u."createdAt", u."lastActiveAt",
                COALESCE(
                    jsonb_agg(DISTINCT jsonb_build_object(
                        'organizationId', om."organizationId",
                        'organizationName', o.name,
                        'role', om.role
                    )) FILTER (WHERE om."organizationId" IS NOT NULL),
                    '[]'::jsonb
                ) AS memberships
         FROM "User" u
         LEFT JOIN "OrganizationMember" om ON om."userId" = u.id
         LEFT JOIN "Organization" o ON o.id = om."organizationId"
         ${where}
         GROUP BY u.id
         ORDER BY u."createdAt" DESC, u.id
         LIMIT ${limitParameter} OFFSET ${offsetParameter}`,
        values
    )
    return { users: usersResult.rows, total: countResult.rows[0]?.count || 0 }
}

export async function createUser({
    actorUserId,
    name,
    email,
    passwordHash,
    systemRole,
    accountStatus,
    organizationId = null,
    organizationRole = null,
}) {
    return withTransaction(async (client) => {
        await assertAdminWithClient(client, actorUserId)

        const existingRes = await client.query(
            `SELECT id FROM "User" WHERE LOWER(email) = $1 LIMIT 1`,
            [email]
        )
        if (existingRes.rows.length > 0) {
            throw serviceError('A user with that email already exists', 409)
        }

        if (organizationId) {
            const orgRes = await client.query(`SELECT id FROM "Organization" WHERE id = $1 LIMIT 1`, [organizationId])
            if (orgRes.rows.length === 0) {
                throw serviceError('Organization not found', 404)
            }
        }

        const userId = randomUUID()
        const now = new Date()
        const createdRes = await client.query(
            `INSERT INTO "User" (id, name, email, "passwordHash", "systemRole", "accountStatus", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING id, name, email, "avatarUrl", "systemRole", "accountStatus", "createdAt", "lastActiveAt"`,
            [userId, name, email, passwordHash, systemRole, accountStatus, now, now]
        )
        const memberships = []
        if (organizationId && organizationRole) {
            await client.query(
                `INSERT INTO "OrganizationMember" ("organizationId", "userId", role, "joinedAt")
                 VALUES ($1, $2, $3, $4)`,
                [organizationId, userId, organizationRole, now]
            )
            memberships.push({ organizationId, role: organizationRole })
        }
        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'USER_CREATED', 'USER', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), actorUserId, userId, JSON.stringify({ systemRole, accountStatus, organizationId, organizationRole }), now]
        )
        return { ...createdRes.rows[0], memberships }
    })
}

export async function updateUser({ actorUserId, targetUserId, changes }) {
    if (!uuidRegex.test(targetUserId || '')) throw serviceError('User ID must be valid', 400)
    return withTransaction(async (client) => {
        await client.query(`SELECT pg_advisory_xact_lock(1887664014)`)
        await assertAdminWithClient(client, actorUserId)

        const targetResult = await client.query(
            `SELECT id, "systemRole", "accountStatus"
             FROM "User" WHERE id = $1 FOR UPDATE`,
            [targetUserId]
        )
        const current = targetResult.rows[0]
        if (!current) throw serviceError('User not found', 404)

        const nextRole = changes.systemRole ?? current.systemRole
        const nextStatus = changes.accountStatus ?? current.accountStatus
        const removingActiveAdmin = current.systemRole === 'ADMIN'
            && current.accountStatus === 'ACTIVE'
            && (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE')
        if (removingActiveAdmin) {
            const adminsResult = await client.query(
                `SELECT id FROM "User"
                 WHERE "systemRole" = 'ADMIN' AND "accountStatus" = 'ACTIVE'
                 FOR UPDATE`
            )
            if (adminsResult.rows.length <= 1) {
                throw serviceError('The last active system administrator cannot be removed or deactivated', 409)
            }
        }

        const fields = []
        const values = [targetUserId]
        for (const [field, value] of Object.entries(changes)) {
            const column = accountFields[field]
            if (!column) continue
            fields.push(`"${column}" = $${values.length + 1}`)
            values.push(value)
        }
        if (fields.length === 0) throw serviceError('At least one account field is required', 400)
        fields.push(`"updatedAt" = $${values.length + 1}`)
        values.push(new Date())

        const updatedResult = await client.query(
            `UPDATE "User" SET ${fields.join(', ')}
             WHERE id = $1
             RETURNING id, name, email, "avatarUrl", "systemRole", "accountStatus", "createdAt", "lastActiveAt"`,
            values
        )
        if (nextRole !== current.systemRole || nextStatus !== current.accountStatus) {
            await client.query(
                `UPDATE "RefreshToken" SET "revokedAt" = $2
                 WHERE "userId" = $1 AND "revokedAt" IS NULL`,
                [targetUserId, new Date()]
            )
        }
        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, $3, 'USER', $4, 'SUCCESS', $5::jsonb, $6)`,
            [
                randomUUID(),
                actorUserId,
                changes.systemRole !== undefined
                    ? 'USER_ROLE_CHANGED'
                    : changes.accountStatus !== undefined
                        ? `USER_${changes.accountStatus}`
                        : 'USER_UPDATED',
                targetUserId,
                JSON.stringify({ changedFields: Object.keys(changes) }),
                new Date(),
            ]
        )
        return updatedResult.rows[0]
    })
}

export async function listAuditLogs({ search, action, resourceType, from, to, limit, offset }) {
    const conditions = []
    const values = []
    const addValue = (value) => {
        values.push(value)
        return `$${values.length}`
    }

    if (search) {
        const param = addValue(`%${search}%`)
        conditions.push(`(log.action ILIKE ${param} OR log."resourceType" ILIKE ${param} OR COALESCE(actor.name, '') ILIKE ${param} OR COALESCE(actor.email, '') ILIKE ${param})`)
    }
    if (action) {
        conditions.push(`log.action = ${addValue(action)}`)
    }
    if (resourceType) {
        conditions.push(`log."resourceType" = ${addValue(resourceType)}`)
    }
    if (from) {
        conditions.push(`log."createdAt" >= ${addValue(from)}`)
    }
    if (to) {
        conditions.push(`log."createdAt" <= ${addValue(to)}`)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const countValues = [...values]
    const countPromise = query(
        `SELECT COUNT(*)::int AS count
         FROM "AuditLog" log
         LEFT JOIN "User" actor ON actor.id = log."actorUserId"
         ${where}`,
        countValues
    )
    const limitParam = addValue(limit)
    const offsetParam = addValue(offset)
    const logsPromise = query(
        `SELECT log.id, log.action, log."resourceType", log."resourceId",
                log.result, log.details, log."createdAt",
                actor.id AS "actorUserId", actor.name AS "actorName", actor.email AS "actorEmail"
         FROM "AuditLog" log
         LEFT JOIN "User" actor ON actor.id = log."actorUserId"
         ${where}
         ORDER BY log."createdAt" DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        values
    )
    const [countResult, logsResult] = await Promise.all([countPromise, logsPromise])
    return { logs: logsResult.rows, total: countResult.rows[0]?.count || 0 }
}

export async function listOrganizations({ search = '', status = '', sort = 'NEWEST', limit = 50, offset = 0 }) {
    await ensureOrganizationPlatformColumns()
    const conditions = []
    const values = []
    const addValue = (val) => {
        values.push(val)
        return `$${values.length}`
    }
    if (search) {
        const p = addValue(`%${search}%`)
        conditions.push(`(o.name ILIKE ${p} OR COALESCE(o.slug, '') ILIKE ${p} OR COALESCE(o.email, '') ILIKE ${p})`)
    }
    if (status) {
        conditions.push(`COALESCE(o.status, 'ACTIVE') = ${addValue(status)}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const orderBy = sort === 'NAME_ASC'
        ? 'o.name ASC'
        : sort === 'OLDEST'
            ? 'o."createdAt" ASC'
            : 'o."createdAt" DESC'

    const countValues = [...values]
    const countRes = await query(`SELECT COUNT(*)::int AS count FROM "Organization" o ${where}`, countValues)
    const limitParam = addValue(limit)
    const offsetParam = addValue(offset)
    const res = await query(
        `SELECT o.id, o.name, o.slug, o.email, COALESCE(o.status, 'ACTIVE') AS status,
                o.description, o."logoUrl", o."createdAt", o."updatedAt",
                (SELECT COUNT(*)::int FROM "OrganizationMember" om WHERE om."organizationId" = o.id) AS "memberCount",
                (SELECT COUNT(*)::int FROM "OrganizationMember" om WHERE om."organizationId" = o.id AND om.role = 'ADMIN') AS "adminCount",
                (SELECT COUNT(*)::int FROM "OrganizationMember" om WHERE om."organizationId" = o.id AND om.role = 'MANAGER') AS "managerCount",
                (SELECT COUNT(*)::int FROM "OrganizationMember" om WHERE om."organizationId" = o.id AND om.role = 'MEMBER') AS "developerCount",
                (SELECT COUNT(*)::int FROM "Project" p WHERE p."organizationId" = o.id) AS "projectCount",
                (SELECT COUNT(*)::int FROM "Team" t WHERE t."organizationId" = o.id) AS "teamCount",
                (SELECT COUNT(*)::int FROM "Task" task JOIN "Project" p ON p.id = task."projectId" WHERE p."organizationId" = o.id) AS "taskCount"
         FROM "Organization" o
         ${where}
         ORDER BY ${orderBy}
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        values
    )
    return { organizations: res.rows, total: countRes.rows[0]?.count || 0 }
}

export async function createOrganization({
    actorUserId,
    name,
    slug,
    email,
    description,
    status = 'ACTIVE',
    initialAdminName,
    initialAdminEmail,
    initialAdminPasswordHash,
}) {
    await ensureOrganizationPlatformColumns()
    return withTransaction(async (client) => {
        await assertAdminWithClient(client, actorUserId)

        if (slug) {
            const slugRes = await client.query(
                `SELECT id FROM "Organization" WHERE LOWER(slug) = LOWER($1) LIMIT 1`,
                [slug]
            )
            if (slugRes.rows.length > 0) {
                throw serviceError('Organization identifier (slug) is already in use', 409)
            }
        }

        const now = new Date()
        const orgId = randomUUID()
        const orgRes = await client.query(
            `INSERT INTO "Organization" (id, name, slug, email, status, description, "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *`,
            [orgId, name, slug || null, email || null, status, description || null, now, now]
        )
        const organization = orgRes.rows[0]

        let initialAdmin = null
        if (initialAdminEmail) {
            const existingUser = await client.query(
                `SELECT id, name, email, "systemRole", "accountStatus" FROM "User" WHERE LOWER(email) = LOWER($1) LIMIT 1`,
                [initialAdminEmail]
            )
            if (existingUser.rows.length > 0) {
                initialAdmin = existingUser.rows[0]
            } else {
                const adminId = randomUUID()
                const createdAdmin = await client.query(
                    `INSERT INTO "User" (id, name, email, "passwordHash", "systemRole", "accountStatus", "createdAt", "updatedAt")
                     VALUES ($1, $2, $3, $4, 'USER', 'ACTIVE', $5, $6)
                     RETURNING id, name, email, "systemRole", "accountStatus"`,
                    [adminId, initialAdminName || 'Organization Admin', initialAdminEmail.toLowerCase(), initialAdminPasswordHash, now, now]
                )
                initialAdmin = createdAdmin.rows[0]
            }

            await client.query(
                `INSERT INTO "OrganizationMember" ("organizationId", "userId", role, "joinedAt")
                 VALUES ($1, $2, 'ADMIN', $3)
                 ON CONFLICT ("organizationId", "userId") DO UPDATE SET role = 'ADMIN'`,
                [orgId, initialAdmin.id, now]
            )
            await client.query(
                `INSERT INTO "AuditLog" (
                    id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
                 )
                 VALUES ($1, $2, 'ORGANIZATION_ADMIN_ASSIGNED', 'USER', $3, 'SUCCESS', $4::jsonb, $5)`,
                [randomUUID(), actorUserId, initialAdmin.id, JSON.stringify({ organizationId: orgId, role: 'ADMIN' }), now]
            )
        }

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORGANIZATION_CREATED', 'ORGANIZATION', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), actorUserId, orgId, JSON.stringify({ name, slug: slug || null, status }), now]
        )

        return { organization, initialAdmin }
    })
}

export async function getOrganizationDetails({ actorUserId, organizationId }) {
    if (!uuidRegex.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
    await assertSystemAdmin(actorUserId)
    await ensureOrganizationPlatformColumns()

    const orgRes = await query(`SELECT * FROM "Organization" WHERE id = $1 LIMIT 1`, [organizationId])
    const organization = orgRes.rows[0]
    if (!organization) throw serviceError('Organization not found', 404)

    const [membersRes, teamsRes, projectsRes, tasksRes, logsRes] = await Promise.all([
        query(
            `SELECT om.role, om."joinedAt", u.id, u.name, u.email, u."accountStatus", u."systemRole", u."lastActiveAt"
             FROM "OrganizationMember" om
             JOIN "User" u ON u.id = om."userId"
             WHERE om."organizationId" = $1
             ORDER BY om."joinedAt" ASC`,
            [organizationId]
        ),
        query(
            `SELECT t.id, t.name, t.description, t."createdAt",
                    (SELECT COUNT(*)::int FROM "TeamMember" tm WHERE tm."teamId" = t.id) AS "memberCount"
             FROM "Team" t
             WHERE t."organizationId" = $1
             ORDER BY t."createdAt" DESC`,
            [organizationId]
        ),
        query(
            `SELECT p.id, p.name, p."key", p.status, p.priority, p."startDate", p."dueDate", p."createdAt",
                    creator.name AS lead,
                    (SELECT COUNT(*)::int FROM "Task" task WHERE task."projectId" = p.id) AS "taskCount",
                    (SELECT COUNT(*)::int FROM "Task" task WHERE task."projectId" = p.id AND task.status = 'COMPLETED') AS "completedTasks"
             FROM "Project" p
             LEFT JOIN "User" creator ON creator.id = p."createdById"
             WHERE p."organizationId" = $1
             ORDER BY p."createdAt" DESC`,
            [organizationId]
        ),
        query(
            `SELECT task.id, task.title, task.status, task.priority, task."startDate", task."dueDate", task."createdAt",
                    p.name AS "projectName", assignee.name AS "assigneeName"
             FROM "Task" task
             JOIN "Project" p ON p.id = task."projectId"
             LEFT JOIN "User" assignee ON assignee.id = task."assigneeId"
             WHERE p."organizationId" = $1
             ORDER BY task."createdAt" DESC
             LIMIT 100`,
            [organizationId]
        ),
        query(
            `SELECT log.id, log.action, log."resourceType", log."resourceId", log.result, log."createdAt",
                    actor.name AS "actorName", actor.email AS "actorEmail"
             FROM "AuditLog" log
             LEFT JOIN "User" actor ON actor.id = log."actorUserId"
             WHERE (log.details->>'organizationId') = $1 OR log."resourceId" = $1
             ORDER BY log."createdAt" DESC
             LIMIT 30`,
            [organizationId]
        ),
    ])

    await query(
        `INSERT INTO "AuditLog" (
            id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
         )
         VALUES ($1, $2, 'PLATFORM_ORGANIZATION_INSPECTED', 'ORGANIZATION', $3, 'SUCCESS', $4::jsonb, $5)`,
        [randomUUID(), actorUserId, organizationId, JSON.stringify({ organizationId }), new Date()]
    ).catch(() => null)

    const members = membersRes.rows
    return {
        organization,
        admins: members.filter((m) => m.role === 'ADMIN'),
        managers: members.filter((m) => m.role === 'MANAGER'),
        developers: members.filter((m) => m.role === 'MEMBER'),
        members,
        teams: teamsRes.rows,
        projects: projectsRes.rows,
        tasks: tasksRes.rows,
        auditLogs: logsRes.rows,
    }
}

export async function updateOrganization({ actorUserId, organizationId, changes }) {
    if (!uuidRegex.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
    await ensureOrganizationPlatformColumns()
    return withTransaction(async (client) => {
        await assertAdminWithClient(client, actorUserId)

        const currentRes = await client.query(`SELECT * FROM "Organization" WHERE id = $1 FOR UPDATE`, [organizationId])
        if (currentRes.rows.length === 0) throw serviceError('Organization not found', 404)

        if (changes.slug) {
            const slugRes = await client.query(
                `SELECT id FROM "Organization" WHERE LOWER(slug) = LOWER($1) AND id <> $2 LIMIT 1`,
                [changes.slug, organizationId]
            )
            if (slugRes.rows.length > 0) {
                throw serviceError('Organization identifier (slug) is already in use', 409)
            }
        }

        const fields = []
        const values = [organizationId]
        const allowed = new Set(['name', 'slug', 'email', 'description', 'logoUrl', 'status'])
        for (const [k, v] of Object.entries(changes)) {
            if (!allowed.has(k)) continue
            fields.push(`"${k}" = $${values.length + 1}`)
            values.push(v)
        }
        if (fields.length === 0) throw serviceError('At least one organization field is required', 400)
        fields.push(`"updatedAt" = $${values.length + 1}`)
        values.push(new Date())

        const updatedRes = await client.query(
            `UPDATE "Organization" SET ${fields.join(', ')} WHERE id = $1 RETURNING *`,
            values
        )
        const action = changes.status === 'SUSPENDED'
            ? 'ORGANIZATION_SUSPENDED'
            : changes.status === 'ACTIVE'
                ? 'ORGANIZATION_ACTIVATED'
                : 'ORGANIZATION_UPDATED'

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, $3, 'ORGANIZATION', $4, 'SUCCESS', $5::jsonb, $6)`,
            [randomUUID(), actorUserId, action, organizationId, JSON.stringify({ changedFields: Object.keys(changes) }), new Date()]
        )
        return updatedRes.rows[0]
    })
}

let platformSettingsTableEnsured = false

export async function ensurePlatformSettingsTable() {
    if (platformSettingsTableEnsured) return
    await query(`
        CREATE TABLE IF NOT EXISTS "PlatformSettings" (
            id TEXT PRIMARY KEY DEFAULT 'default',
            "platformName" TEXT NOT NULL DEFAULT 'WorkFlowX',
            "defaultOrgStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
            "allowSelfRegistration" BOOLEAN NOT NULL DEFAULT TRUE,
            "sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 60,
            "requireMfaForAdmins" BOOLEAN NOT NULL DEFAULT FALSE,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        INSERT INTO "PlatformSettings" (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
    `)
    platformSettingsTableEnsured = true
}

export async function getPlatformSettings(actorUserId) {
    await assertSystemAdmin(actorUserId)
    await ensurePlatformSettingsTable()
    const res = await query(`SELECT * FROM "PlatformSettings" WHERE id = 'default' LIMIT 1`)
    return res.rows[0] || {
        id: 'default',
        platformName: 'WorkFlowX',
        defaultOrgStatus: 'ACTIVE',
        allowSelfRegistration: true,
        sessionTimeoutMinutes: 60,
        requireMfaForAdmins: false,
    }
}

export async function updatePlatformSettings({ actorUserId, changes }) {
    await ensurePlatformSettingsTable()
    return withTransaction(async (client) => {
        await assertAdminWithClient(client, actorUserId)
        const fields = []
        const values = ['default']
        const allowed = new Set(['platformName', 'defaultOrgStatus', 'allowSelfRegistration', 'sessionTimeoutMinutes', 'requireMfaForAdmins'])
        for (const [k, v] of Object.entries(changes)) {
            if (!allowed.has(k)) continue
            fields.push(`"${k}" = $${values.length + 1}`)
            values.push(v)
        }
        if (fields.length === 0) throw serviceError('At least one setting field is required', 400)
        fields.push(`"updatedAt" = $${values.length + 1}`)
        values.push(new Date())

        const updated = await client.query(
            `UPDATE "PlatformSettings" SET ${fields.join(', ')} WHERE id = $1 RETURNING *`,
            values
        )
        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'PLATFORM_SETTINGS_UPDATED', 'PLATFORM_SETTINGS', 'default', 'SUCCESS', $3::jsonb, $4)`,
            [randomUUID(), actorUserId, JSON.stringify({ changedFields: Object.keys(changes) }), new Date()]
        )
        return updated.rows[0]
    })
}
