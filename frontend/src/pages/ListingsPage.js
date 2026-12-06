import { useSearchParams } from "react-router-dom";
import Pagination from "../components/Pagination";
import PropertyCard from "../components/PropertyCard";
import PropertyFilters, { EMPTY_FILTERS, removeEmptyFilters } from "../components/PropertyFilters";
import useProperties from "../hooks/useProperties";
import "./ListingsPage.css";

const PER_PAGE_OPTIONS = [10, 20, 50];
const DEFAULT_PER_PAGE = 20;
const FILTER_KEYS = Object.keys(EMPTY_FILTERS);

export const SORT_OPTIONS = [
    { value: "", label: "Default" },
    { value: "listDate:desc", label: "Newest listed" },
    { value: "listDate:asc", label: "Oldest listed" },
    { value: "price:asc", label: "Price: low to high" },
    { value: "price:desc", label: "Price: high to low" },
    { value: "sqft:desc", label: "Size: largest first" },
    { value: "sqft:asc", label: "Size: smallest first" },
    { value: "beds:desc", label: "Beds: most first" },
];

function readFilters(searchParams) {
    return removeEmptyFilters(Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key)])));
}

function readPage(searchParams) {
    const page = Number(searchParams.get("page"));
    return Number.isInteger(page) && page > 0 ? page : 1;
}

function readPerPage(searchParams) {
    const perPage = Number(searchParams.get("perPage"));
    return PER_PAGE_OPTIONS.includes(perPage) ? perPage : DEFAULT_PER_PAGE;
}

function readSort(searchParams) {
    const sort = `${searchParams.get("sortBy") ?? ""}:${searchParams.get("sortOrder") ?? ""}`;
    return SORT_OPTIONS.some((option) => option.value === sort) ? sort : "";
}

// All listing state (filters, sort, page, per page) lives in the URL rather than in useState, so a
// refresh, the back button or a shared link restores exactly the same results. The read* helpers
// fall back to defaults so a hand-edited URL like ?page=-3 or ?sortBy=id can't break the page.
function ListingsPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const filters = readFilters(searchParams);
    const filtersKey = new URLSearchParams(filters).toString();
    const currentPage = readPage(searchParams);
    const itemsPerPage = readPerPage(searchParams);
    const sort = readSort(searchParams);
    const { data, loading, error, reload } = useProperties({ filtersKey, sort, page: currentPage, perPage: itemsPerPage });

    const buildQuery = ({ nextFilters = filters, nextSort = sort, page = 1, perPage = itemsPerPage }) => {
        const next = new URLSearchParams(nextFilters);
        if (nextSort) {
            const [sortBy, sortOrder] = nextSort.split(":");
            next.set("sortBy", sortBy);
            next.set("sortOrder", sortOrder);
        }
        if (page > 1) next.set("page", String(page));
        if (perPage !== DEFAULT_PER_PAGE) next.set("perPage", String(perPage));
        return next;
    };

    const updateQuery = (changes) => setSearchParams(buildQuery(changes));

    // New filters reset to page 1 and the default sort. Searching again with the same filters
    // doesn't change the URL, so nothing would refetch; reload() forces it in that one case only
    // (doing both would fetch twice, since the URL update and the reload don't batch together).
    const applyFilters = (nextFilters) => {
        const next = buildQuery({ nextFilters, nextSort: "" });
        if (next.toString() === searchParams.toString()) reload();
        else setSearchParams(next);
    };

    const handleSortChange = (event) => {
        updateQuery({ nextSort: event.target.value });
    };

    const handlePageChange = (page) => {
        updateQuery({ page });
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const handleItemsPerPageChange = (event) => {
        updateQuery({ perPage: Number(event.target.value) });
    };

    const hasFilters = Object.keys(filters).length > 0;
    // Round up: 45 results at 20 per page is 3 pages, the last one holding 5.
    const totalPages = data ? Math.ceil(data.total / itemsPerPage) : 0;
    // "Showing 21-40 of 723" uses the offset the API actually applied, and results.length (not
    // itemsPerPage) for the end, so the last page shows e.g. 721-723 rather than 721-740.
    const firstShown = data ? data.offset + 1 : 0;
    const lastShown = data ? data.offset + data.results.length : 0;
    // A page past the end (e.g. ?page=99 from an old link) comes back empty even though the search
    // has results, which needs a different message than "no properties found".
    const pastLastPage = data && data.results.length === 0 && data.total > 0;

    return (
        <main className="listings-page">
            <div className="listings-page__header">
                <h1>Homes for sale</h1>
                <div className="listings-page__meta">
                    {data && !error && data.results.length > 0 && (
                        <p className="listings-page__count">
                            Showing {firstShown.toLocaleString()}-{lastShown.toLocaleString()} of{" "}
                            {data.total.toLocaleString()} properties
                        </p>
                    )}
                    <label className="listings-page__per-page">
                        Sort by
                        <select value={sort} onChange={handleSortChange}>
                            {SORT_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                        </select>
                    </label>
                    <label className="listings-page__per-page">
                        Per page
                        <select value={itemsPerPage} onChange={handleItemsPerPageChange}>
                            {PER_PAGE_OPTIONS.map((option) => (
                                <option key={option} value={option}>{option}</option>
                            ))}
                        </select>
                    </label>
                </div>
            </div>

            {/* Keyed by the applied filters so the form resets to them when they change */}
            <PropertyFilters
                key={filtersKey}
                initialValues={filters}
                onSearch={applyFilters}
                onClear={() => applyFilters({})}
            />

            {loading && !data && (
                <div className="listings-page__status" role="status">
                    <span className="listings-page__spinner" aria-hidden="true" />
                    Loading properties...
                </div>
            )}

            {!loading && error && (
                <div className="listings-page__error" role="alert">
                    <p><strong>Couldn't load properties.</strong> {error}</p>
                    <button type="button" onClick={reload}>
                        Try again
                    </button>
                </div>
            )}

            {!loading && !error && data && data.results.length === 0 && (
                <div className="listings-page__empty">
                    {pastLastPage ? (
                        <>
                            <p><strong>This page is past the end of the results.</strong></p>
                            <button type="button" onClick={() => handlePageChange(1)}>Go to page 1</button>
                        </>
                    ) : (
                        <>
                            <p><strong>No properties found.</strong></p>
                            <p>
                                {hasFilters
                                    ? "Nothing matches these filters. Try a wider price range, fewer beds or baths, or clear the filters."
                                    : "There are no properties to show right now."}
                            </p>
                        </>
                    )}
                </div>
            )}

            {!error && data && data.results.length > 0 && (
                <>
                    {/* Keep the current page on screen (dimmed) while the next page of the same search loads. */}
                    <div className={`listings-page__grid${loading ? " is-loading" : ""}`} aria-busy={loading}>
                        {data.results.map((property) => (
                            <PropertyCard key={property.id} property={property} />
                        ))}
                    </div>

                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        onPageChange={handlePageChange}
                        disabled={loading}
                    />
                </>
            )}
        </main>
    );
}

export default ListingsPage;
