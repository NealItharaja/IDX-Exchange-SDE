// Runs against the real MySQL database (needs Docker up). The mocked Jest suites in tests/ check the
// SQL we generate; these check that it actually returns the right rows.
// Run: npm run test:integration
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const app = require("../../server");
const pool = require("../../db/pool");

let server;
let baseUrl;

async function getProperties(query = "") {
    const res = await fetch(`${baseUrl}/api/properties${query}`);
    return { status: res.status, body: await res.json() };
}

before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
    server.close();
    await pool.end();
});

describe("GET /api/properties", () => {
    it("returns 20 properties by default with a total count", async () => {
        const { status, body } = await getProperties();
        assert.equal(status, 200);
        assert.equal(body.limit, 20);
        assert.equal(body.offset, 0);
        assert.equal(body.results.length, 20);
        assert.ok(body.total > 20);
    });

    it("?limit=10&offset=20 returns properties 21-30", async () => {
        const first30 = await getProperties("?limit=30");
        const page = await getProperties("?limit=10&offset=20");
        assert.equal(page.status, 200);
        assert.deepEqual(
            page.body.results.map((p) => p.id),
            first30.body.results.slice(20, 30).map((p) => p.id),
        );
    });

    it("?city=Irvine returns only Irvine properties", async () => {
        const { status, body } = await getProperties("?city=Irvine&limit=100");
        assert.equal(status, 200);
        assert.ok(body.total > 0);
        for (const property of body.results) {
            assert.equal(property.city.trim().toLowerCase(), "irvine");
        }
    });

    it("city matching ignores casing and whitespace", async () => {
        const normal = await getProperties("?city=Irvine");
        const messy = await getProperties("?city=%20%20iRVINE%20");
        assert.equal(messy.body.total, normal.body.total);
    });

    it("combines city, minPrice and beds", async () => {
        const { status, body } = await getProperties("?city=Irvine&minPrice=300000&beds=3&limit=100");
        assert.equal(status, 200);
        assert.ok(body.total > 0);
        for (const property of body.results) {
            assert.equal(property.city.trim().toLowerCase(), "irvine");
            assert.ok(property.price >= 300000);
            assert.ok(property.beds >= 3);
        }
    });

    // Compare against a count written by hand, independent of the query builder.
    it("total is correct when minPrice and beds are combined", async () => {
        const [[expected]] = await pool.execute(
            "SELECT COUNT(*) AS total FROM rets_property WHERE L_SystemPrice >= ? AND L_Keyword2 >= ?",
            [300000, 3],
        );
        const { body } = await getProperties("?minPrice=300000&beds=3");
        assert.ok(expected.total > 0);
        assert.equal(body.total, expected.total);
    });

    it("filters by zipcode, maxPrice and baths", async () => {
        const { status, body } = await getProperties("?zipcode=92618&maxPrice=1500000&baths=2&limit=100");
        assert.equal(status, 200);
        for (const property of body.results) {
            assert.ok(property.zipcode.startsWith("92618"));
            assert.ok(property.price <= 1500000);
            assert.ok(Number(property.baths) >= 2);
        }
    });

    for (const query of ["?minPrice=abc", "?limit=0", "?limit=200"]) {
        it(`returns 400 for ${query}`, async () => {
            const { status, body } = await getProperties(query);
            assert.equal(status, 400);
            assert.equal(body.error, "Invalid query parameters");
            assert.ok(body.details.length > 0);
        });
    }

    it("treats SQL in a filter as a plain value", async () => {
        const { status, body } = await getProperties(`?city=${encodeURIComponent("Irvine' OR '1'='1")}`);
        assert.equal(status, 200);
        assert.equal(body.total, 0);
    });
});

describe("GET /api/properties sorting", () => {
    function assertSorted(values, order) {
        for (let i = 1; i < values.length; i++) {
            const ok = order === "asc" ? values[i - 1] <= values[i] : values[i - 1] >= values[i];
            assert.ok(ok, `not ${order} at index ${i}: ${values[i - 1]} then ${values[i]}`);
        }
    }

    it("sorts by price low to high", async () => {
        const { status, body } = await getProperties("?sortBy=price&sortOrder=asc&limit=100");
        assert.equal(status, 200);
        assertSorted(body.results.map((p) => p.price), "asc");

        const [[cheapest]] = await pool.execute("SELECT MIN(L_SystemPrice) AS price FROM rets_property");
        assert.equal(body.results[0].price, cheapest.price);
    });

    it("sorts by price high to low", async () => {
        const { body } = await getProperties("?sortBy=price&sortOrder=desc&limit=100");
        assertSorted(body.results.map((p) => p.price), "desc");

        const [[priciest]] = await pool.execute("SELECT MAX(L_SystemPrice) AS price FROM rets_property");
        assert.equal(body.results[0].price, priciest.price);
    });

    it("sorts by date listed, newest first", async () => {
        const { status, body } = await getProperties("?sortBy=listDate&sortOrder=desc&limit=100");
        assert.equal(status, 200);
        assertSorted(body.results.map((p) => p.listedDate), "desc");

        const [[newest]] = await pool.execute(
            "SELECT DATE_FORMAT(MAX(ListingContractDate), '%Y-%m-%d') AS listedDate FROM rets_property",
        );
        assert.equal(body.results[0].listedDate, newest.listedDate);
    });

    it("sorts within the filtered results", async () => {
        const { body } = await getProperties("?city=Irvine&beds=3&sortBy=price&sortOrder=desc&limit=100");
        assert.ok(body.total > 0);
        assertSorted(body.results.map((p) => p.price), "desc");
        for (const property of body.results) {
            assert.equal(property.city.trim().toLowerCase(), "irvine");
            assert.ok(property.beds >= 3);
        }
    });

    it("keeps the sort across pages with no overlap or gaps", async () => {
        const first60 = await getProperties("?sortBy=price&sortOrder=asc&limit=60");
        const page2 = await getProperties("?sortBy=price&sortOrder=asc&limit=20&offset=20");
        const page3 = await getProperties("?sortBy=price&sortOrder=asc&limit=20&offset=40");

        assert.deepEqual(
            [...page2.body.results, ...page3.body.results].map((p) => p.id),
            first60.body.results.slice(20, 60).map((p) => p.id),
        );
    });

    it("puts properties with no sqft at the end, even when sorting smallest first", async () => {
        const { body: smallest } = await getProperties("?sortBy=sqft&sortOrder=asc&limit=5");
        assert.ok(smallest.results.every((p) => p.sqft !== null));

        const { body: all } = await getProperties("?sortBy=sqft&sortOrder=asc&limit=1");
        const { body: last } = await getProperties(`?sortBy=sqft&sortOrder=asc&limit=1&offset=${all.total - 1}`);
        assert.equal(last.results[0].sqft, null);
    });

    it("puts properties with no sqft at the end when sorting largest first too", async () => {
        const { body: largest } = await getProperties("?sortBy=sqft&sortOrder=desc&limit=5");
        assert.ok(largest.results.every((p) => p.sqft !== null));

        const { body: last } = await getProperties(`?sortBy=sqft&sortOrder=desc&limit=1&offset=${largest.total - 1}`);
        assert.equal(last.results[0].sqft, null);
    });

    for (const query of ["?sortBy=ListPrice", "?sortBy=L_SystemPrice", "?sortBy=price&sortOrder=up", "?sortOrder=desc", "?sortBy=id%20DESC"]) {
        it(`returns 400 for ${query}`, async () => {
            const { status, body } = await getProperties(query);
            assert.equal(status, 400);
            assert.equal(body.error, "Invalid query parameters");
            assert.match(body.details.join(" "), /sort/);
        });
    }
});
