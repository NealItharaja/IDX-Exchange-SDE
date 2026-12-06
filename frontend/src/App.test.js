import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { ROUTER_FUTURE } from "./routerFuture";

function renderAt(url) {
    render(
        <MemoryRouter initialEntries={[url]} future={ROUTER_FUTURE}>
            <App />
        </MemoryRouter>,
    );
}

beforeEach(() => {
    global.fetch = jest.fn(() => new Promise(() => {}));
    window.scrollTo = jest.fn();
});

afterEach(() => {
    delete global.fetch;
});

describe("App routes", () => {
    it("shows the listings page at /", () => {
        renderAt("/");
        expect(screen.getByRole("heading", { name: "Homes for sale" })).toBeInTheDocument();
    });

    it("shows the detail page at /property/:id", () => {
        renderAt("/property/1190271904");
        expect(fetch).toHaveBeenCalledWith("/api/properties/1190271904", expect.anything());
        expect(screen.getByRole("status")).toHaveTextContent("Loading property...");
    });

    it("shows a not found page for unknown URLs, with a way back", () => {
        renderAt("/does/not/exist");
        expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("link", { name: "Back to listings" }));
        expect(screen.getByRole("heading", { name: "Homes for sale" })).toBeInTheDocument();
    });

    it("keeps the header logo linking home on every page", () => {
        renderAt("/does/not/exist");
        expect(screen.getByRole("link", { name: "IDX Exchange" })).toHaveAttribute("href", "/");
    });
});
