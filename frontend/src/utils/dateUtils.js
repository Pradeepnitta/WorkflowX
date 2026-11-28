// Shared date-only helpers using local calendar dates to prevent UTC off-by-one shifts.

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

export function getTodayDateString(referenceDate = new Date()) {
    const year = referenceDate.getFullYear()
    const month = String(referenceDate.getMonth() + 1).padStart(2, '0')
    const day = String(referenceDate.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

export function toDateInputValue(value) {
    if (!value) return ''
    if (typeof value === 'string') {
        const trimmed = value.trim()
        if (DATE_ONLY_REGEX.test(trimmed)) return trimmed
        if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(trimmed)) {
            return trimmed.slice(0, 10)
        }
    }
    const parsed = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(parsed.getTime())) return ''
    return getTodayDateString(parsed)
}

export function isValidDateString(value) {
    if (!value) return true
    if (typeof value !== 'string' || !DATE_ONLY_REGEX.test(value.trim())) return false
    const [y, m, d] = value.trim().split('-').map(Number)
    const test = new Date(y, m - 1, d)
    return test.getFullYear() === y && test.getMonth() === m - 1 && test.getDate() === d
}

export function getStartDateMin({ isEditing = false, initialStartDate = '' } = {}) {
    const today = getTodayDateString()
    if (isEditing && initialStartDate && isValidDateString(initialStartDate) && initialStartDate < today) {
        return initialStartDate
    }
    return today
}

export function getDueDateMin(startDate, { isEditing = false, initialDueDate = '' } = {}) {
    const today = getTodayDateString()
    if (startDate && isValidDateString(startDate)) {
        if (!isEditing) {
            return startDate >= today ? startDate : today
        }
        return startDate
    }
    if (isEditing && initialDueDate && isValidDateString(initialDueDate) && initialDueDate < today) {
        return initialDueDate
    }
    return today
}

export function validateDateRange({
    startDate = '',
    dueDate = '',
    isEditing = false,
    initialStartDate = '',
    initialDueDate = '',
} = {}) {
    const today = getTodayDateString()
    const cleanStart = typeof startDate === 'string' ? startDate.trim() : ''
    const cleanDue = typeof dueDate === 'string' ? dueDate.trim() : ''

    if (cleanStart && !isValidDateString(cleanStart)) {
        return 'Start date must be a valid date.'
    }
    if (cleanDue && !isValidDateString(cleanDue)) {
        return 'Due date must be a valid date.'
    }

    if (cleanStart) {
        const startChanged = !isEditing || cleanStart !== initialStartDate
        if (startChanged && cleanStart < today) {
            return 'Start date cannot be in the past.'
        }
    }

    if (cleanDue) {
        const dueChanged = !isEditing || cleanDue !== initialDueDate
        if (dueChanged && cleanDue < today) {
            return 'Due date cannot be in the past.'
        }
    }

    if (cleanStart && cleanDue && cleanDue < cleanStart) {
        return 'Due date cannot be earlier than start date.'
    }

    return ''
}
