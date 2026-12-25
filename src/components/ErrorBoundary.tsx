import { Component, type ReactNode } from 'react';

/** Keeps a rendering failure (e.g. no WebGL for the 3D view) from blanking the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-[13px] text-slate-400">
        <p>This view could not be drawn: {error.message}</p>
        <button
          onClick={() => this.setState({ error: null })}
          className="rounded-lg border border-space-600 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-space-700"
        >
          Try again
        </button>
      </div>
    );
  }
}
