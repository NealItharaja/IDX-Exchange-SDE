import { act, renderHook, waitFor } from "@testing-library/react";
import { fetchProperties } from "../api/client";
import useProperties from "./useProperties";

jest.mock("../api/client", () => ({ fetchProperties: jest.fn() }));

const PAGE = { total: 45, limit: 20, offset: 20, results: [{ id: 21 }] };
const query = { filtersKey: "city=Irvine", sort: "price:desc", page: 2, perPage: 20 };

beforeEach(() => {
    fetchProperties.mockReset();
});

describe("useProperties", () => {
    it("turns filters, sort and page into API params and returns the page", async () => {
        fetchProperties.mockResolvedValue(PAGE);
        const { result } = renderHook(() => useProperties(query));
        expect(result.current.loading).toBe(true);

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(fetchProperties).toHaveBeenCalledWith(
            { city: "Irvine", sortBy: "price", sortOrder: "desc", limit: 20, offset: 20 },
            { signal: expect.any(AbortSignal) },
        );
        expect(result.current.data).toEqual(PAGE);
        expect(result.current.error).toBeNull();
    });

    it("leaves sortBy/sortOrder out when there's no sort", async () => {
        fetchProperties.mockResolvedValue(PAGE);
        renderHook(() => useProperties({ ...query, sort: "" }));

        await waitFor(() => expect(fetchProperties).toHaveBeenCalled());
        expect(fetchProperties.mock.calls[0][0]).toMatchObject({ sortBy: undefined, sortOrder: undefined });
    });

    it("returns the error message when the request fails, and reload() tries again", async () => {
        fetchProperties.mockRejectedValueOnce(new Error("Couldn't reach the server.")).mockResolvedValueOnce(PAGE);
        const { result } = renderHook(() => useProperties(query));

        await waitFor(() => expect(result.current.error).toBe("Couldn't reach the server."));
        expect(result.current.data).toBeNull();

        act(() => result.current.reload());
        await waitFor(() => expect(result.current.data).toEqual(PAGE));
        expect(result.current.error).toBeNull();
        expect(fetchProperties).toHaveBeenCalledTimes(2);
    });

    it("hides the old results once the filters change, until the new ones arrive", async () => {
        fetchProperties.mockResolvedValueOnce(PAGE).mockReturnValueOnce(new Promise(() => {}));
        const { result, rerender } = renderHook((props) => useProperties(props), { initialProps: query });
        await waitFor(() => expect(result.current.data).toEqual(PAGE));

        rerender({ ...query, filtersKey: "city=Tustin" });
        expect(result.current.data).toBeNull();
        expect(result.current.loading).toBe(true);
    });

    it("aborts the in-flight request when the query changes", async () => {
        fetchProperties.mockReturnValue(new Promise(() => {}));
        const { rerender } = renderHook((props) => useProperties(props), { initialProps: query });
        const firstSignal = fetchProperties.mock.calls[0][1].signal;

        rerender({ ...query, page: 3 });
        expect(firstSignal.aborted).toBe(true);
    });
});
