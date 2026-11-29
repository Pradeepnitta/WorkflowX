import { randomUUID } from 'node:crypto'
import { query, withTransaction } from '../config/db.js'
import { ensureOrgAdminInvitationTable } from './orgAdminInvitationRepository.js'
import { ensureOrganizationPlatformColumns } from './systemAdminRepository.js'

let requestTableEnsured = false

export async function ensureOrgAdminRequestTable() {
    if (requestTableEnsured) return
    await query(`
        CREATE TABLE IF NOT EXISTS "OrganizationAdminRequest" (
            id UUID PRIMARY KEY,
            applicant_name TEXT NOT NULL,
            email TEXT NOT NULL,
            organization_id UUID REFERENCES "Organization"(id) ON DELETE SET NULL,
            organization_slug TEXT,
            organization_name TEXT NOT NULL,
            organization_details TEXT,
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'ACTIVATED', 'REJECTED', 'EXPIRED')),
            email_verified BOOLEAN NOT NULL DEFAULT FALSE,
            reviewed_by UUID REFERENCES "User"(id) ON DELETE SET NULL,
            reviewed_at TIMESTAMPTZ,
            rejection_reason TEXT,
            info_request_note TEXT,
            info_requested_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE "OrganizationAdminRequest"
            ADD COLUMN IF NOT EXISTS organization_details TEXT;
        ALTER TABLE "OrganizationAdminRequest"
            DROP CONSTRAINT IF EXISTS "OrganizationAdminRequest_status_check";
        ALTER TABLE "OrganizationAdminRequest"
            ADD CONSTRAINT "OrganizationAdminRequest_status_check"
            CHECK (status IN ('PENDING', 'APPROVED', 'ACTIVATED', 'REJECTED', 'EXPIRED'));
        CREATE INDEX IF NOT EXISTS idx_org_admin_req_status_created
            ON "OrganizationAdminRequest"(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_org_admin_req_email_org
            ON "OrganizationAdminRequest"(LOWER(email), LOWER(organization_name), status);
    `)
    requestTableEnsured = true
}

function mapRequestRow(row) {
    if (!row) return null
    return {
        id: row.id,
        applicantName: row.applicant_name,
        email: row.email,
        organizationId: row.organization_id || null,
        organizationSlug: row.organization_slug || null,
        organizationName: row.organization_name,
        organizationDetails: row.organization_details || null,
        resolvedOrganizationName: row.resolved_org_name || null,
        resolvedOrganizationStatus: row.resolved_org_status || null,
        reason: row.reason,
        status: row.status,
        emailVerified: Boolean(row.email_verified),
        reviewedBy: row.reviewed_by || null,
        reviewedByName: row.reviewed_by_name || null,
        reviewedAt: row.reviewed_at || null,
        rejectionReason: row.rejection_reason || null,
        infoRequestNote: row.info_request_note || null,
        infoRequestedAt: row.info_requested_at || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    }
}

export async function findOrganizationByIdentifier(identifier) {
    await ensureOrganizationPlatformColumns()
    const raw = typeof identifier === 'string' ? identifier.trim() : ''
    if (!raw) return null
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    const res = uuidRegex.test(raw)
        ? await query(`SELECT id, name, slug, status FROM "Organization" WHERE id = $1 LIMIT 1`, [raw])
        : await query(`SELECT id, name, slug, status FROM "Organization" WHERE LOWER(slug) = LOWER($1) LIMIT 1`, [raw])
    return res.rows[0] || null
}

export async function findPendingDuplicate({ email, organizationName, organizationId }) {
    await ensureOrgAdminRequestTable()
    const res = await query(
        `SELECT id FROM "OrganizationAdminRequest"
         WHERE LOWER(email) = LOWER($1)
           AND status = 'PENDING'
           AND (
               ($2::uuid IS NOT NULL AND organization_id = $2::uuid)
               OR LOWER(organization_name) = LOWER($3)
           )
         LIMIT 1`,
        [email, organizationId || null, organizationName]
    )
    return res.rows[0] || null
}

export async function createAccessRequest({
    applicantName,
    email,
    organizationId,
    organizationSlug,
    organizationName,
    organizationDetails,
    reason,
    emailVerified,
}) {
    await ensureOrgAdminRequestTable()
    const id = randomUUID()
    const now = new Date()
    return withTransaction(async (client) => {
        const res = await client.query(
            `INSERT INTO "OrganizationAdminRequest" (
                id, applicant_name, email, organization_id, organization_slug,
                organization_name, organization_details, reason, status, email_verified, created_at, updated_at
             )
             VALUES ($1, $2, LOWER($3), $4, $5, $6, $7, $8, 'PENDING', $9, $10, $10)
             RETURNING *`,
            [
                id,
                applicantName,
                email,
                organizationId || null,
                organizationSlug || null,
                organizationName,
                organizationDetails || null,
                reason,
                Boolean(emailVerified),
                now,
            ]
        )

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, NULL, 'ORG_ADMIN_REQUEST_SUBMITTED', 'ORG_ADMIN_REQUEST', $2, 'SUCCESS', $3::jsonb, $4)`,
            [randomUUID(), id, JSON.stringify({ email: email.toLowerCase(), organizationName, organizationId: organizationId || null }), now]
        ).catch(() => {})

        return mapRequestRow(res.rows[0])
    })
}

export async function findRequestStatusForApplicant({ email, requestId }) {
    await ensureOrgAdminRequestTable()
    if (requestId) {
        const res = await query(
            `SELECT r.*, o.name AS resolved_org_name, o.status AS resolved_org_status
             FROM "OrganizationAdminRequest" r
             LEFT JOIN "Organization" o ON o.id = r.organization_id
             WHERE r.id = $1 AND LOWER(r.email) = LOWER($2)
             LIMIT 1`,
            [requestId, email]
        )
        return mapRequestRow(res.rows[0])
    }
    const res = await query(
        `SELECT r.*, o.name AS resolved_org_name, o.status AS resolved_org_status
         FROM "OrganizationAdminRequest" r
         LEFT JOIN "Organization" o ON o.id = r.organization_id
         WHERE LOWER(r.email) = LOWER($1)
         ORDER BY r.created_at DESC
         LIMIT 1`,
        [email]
    )
    return mapRequestRow(res.rows[0])
}

export async function listAccessRequests({ status = '', search = '', limit = 50, offset = 0 } = {}) {
    await ensureOrgAdminRequestTable()
    const conditions = []
    const params = []
    let idx = 1

    if (status) {
        conditions.push(`r.status = $${idx++}`)
        params.push(status)
    }
    if (search) {
        conditions.push(`(LOWER(r.applicant_name) LIKE LOWER($${idx}) OR LOWER(r.email) LIKE LOWER($${idx}) OR LOWER(r.organization_name) LIKE LOWER($${idx}))`)
        params.push(`%${search}%`)
        idx += 1
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const countRes = await query(`SELECT COUNT(*)::int AS total FROM "OrganizationAdminRequest" r ${where}`, params)
    const rowsRes = await query(
        `SELECT r.*, o.name AS resolved_org_name, o.status AS resolved_org_status, u.name AS reviewed_by_name
         FROM "OrganizationAdminRequest" r
         LEFT JOIN "Organization" o ON o.id = r.organization_id
         LEFT JOIN "User" u ON u.id = r.reviewed_by
         ${where}
         ORDER BY CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END, r.created_at DESC
         LIMIT $${idx++} OFFSET $${idx++}`,
        [...params, limit, offset]
    )

    return {
        items: rowsRes.rows.map(mapRequestRow),
        total: countRes.rows[0]?.total || 0,
    }
}

export async function findAccessRequestById(requestId) {
    await ensureOrgAdminRequestTable()
    const res = await query(
        `SELECT r.*, o.name AS resolved_org_name, o.status AS resolved_org_status, u.name AS reviewed_by_name
         FROM "OrganizationAdminRequest" r
         LEFT JOIN "Organization" o ON o.id = r.organization_id
         LEFT JOIN "User" u ON u.id = r.reviewed_by
         WHERE r.id = $1
         LIMIT 1`,
        [requestId]
    )
    return mapRequestRow(res.rows[0])
}

export async function approveRequestTransaction({
    requestId,
    actorUserId,
    organizationId,
    invitationId,
    tokenHash,
    tokenJti,
    expiresAt,
}) {
    await ensureOrgAdminRequestTable()
    await ensureOrgAdminInvitationTable()

    return withTransaction(async (client) => {
        const reqRes = await client.query(
            `SELECT * FROM "OrganizationAdminRequest" WHERE id = $1 FOR UPDATE`,
            [requestId]
        )
        const reqRow = reqRes.rows[0]
        if (!reqRow) {
            const err = new Error('Organization Admin access request not found')
            err.statusCode = 404
            throw err
        }
        if (reqRow.status !== 'PENDING') {
            const err = new Error(`Request has already been ${reqRow.status.toLowerCase()}`)
            err.statusCode = 409
            throw err
        }
        if (!reqRow.email_verified) {
            const err = new Error('Applicant email must be verified before approval')
            err.statusCode = 400
            throw err
        }

        const orgRes = await client.query(
            `SELECT id, name, slug, status FROM "Organization" WHERE id = $1 LIMIT 1`,
            [organizationId]
        )
        const org = orgRes.rows[0]
        if (!org) {
            const err = new Error('Associated organization not found. Create or select an active organization first.')
            err.statusCode = 404
            throw err
        }
        if (org.status && org.status !== 'ACTIVE') {
            const err = new Error('Organization must be ACTIVE before approving an Organization Admin')
            err.statusCode = 403
            throw err
        }

        const now = new Date()
        await client.query(
            `UPDATE "OrgAdminInvitation"
             SET status = 'REVOKED'
             WHERE organization_id = $1 AND LOWER(email) = LOWER($2) AND status = 'PENDING'`,
            [org.id, reqRow.email]
        )

        const invRes = await client.query(
            `INSERT INTO "OrgAdminInvitation" (
                id, organization_id, email, recipient_name, role, token_hash, token_jti, status, expires_at, created_by
             )
             VALUES ($1, $2, LOWER($3), $4, 'ORGANIZATION_ADMIN', $5, $6, 'PENDING', $7, $8)
             RETURNING id, organization_id AS "organizationId", email, recipient_name AS "recipientName",
                       role, status, expires_at AS "expiresAt", created_at AS "createdAt"`,
            [invitationId, org.id, reqRow.email, reqRow.applicant_name, tokenHash, tokenJti, expiresAt, actorUserId]
        )

        const updatedReqRes = await client.query(
            `UPDATE "OrganizationAdminRequest"
             SET status = 'APPROVED',
                 organization_id = $2,
                 organization_slug = COALESCE(organization_slug, $3),
                 reviewed_by = $4,
                 reviewed_at = $5,
                 updated_at = $5
             WHERE id = $1
             RETURNING *`,
            [requestId, org.id, org.slug || null, actorUserId, now]
        )

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORG_ADMIN_REQUEST_APPROVED', 'ORG_ADMIN_REQUEST', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), actorUserId, requestId, JSON.stringify({ organizationId: org.id, email: reqRow.email, invitationId }), now]
        )

        return {
            request: mapRequestRow(updatedReqRes.rows[0]),
            organization: org,
            invitation: invRes.rows[0],
        }
    })
}

export async function rejectAccessRequest({ requestId, actorUserId, rejectionReason }) {
    await ensureOrgAdminRequestTable()
    return withTransaction(async (client) => {
        const now = new Date()
        const res = await client.query(
            `UPDATE "OrganizationAdminRequest"
             SET status = 'REJECTED',
                 rejection_reason = $2,
                 reviewed_by = $3,
                 reviewed_at = $4,
                 updated_at = $4
             WHERE id = $1 AND status = 'PENDING'
             RETURNING *`,
            [requestId, rejectionReason, actorUserId, now]
        )
        if (res.rows.length === 0) {
            const err = new Error('Pending Organization Admin access request not found')
            err.statusCode = 404
            throw err
        }

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORG_ADMIN_REQUEST_REJECTED', 'ORG_ADMIN_REQUEST', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), actorUserId, requestId, JSON.stringify({ email: res.rows[0].email, rejectionReason }), now]
        )

        return mapRequestRow(res.rows[0])
    })
}

export async function recordInfoRequest({ requestId, actorUserId, note }) {
    await ensureOrgAdminRequestTable()
    return withTransaction(async (client) => {
        const now = new Date()
        const res = await client.query(
            `UPDATE "OrganizationAdminRequest"
             SET info_request_note = $2,
                 info_requested_at = $3,
                 reviewed_by = $4,
                 updated_at = $3
             WHERE id = $1 AND status = 'PENDING'
             RETURNING *`,
            [requestId, note, now, actorUserId]
        )
        if (res.rows.length === 0) {
            const err = new Error('Pending Organization Admin access request not found')
            err.statusCode = 404
            throw err
        }

        await client.query(
            `INSERT INTO "AuditLog" (
                id, "actorUserId", action, "resourceType", "resourceId", result, details, "createdAt"
             )
             VALUES ($1, $2, 'ORG_ADMIN_REQUEST_INFO_REQUESTED', 'ORG_ADMIN_REQUEST', $3, 'SUCCESS', $4::jsonb, $5)`,
            [randomUUID(), actorUserId, requestId, JSON.stringify({ email: res.rows[0].email, note }), now]
        )

        return mapRequestRow(res.rows[0])
    })
}
