// Route handler tests for GET /api/properties with the MySQL pool mocked out, so they run without Docker.
// tests/integration/ has the same endpoints running against the real database.
const request = require("supertest");
const pool = require("../db/pool");
const logger = require("../utils/logger");
const app = require("../server");

jest.mock("../db/pool", () => ({ execute: jest.fn(), query: jest.fn() }));
jest.mock("../utils/logger");

const HOMES = [
    { id: 1, listingId: "1190271904", city: "Irvine", price: 850000, beds: 3, baths: "2.0", sqft: 1500 },
    { id: 2, listingId: "1190271905", city: "Irvine", price: 990000, beds: 4, baths: "3.0", sqft: 2100 },
];

// mysql2 resolves to [rows, fields]. The route runs the count and results queries together,
// in that order, so the first execute() call is the count and the second is the results.
function mockDatabase({ total = HOMES.length, rows = HOMES } = {}) {
    pool.execute.mockResolvedValueOnce([[{ total }]]).mockResolvedValueOnce([rows]);
}

const countQuery = () => pool.execute.mock.calls[0];
const resultsQuery = () => pool.execute.mock.calls[1];

beforeEach(() => {
    jest.resetAllMocks();
});

describe("GET /api/properties", () => {
    it("returns the first 20 properties with the total count", async () => {
        mockDatabase({ total: 55212 });

        const res = await request(app).get("/api/properties");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ total: 55212, limit: 20, offset: 0, results: HOMES });
        expect(countQuery()).toEqual(["SELECT COUNT(*) AS total FROM rets_property ", []]);
        expect(resultsQuery()[0]).toMatch(/FROM rets_property\s+ORDER BY id LIMIT \? OFFSET \?$/);
        expect(resultsQuery()[1]).toEqual(["20", "0"]);
    });

    it("returns an empty page when nothing matches", async () => {
        mockDatabase({ total: 0, rows: [] });

        const res = await request(app).get("/api/properties?city=Nowhere");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ total: 0, limit: 20, offset: 0, results: [] });
    });

    describe("pagination", () => {
        it("passes limit and offset through to the results query only", async () => {
            mockDatabase();

            const res = await request(app).get("/api/properties?limit=10&offset=20");

            expect(res.body.limit).toBe(10);
            expect(res.body.offset).toBe(20);
            expect(resultsQuery()[1]).toEqual(["10", "20"]);
            expect(countQuery()[1]).toEqual([]);
        });

        it("allows the maximum limit of 100", async () => {
            mockDatabase();
            const res = await request(app).get("/api/properties?limit=100");
            expect(res.status).toBe(200);
            expect(resultsQuery()[1]).toEqual(["100", "0"]);
        });
    });

    describe("filters", () => {
        it.each([
            ["city=Irvine", "LOWER(TRIM(L_City)) = LOWER(TRIM(?))", "Irvine"],
            ["city=%20%20Irvine%20", "LOWER(TRIM(L_City)) = LOWER(TRIM(?))", "Irvine"],
            ["zipcode=92618", "L_Zip LIKE ?", "92618%"],
            ["minPrice=300000", "L_SystemPrice >= ?", 300000],
            ["maxPrice=900000", "L_SystemPrice <= ?", 900000],
            ["beds=3", "L_Keyword2 >= ?", 3],
            ["baths=2.5", "LM_Dec_3 >= ?", 2.5],
        ])("?%s adds \"%s\" to both queries", async (query, condition, value) => {
            mockDatabase();

            const res = await request(app).get(`/api/properties?${query}`);

            expect(res.status).toBe(200);
            expect(countQuery()).toEqual([`SELECT COUNT(*) AS total FROM rets_property WHERE ${condition}`, [value]]);
            expect(resultsQuery()[0]).toContain(`WHERE ${condition} ORDER BY`);
            expect(resultsQuery()[1]).toEqual([value, "20", "0"]);
        });

        it("combines every filter with AND, one value per placeholder in the same order", async () => {
            mockDatabase();

            await request(app).get("/api/properties?city=Irvine&zipcode=92618&minPrice=300000&maxPrice=900000&beds=3&baths=2");

            const [sql, values] = countQuery();
            expect(sql).toBe(
                "SELECT COUNT(*) AS total FROM rets_property WHERE LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_Zip LIKE ? " +
                    "AND L_SystemPrice >= ? AND L_SystemPrice <= ? AND L_Keyword2 >= ? AND LM_Dec_3 >= ?",
            );
            expect(values).toEqual(["Irvine", "92618%", 300000, 900000, 3, 2]);
        });

        it("sends SQL typed into a filter as a value, never as part of the query", async () => {
            mockDatabase({ total: 0, rows: [] });
            const city = "Irvine' OR '1'='1";

            await request(app).get(`/api/properties?city=${encodeURIComponent(city)}`);

            expect(countQuery()[0]).not.toContain("OR '1'='1");
            expect(countQuery()[1]).toEqual([city]);
        });
    });

    describe("sorting", () => {
        it("orders the results (not the count) by the whitelisted column", async () => {
            mockDatabase();

            await request(app).get("/api/properties?sortBy=price&sortOrder=desc");

            expect(resultsQuery()[0]).toContain("ORDER BY L_SystemPrice DESC, id DESC LIMIT");
            expect(countQuery()[0]).not.toContain("ORDER BY");
        });
    });

    describe("invalid inputs", () => {
        it.each([
            ["minPrice=abc", /minPrice/],
            ["maxPrice=-5", /maxPrice/],
            ["beds=2.5", /beds/],
            ["baths=two", /baths/],
            ["zipcode=9261", /zipcode/],
            ["city=%20%20", /city/],
            ["minPrice=900000&maxPrice=100000", /minPrice cannot be greater than maxPrice/],
            ["limit=0", /limit/],
            ["limit=101", /limit/],
            ["offset=-1", /offset/],
            ["bedrooms=3", /Unknown query parameter "bedrooms"/],
            ["city=Irvine&city=Tustin", /city can only be provided once/],
            ["sortBy=ListPrice", /sortBy/],
            ["sortOrder=desc", /sortOrder/],
        ])("?%s returns 400 without touching the database", async (query, detail) => {
            const res = await request(app).get(`/api/properties?${query}`);

            expect(res.status).toBe(400);
            expect(res.body.error).toBe("Invalid query parameters");
            expect(res.body.details.join(" ")).toMatch(detail);
            expect(pool.execute).not.toHaveBeenCalled();
        });

        it("lists every problem at once", async () => {
            const res = await request(app).get("/api/properties?minPrice=abc&beds=x&limit=0");
            expect(res.body.details).toHaveLength(3);
        });
    });

    it("returns 500 with a generic message when the database fails", async () => {
        pool.execute.mockRejectedValue(new Error("connect ECONNREFUSED 127.0.0.1:3306"));

        const res = await request(app).get("/api/properties");

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Failed to fetch properties" });
        expect(logger.error).toHaveBeenCalledWith("GET /api/properties failed:", expect.any(Error));
    });
});
