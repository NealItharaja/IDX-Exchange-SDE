# IDX Exchange

A property listings site built on MLS (RETS) data. You can search about 55k California listings by city, ZIP code, price, beds and baths; sort and page through the results; and open a listing for its photo gallery, details, map and upcoming open houses.

![Listings page](docs/screenshot.png)

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 19.3, React Router 6.30, Create React App (react-scripts 5.0.1), prop-types 15.8 |
| Backend | Node.js 20+ (LTS), Express 5.2, mysql2 3.24, cors 2.8, dotenv 18, nodemon 3.1 |
| Database | MySQL 8.0 (8.0.13+ for functional indexes) in Docker |
| Testing | Jest 30 + Supertest 7 (backend), Jest 27 + React Testing Library 16 (frontend), node:test (integration) |
| Linting | ESLint 9 (backend flat config), eslint-config-react-app (frontend) |

## Local setup

These steps assume a fresh machine. Commands work in PowerShell, macOS/Linux terminals and WSL unless noted otherwise.

### 1. Install the prerequisites

- [Node.js LTS](https://nodejs.org) (20 or 22). Check it with `node -v` and `npm -v`.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/). Start it, then check it with `docker ps`.
- [Git](https://git-scm.com).

### 2. Clone the repo

```bash
git clone <repo-url> IDX-Exchange
cd IDX-Exchange
```

### 3. Start MySQL

Pick your own root password and use it everywhere `<password>` appears below.

```bash
docker run --name idx-mysql-local -e MYSQL_ROOT_PASSWORD=<password> -e MYSQL_DATABASE=rets -p 3306:3306 -d mysql:8.0
```

After a reboot, start the container again with `docker start idx-mysql-local`.

### 4. Import the data

The data is in two dumps, `rets_property.sql` and `rets_openhouse.sql`. They aren't in this repo; ask your team lead for them (they're in the `sql` folder on the IDX Exchange file server). Copy them into the container and import them:

```bash
docker cp rets_property.sql idx-mysql-local:/tmp/
docker cp rets_openhouse.sql idx-mysql-local:/tmp/
docker exec idx-mysql-local sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" rets < /tmp/rets_property.sql'
docker exec idx-mysql-local sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" rets < /tmp/rets_openhouse.sql'
```

Check that both tables have rows:

```bash
docker exec idx-mysql-local sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" rets -e "SELECT COUNT(*) FROM rets_property; SELECT COUNT(*) FROM rets_openhouse;"'
```

### 5. Add the indexes

The app works without these, but searches and sorts get much slower. Run them in this order, from the repo root:

```bash
docker cp backend/db/indexes.sql idx-mysql-local:/tmp/
docker cp backend/db/sort_indexes.sql idx-mysql-local:/tmp/
docker exec idx-mysql-local sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" rets < /tmp/indexes.sql'
docker exec idx-mysql-local sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" rets < /tmp/sort_indexes.sql'
```

### 6. Configure the environment

Copy the templates (on Windows PowerShell, use `Copy-Item` instead of `cp`):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Then fill in `backend/.env`:

| Variable | Value |
| --- | --- |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_USER` | `root` |
| `DB_PASSWORD` | the `<password>` from step 3 |
| `DB_NAME` | `rets` |
| `PORT` | `5000` (the API port; the frontend proxy expects 5000) |

`frontend/.env` is optional. `REACT_APP_GOOGLE_MAPS_API_KEY` is a Google Maps Embed API key; without one, the detail page uses the keyless Google Maps embed. Both `.env` files are gitignored, so never commit them.

### 7. Install and run

Use two terminals.

```bash
cd backend
npm install
npm run dev        # http://localhost:5000, restarts on file changes (npm start for no restarts)
```

```bash
cd frontend
npm install
npm start          # http://localhost:3000, opens the browser
```

To check that everything is wired up, `http://localhost:5000/api/health` should return `{"status":"ok","database":"connected"}`, and `http://localhost:3000` should list homes.

> **WSL with Node 18:** if `npm` hangs, run `export UV_USE_IO_URING=0` first.

## Architecture

```
Browser ──> React app (:3000) ──/api/*──> Express API (:5000) ──> MySQL 8 in Docker (:3306)
            CRA dev server proxies          mysql2 pool,             rets_property,
            /api to :5000                   prepared statements      rets_openhouse
```

The URL query string is the source of truth for the listings page, e.g. `/?city=Irvine&beds=3&sortBy=price&page=2`. That means filters, sort and page survive a refresh, can be shared as a link, and work with the back button. The frontend turns that state into an `/api/properties` request; the backend validates every parameter, builds a parameterized query, and returns one page of results plus the total count.

### Folder layout

```
backend/
  server.js                 Express app: middleware, /api/health, error handler
  routes/properties.js      GET /api/properties, /:id and /:id/openhouses
  utils/propertyQuery.js    Query validation, WHERE/ORDER BY building, listing ID checks
  utils/logger.js           info -> stdout, error -> stderr (with the stack)
  middleware/requestLogger.js  "[timestamp] GET /api/... 200 12.34ms" line per request
  db/pool.js                mysql2 connection pool (reads backend/.env)
  db/indexes.sql            Filter indexes (city, zip, price, beds/baths)
  db/sort_indexes.sql       Sort indexes (list date, price, sqft)
  db/EXPLAIN.md             Before/after query plans and timings for the indexes
  scripts/explainProperties.js  npm run explain: prints query plans for common searches
  tests/*.test.js           Jest + Supertest unit tests (database mocked)
  tests/integration/        node:test suites against the real database

frontend/src/
  App.js                    Routes: /, /property/:id, not found
  api/client.js             fetch wrapper for the API
  hooks/useProperties.js    Loads a page of listings for the current filters
  hooks/usePropertyDetail.js  Loads one listing and its open houses
  pages/ListingsPage.js     Search page: filters, sort, per-page, grid, pagination
  pages/PropertyDetailPage.js  Listing page: gallery, facts, map, open houses
  components/               PropertyCard, PropertyFilters, Pagination, PropertyImageGallery,
                            PropertyImageCarousel, Lightbox, PropertyMap, OpenHouseList, ErrorBoundary
  utils/photos.js           Parses L_Photos into a list of image URLs
  utils/pagination.js       Which page numbers and ellipses to show
  utils/format.js           Price, date, number and time formatting
```

## API reference

Base URL: `http://localhost:5000`. Every response is JSON. Errors look like `{ "error": "message" }`.

### `GET /api/health`

Reports whether the API can reach the database.

```bash
curl http://localhost:5000/api/health
```

```json
200 { "status": "ok", "database": "connected" }
500 { "status": "error", "database": "disconnected", "error": "connect ECONNREFUSED 127.0.0.1:3306" }
```

### `GET /api/properties`

Searches listings. Returns one page of results, plus the total number of matches.

All parameters are optional and can each be given once.

| Param | Type | Matches |
| --- | --- | --- |
| `city` | 1–50 chars | City, ignoring case and surrounding spaces |
| `zipcode` | 5 digits | ZIP codes starting with it (so ZIP+4 values match too) |
| `minPrice`, `maxPrice` | whole number | Price range, inclusive; `minPrice` can't be more than `maxPrice` |
| `beds` | whole number 0–100 | At least this many bedrooms |
| `baths` | number, e.g. `1.5` | At least this many bathrooms |
| `sortBy` | `price`, `listDate`, `sqft`, `beds` | Sort column; omit it for the default order (by `id`) |
| `sortOrder` | `asc` (default) or `desc` | Only allowed together with `sortBy` |
| `limit` | 1–100, default 20 | Page size |
| `offset` | whole number, default 0 | Rows to skip |

When sorting ascending by `sqft` or `beds`, listings with no value come last. Ties are broken by `id`, so pages never overlap.

```bash
curl "http://localhost:5000/api/properties?city=Irvine&beds=3&sortBy=price&sortOrder=asc&limit=2"
```

```json
200
{
  "total": 548,
  "limit": 2,
  "offset": 0,
  "results": [
    {
      "id": 306043,
      "listingId": "1177293155",
      "mlsNumber": "1177293155",
      "address": "44 Fallbrook",
      "city": "Irvine",
      "state": "CA",
      "zipcode": "92604",
      "price": 735000,
      "beds": 3,
      "baths": "2.0",
      "sqft": 1084,
      "propertyType": "Condominium",
      "status": "Active",
      "yearBuilt": 1978,
      "latitude": "33.679249000000000",
      "longitude": "-117.780109000000000",
      "photoCount": 25,
      "photos": "[\"https:\\/\\/api.cotality.com\\/trestle\\/Media\\/Property\\/PHOTO-Jpeg\\/1177293155\\/1\\/...\"]",
      "listedDate": "2026-07-18"
    },
    { "id": 359475, "listingId": "1190233597", "address": "15 Brookfield", "price": 799000, "...": "..." }
  ]
}
```

`photos` is the raw `L_Photos` column: usually a JSON array string, sometimes a bare URL or empty. The frontend parses it in `utils/photos.js`. `baths`, `latitude` and `longitude` come back as strings because they're `DECIMAL` columns.

Invalid input returns a 400 and never touches the database. `details` lists every problem at once:

```bash
curl "http://localhost:5000/api/properties?limit=500&sortBy=color"
```

```json
400
{
  "error": "Invalid query parameters",
  "details": [
    "sortBy must be one of: price, listDate, sqft, beds (got \"color\")",
    "limit must be a whole number between 1 and 100 (got \"500\")"
  ]
}
```

Unknown parameters (e.g. `?bedrooms=3`) and repeated ones (`?city=a&city=b`) are 400s too. A database failure returns `500 { "error": "Failed to fetch properties" }`.

### `GET /api/properties/:id`

Returns the full `rets_property` row (all 126 columns, raw names) for a listing ID, i.e. `L_ListingID`.

```bash
curl http://localhost:5000/api/properties/1177293155
```

```json
200
{
  "id": 306043,
  "L_ListingID": "1177293155",
  "L_DisplayId": "1177293155",
  "L_Address": "44 Fallbrook",
  "L_City": "Irvine",
  "L_State": "CA",
  "L_Zip": "92604",
  "L_SystemPrice": 735000,
  "L_Keyword2": 3,
  "LM_Dec_3": "2.0",
  "LM_Int2_3": 1084,
  "L_Type_": "Condominium",
  "L_Status": "Active",
  "ListingContractDate": "2026-07-18T07:00:00.000Z",
  "YearBuilt": 1978,
  "LMD_MP_Latitude": "33.679249000000000",
  "LMD_MP_Longitude": "-117.780109000000000",
  "L_Remarks": "Welcome to this beautifully updated, upper-level condo in Irvine's highly sought...",
  "...": "..."
}
```

| Status | When | Body |
| --- | --- | --- |
| 400 | ID isn't 1–20 digits | `{ "error": "Listing ID must be 1 to 20 digits (got \"abc\")" }` |
| 404 | No such listing | `{ "error": "No property found with listing ID 999999999999" }` |
| 500 | Database error | `{ "error": "Failed to fetch property" }` |

### `GET /api/properties/:id/openhouses`

Returns a listing's open houses, earliest first. A listing with no open houses returns `[]`.

```bash
curl http://localhost:5000/api/properties/1191059254/openhouses
```

```json
200
[
  {
    "id": 13425,
    "listingId": "1191059254",
    "date": "2026-09-20",
    "startTime": "13:00:00",
    "endTime": "16:00:00",
    "allData": "{\"OriginalEntryTimestamp\":null,\"SourceSystemKey\":\"160661952\",...}"
  }
]
```

The errors are the same as for `/:id`: 400 for a malformed ID, 404 if the listing doesn't exist, and `500 { "error": "Failed to fetch open houses" }`. `allData` is the raw JSON string from `rets_openhouse.all_data`.

## Database schema

The database is `rets`, with two tables. The column names use the old RETS naming, so the table below maps the ones the app uses.

### `rets_property` (one row per listing, ~55k rows, 126 columns)

| Column | Meaning |
| --- | --- |
| `id` | Primary key |
| `L_ListingID` | Listing ID used in URLs; joins to `rets_openhouse` |
| `L_DisplayId` | MLS number shown to users |
| `L_Address`, `L_City`, `L_State`, `L_Zip` | Address |
| `L_SystemPrice` | List price |
| `L_Keyword2` | Bedrooms |
| `LM_Dec_3` | Bathrooms (decimal) |
| `LM_Int2_3` | Living area (sqft), nullable |
| `L_Type_`, `L_Status` | Property type, listing status |
| `ListingContractDate` | Listing date (used for "Newest listed") |
| `LMD_MP_Latitude`, `LMD_MP_Longitude` | Map coordinates |
| `L_Photos`, `PhotoCount` | Photo URLs (JSON array string) and count |
| `L_Remarks` | Description |
| `YearBuilt`, `LotSizeAcres`, `LotSizeSquareFeet`, `StoriesTotal`, `DaysOnMarket`, `Heating`, `Cooling`, `View`, `PoolFeatures`, ... | Extra facts shown on the detail page |

### `rets_openhouse` (one row per open house)

| Column | Meaning |
| --- | --- |
| `id` | Primary key |
| `L_ListingID` | The listing it belongs to |
| `OpenHouseDate`, `OH_StartTime`, `OH_EndTime` | When |
| `all_data` | The full source record as JSON |

**Relationship:** `rets_property.L_ListingID` 1 → many `rets_openhouse.L_ListingID`. There's no foreign key in the dumps, and some open houses point to listings that aren't in `rets_property`.

### Indexes

`db/indexes.sql` and `db/sort_indexes.sql` add these indexes. `db/EXPLAIN.md` has the query plans and timings behind them.

| Index | Columns | Used by |
| --- | --- | --- |
| `idx_city_price_beds` | `(LOWER(TRIM(L_City))), L_SystemPrice, L_Keyword2` | City searches, with or without price/beds |
| `idx_zip_price` | `L_Zip, L_SystemPrice` | ZIP searches |
| `idx_price_beds` | `L_SystemPrice, L_Keyword2` | Price/beds searches with no location |
| `idx_beds_baths` | `L_Keyword2, LM_Dec_3` | Beds/baths only |
| `idx_list_date`, `idx_price`, `idx_sqft` | single column | Sorted pages, read off the index instead of a full sort |

## Testing

```bash
cd backend
npm test                  # Jest unit tests; the database is mocked, so Docker isn't needed
npm run test:coverage     # Same, with a coverage report in backend/coverage/
npm run test:integration  # Real-database tests (needs MySQL running and backend/.env)
npm run lint

cd frontend
npm test                  # Watch mode (press a to run all, q to quit)
npm run test:coverage     # Single run with a coverage report in frontend/coverage/
npm run lint
```

Both apps fail the coverage run if statements or lines drop below 70%. To run the frontend tests once without coverage, set `CI=true` (`$env:CI="true"; npm test` in PowerShell).

Other scripts: `npm run explain` (backend) prints the query plans for the common list queries, and `npm run explain -- --full` adds `EXPLAIN ANALYZE` for the most complex one.

## Known issues

- **Photo URLs expire.** `L_Photos` holds signed CDN URLs from the data snapshot. Old ones return errors, so cards show a "Photo unavailable" placeholder. Fixing it means refreshing the data or proxying images.
- **Some sorts still do a full sort.** "Size: smallest first" pushes listings with no size to the end with `IS NULL`, which no plain index is ordered by. "Beds: most first" has no index of its own either. Both work, but they're slower than the other sorts.
- **Counts aren't any faster with sorting.** Each page runs a `COUNT(*)` with the same filters. The sort indexes don't help it, so broad searches pay for the count every time.
- **No city + date index.** It made "newest in a city" much faster, but MySQL then used it for city counts too, and those got slower. See `db/sort_indexes.sql` and `db/EXPLAIN.md`.
- **`rets_openhouse` is latin1.** MySQL errors out when a latin1 column is compared with characters latin1 can't store. That's why listing IDs are restricted to digits before they reach SQL.
- **`ListingContractDate` on the detail endpoint** comes back as a UTC timestamp, e.g. `2026-07-18T07:00:00.000Z`. The list endpoint formats it as `YYYY-MM-DD`.
- **PropTypes aren't checked at runtime.** React 19 ignores `propTypes`; they're documentation, and the tests check them with `checkPropTypes`.

## Future improvements

- Authentication, plus saved searches and favorites.
- Map view of search results, using the lat/lng that's already stored.
- Server-side image proxy or cache, to fix expiring photo URLs.
- Cache counts for common searches, or switch to cursor (keyset) pagination for deep pages.
- More filters: property type, status, year built, sqft range.
- Docker Compose for the API and database, so setup is a single command.
- CI that runs lint, tests and coverage on every pull request.
- Production deployment: build the frontend, serve it behind the API, and restrict CORS.
