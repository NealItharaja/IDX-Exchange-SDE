// L_Photos comes out of MySQL as a string, not an array. Most rows hold a JSON array of URLs, but the
// feed also has empty strings, a lone URL without brackets, a JSON-encoded single string, and the
// occasional truncated/invalid JSON. Anything we can't turn into http(s) URLs becomes [] so the UI
// shows its "no photo" placeholder instead of crashing or rendering a broken <img>.
export function parsePhotos(raw) {
    if (Array.isArray(raw)) return raw.filter(isPhotoUrl).map((url) => url.trim());
    if (typeof raw !== "string" || raw.trim() === "") return [];

    let parsed;

    try {
        parsed = JSON.parse(raw);
    } catch {
        // Not JSON at all: it might still be one bare URL.
        return isPhotoUrl(raw) ? [raw.trim()] : [];
    }

    // '"https://..."' parses to a plain string rather than an array.
    if (typeof parsed === "string") return isPhotoUrl(parsed) ? [parsed.trim()] : [];
    if (!Array.isArray(parsed)) return [];
    // Drop nulls, blanks and non-URL junk inside the array rather than rejecting the whole list.
    return parsed.filter(isPhotoUrl).map((url) => url.trim());
}

export function getFirstPhoto(raw) {
    return parsePhotos(raw)[0] ?? null;
}

// Only absolute http(s) URLs, so a value like "javascript:..." can never end up in an <img src>.
function isPhotoUrl(value) {
    return typeof value === "string" && /^https?:\/\/\S+$/i.test(value.trim());
}
