// Strict Indian Standard Time (IST = UTC+05:30, no DST) utilities.
// Guarantees identical date/time behavior regardless of user device or server timezone.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const IST_TIMEZONE = 'Asia/Kolkata';

const pad2 = (n) => String(n).padStart(2, '0');

const toISTWallDate = (value = new Date()) => {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return new Date(d.getTime() + IST_OFFSET_MS);
};

/**
 * Returns "YYYY-MM-DDTHH:mm" strictly in IST for <input type="datetime-local">.
 */
export const toISTDateTimeInput = (value = new Date()) => {
    const wall = toISTWallDate(value);
    if (!wall) return '';
    return `${wall.getUTCFullYear()}-${pad2(wall.getUTCMonth() + 1)}-${pad2(wall.getUTCDate())}T${pad2(wall.getUTCHours())}:${pad2(wall.getUTCMinutes())}`;
};

export const getNowISTDateTimeInput = () => toISTDateTimeInput(new Date());

/**
 * Returns "YYYY-MM-DD" strictly in IST for <input type="date">.
 */
export const toISTDateInput = (value = new Date()) => {
    const wall = toISTWallDate(value);
    if (!wall) return '';
    return `${wall.getUTCFullYear()}-${pad2(wall.getUTCMonth() + 1)}-${pad2(wall.getUTCDate())}`;
};

export const getNowISTDateInput = () => toISTDateInput(new Date());

/**
 * Returns "YYYY-MM" strictly in IST for <input type="month">.
 */
export const getNowISTMonthInput = () => {
    const wall = toISTWallDate(new Date());
    return `${wall.getUTCFullYear()}-${pad2(wall.getUTCMonth() + 1)}`;
};

/**
 * Converts a datetime-local ("YYYY-MM-DDTHH:mm") or date ("YYYY-MM-DD") string
 * into an explicit ISO 8601 string with +05:30 offset so backend/MongoDB always
 * stores the exact IST instant regardless of server timezone.
 */
export const toISTISOString = (inputStr) => {
    if (!inputStr) return new Date().toISOString();
    const s = String(inputStr).trim();
    // Already has timezone info (Z or +HH:MM / -HH:MM)
    if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
        return s;
    }
    // "YYYY-MM-DDTHH:mm"
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
        return `${s}:00+05:30`;
    }
    // "YYYY-MM-DDTHH:mm:ss"
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
        return `${s}+05:30`;
    }
    // "YYYY-MM-DD"
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return `${s}T00:00:00+05:30`;
    }
    return s;
};

/**
 * Formats a Date/ISO value strictly in IST.
 */
export const formatISTShortDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: IST_TIMEZONE,
        month: 'short',
        day: '2-digit'
    }).format(d);
};

export const formatISTFullDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: IST_TIMEZONE,
        month: 'short',
        day: '2-digit',
        year: 'numeric'
    }).format(d);
};

export const formatISTTime = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: IST_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    }).format(d);
};

export const formatISTDateTime = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const datePart = formatISTShortDate(d);
    const timePart = formatISTTime(d);
    return `${datePart}, ${timePart} IST`;
};

