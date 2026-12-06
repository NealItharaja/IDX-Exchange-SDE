const {
    parsePropertyQuery,
    parseListingId,
    buildWhereClause,
    buildOrderBy,
    buildPropertyQueries,
} = require("../utils/propertyQuery");

describe("buildWhereClause", () => {
    it("returns an empty WHERE when there are no filters", () => {
        expect(buildWhereClause({})).toEqual({ where: "", values: [] });
    });

    // Debug challenge: every ? must line up with the value at the same position; if values get pushed in a different order than conditions, this becomes L_SystemPrice >= 3 AND L_Keyword2 >= 300000 and the count is wrong.
    it("keeps minPrice and beds values in the same order as their placeholders", () => {
        const { where, values } = buildWhereClause({ minPrice: 300000, beds: 3 });
        expect(where).toBe("WHERE L_SystemPrice >= ? AND L_Keyword2 >= ?");
        expect(values).toEqual([300000, 3]);
    });

    it("has one value per placeholder with every filter applied", () => {
        const { where, values } = buildWhereClause({
            city: "Irvine",
            zipcode: "92618",
            minPrice: 300000,
            maxPrice: 900000,
            beds: 3,
            baths: 2.5,
        });
        expect((where.match(/\?/g) || []).length).toBe(values.length);
        expect(values).toEqual(["Irvine", "92618%", 300000, 900000, 3, 2.5]);
    });
});

describe("parsePropertyQuery", () => {
    it("defaults to limit 20, offset 0 and no sort", () => {
        expect(parsePropertyQuery({})).toEqual({ filters: {}, sort: null, limit: 20, offset: 0 });
    });

    it("converts numbers and trims the city", () => {
        expect(parsePropertyQuery({ city: "  Irvine ", minPrice: "300000", baths: "2.5", limit: "50", offset: "100" })).toEqual({
            filters: { city: "Irvine", minPrice: 300000, baths: 2.5 },
            sort: null,
            limit: 50,
            offset: 100,
        });
    });

    it("parses sortBy and sortOrder (order defaults to asc)", () => {
        expect(parsePropertyQuery({ sortBy: "price", sortOrder: "DESC" }).sort).toEqual({ sortBy: "price", sortOrder: "desc" });
        expect(parsePropertyQuery({ sortBy: "listDate" }).sort).toEqual({ sortBy: "listDate", sortOrder: "asc" });
    });

    it.each([
        ["minPrice=abc", { minPrice: "abc" }],
        ["limit=0", { limit: "0" }],
        ["limit=200", { limit: "200" }],
        ["limit=abc", { limit: "abc" }],
        ["offset=-1", { offset: "-1" }],
        ["beds=2.5", { beds: "2.5" }],
        ["baths=two", { baths: "two" }],
        ["zipcode=abcde", { zipcode: "abcde" }],
        ["city=(blank)", { city: "   " }],
        ["city over 50 characters", { city: "a".repeat(51) }],
        ["minPrice > maxPrice", { minPrice: "900000", maxPrice: "100000" }],
        ["unknown param", { bedrooms: "3" }],
        ["repeated param", { city: ["Irvine", "Tustin"] }],
        ["sortBy=ListPrice (RESO name)", { sortBy: "ListPrice" }],
        ["sortBy=L_SystemPrice (raw column)", { sortBy: "L_SystemPrice" }],
        ["sortBy with SQL in it", { sortBy: "price; DROP TABLE rets_property" }],
        ["sortBy=toString (inherited property)", { sortBy: "toString" }],
        ["sortOrder=sideways", { sortBy: "price", sortOrder: "sideways" }],
        ["sortOrder without sortBy", { sortOrder: "desc" }],
    ])("rejects %s", (_, query) => {
        const { errors } = parsePropertyQuery(query);
        expect(errors.length).toBeGreaterThan(0);
    });
});

describe("buildOrderBy", () => {
    it("keeps the original id order when no sort is given", () => {
        expect(buildOrderBy(null)).toBe("ORDER BY id");
    });

    it("uses the real rets_property column with id as a same-direction tiebreaker", () => {
        expect(buildOrderBy({ sortBy: "price", sortOrder: "desc" })).toBe("ORDER BY L_SystemPrice DESC, id DESC");
        expect(buildOrderBy({ sortBy: "listDate", sortOrder: "asc" })).toBe("ORDER BY ListingContractDate ASC, id ASC");
    });

    it("puts missing values last for columns that can be NULL", () => {
        expect(buildOrderBy({ sortBy: "sqft", sortOrder: "asc" })).toBe("ORDER BY LM_Int2_3 IS NULL, LM_Int2_3 ASC, id ASC");
        expect(buildOrderBy({ sortBy: "sqft", sortOrder: "desc" })).toBe("ORDER BY LM_Int2_3 DESC, id DESC");
    });
});

describe("buildPropertyQueries", () => {
    it("shares the WHERE between the count and results queries, and only the results are sorted and paged", () => {
        const { count, results } = buildPropertyQueries({ filters: { beds: 3 }, sort: { sortBy: "price", sortOrder: "asc" }, limit: 10, offset: 30 });

        expect(count.sql).toBe("SELECT COUNT(*) AS total FROM rets_property WHERE L_Keyword2 >= ?");
        expect(count.values).toEqual([3]);
        expect(results.sql).toMatch(/WHERE L_Keyword2 >= \? ORDER BY L_SystemPrice ASC, id ASC LIMIT \? OFFSET \?$/);
        expect(results.values).toEqual([3, "10", "30"]);
    });
});

describe("parseListingId", () => {
    it("accepts a normal listing ID", () => {
        expect(parseListingId("1190952876")).toEqual({ listingId: "1190952876" });
    });

    it.each(["abc123", "12.5", "-1", "1 OR 1=1", "", "1".repeat(21), "１２３"])("rejects %p", (raw) => {
        expect(parseListingId(raw).error).toBeDefined();
    });
});
