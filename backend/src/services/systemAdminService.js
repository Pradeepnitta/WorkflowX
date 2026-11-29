import { randomBytes } from 'node:crypto'
import { hashPassword } from '../utils/password.js'
import { createOrgAdminInvitationToken } from '../utils/orgAdminInvite.js'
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
            const systemRole = typeof input.systemRole === 'string' ? input.systemRole.trim().toUpperCase() : 'USER'
            const accountStatus = typeof input.accountStatus === 'string' ? input.accountStatus.trim().toUpperCase() : 'ACTIVE'

            if (name.length < 2) throw serviceError('Name must be at least 2 characters', 400)
            if (!emailPattern.test(email)) throw serviceError('A valid email is required', 400)
            if (password.length < 8) throw serviceError('Password must be at least 8 characters', 400)
            if (!allowedSystemRoles.has(systemRole)) throw serviceError('Invalid system role', 400)
            if (!allowedAccountStatuses.has(accountStatus)) throw serviceError('Invalid account status', 400)

            const passwordHash = await hashPassword(password)
            return systemAdminRepository.createUser({
                actorUserId,
                name,
                email,
                passwordHash,
                systemRole,
                accountStatus,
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
            return systemAdminRepository.listOrganizations({
                search,
                status,
                sort,
                limit: pageSize(input.limit, 50),
                offset: pageOffset(input.offset),
            })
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

            const initialAdminPasswordHash = initialAdminEmail ? 'INVITED_MEMBER' : null

            const result = await systemAdminRepository.createOrganization({
                actorUserId,
                name,
                slug,
                email: email || null,
                description,
                status,
                initialAdminName,
                initialAdminEmail: initialAdminEmail || null,
                initialAdminPasswordHash,
            })
            if (result?.organization?.id) {
                markOrganizationStatus(result.organization.id, result.organization.status)
            }
            if (result?.organization?.id && initialAdminEmail && process.env.ORG_ADMIN_INVITATION_SECRET) {
                const invitation = createOrgAdminInvitationToken({
                    organizationId: result.organization.id,
                    organizationName: result.organization.name,
                    email: initialAdminEmail,
                    name: initialAdminName || 'Organization Admin',
                })
                return {
                    ...result,
                    invitation: {
                        expiresAt: invitation.expiresAt,
                        invitePath: `/register?invite=${encodeURIComponent(invitation.token)}`,
                    },
                }
            }
            return result
        },

        async organizationDetails(actorUserId, organizationId) {
            await requireAdmin(actorUserId)
            if (!uuidPattern.test(organizationId || '')) throw serviceError('Organization ID must be valid', 400)
            return systemAdminRepository.getOrganizationDetails({ actorUserId, organizationId })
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
