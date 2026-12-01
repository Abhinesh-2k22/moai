/**
 * Parses incoming date strings strictly as IST (+05:30) when no explicit
 * timezone offset is provided, preventing UTC server drift.
 */
const parseISTDate = (value) => {
    if (!value) return new Date();
    if (value instanceof Date) return value;
    const s = String(value).trim();
    if (!s) return new Date();

    // Already carries timezone designator (Z or ±HH:MM)
    if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
        return new Date(s);
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
        return new Date(`${s}:00+05:30`);
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
        return new Date(`${s}+05:30`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return new Date(`${s}T00:00:00+05:30`);
    }
    return new Date(s);
};

module.exports = { parseISTDate };

