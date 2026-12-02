import { Component } from "react";
import "./ErrorBoundary.css";

// Error boundaries still have to be class components; there's no hook for componentDidCatch.
class ErrorBoundary extends Component {
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error("Render error caught by ErrorBoundary:", error, info.componentStack);
    }

    reset = () => this.setState({ error: null });

    render() {
        const { error } = this.state;
        if (!error) return this.props.children;

        return (
            <main className="error-boundary" role="alert">
                <h1>Something went wrong</h1>
                <p>This page hit an unexpected error. You can try again or go back to the listings.</p>
                {process.env.NODE_ENV !== "production" && <pre className="error-boundary__details">{error.message}</pre>}
                <div className="error-boundary__actions">
                    <button type="button" onClick={this.reset}>Try again</button>
                    {/* A full page load, so the app starts over clean even if the error was on the listings page. */}
                    <a href="/">Back to listings</a>
                </div>
            </main>
        );
    }
}

export default ErrorBoundary;
