import { Component, ReactNode, Suspense, lazy, useMemo } from "react";
import { PluginManifest } from "../plugins/registry";
import { forgetIfOpening } from "../plugins/shared/useKept";
import { isUpdating } from "../tools/pwa";

const Loading = ({ name }: { name: string }) => <div className="plugin-loading muted">Loading {name}…</div>;

/**
 * Keeps a broken tool to itself. Without this, one bad render would blank the
 * whole page mid-lesson; with it, the teacher gets a message and can go back
 * to the other tools.
 */
class PluginBoundary extends Component<{ id: string; name: string; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Tool crashed", error);
    forgetIfOpening(this.props.id);
  }

  render() {
    // Its code is gone, and the page is on its way to the new version, which opens it.
    if (this.state.error && isUpdating()) return <Loading name={this.props.name} />;
    if (this.state.error) {
      return (
        <div className="panel muted">
          <b>{this.props.name}</b> stopped working: {this.state.error.message}. The other tools are unaffected — go back
          to all the tools, or reload the page to try this one again.
        </div>
      );
    }
    return this.props.children;
  }
}

/** Runs one tool full-pane, loading its code the first time it is opened. */
export function PluginPane({ plugin }: { plugin: PluginManifest }) {
  // lazy() wants a module; the manifest hands back the component itself.
  const View = useMemo(() => lazy(() => plugin.load().then((c) => ({ default: c }))), [plugin]);

  return (
    <div className="plugin-view">
      <div className="plugin-body">
        <PluginBoundary id={plugin.id} name={plugin.name}>
          <Suspense fallback={<Loading name={plugin.name} />}>
            <View />
          </Suspense>
        </PluginBoundary>
      </div>
    </div>
  );
}
