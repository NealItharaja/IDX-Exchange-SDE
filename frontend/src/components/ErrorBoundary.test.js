import { fireEvent, render, screen } from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

let shouldThrow;

function Bomb() {
    if (shouldThrow) throw new Error("Cannot read properties of undefined (reading 'price')");
    return <p>Page content</p>;
}

beforeEach(() => {
    shouldThrow = true;
    // React logs caught render errors on top of our own log; keep the test output clean.
    jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    console.error.mockRestore();
});

describe("ErrorBoundary", () => {
    it("renders its children when nothing throws", () => {
        shouldThrow = false;
        render(<ErrorBoundary><Bomb /></ErrorBoundary>);
        expect(screen.getByText("Page content")).toBeInTheDocument();
    });

    it("catches a render error and shows a recovery UI instead of a blank page", () => {
        render(<ErrorBoundary><Bomb /></ErrorBoundary>);

        expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
        expect(screen.getByText("Cannot read properties of undefined (reading 'price')")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Back to listings" })).toHaveAttribute("href", "/");
        expect(console.error).toHaveBeenCalledWith(
            "Render error caught by ErrorBoundary:",
            expect.any(Error),
            expect.any(String),
        );
    });

    it("Try again re-renders the page once the problem is gone", () => {
        render(<ErrorBoundary><Bomb /></ErrorBoundary>);

        shouldThrow = false;
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByText("Page content")).toBeInTheDocument();
    });

    it("Try again shows the recovery UI again if the page still crashes", () => {
        render(<ErrorBoundary><Bomb /></ErrorBoundary>);

        fireEvent.click(screen.getByRole("button", { name: "Try again" }));

        expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    });

    it("a new key (navigating to another page) clears the error", () => {
        const { rerender } = render(<ErrorBoundary key="/property/1"><Bomb /></ErrorBoundary>);
        expect(screen.getByRole("alert")).toBeInTheDocument();

        shouldThrow = false;
        rerender(<ErrorBoundary key="/"><Bomb /></ErrorBoundary>);

        expect(screen.getByText("Page content")).toBeInTheDocument();
    });
});
