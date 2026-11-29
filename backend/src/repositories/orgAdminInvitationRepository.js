import { randomUUID } from 'node:crypto'
import { query, withTransaction } from '../config/db.js'

let tableEnsured = false

export async function ensureOrgAdminInvitationTable() {
    if (tableEnsured) return
    await query(`
        CREATE TABLE IF NOT EXISTS "OrgAdminInvitation" (
            id UUID PRIMARY KEY,
            organization_id UUID NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
            email TEXT NOT NULL,
            recipient_name TEXT,
            role TEXT NOT NULL DEFAULT 'ORGANIZATION_ADMIN',
            token_hash TEXT NOT NULL UNIQUE,
            token_jti TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')),
            expires_at TIMESTAMPTZ NOT NULL,
            accepted_at TIMESTAMPTZ,
            created_by UUID REFERENCES "User"(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_org_admin_inv_org_email_status
            ON "OrgAdminInvitation"(organization_id, LOWER(email), status);
        CREATE INDEX IF NOT EXISTS idx_org_admin_inv_token_hash
            ON "OrgAdminInvitation"(token_hash);
    `)
    tableEnsured = true
}

export async function createInvitationRecord({
    id = randomUUID(),
    organizationId,
    email,
    recipientName,
    tokenHash,
    tokenJti,
    expiresAt,
    createdBy,
    revokeExisting = true,
}) {
    await ensureOrgAdminInvitationTable()
    return withTransaction(async (client) => {
        if (revokeExisting) {
            await client.query(
                `UPDATE "OrgAdminInvitation"
                 SET status = 'REVOKED'
                 WHERE organization_id = $1 AND LOWER(email) = LOWER($2) AND status = 'PENDING'`,
                [organizationId, email]
            )
        }

        const res = await client.query(
            `INSERT INTO "OrgAdminInvitation" (
                id, organization_id, email, recipient_name, role, token_hash, token_jti, status, expires_at, created_by
             )
             VALUES ($1, $2, LOWER($3), $4, 'ORGANIZATION_ADMIN', $5, $6, 'PENDING', $7, $8)
             RETURNING id, organization_id AS "organizationId", email, recipient_name AS "recipientName",
                       role, status, expires_at AS "expiresAt", accepted_at AS "acceptedAt",
                       created_by AS "createdBy", created_at AS "createdAt"`,
            [id, organizationId, email, recipientName || null, tokenHash, tokenJti, expiresAt, createdBy || null]
        )

        if (createdBy) {
            await client.query(
                `INSERT INTO "AuditLog" (
                    id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
                 )
                 VALUES ($1, $2, 'ORG_ADMIN_INVITATION_CREATED', 'ORG_ADMIN_INVITATION', $3, 'SUCCESS', $4::jsonb, NOW())`,
                [randomUUID(), createdBy, id, JSON.stringify({ organizationId, email: email.toLowerCase(), role: 'ORGANIZATION_ADMIN' })]
            )
        }

        return res.rows[0]
    })
}

export async function findInvitationById(invitationId) {
    await ensureOrgAdminInvitationTable()
    const res = await query(
        `SELECT i.id, i.organization_id AS "organizationId", o.name AS "organizationName",
                o.status AS "organizationStatus", i.email, i.recipient_name AS "recipientName",
                i.role, i.token_hash AS "tokenHash", i.token_jti AS "tokenJti",
                i.status, i.expires_at AS "expiresAt", i.accepted_at AS "acceptedAt",
                i.created_by AS "createdBy", i.created_at AS "createdAt"
         FROM "OrgAdminInvitation" i
         JOIN "Organization" o ON o.id = i.organization_id
         WHERE i.id = $1
         LIMIT 1`,
        [invitationId]
    )
    return res.rows[0] || null
}

export async function findInvitationByTokenHash(tokenHash) {
    await ensureOrgAdminInvitationTable()
    const res = await query(
        `SELECT i.id, i.organization_id AS "organizationId", o.name AS "organizationName",
                o.status AS "organizationStatus", i.email, i.recipient_name AS "recipientName",
                i.role, i.token_hash AS "tokenHash", i.token_jti AS "tokenJti",
                i.status, i.expires_at AS "expiresAt", i.accepted_at AS "acceptedAt",
                i.created_by AS "createdBy", i.created_at AS "createdAt"
         FROM "OrgAdminInvitation" i
         JOIN "Organization" o ON o.id = i.organization_id
         WHERE i.token_hash = $1
         LIMIT 1`,
        [tokenHash]
    )
    return res.rows[0] || null
}

export async function markInvitationStatus(invitationId, status, actorUserId = null) {
    await ensureOrgAdminInvitationTable()
    const res = await query(
        `UPDATE "OrgAdminInvitation"
         SET status = $2
         WHERE id = $1
         RETURNING id, organization_id AS "organizationId", email, recipient_name AS "recipientName",
                   role, status, expires_at AS "expiresAt", accepted_at AS "acceptedAt",
                   created_by AS "createdBy", created_at AS "createdAt"`,
        [invitationId, status]
    )
    if (res.rows[0] && actorUserId && status === 'REVOKED') {
        await query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORG_ADMIN_INVITATION_REVOKED', 'ORG_ADMIN_INVITATION', $3, 'SUCCESS', $4::jsonb, NOW())`,
            [randomUUID(), actorUserId, invitationId, JSON.stringify({ organizationId: res.rows[0].organizationId, email: res.rows[0].email })]
        ).catch(() => {})
    }
    return res.rows[0] || null
}

export async function listInvitationsForOrganization(organizationId) {
    await ensureOrgAdminInvitationTable()
    const res = await query(
        `SELECT i.id, i.organization_id AS "organizationId", i.email, i.recipient_name AS "recipientName",
                i.role,
                CASE
                    WHEN i.status = 'PENDING' AND i.expires_at <= NOW() THEN 'EXPIRED'
                    ELSE i.status
                END AS status,
                i.expires_at AS "expiresAt", i.accepted_at AS "acceptedAt",
                i.created_by AS "createdBy", i.created_at AS "createdAt"
         FROM "OrgAdminInvitation" i
         WHERE i.organization_id = $1
         ORDER BY i.created_at DESC`,
        [organizationId]
    )
    return res.rows
}

export async function listLatestInvitationsByOrganizationIds(organizationIds = []) {
    await ensureOrgAdminInvitationTable()
    if (!Array.isArray(organizationIds) || organizationIds.length === 0) return []
    const res = await query(
        `SELECT DISTINCT ON (i.organization_id)
                i.id, i.organization_id AS "organizationId", i.email, i.recipient_name AS "recipientName",
                i.role,
                CASE
                    WHEN i.status = 'PENDING' AND i.expires_at <= NOW() THEN 'EXPIRED'
                    ELSE i.status
                END AS status,
                i.expires_at AS "expiresAt", i.accepted_at AS "acceptedAt",
                i.created_at AS "createdAt"
         FROM "OrgAdminInvitation" i
         WHERE i.organization_id = ANY($1::uuid[])
         ORDER BY i.organization_id, i.created_at DESC`,
        [organizationIds]
    )
    return res.rows
}

export async function acceptInvitationTransaction({
    invitationId,
    organizationId,
    email,
    name,
    passwordHash,
}) {
    await ensureOrgAdminInvitationTable()
    return withTransaction(async (client) => {
        const invRes = await client.query(
            `SELECT id, status, expires_at AS "expiresAt"
             FROM "OrgAdminInvitation"
             WHERE id = $1 AND organization_id = $2 AND LOWER(email) = LOWER($3)
             FOR UPDATE`,
            [invitationId, organizationId, email]
        )
        const inv = invRes.rows[0]
        if (!inv) {
            const err = new Error('Organization Admin invitation not found')
            err.statusCode = 404
            throw err
        }
        if (inv.status === 'ACCEPTED') {
            const err = new Error('This Organization Admin invitation has already been used')
            err.statusCode = 409
            throw err
        }
        if (inv.status === 'REVOKED') {
            const err = new Error('This Organization Admin invitation has been revoked')
            err.statusCode = 403
            throw err
        }
        if (inv.status === 'EXPIRED' || new Date(inv.expiresAt).getTime() <= Date.now()) {
            await client.query(`UPDATE "OrgAdminInvitation" SET status = 'EXPIRED' WHERE id = $1`, [invitationId])
            const err = new Error('This Organization Admin invitation has expired')
            err.statusCode = 401
            throw err
        }

        const existingUserRes = await client.query(
            `SELECT * FROM "User" WHERE LOWER(email) = LOWER($1) LIMIT 1`,
            [email]
        )

        let user
        const now = new Date()
        if (existingUserRes.rows.length > 0) {
            const updatedRes = await client.query(
                `UPDATE "User"
                 SET name = COALESCE(NULLIF($2, ''), name),
                     "passwordHash" = $3,
                     "accountStatus" = 'ACTIVE',
                     "updatedAt" = $4
                 WHERE id = $1
                 RETURNING *`,
                [existingUserRes.rows[0].id, name || '', passwordHash, now]
            )
            user = updatedRes.rows[0]
        } else {
            const userId = randomUUID()
            const createdRes = await client.query(
                `INSERT INTO "User" (
                    id, name, email, "passwordHash", "systemRole", "accountStatus", "createdAt", "updatedAt"
                 )
                 VALUES ($1, $2, LOWER($3), $4, 'USER', 'ACTIVE', $5, $6)
                 RETURNING *`,
                [userId, name || 'Organization Admin', email, passwordHash, now, now]
            )
            user = createdRes.rows[0]
        }

        await client.query(
            `INSERT INTO "OrganizationMember" ("organizationId", "userId", role, "joinedAt")
             VALUES ($1, $2, 'ADMIN', $3)
             ON CONFLICT ("organizationId", "userId") DO UPDATE SET role = 'ADMIN'`,
            [organizationId, user.id, now]
        )

        await client.query(
            `UPDATE "OrgAdminInvitation"
             SET status = 'ACCEPTED', accepted_at = $2
             WHERE id = $1`,
            [invitationId, now]
        )

        await client.query(
            `UPDATE "OrganizationAdminRequest"
             SET status = 'ACTIVATED', updated_at = $3
             WHERE organization_id = $1 AND LOWER(email) = LOWER($2) AND status = 'APPROVED'`,
            [organizationId, email, now]
        ).catch(() => {})

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORG_ADMIN_INVITATION_ACCEPTED', 'ORG_ADMIN_INVITATION', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), user.id, invitationId, JSON.stringify({ organizationId, email: email.toLowerCase(), role: 'ORGANIZATION_ADMIN' }), now]
        )

        const memRes = await client.query(
            `SELECT * FROM "OrganizationMember" WHERE "userId" = $1`,
            [user.id]
        )
        user.memberships = memRes.rows
        return user
    })
}
