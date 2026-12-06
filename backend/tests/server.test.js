// App-level behavior: health check, the request logger and the error handler. Pool is mocked.
const request = require("supertest");
const pool = require("../db/pool");
const logger = require("../utils/logger");
const app = require("../server");

jest.mock("../db/pool", () => ({ execute: jest.fn(), query: jest.fn() }));
jest.mock("../utils/logger");

beforeEach(() => {
    jest.resetAllMocks();
});

describe("GET /api/health", () => {
    it("reports the database as connected when SELECT 1 works", async () => {
        pool.query.mockResolvedValueOnce([[{ 1: 1 }]]);

        const res = await request(app).get("/api/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: "ok", database: "connected" });
    });

    it("returns 500 with the reason when the database is down", async () => {
        pool.query.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:3306"));

        const res = await request(app).get("/api/health");

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ status: "error", database: "disconnected", error: "connect ECONNREFUSED 127.0.0.1:3306" });
    });
});

describe("request logger", () => {
    it("logs method, URL, status and response time in ms for every request", async () => {
        await request(app).get("/api/properties/abc123");

        expect(logger.info).toHaveBeenCalledWith(
            expect.stringMatching(/^\[\d{4}-\d{2}-\d{2}T.+Z\] GET \/api\/properties\/abc123 400 \d+\.\d{2}ms$/),
        );
    });

    it("logs each request exactly once", async () => {
        await request(app).get("/api/properties/abc123");
        expect(logger.info).toHaveBeenCalledTimes(1);
    });
});

describe("error handler", () => {
    it("returns JSON (not an HTML page) with the parser's message for a malformed JSON body", async () => {
        const res = await request(app)
            .post("/api/properties")
            .set("Content-Type", "application/json")
            .send("{not json");

        expect(res.status).toBe(400);
        expect(res.headers["content-type"]).toMatch(/json/);
        expect(res.body.error).toBeDefined();
        expect(logger.error).not.toHaveBeenCalled();
    });
});

describe("CORS", () => {
    it("allows the React dev server to call the API", async () => {
        pool.query.mockResolvedValueOnce([[{ 1: 1 }]]);

        const res = await request(app).get("/api/health").set("Origin", "http://localhost:3000");

        expect(res.headers["access-control-allow-origin"]).toBe("*");
    });
});
