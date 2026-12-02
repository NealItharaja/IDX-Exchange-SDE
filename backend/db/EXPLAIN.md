# EXPLAIN analysis (Week 9)

Generated with `npm run explain -- --full`, which runs EXPLAIN, EXPLAIN ANALYZE and a 5-run average on the
exact SQL `GET /api/properties` builds. Table: `rets_property`, 55,212 rows.

## Most complex query

Every filter plus a sort: `?city=Los Angeles&minPrice=500000&maxPrice=2000000&beds=3&baths=2&sortBy=listDate&sortOrder=desc`

```sql
SELECT ... FROM rets_property
WHERE LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_SystemPrice >= ? AND L_SystemPrice <= ?
  AND L_Keyword2 >= ? AND LM_Dec_3 >= ?
ORDER BY ListingContractDate DESC, id DESC LIMIT 20 OFFSET 0
```

The route also runs a `COUNT(*)` with the same WHERE, in parallel, for pagination.

EXPLAIN of the results query before the Week 9 indexes:

| id | select_type | table | partitions | type | possible_keys | key | key_len | ref | rows | filtered | Extra |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | SIMPLE | rets_property | NULL | range | idx_price_beds, idx_beds_baths, idx_city_price_beds | idx_city_price_beds | 213 | NULL | 2627 | 16.66 | Using where; Using filesort |

After:

| id | select_type | table | partitions | type | possible_keys | key | key_len | ref | rows | filtered | Extra |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | SIMPLE | rets_property | NULL | index | idx_price_beds, idx_beds_baths, idx_price, idx_city_price_beds | idx_list_date | 4 | NULL | 310 | 0.83 | Using where; Backward index scan |

### What each column means

- **id**: which SELECT in the statement the row belongs to. One plain SELECT, so always 1.
- **select_type**: the kind of SELECT. `SIMPLE` means no subqueries or UNIONs.
- **table**: the table this row of the plan reads.
- **partitions**: partitions that would be scanned. NULL because the table isn't partitioned.
- **type**: the access method, from best to worst: `const` / `eq_ref` (one row), `ref` (index lookup on
  an equality), `range` (index range, e.g. `price BETWEEN`), `index` (walks a whole index in order, but can stop
  early with a LIMIT), `ALL` (full table scan). This is the first column to look at.
- **possible_keys**: indexes that match the WHERE and could be used.
- **key**: the index the optimizer actually picked. NULL means no index (full scan).
- **key_len**: how many bytes of the index are used, i.e. how many of its columns. 213 on idx_city_price_beds = the city
  expression + price + beds (all three parts); 4 on idx_list_date = just the DATE column.
- **ref**: what the index is compared against for `ref` lookups (`const` = a literal value). NULL for range/index scans.
- **rows**: the optimizer's *estimate* of rows it has to read. It comes from sampled statistics, which is why
  an unfiltered query shows ~35-40k instead of the real 55,212.
- **filtered**: estimated percent of those rows that survive the rest of the WHERE. rows x filtered = rows returned.
- **Extra**: notes about the plan. The important ones here:
  - `Using filesort`: rows are sorted after being read (in memory or on disk). With no index on the sort column
    this means reading *every* matching row just to return 20.
  - `Backward index scan`: the index is read from the end, so `DESC` comes out already sorted.
  - `Using index`: the query is answered from the index alone (covering index), no table row lookups.
  - `Using where`: extra conditions are checked on each row after the index read.
  - `Using index condition`: those conditions are pushed into the index read (index condition pushdown).

### Reading the before/after

Before: find the 2,627 LA rows in the price/beds range via idx_city_price_beds, check baths on each, then sort
all 1,415 survivors by date to keep 20. EXPLAIN ANALYZE: 38 ms.

After: walk idx_list_date backwards (newest first) and check each row against the filters, stopping once 20
match. EXPLAIN ANALYZE says it only read 533 rows. **38 ms -> 8 ms.** The count query is unchanged (it doesn't
sort, so it still uses the idx_city_price_beds range, ~45-50 ms).

## Indexes added

See `db/sort_indexes.sql`. Sorted queries are `ORDER BY col, id LIMIT 20`. An InnoDB secondary index
always ends with the primary key, so an index on `(col)` is effectively `(col, id)`, which is exactly the sort
order. That means MySQL reads the first 20 entries and stops, instead of sorting the whole table.

| Index | Why |
|---|---|
| `idx_list_date (ListingContractDate)` | Newest / oldest listed |
| `idx_price (L_SystemPrice)` | Price sorts. The old `idx_price_beds` can't do it: beds sits between price and id |
| `idx_sqft (LM_Int2_3)` | Size: largest first |

## Measurements (avg of 5 runs, ms)

| Query | Before | After | Plan after |
|---|---|---|---|
| sortBy=price asc | 629 | 1.5 | index idx_price |
| sortBy=price desc | 639 | 5.3 | idx_price, backward |
| sortBy=listDate desc | 602 | 4.0 | idx_list_date, backward |
| sortBy=sqft desc | 606 | 4.0 | idx_sqft, backward |
| sortBy=price asc, offset=2000 | 736 | 21 | idx_price (reads 2,020 entries) |
| city=Los Angeles, listDate desc | 75 | 5.9 | idx_list_date, backward |
| city=Los Angeles, price desc | 85 | 4.0 | idx_price, backward |
| most complex (above) | 38 | 8 | idx_list_date, backward |
| filters only, no sort (count + results) | unchanged | unchanged | same Week 3 indexes |

Before, every unfiltered sort was `type: ALL` + `Using filesort` (a full table scan and a sort of 55k rows).

### Tried and rejected: `((LOWER(TRIM(L_City))), ListingContractDate)`

The obvious composite for "newest in a city". It did make that results query 75 ms -> 2.6 ms, but the optimizer
then started using it for every city `COUNT(*)` too, instead of the range scan on idx_city_price_beds:

| COUNT(*) | idx_city_list_date (picked) | idx_city_price_beds (forced) |
|---|---|---|
| LA + price 500k-900k | 98 ms | 21 ms |
| most complex | 92 ms | 42 ms |

The count and results queries run in parallel (`Promise.all`), so the page waits for the slower one. That made
city searches slower overall, so the index was dropped. Without it, "newest in LA" still uses
idx_list_date (5.9 ms) and city counts stay on idx_city_price_beds.

### Known limits

- **Size: smallest first** is still a filesort (~700 ms). ASC puts NULL sqft first in MySQL, so the query adds
  `LM_Int2_3 IS NULL` in front to push them last, and no plain index is ordered by that. DESC doesn't need it
  (NULL is the smallest value), which is why largest-first uses idx_sqft.
- **Beds: most first** has no single-column index (`idx_beds_baths` has baths between beds and id), so it filesorts too.
- Walking idx_list_date backwards with a city filter is fast for big cities. For a tiny city, the scan could
  read a lot of the index before finding 20 matches. The optimizer weighs that with its row estimates.
- Counts are not sped up by sort indexes. `COUNT(*)` with no filters still reads a whole index (~12 ms).

## Request timing (point 54)

`middleware/requestLogger.js` logs every request with its response time, e.g.
`[2026-11-23T08:12:01.123Z] GET /api/properties?sortBy=price&sortOrder=desc 200 18.42ms`.
