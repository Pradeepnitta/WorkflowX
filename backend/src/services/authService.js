import { hashPassword, verifyPassword } from '../utils/password.js'
import { createAccessToken } from '../utils/token.js'
import { createRefreshToken, hashRefreshToken } from '../utils/refreshToken.js'
import { verifyOrgAdminInvitationToken } from '../utils/orgAdminInvite.js'
import * as orgAdminInvitationRepository from '../repositories/orgAdminInvitationRepository.js'
import * as orgAdminRequestRepository from '../repositories/orgAdminRequestRepository.js'
import { sendOrgAdminActivationSuccessEmail, sendOrgAdminRequestReceivedEmail } from './mailService.js'
import { query } from '../config/db.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const refreshTokenLifetimeMs = 30 * 24 * 60 * 60 * 1000

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

function validateCredentials(input) {
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    const email = normalizeEmail(input.email)
    const password = typeof input.password === 'string' ? input.password : ''

    if (name.length < 2) throw serviceError('Name must be at least 2 characters', 400)
    if (!emailPattern.test(email)) throw serviceError('A valid email is required', 400)
    if (password.length < 8) throw serviceError('Password must be at least 8 characters', 400)

    return { name, email, password }
}

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl || null,
        systemRole: user.systemRole || 'USER',
        accountStatus: user.accountStatus || 'ACTIVE',
    }
}

export function createAuthService(userRepository, refreshTokenRepository, otpService) {
    async function createSession(user) {
        const session = { user: publicUser(user), accessToken: createAccessToken(user) }
        if (!refreshTokenRepository) return session

        const refreshToken = createRefreshToken()
        await refreshTokenRepository.create({
            tokenHash: hashRefreshToken(refreshToken),
            userId: user.id,
            expiresAt: new Date(Date.now() + refreshTokenLifetimeMs),
        })
        return { ...session, refreshToken }
    }

    return {
        async sendOtp(input) {
            if (!otpService) throw serviceError('OTP verification service is unavailable', 500)
            return otpService.sendOtp(input)
        },

        async verifyOtp(input) {
            if (!otpService) throw serviceError('OTP verification service is unavailable', 500)
            return otpService.verifyOtp(input)
        },

        async register(input) {
            const { name, email, password } = validateCredentials(input)
            const role = typeof input.role === 'string' ? input.role.trim().toUpperCase() : ''
            const adminKey = typeof input.adminKey === 'string' ? input.adminKey.trim() : ''

            // Enforce Realtime OTP Verification if OTP or verification token or flag is passed
            if (otpService && (input.otp || input.verificationToken || input.requireOtpVerification)) {
                if (input.otp) {
                    await otpService.verifyOtp({ email, otp: input.otp })
                } else if (!otpService.isEmailVerified(email, input.verificationToken)) {
                    throw serviceError('Email verification required: Please verify your email with the 6-digit OTP code before completing signup.', 400)
                }
            }

            if (role === 'ADMIN') {
                const expectedKey = String(
                    process.env.SUPER_ADMIN_BOOTSTRAP_SECRET
                    || process.env.SUPER_ADMIN_SECRET_KEY
                    || process.env.ADMIN_SECRET_KEY
                    || process.env.ADMIN_KEY
                    || ''
                ).trim()
                if (!expectedKey) throw serviceError('Admin bootstrap is not configured', 503)
                const expectedEmail = process.env.SUPER_ADMIN_EMAIL
                    ? process.env.SUPER_ADMIN_EMAIL.trim().toLowerCase()
                    : ''
                if (expectedEmail && email !== expectedEmail) {
                    throw serviceError('Platform Super Admin registration is restricted to the configured bootstrap email.', 403)
                }
                if (!adminKey) {
                    throw serviceError('Admin Secret Key is required to create an Administrator account.', 403)
                }
                if (adminKey !== expectedKey) {
                    throw serviceError('Invalid Admin Secret Key. Administrator privileges denied.', 403)
                }
                if (
                    typeof userRepository.countActiveSystemAdmins === 'function'
                    && await userRepository.countActiveSystemAdmins() > 0
                ) {
                    throw serviceError('Global Admin bootstrap is already complete', 409)
                }
            }

            const existingUser = await userRepository.findByEmail(email)
            if (existingUser) throw serviceError('An account with that email already exists. Each email is strictly bound to a single role and cannot hold multiple roles. If you want to use a different role, please log out and sign up with a new dedicated email for that role.', 409)

            const user = await userRepository.create({
                name,
                email,
                passwordHash: await hashPassword(password),
                systemRole: role === 'ADMIN' ? 'ADMIN' : 'USER',
            })

            if (otpService) {
                otpService.consumeVerification(email)
            }

            return createSession(user)
        },

        async login(input) {
            const email = normalizeEmail(input.email)
            const password = typeof input.password === 'string' ? input.password : ''
            const isAdminLogin = Boolean(input.isAdminLogin || input.role === 'ADMIN')

            const user = await userRepository.findByEmail(email)
            if (!user) {
                throw serviceError('this email is not Existed', 401)
            }
            if (user.passwordHash === 'INVITED_MEMBER') {
                throw serviceError('Please complete account registration before signing in', 403)
            }
            if (!(await verifyPassword(password, user.passwordHash))) {
                throw serviceError('Invalid password', 401)
            }
            if (user.accountStatus && user.accountStatus !== 'ACTIVE') {
                throw serviceError('This account is not active', 403)
            }

            const isSystemAdmin = user.systemRole === 'ADMIN'
            if (isAdminLogin && !isSystemAdmin) {
                throw serviceError('System administrator account required', 403)
            }

            if (typeof userRepository.updateLastActive === 'function') {
                await userRepository.updateLastActive(user.id)
            }
            return createSession(user)
        },

        async submitOrgAdminAccessRequest(input = {}) {
            const applicantName = typeof input.applicantName === 'string' ? input.applicantName.trim() : ''
            const email = normalizeEmail(input.email)
            const organizationName = typeof input.organizationName === 'string' ? input.organizationName.trim() : ''
            const organizationIdentifier = typeof input.organizationIdentifier === 'string'
                ? input.organizationIdentifier.trim()
                : ''
            const organizationDetails = typeof input.organizationDetails === 'string'
                ? input.organizationDetails.trim()
                : ''
            const reason = typeof input.reason === 'string' ? input.reason.trim() : ''

            if (applicantName.length < 2) throw serviceError('Full name must be at least 2 characters', 400)
            if (!emailPattern.test(email)) throw serviceError('A valid email address is required', 400)
            if (organizationName.length < 2) throw serviceError('Organization name must be at least 2 characters', 400)
            if (reason.length < 10) throw serviceError('Please provide a clear reason (at least 10 characters)', 400)

            let emailVerified = false
            if (otpService) {
                if (input.otp) {
                    await otpService.verifyOtp({ email, otp: input.otp })
                    emailVerified = true
                } else if (input.verificationToken && otpService.isEmailVerified(email, input.verificationToken)) {
                    emailVerified = true
                } else {
                    throw serviceError('Please verify your email address with the 6-digit OTP code before submitting your request.', 400)
                }
            }

            const matchedOrg = organizationIdentifier
                ? await orgAdminRequestRepository.findOrganizationByIdentifier(organizationIdentifier)
                : null

            const duplicate = await orgAdminRequestRepository.findPendingDuplicate({
                email,
                organizationName: matchedOrg?.name || organizationName,
                organizationId: matchedOrg?.id || null,
            })
            if (duplicate) {
                throw serviceError('A pending Organization Admin access request already exists for this email and organization.', 409)
            }

            const created = await orgAdminRequestRepository.createAccessRequest({
                applicantName,
                email,
                organizationId: matchedOrg?.id || null,
                organizationSlug: organizationIdentifier || matchedOrg?.slug || null,
                organizationName: matchedOrg?.name || organizationName,
                organizationDetails: organizationDetails || null,
                reason,
                emailVerified,
            })

            if (otpService && emailVerified) {
                otpService.consumeVerification(email)
            }

            let confirmationEmailSent = false
            try {
                await sendOrgAdminRequestReceivedEmail({
                    to: created.email,
                    applicantName: created.applicantName,
                    organizationName: created.organizationName,
                    requestId: created.id,
                })
                confirmationEmailSent = true
            } catch {
                confirmationEmailSent = false
            }

            return { ...created, confirmationEmailSent }
        },

        async getOrgAdminAccessRequestStatus({ email, requestId } = {}) {
            const normalized = normalizeEmail(email)
            if (!emailPattern.test(normalized)) throw serviceError('A valid email address is required', 400)
            const record = await orgAdminRequestRepository.findRequestStatusForApplicant({
                email: normalized,
                requestId: requestId || null,
            })
            if (!record) {
                throw serviceError('No Organization Admin access request found for that email', 404)
            }
            return {
                id: record.id,
                applicantName: record.applicantName,
                email: record.email,
                organizationName: record.resolvedOrganizationName || record.organizationName,
                status: record.status,
                emailVerified: record.emailVerified,
                rejectionReason: record.rejectionReason,
                infoRequestNote: record.infoRequestNote,
                createdAt: record.createdAt,
                reviewedAt: record.reviewedAt,
            }
        },

        async verifyOrgAdminInvite(token) {
            const invite = verifyOrgAdminInvitationToken(token)
            let record = null
            try {
                record = await orgAdminInvitationRepository.findInvitationByTokenHash(invite.tokenHash)
            } catch {
                record = null
            }

            if (record) {
                if (record.organizationId !== invite.organizationId || record.email.toLowerCase() !== invite.email.toLowerCase()) {
                    throw serviceError('Invitation does not match organization or recipient', 403)
                }
                if (record.status === 'ACCEPTED') {
                    throw serviceError('This Organization Admin invitation has already been used', 409)
                }
                if (record.status === 'REVOKED') {
                    throw serviceError('This Organization Admin invitation has been revoked', 403)
                }
                if (record.status === 'EXPIRED' || new Date(record.expiresAt).getTime() <= Date.now()) {
                    throw serviceError('This Organization Admin invitation has expired', 401)
                }
                if (record.organizationStatus && record.organizationStatus !== 'ACTIVE') {
                    throw serviceError('This organization is not currently active', 403)
                }
            } else {
                const existingUser = await userRepository.findByEmail(invite.email)
                if (existingUser && existingUser.passwordHash && existingUser.passwordHash !== 'INVITED_MEMBER') {
                    throw serviceError('This Organization Admin account is already registered. Please sign in.', 409)
                }
            }

            return {
                invitationId: record?.id || invite.invitationId,
                organizationId: record?.organizationId || invite.organizationId,
                organizationName: record?.organizationName || invite.organizationName,
                email: record?.email || invite.email,
                name: record?.recipientName || invite.name,
                role: 'ORGANIZATION_ADMIN',
                expiresAt: record?.expiresAt || invite.expiresAt,
            }
        },

        async acceptOrgAdminInvite(input = {}) {
            const token = input.inviteToken || input.token
            const invite = verifyOrgAdminInvitationToken(token)
            const password = typeof input.password === 'string' ? input.password : ''
            const confirmPassword = input.confirmPassword
            const requestedName = typeof input.name === 'string' ? input.name.trim() : ''

            if (password.length < 8) throw serviceError('Password must be at least 8 characters', 400)
            if (confirmPassword !== undefined && password !== confirmPassword) {
                throw serviceError('Passwords do not match', 400)
            }

            const passwordHash = await hashPassword(password)
            let record = null
            try {
                record = await orgAdminInvitationRepository.findInvitationByTokenHash(invite.tokenHash)
            } catch {
                record = null
            }

            if (record) {
                if (record.organizationId !== invite.organizationId || record.email.toLowerCase() !== invite.email.toLowerCase()) {
                    throw serviceError('Invitation does not match organization or recipient', 403)
                }
                if (record.organizationStatus && record.organizationStatus !== 'ACTIVE') {
                    throw serviceError('This organization is not currently active', 403)
                }
                const user = await orgAdminInvitationRepository.acceptInvitationTransaction({
                    invitationId: record.id,
                    organizationId: record.organizationId,
                    email: record.email,
                    name: requestedName || record.recipientName || 'Organization Admin',
                    passwordHash,
                })
                const baseUrl = String(process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')
                sendOrgAdminActivationSuccessEmail({
                    to: record.email,
                    recipientName: user.name,
                    organizationName: record.organizationName,
                    loginUrl: `${baseUrl}/org/login`,
                }).catch(() => {})
                return {
                    ...(await createSession(user)),
                    organization: {
                        id: record.organizationId,
                        name: record.organizationName,
                        role: 'ADMIN',
                    },
                }
            }

            const existingUser = await userRepository.findByEmail(invite.email)
            if (existingUser && existingUser.passwordHash && existingUser.passwordHash !== 'INVITED_MEMBER') {
                throw serviceError('This Organization Admin account is already registered. Please sign in.', 409)
            }

            const finalName = requestedName || invite.name || 'Organization Admin'
            let user
            if (existingUser) {
                user = await userRepository.updateProfile({
                    userId: existingUser.id,
                    name: finalName,
                    passwordHash,
                })
            } else {
                user = await userRepository.create({
                    name: finalName,
                    email: invite.email,
                    passwordHash,
                    systemRole: 'USER',
                })
            }

            await query(
                `INSERT INTO "OrganizationMember" ("organizationId", "userId", role, "joinedAt")
                 VALUES ($1, $2, 'ADMIN', $3)
                 ON CONFLICT ("organizationId", "userId") DO UPDATE SET role = 'ADMIN'`,
                [invite.organizationId, user.id, new Date()]
            ).catch(() => {})

            return {
                ...(await createSession(user)),
                organization: {
                    id: invite.organizationId,
                    name: invite.organizationName,
                    role: 'ADMIN',
                },
            }
        },

        async platformLogin(input) {
            const email = normalizeEmail(input?.email)
            const password = typeof input?.password === 'string' ? input.password : ''

            if (!email || !password) {
                throw serviceError('Email and password are required', 400)
            }

            const user = await userRepository.findByEmail(email)
            if (!user) {
                throw serviceError('Invalid email or password', 401)
            }
            if (user.passwordHash === 'INVITED_MEMBER') {
                throw serviceError('Please complete account registration before signing in', 403)
            }
            if (!(await verifyPassword(password, user.passwordHash))) {
                throw serviceError('Invalid email or password', 401)
            }
            if (user.accountStatus && user.accountStatus !== 'ACTIVE') {
                throw serviceError('This account is not active', 403)
            }
            if (user.systemRole !== 'ADMIN') {
                throw serviceError('Platform Super Admin access required', 403)
            }

            if (typeof userRepository.updateLastActive === 'function') {
                await userRepository.updateLastActive(user.id)
            }
            return createSession(user)
        },

        async updateProfile(input, userId) {
            if (!userId) throw serviceError('Authentication required', 401)
            const changes = {}
            if (input.name !== undefined) {
                changes.name = typeof input.name === 'string' ? input.name.trim() : ''
                if (changes.name.length < 2) throw serviceError('Name must be at least 2 characters', 400)
            }
            if (input.avatarUrl !== undefined) {
                if (input.avatarUrl !== null && typeof input.avatarUrl !== 'string') throw serviceError('Avatar URL must be a string or null', 400)
                changes.avatarUrl = input.avatarUrl
            }
            if (input.newPassword !== undefined && input.newPassword.trim()) {
                if (typeof input.newPassword !== 'string' || input.newPassword.length < 8) {
                    throw serviceError('New password must be at least 8 characters', 400)
                }
                const existingUser = await userRepository.findById(userId)
                if (!existingUser) throw serviceError('User not found', 404)
                if (existingUser.passwordHash && existingUser.passwordHash !== 'INVITED_MEMBER') {
                    if (typeof input.currentPassword !== 'string' || !input.currentPassword) {
                        throw serviceError('Current password is required', 400)
                    }
                    const matches = await verifyPassword(input.currentPassword, existingUser.passwordHash)
                    if (!matches) throw serviceError('Current password is incorrect', 400)
                }
                changes.passwordHash = await hashPassword(input.newPassword)
            }
            if (Object.keys(changes).length === 0) throw serviceError('At least one profile field is required', 400)

            const user = await userRepository.updateProfile({ userId, ...changes })
            return publicUser(user)
        },

        async me(userId) {
            const user = await userRepository.findById(userId)
            if (!user) throw serviceError('User not found', 404)
            let role = user.systemRole === 'ADMIN' ? 'ADMIN' : user.role || user.memberships?.[0]?.role || null
            if (!role) {
                try {
                    const res = await query(`SELECT role FROM "OrganizationMember" WHERE "userId" = $1 ORDER BY "joinedAt" ASC LIMIT 1`, [userId])
                    if (res && res.rows && res.rows[0]) {
                        role = res.rows[0].role
                    }
                } catch {
                    // Fallback to MEMBER if query fails in mock test environment
                }
            }
            return { ...publicUser(user), role: role || 'MEMBER' }
        },

        async refresh(input) {
            if (!refreshTokenRepository || typeof input.refreshToken !== 'string') {
                throw serviceError('Refresh token is required', 400)
            }

            const tokenHash = hashRefreshToken(input.refreshToken)
            const storedToken = await refreshTokenRepository.findActiveByHash(tokenHash)
            if (!storedToken) throw serviceError('Invalid or expired refresh token', 401)
            if (storedToken.user.accountStatus && storedToken.user.accountStatus !== 'ACTIVE') {
                throw serviceError('This account is not active', 403)
            }

            await refreshTokenRepository.revoke(storedToken.id)
            return createSession(storedToken.user)
        },

        async logout(input) {
            if (refreshTokenRepository && typeof input.refreshToken === 'string' && input.refreshToken) {
                const storedToken = await refreshTokenRepository.findActiveByHash(hashRefreshToken(input.refreshToken))
                if (storedToken) await refreshTokenRepository.revoke(storedToken.id)
            }
            return { loggedOut: true }
        },
    }
}
