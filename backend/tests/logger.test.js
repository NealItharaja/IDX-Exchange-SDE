const logger = require("../utils/logger");

let stdout;
let stderr;

beforeEach(() => {
    stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    stderr = jest.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
    jest.restoreAllMocks();
});

describe("logger", () => {
    it("info writes one line to stdout", () => {
        logger.info("Server running on port 5000");
        expect(stdout).toHaveBeenCalledWith("Server running on port 5000\n");
        expect(stderr).not.toHaveBeenCalled();
    });

    it("error writes to stderr with the stack trace, so failures can be traced in the logs", () => {
        const err = new Error("connect ECONNREFUSED");
        logger.error("GET /api/properties failed:", err);
        expect(stderr).toHaveBeenCalledWith(`GET /api/properties failed: ${err.stack}\n`);
    });

    it("error works without an Error object", () => {
        logger.error("something odd happened");
        expect(stderr).toHaveBeenCalledWith("something odd happened\n");
    });
});
