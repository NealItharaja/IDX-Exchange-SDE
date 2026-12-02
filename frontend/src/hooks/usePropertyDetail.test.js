import { act, renderHook, waitFor } from "@testing-library/react";
import { ApiError, fetchOpenHouses, fetchPropertyDetail } from "../api/client";
import usePropertyDetail from "./usePropertyDetail";

jest.mock("../api/client", () => ({
    ...jest.requireActual("../api/client"),
    fetchPropertyDetail: jest.fn(),
    fetchOpenHouses: jest.fn(),
}));

const PROPERTY = { L_ListingID: "1142070303", L_Address: "142 Hedge Bloom" };
const OPEN_HOUSES = [{ id: 1, date: "2026-12-05" }];

beforeEach(() => {
    fetchPropertyDetail.mockReset();
    fetchOpenHouses.mockReset();
});

describe("usePropertyDetail", () => {
    it("loads the property and its open houses", async () => {
        fetchPropertyDetail.mockResolvedValue(PROPERTY);
        fetchOpenHouses.mockResolvedValue(OPEN_HOUSES);
        const { result } = renderHook(() => usePropertyDetail("1142070303"));
        expect(result.current.loading).toBe(true);

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.property).toEqual(PROPERTY);
        await waitFor(() => expect(result.current.openHouses).toEqual(OPEN_HOUSES));
        expect(fetchPropertyDetail).toHaveBeenCalledWith("1142070303", { signal: expect.any(AbortSignal) });
    });

    it("keeps the property when only the open houses request fails", async () => {
        fetchPropertyDetail.mockResolvedValue(PROPERTY);
        fetchOpenHouses.mockRejectedValue(new Error("Failed to fetch open houses"));
        const { result } = renderHook(() => usePropertyDetail("1142070303"));

        await waitFor(() => expect(result.current.openHousesError).toBe("Failed to fetch open houses"));
        expect(result.current.property).toEqual(PROPERTY);
        expect(result.current.error).toBeNull();
    });

    it("returns the ApiError (with its status) for a missing property, and reload() refetches", async () => {
        fetchPropertyDetail.mockRejectedValueOnce(new ApiError("Not found", 404)).mockResolvedValueOnce(PROPERTY);
        fetchOpenHouses.mockResolvedValue([]);
        const { result } = renderHook(() => usePropertyDetail("999"));

        await waitFor(() => expect(result.current.error?.status).toBe(404));
        expect(result.current.property).toBeNull();

        act(() => result.current.reload());
        await waitFor(() => expect(result.current.property).toEqual(PROPERTY));
        await waitFor(() => expect(result.current.openHouses).toEqual([]));
        expect(result.current.error).toBeNull();
    });

    it("starts over when the id changes", async () => {
        fetchPropertyDetail.mockResolvedValueOnce(PROPERTY).mockReturnValueOnce(new Promise(() => {}));
        fetchOpenHouses.mockResolvedValueOnce([]).mockReturnValueOnce(new Promise(() => {}));
        const { result, rerender } = renderHook(({ id }) => usePropertyDetail(id), { initialProps: { id: "1" } });
        await waitFor(() => expect(result.current.property).toEqual(PROPERTY));
        await waitFor(() => expect(result.current.openHouses).toEqual([]));
        const firstSignal = fetchPropertyDetail.mock.calls[0][1].signal;

        rerender({ id: "2" });
        expect(firstSignal.aborted).toBe(true);
        expect(result.current.property).toBeNull();
        expect(result.current.loading).toBe(true);
    });
});
