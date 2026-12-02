import { randomBytes, randomUUID } from 'node:crypto'
import { hashPassword } from '../utils/password.js'
import { createOrgAdminInvitationToken } from '../utils/orgAdminInvite.js'
import * as orgAdminInvitationRepository from '../repositories/orgAdminInvitationRepository.js'
import * as orgAdminRequestRepository from '../repositories/orgAdminRequestRepository.js'
import { sendOrgAdminInvitationEmail, sendOrgAdminRequestDecisionEmail } from './mailService.js'
import { markOrganizationStatus, markUserAccountStatus } from '../middleware/authenticate.js'

const allowedOrgStatuses = new Set(['ACTIVE', 'SUSPENDED', 'PENDING'])

const allowedAccountStatuses = new Set(['ACTIVE', 'INACTIVE', 'SUSPENDED'])
const allowedSystemRoles = new Set(['USER', 'ADMIN'])
const allowedMembershipRoles = new Set(['ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'])
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

function pageSize(value, fallback = 25) {
    const parsed = Number(value)
    if (!Number.isInteger(parsed) || parsed < 1) return fallback
    return Math.min(parsed, 100)
}

function pageOffset(value) {
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0
}

function parseRegistrationDate(value) {
    if (value === undefined || value === null || value === '') {
        return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    }
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) throw serviceError('Registration date filter must be valid', 400)
    return parsed
}

export function createSystemAdminService(systemAdminRepository) {
    async function requireAdmin(actorUserId) {
        if (!actorUserId) throw serviceError('Authentication required', 401)
        await systemAdminRepository.assertSystemAdmin(actorUserId)
    }

    return {
        async overview(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            return systemAdminRepository.getGlobalOverview({
                registeredSince: parseRegistrationDate(input.registeredSince),
            })
        },

        async users(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const search = typeof input.search === 'string' ? input.search.trim().slice(0, 120) : ''
            const role = typeof input.role === 'string' ? input.role.trim().toUpperCase() : ''
            const accountStatus = typeof input.accountStatus === 'string' ? input.accountStatus.trim().toUpperCase() : ''
            if (role && !allowedMembershipRoles.has(role)) throw serviceError('Invalid role filter', 400)
            if (accountStatus && !allowedAccountStatuses.has(accountStatus)) throw serviceError('Invalid account status filter', 400)
            return systemAdminRepository.listUsers({
                search,
                role,
                accountStatus,
                limit: pageSize(input.limit),
                offset: pageOffset(input.offset),
            })
        },

        async createUser(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const name = typeof input.name === 'string' ? input.name.trim() : ''
            const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
            const password = typeof input.password === 'string' ? input.password : ''
            const rawRole = typeof input.organizationRole === 'string' ? input.organizationRole.trim().toUpperCase() : ''
            const roleAliasMap = {
                ADMIN: 'ADMIN',
                ORGANIZATION_ADMIN: 'ADMIN',
                MANAGER: 'MANAGER',
                MEMBER: 'MEMBER',
                DEVELOPER: 'MEMBER',
                VIEWER: 'VIEWER',
            }
            const organizationRole = rawRole ? (roleAliasMap[rawRole] || rawRole) : ''
            const organizationId = typeof input.organizationId === 'string' ? input.organizationId.trim() : ''

            const systemRole = typeof input.systemRole === 'string' ? input.systemRole.trim().toUpperCase() : 'USER'
            const accountStatus = typeof input.accountStatus === 'string' ? input.accountStatus.trim().toUpperCase() : 'ACTIVE'

            if (name.length < 2) throw serviceError('Name must be at least 2 characters', 400)
            if (!emailPattern.test(email)) throw serviceError('A valid email is required', 400)
            if (password.length < 8) throw serviceError('Password must be at least 8 characters', 400)
            if (!allowedSystemRoles.has(systemRole)) throw serviceError('Invalid system role', 400)
            if (!allowedAccountStatuses.has(accountStatus)) throw serviceError('Invalid account status', 400)
            if (organizationRole && !allowedMembershipRoles.has(organizationRole)) {
                throw serviceError('Invalid organization role', 400)
            }
            if (organizationRole && !organizationId) {
                throw serviceError('Organization is required when assigning an organization role', 400)
            }
            if (organizationId && !uuidPattern.test(organizationId)) {
                throw serviceError('Organization ID must be valid', 400)
            }

            const passwordHash = await hashPassword(password)
            return systemAdminRepository.createUser({
                actorUserId,
                name,
                email,
                passwordHash,
                systemRole,
                accountStatus,
                organizationId: organizationId || null,
                organizationRole: organizationId ? (organizationRole || 'MEMBER') : null,
            })
        },

        async updateUser(actorUserId, targetUserId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(targetUserId || '')) throw serviceError('User ID must be valid', 400)
            const changes = {}
            if (input.name !== undefined) {
                changes.name = typeof input.name === 'string' ? input.name.trim() : ''
                if (changes.name.length < 2) throw serviceError('Name must be at least 2 characters', 400)
            }
            if (input.email !== undefined) {
                changes.email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
                if (!emailPattern.test(changes.email)) throw serviceError('A valid email is required', 400)
            }
            if (input.systemRole !== undefined) {
                changes.systemRole = typeof input.systemRole === 'string' ? input.systemRole.trim().toUpperCase() : ''
                if (!allowedSystemRoles.has(changes.systemRole)) throw serviceError('Invalid system role', 400)
            }
            if (input.accountStatus !== undefined) {
                changes.accountStatus = typeof input.accountStatus === 'string' ? input.accountStatus.trim().toUpperCase() : ''
                if (!allowedAccountStatuses.has(changes.accountStatus)) throw serviceError('Invalid account status', 400)
            }
            if (Object.keys(changes).length === 0) throw serviceError('At least one account field is required', 400)
            const updated = await systemAdminRepository.updateUser({ actorUserId, targetUserId, changes })
            if (changes.accountStatus !== undefined) {
                markUserAccountStatus(targetUserId, changes.accountStatus)
            }
            return updated
        },

        async deactivateUser(actorUserId, targetUserId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(targetUserId || '')) throw serviceError('User ID must be valid', 400)
            const updated = await systemAdminRepository.updateUser({
                actorUserId,
                targetUserId,
                changes: { accountStatus: 'INACTIVE' },
            })
            markUserAccountStatus(targetUserId, 'INACTIVE')
            return updated
        },

        async auditLogs(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const search = typeof input.search === 'string' ? input.search.trim().slice(0, 120) : ''
            const action = typeof input.action === 'string' ? input.action.trim().toUpperCase() : ''
            const resourceType = typeof input.resourceType === 'string' ? input.resourceType.trim().toUpperCase() : ''
            const from = input.from ? new Date(input.from) : null
            const to = input.to ? new Date(input.to) : null
            if (from && Number.isNaN(from.getTime())) throw serviceError('Start date filter must be valid', 400)
            if (to && Number.isNaN(to.getTime())) throw serviceError('End date filter must be valid', 400)

            return systemAdminRepository.listAuditLogs({
                search,
                action,
                resourceType,
                from,
                to,
                limit: pageSize(input.limit, 50),
                offset: pageOffset(input.offset),
            })
        },

        async organizations(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const search = typeof input.search === 'string' ? input.search.trim().slice(0, 120) : ''
            const status = typeof input.status === 'string' ? input.status.trim().toUpperCase() : ''
            const sort = typeof input.sort === 'string' ? input.sort.trim().toUpperCase() : 'NEWEST'
            if (status && !allowedOrgStatuses.has(status)) throw serviceError('Invalid organization status filter', 400)
            const result = await systemAdminRepository.listOrganizations({
                search,
                status,
                sort,
                limit: pageSize(input.limit, 50),
                offset: pageOffset(input.offset),
            })
            if (Array.isArray(result?.items) && result.items.length > 0) {
                try {
                    const orgIds = result.items.map((item) => item.id).filter((id) => uuidPattern.test(id || ''))
                    const latest = await orgAdminInvitationRepository.listLatestInvitationsByOrganizationIds(orgIds)
                    const byOrg = new Map(latest.map((inv) => [inv.organizationId, inv]))
                    result.items = result.items.map((item) => ({
                        ...item,
                        latestInvitation: byOrg.get(item.id) || null,
                    }))
                } catch {
                    // Gracefully ignore when running with mocked repositories without SQL DB
                }
            }
            return result
        },

        async createOrganization(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const name = typeof input.name === 'string' ? input.name.trim() : ''
            const slug = typeof input.slug === 'string'
                ? input.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
                : ''
            const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
            const description = typeof input.description === 'string' ? input.description.trim() || null : null
            const status = typeof input.status === 'string' ? input.status.trim().toUpperCase() : 'ACTIVE'
            const initialAdminName = typeof input.initialAdminName === 'string' ? input.initialAdminName.trim() : ''
            const initialAdminEmail = typeof input.initialAdminEmail === 'string' ? input.initialAdminEmail.trim().toLowerCase() : ''

            if (name.length < 2) throw serviceError('Organization name must be at least 2 characters', 400)
            if (!slug || slug.length < 2) throw serviceError('Unique organization identifier (slug) must be at least 2 characters', 400)
            if (email && !emailPattern.test(email)) throw serviceError('Organization email must be valid', 400)
            if (!allowedOrgStatuses.has(status)) throw serviceError('Invalid organization status', 400)
            if (initialAdminEmail && !emailPattern.test(initialAdminEmail)) {
                throw serviceError('Initial Organization Admin email must be valid', 400)
            }

            const result = await systemAdminRepository.createOrganization({
                actorUserId,
                name,
                slug,
                email: email || null,
                description,
                status,
                initialAdminName: '',
                initialAdminEmail: null,
                initialAdminPasswordHash: null,
            })
            if (result?.organization?.id) {
                markOrganizationStatus(result.organization.id, result.organization.status)
            }
            if (result?.organization?.id && initialAdminEmail && (process.env.ORG_ADMIN_INVITATION_SECRET || process.env.NODE_ENV === 'production')) {
                const inviteId = randomUUID()
                const { token, tokenHash, jti, expiresAt, expiresInLabel } = createOrgAdminInvitationToken({
                    invitationId: inviteId,
                    organizationId: result.organization.id,
                    organizationName: result.organization.name,
                    email: initialAdminEmail,
                    name: initialAdminName || 'Organization Admin',
                })
                const invitationRecord = await orgAdminInvitationRepository.createInvitationRecord({
                    id: inviteId,
                    organizationId: result.organization.id,
                    email: initialAdminEmail,
                    recipientName: initialAdminName || 'Organization Admin',
                    tokenHash,
                    tokenJti: jti,
                    expiresAt,
                    createdBy: actorUserId,
                })
                const baseUrl = String(process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')
                const invitePath = `/org/accept-invite/${encodeURIComponent(token)}`
                const inviteUrl = `${baseUrl}${invitePath}`
                let deliveryStatus = 'SENT'
                let deliveryError = null
                try {
                    await sendOrgAdminInvitationEmail({
                        to: initialAdminEmail,
                        recipientName: initialAdminName || 'Organization Admin',
                        organizationName: result.organization.name,
                        inviteUrl,
                        expiresInLabel,
                    })
                } catch (err) {
                    deliveryStatus = 'FAILED'
                    deliveryError = err?.message || 'Email delivery failed'
                }
                return {
                    ...result,
                    invitation: {
                        ...invitationRecord,
                        invitePath,
                        deliveryStatus,
                        deliveryError,
                    },
                }
            }
            return result
        },

        async listOrganizationAdminInvitations(actorUserId, organizationId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
            return orgAdminInvitationRepository.listInvitationsForOrganization(organizationId)
        },

        async inviteOrganizationAdmin(actorUserId, organizationId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
            const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
            const name = typeof input.name === 'string' ? input.name.trim() : ''
            if (!emailPattern.test(email)) throw serviceError('Valid Organization Admin email is required', 400)

            const details = await systemAdminRepository.getOrganizationDetails({ actorUserId, organizationId })
            const organization = details.organization
            const inviteId = randomUUID()
            const { token, tokenHash, jti, expiresAt, expiresInLabel } = createOrgAdminInvitationToken({
                invitationId: inviteId,
                organizationId: organization.id,
                organizationName: organization.name,
                email,
                name: name || 'Organization Admin',
            })
            const invitationRecord = await orgAdminInvitationRepository.createInvitationRecord({
                id: inviteId,
                organizationId: organization.id,
                email,
                recipientName: name || 'Organization Admin',
                tokenHash,
                tokenJti: jti,
                expiresAt,
                createdBy: actorUserId,
            })
            const baseUrl = String(process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')
            const invitePath = `/org/accept-invite/${encodeURIComponent(token)}`
            const inviteUrl = `${baseUrl}${invitePath}`
            let deliveryStatus = 'SENT'
            let deliveryError = null
            try {
                await sendOrgAdminInvitationEmail({
                    to: email,
                    recipientName: name || 'Organization Admin',
                    organizationName: organization.name,
                    inviteUrl,
                    expiresInLabel,
                })
            } catch (err) {
                deliveryStatus = 'FAILED'
                deliveryError = err?.message || 'Email delivery failed'
            }
            return {
                invitation: {
                    ...invitationRecord,
                    invitePath,
                    deliveryStatus,
                    deliveryError,
                },
            }
        },

        async resendOrganizationAdminInvitation(actorUserId, invitationId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(invitationId || '')) throw serviceError('Invitation ID must be valid', 400)
            const existing = await orgAdminInvitationRepository.findInvitationById(invitationId)
            if (!existing) throw serviceError('Invitation not found', 404)
            if (existing.status === 'ACCEPTED') {
                throw serviceError('Accepted invitations cannot be resent', 409)
            }
            const result = await this.inviteOrganizationAdmin(actorUserId, existing.organizationId, {
                email: existing.email,
                name: existing.recipientName || 'Organization Admin',
            })
            return result
        },

        async revokeOrganizationAdminInvitation(actorUserId, invitationId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(invitationId || '')) throw serviceError('Invitation ID must be valid', 400)
            const existing = await orgAdminInvitationRepository.findInvitationById(invitationId)
            if (!existing) throw serviceError('Invitation not found', 404)
            if (existing.status === 'ACCEPTED') {
                throw serviceError('Accepted invitations cannot be revoked', 409)
            }
            return orgAdminInvitationRepository.markInvitationStatus(invitationId, 'REVOKED', actorUserId)
        },

        async listOrgAdminRequests(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const status = typeof input.status === 'string' ? input.status.trim().toUpperCase() : ''
            const search = typeof input.search === 'string' ? input.search.trim().slice(0, 120) : ''
            if (status && !['PENDING', 'APPROVED', 'ACTIVATED', 'REJECTED', 'EXPIRED'].includes(status)) {
                throw serviceError('Invalid request status filter', 400)
            }
            return orgAdminRequestRepository.listAccessRequests({
                status,
                search,
                limit: pageSize(input.limit, 50),
                offset: pageOffset(input.offset),
            })
        },

        async getOrgAdminRequestDetails(actorUserId, requestId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(requestId || '')) throw serviceError('Request ID must be valid', 400)
            const request = await orgAdminRequestRepository.findAccessRequestById(requestId)
            if (!request) throw serviceError('Organization Admin access request not found', 404)
            return request
        },

        async approveOrgAdminRequest(actorUserId, requestId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(requestId || '')) throw serviceError('Request ID must be valid', 400)
            const existing = await orgAdminRequestRepository.findAccessRequestById(requestId)
            if (!existing) throw serviceError('Organization Admin access request not found', 404)

            const targetOrganizationId = (typeof input.organizationId === 'string' && input.organizationId.trim())
                || existing.organizationId
            if (!uuidPattern.test(targetOrganizationId || '')) {
                throw serviceError('Please associate or create an active organization before approving this request', 400)
            }

            const orgDetails = await systemAdminRepository.getOrganizationDetails({
                actorUserId,
                organizationId: targetOrganizationId,
            })
            const org = orgDetails.organization
            if (!org) throw serviceError('Associated organization not found', 404)
            if (org.status && org.status !== 'ACTIVE') {
                throw serviceError('Organization must be ACTIVE before approving an Organization Admin', 403)
            }

            const invitationId = randomUUID()
            const { token, tokenHash, jti, expiresAt, expiresInLabel } = createOrgAdminInvitationToken({
                invitationId,
                organizationId: org.id,
                organizationName: org.name,
                email: existing.email,
                name: existing.applicantName,
            })

            const approved = await orgAdminRequestRepository.approveRequestTransaction({
                requestId,
                actorUserId,
                organizationId: org.id,
                invitationId,
                tokenHash,
                tokenJti: jti,
                expiresAt,
            })

            const baseUrl = String(process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')
            const inviteUrl = `${baseUrl}/org-admin/activate/${encodeURIComponent(token)}`
            let deliveryStatus = 'SENT'
            let deliveryError = null
            try {
                await sendOrgAdminInvitationEmail({
                    to: existing.email,
                    recipientName: existing.applicantName,
                    organizationName: org.name,
                    inviteUrl,
                    expiresInLabel,
                })
            } catch (err) {
                deliveryStatus = 'FAILED'
                deliveryError = err?.message || 'Email delivery failed'
            }

            return {
                request: approved.request,
                organization: approved.organization,
                invitation: {
                    ...approved.invitation,
                    deliveryStatus,
                    deliveryError,
                },
            }
        },

        async rejectOrgAdminRequest(actorUserId, requestId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(requestId || '')) throw serviceError('Request ID must be valid', 400)
            const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
            if (reason.length < 5) throw serviceError('Rejection reason must be at least 5 characters', 400)

            const rejected = await orgAdminRequestRepository.rejectAccessRequest({
                requestId,
                actorUserId,
                rejectionReason: reason,
            })

            let deliveryStatus = 'SENT'
            let deliveryError = null
            try {
                await sendOrgAdminRequestDecisionEmail({
                    to: rejected.email,
                    applicantName: rejected.applicantName,
                    organizationName: rejected.organizationName,
                    decision: 'REJECTED',
                    reason,
                })
            } catch (err) {
                deliveryStatus = 'FAILED'
                deliveryError = err?.message || 'Email delivery failed'
            }

            return { request: rejected, deliveryStatus, deliveryError }
        },

        async requestMoreInfoOrgAdminRequest(actorUserId, requestId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(requestId || '')) throw serviceError('Request ID must be valid', 400)
            const note = typeof input.note === 'string' ? input.note.trim() : ''
            if (note.length < 5) throw serviceError('Information request note must be at least 5 characters', 400)

            const updated = await orgAdminRequestRepository.recordInfoRequest({
                requestId,
                actorUserId,
                note,
            })

            let deliveryStatus = 'SENT'
            let deliveryError = null
            try {
                await sendOrgAdminRequestDecisionEmail({
                    to: updated.email,
                    applicantName: updated.applicantName,
                    organizationName: updated.organizationName,
                    decision: 'INFO_REQUESTED',
                    note,
                })
            } catch (err) {
                deliveryStatus = 'FAILED'
                deliveryError = err?.message || 'Email delivery failed'
            }

            return { request: updated, deliveryStatus, deliveryError }
        },

        async organizationDetails(actorUserId, organizationId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
            const details = await systemAdminRepository.getOrganizationDetails({ actorUserId, organizationId })
            try {
                const invitations = await orgAdminInvitationRepository.listInvitationsForOrganization(organizationId)
                return { ...details, invitations }
            } catch {
                return details
            }
        },

        async updateOrganization(actorUserId, organizationId, input = {}) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
            const changes = {}
            if (input.name !== undefined) {
                changes.name = typeof input.name === 'string' ? input.name.trim() : ''
                if (changes.name.length < 2) throw serviceError('Organization name must be at least 2 characters', 400)
            }
            if (input.slug !== undefined) {
                changes.slug = typeof input.slug === 'string'
                    ? input.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
                    : ''
                if (changes.slug.length < 2) throw serviceError('Organization identifier must be at least 2 characters', 400)
            }
            if (input.email !== undefined) {
                const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
                if (email && !emailPattern.test(email)) throw serviceError('Organization email must be valid', 400)
                changes.email = email || null
            }
            if (input.description !== undefined) {
                changes.description = typeof input.description === 'string' ? input.description.trim() || null : null
            }
            if (input.logoUrl !== undefined) {
                changes.logoUrl = typeof input.logoUrl === 'string' ? input.logoUrl.trim() || null : null
            }
            if (input.status !== undefined) {
                changes.status = typeof input.status === 'string' ? input.status.trim().toUpperCase() : ''
                if (!allowedOrgStatuses.has(changes.status)) throw serviceError('Invalid organization status', 400)
            }
            if (Object.keys(changes).length === 0) throw serviceError('At least one organization field is required', 400)
            const updated = await systemAdminRepository.updateOrganization({ actorUserId, organizationId, changes })
            if (changes.status !== undefined) {
                markOrganizationStatus(organizationId, changes.status)
            }
            return updated
        },

        async platformSettings(actorUserId) {
            await requireAdmin(actorUserId)
            return systemAdminRepository.getPlatformSettings(actorUserId)
        },

        async updatePlatformSettings(actorUserId, input = {}) {
            await requireAdmin(actorUserId)
            const changes = {}
            if (input.platformName !== undefined) {
                changes.platformName = typeof input.platformName === 'string' ? input.platformName.trim() : ''
                if (changes.platformName.length < 2) throw serviceError('Platform name must be at least 2 characters', 400)
            }
            if (input.defaultOrgStatus !== undefined) {
                changes.defaultOrgStatus = typeof input.defaultOrgStatus === 'string' ? input.defaultOrgStatus.trim().toUpperCase() : ''
                if (!allowedOrgStatuses.has(changes.defaultOrgStatus)) throw serviceError('Invalid default organization status', 400)
            }
            if (input.allowSelfRegistration !== undefined) {
                changes.allowSelfRegistration = Boolean(input.allowSelfRegistration)
            }
            if (input.sessionTimeoutMinutes !== undefined) {
                const mins = Number(input.sessionTimeoutMinutes)
                if (!Number.isInteger(mins) || mins < 5 || mins > 1440) {
                    throw serviceError('Session timeout must be between 5 and 1440 minutes', 400)
                }
                changes.sessionTimeoutMinutes = mins
            }
            if (input.requireMfaForAdmins !== undefined) {
                changes.requireMfaForAdmins = Boolean(input.requireMfaForAdmins)
            }
            if (Object.keys(changes).length === 0) throw serviceError('At least one setting field is required', 400)
            return systemAdminRepository.updatePlatformSettings({ actorUserId, changes })
        },
    }
}
