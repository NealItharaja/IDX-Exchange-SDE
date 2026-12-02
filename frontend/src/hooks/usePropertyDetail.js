import { useCallback, useEffect, useState } from "react";
import { fetchOpenHouses, fetchPropertyDetail } from "../api/client";

// Loads a property and its open houses in parallel. Open houses fail separately, so the page
// still shows the property if only that request breaks.
function usePropertyDetail(id) {
    const [property, setProperty] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [openHouses, setOpenHouses] = useState(null);
    const [openHousesError, setOpenHousesError] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        setLoading(true);
        setError(null);
        setProperty(null);
        setOpenHouses(null);
        setOpenHousesError(null);

        fetchPropertyDetail(id, { signal })
            .then((body) => {
                if (!signal.aborted) setProperty(body);
            })
            .catch((err) => {
                if (err.name !== "AbortError") setError(err);
            })
            .finally(() => {
                if (!signal.aborted) setLoading(false);
            });

        fetchOpenHouses(id, { signal })
            .then((body) => {
                if (!signal.aborted) setOpenHouses(Array.isArray(body) ? body : []);
            })
            .catch((err) => {
                if (err.name !== "AbortError") setOpenHousesError(err.message);
            });

        return () => controller.abort();
    }, [id, reloadKey]);

    const reload = useCallback(() => setReloadKey((key) => key + 1), []);

    return { property, loading, error, openHouses, openHousesError, reload };
}

export default usePropertyDetail;
