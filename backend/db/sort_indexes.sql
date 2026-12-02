-- Week 9 indexes for sorted GET /api/properties (on top of db/indexes.sql)
-- Run: docker exec -i idx-mysql-local mysql -uroot -p rets < db/sort_indexes.sql

SET SESSION sql_mode = REPLACE(REPLACE(@@sql_mode, 'NO_ZERO_DATE', ''), 'NO_ZERO_IN_DATE', '');

-- Sorted queries are "ORDER BY col, id LIMIT 20". InnoDB secondary indexes already end with the
-- primary key, so an index on just (col) is really (col, id): MySQL can read the first 20 entries
-- straight off the index (forwards or backwards) instead of sorting all 55k rows.
CREATE INDEX idx_list_date ON rets_property (ListingContractDate);

-- idx_price_beds can't do this: beds sits between price and id, so "price, id" isn't in index order.
CREATE INDEX idx_price ON rets_property (L_SystemPrice);

-- "Size: largest first". Only the DESC sort can use it; ASC needs "IS NULL" first to push NULLs last,
-- which no plain index is ordered by, so that one still filesorts.
CREATE INDEX idx_sqft ON rets_property (LM_Int2_3);

-- Tried and dropped: ((LOWER(TRIM(L_City))), ListingContractDate) made "newest in LA" 75ms -> 3ms, but
-- the optimizer then picked it for every city COUNT(*) over idx_city_price_beds (LA + price: 21ms -> 98ms).
-- Count and results run in parallel, so the page got slower overall. See db/EXPLAIN.md.

ANALYZE TABLE rets_property;

-- To re-measure the "before" numbers:
-- DROP INDEX idx_list_date ON rets_property;
-- DROP INDEX idx_price ON rets_property;
-- DROP INDEX idx_sqft ON rets_property;
