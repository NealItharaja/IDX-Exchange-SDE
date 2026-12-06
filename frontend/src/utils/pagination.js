export const ELLIPSIS = "...";

function range(start, end) {
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

// Always returns 7 slots (or fewer when there are fewer pages), so the bar doesn't change width as
// you click through: first page, last page, the current page with one neighbor on each side, and
// "..." for the gaps. First and last page are always shown exactly once.
export function getPageNumbers(currentPage, totalPages) {
    // 7 or fewer pages fit in the 7 slots, so there's nothing to collapse.
    if (totalPages <= 7) return range(1, totalPages);

    // Near the start, the left gap would only hide page 2 or 3, so show 1-5 straight through.
    // The cutoff is 4 because page 4's left neighbor (3) would sit right next to 1.
    if (currentPage <= 4) return [...range(1, 5), ELLIPSIS, totalPages];

    // Mirror of the case above for the last 4 pages. Using range(totalPages - 4, totalPages) here is
    // what keeps the last page from showing up twice (the old "1 ... 22 23 24 ... 24" bug).
    if (currentPage >= totalPages - 3) return [1, ELLIPSIS, ...range(totalPages - 4, totalPages)];

    return [1, ELLIPSIS, currentPage - 1, currentPage, currentPage + 1, ELLIPSIS, totalPages];
}
