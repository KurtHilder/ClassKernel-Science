import { Component, ReactNode } from "react";

/**
 * The last resort. A broken tool is kept to itself (PluginView.tsx); this is for the site around the tools: if that
 * stops, it says so and offers a way back, where there would otherwise be a blank page.
 */
export default class RootBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("The site stopped", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="panel" style={{ margin: "10vh auto", width: "min(480px, 100% - 32px)" }}>
        <div role="alert">
          <h1>Something went wrong</h1>
          <p>ClassKernel Science couldn't open this page. The settings you saved are safe.</p>
        </div>
        <button className="primary" onClick={() => location.assign(location.pathname)}>
          Back to all the tools
        </button>
      </main>
    );
  }
}
