// Route handler tests for GET /api/properties/:id and /:id/openhouses with the MySQL pool mocked out.
const request = require("supertest");
const pool = require("../db/pool");
const logger = require("../utils/logger");
const app = require("../server");

jest.mock("../db/pool", () => ({ execute: jest.fn(), query: jest.fn() }));
jest.mock("../utils/logger");

const LISTING_ID = "1190952876";
const PROPERTY = { id: 42, L_ListingID: LISTING_ID, L_Address: "10219 N Star", L_SystemPrice: 385000, L_Photos: "[]" };
const OPEN_HOUSES = [
    { id: 7, listingId: LISTING_ID, date: "2026-09-18", startTime: "11:00:00", endTime: "14:00:00", allData: "{}" },
    { id: 8, listingId: LISTING_ID, date: "2026-09-19", startTime: "13:00:00", endTime: "16:00:00", allData: "{}" },
];

beforeEach(() => {
    jest.resetAllMocks();
});

// Covers malformed IDs, SQL, and characters the latin1 rets_openhouse table can't even compare against.
const INVALID_IDS = ["abc123", "12.5", "-1", "1".repeat(21), "%27%20OR%20%271%27%3D%271", "%EF%BC%91%EF%BC%92%EF%BC%93"];

describe("GET /api/properties/:id", () => {
    it("returns the full property row", async () => {
        pool.execute.mockResolvedValueOnce([[PROPERTY]]);

        const res = await request(app).get(`/api/properties/${LISTING_ID}`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual(PROPERTY);
        const [sql, values] = pool.execute.mock.calls[0];
        expect(sql).toMatch(/SELECT \* FROM rets_property WHERE L_ListingID = \? ORDER BY id LIMIT 1/);
        expect(values).toEqual([LISTING_ID]);
    });

    it("returns 404 with the ID in the message when no property matches", async () => {
        pool.execute.mockResolvedValueOnce([[]]);

        const res = await request(app).get("/api/properties/9999999999");

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("No property found with listing ID 9999999999");
    });

    it.each(INVALID_IDS)("returns 400 for /api/properties/%s without querying", async (id) => {
        const res = await request(app).get(`/api/properties/${id}`);

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Listing ID must be 1 to 20 digits/);
        expect(pool.execute).not.toHaveBeenCalled();
    });

    it("returns 500 when the database fails", async () => {
        pool.execute.mockRejectedValueOnce(new Error("Too many connections"));

        const res = await request(app).get(`/api/properties/${LISTING_ID}`);

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Failed to fetch property" });
        expect(logger.error).toHaveBeenCalled();
    });
});

describe("GET /api/properties/:id/openhouses", () => {
    it("returns the open houses for a property, ordered by date and start time", async () => {
        pool.execute.mockResolvedValueOnce([[{ id: 42 }]]).mockResolvedValueOnce([OPEN_HOUSES]);

        const res = await request(app).get(`/api/properties/${LISTING_ID}/openhouses`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual(OPEN_HOUSES);
        const [sql, values] = pool.execute.mock.calls[1];
        expect(sql).toMatch(/FROM rets_openhouse\s+WHERE L_ListingID = \?\s+ORDER BY OpenHouseDate, OH_StartTime/);
        expect(values).toEqual([LISTING_ID]);
    });

    it("returns an empty array when the property has no open houses", async () => {
        pool.execute.mockResolvedValueOnce([[{ id: 42 }]]).mockResolvedValueOnce([[]]);

        const res = await request(app).get(`/api/properties/${LISTING_ID}/openhouses`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("returns 404 for an unknown property instead of an empty list", async () => {
        pool.execute.mockResolvedValueOnce([[]]);

        const res = await request(app).get("/api/properties/9999999999/openhouses");

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("No property found with listing ID 9999999999");
        expect(pool.execute).toHaveBeenCalledTimes(1);
    });

    it.each(INVALID_IDS)("returns 400 for /api/properties/%s/openhouses without querying", async (id) => {
        const res = await request(app).get(`/api/properties/${id}/openhouses`);

        expect(res.status).toBe(400);
        expect(pool.execute).not.toHaveBeenCalled();
    });

    it("isn't handled by the /:id route", async () => {
        pool.execute.mockResolvedValueOnce([[{ id: 42 }]]).mockResolvedValueOnce([OPEN_HOUSES]);

        const res = await request(app).get(`/api/properties/${LISTING_ID}/openhouses`);

        expect(Array.isArray(res.body)).toBe(true);
        expect(pool.execute.mock.calls[0][0]).toMatch(/SELECT id FROM rets_property/);
    });

    it("returns 500 when the database fails", async () => {
        pool.execute.mockRejectedValueOnce(new Error("Too many connections"));

        const res = await request(app).get(`/api/properties/${LISTING_ID}/openhouses`);

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Failed to fetch open houses" });
    });
});
