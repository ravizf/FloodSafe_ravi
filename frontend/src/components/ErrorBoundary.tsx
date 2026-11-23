import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches unexpected rendering errors so one broken panel cannot blank the
 * whole command centre. Normal API failures are handled inline by each page.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics in the console for developers; never show stack traces to users.
    console.error('FloodSafe UI error:', error, info.componentStack);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-xl border border-red-500/20 bg-navy-900/80 p-6 shadow-panel">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10">
              <AlertTriangle size={17} className="text-red-400" />
            </span>
            <div>
              <h1 className="text-sm font-semibold text-white">This module failed to render</h1>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                An unexpected interface error occurred. The rest of the application is unaffected. Retry the module, or reload
                the page if the problem persists.
              </p>
              <p className="mt-2 break-words rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 font-mono text-[9px] text-slate-500">
                {this.state.error.message || 'Unknown rendering error'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={this.reset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15"
                >
                  <RotateCcw size={12} /> Retry module
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/5"
                >
                  <RefreshCw size={12} /> Reload application
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
