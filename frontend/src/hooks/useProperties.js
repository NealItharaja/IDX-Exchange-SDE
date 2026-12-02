import { useCallback, useEffect, useState } from "react";
import { fetchProperties } from "../api/client";

// Fetches one page of listings. filtersKey is the filters as a query string, so the effect only
// re-runs when they actually change (a new filters object every render wouldn't work as a dependency).
function useProperties({ filtersKey, sort, page, perPage }) {
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);

        const [sortBy, sortOrder] = sort ? sort.split(":") : [];
        const params = {
            ...Object.fromEntries(new URLSearchParams(filtersKey)),
            sortBy,
            sortOrder,
            limit: perPage,
            offset: (page - 1) * perPage,
        };

        fetchProperties(params, { signal: controller.signal })
            .then((body) => {
                if (!controller.signal.aborted) setResult({ filtersKey, body });
            })
            .catch((err) => {
                if (err.name !== "AbortError") setError(err.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => controller.abort();
    }, [filtersKey, sort, page, perPage, reloadKey]);

    const reload = useCallback(() => setReloadKey((key) => key + 1), []);

    // Results from different filters are hidden (not shown dimmed) while the new search loads.
    const data = result && result.filtersKey === filtersKey ? result.body : null;

    return { data, loading, error, reload };
}

export default useProperties;
