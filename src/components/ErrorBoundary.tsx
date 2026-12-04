import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorDisplay, normalizeAppError } from './ErrorDisplay';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { errorMessage: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { errorMessage: error.message || 'An unexpected application error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  render() {
    if (this.state.errorMessage) {
      let friendly = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string; operationType?: string; path?: string };
        if (parsed && parsed.error) {
          friendly = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'operation'} on ${parsed.path})` : ''}`;
        }
      } catch {
        // Use raw message if not JSON
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8 dark:bg-slate-950">
          <div className="w-full max-w-lg space-y-4">
            <ErrorDisplay
              error={normalizeAppError(friendly, {
                context: 'household-record',
                retryLabel: 'Reload Application',
                onRetry: () => {
                  this.setState({ errorMessage: null });
                  window.location.reload();
                },
              })}
            />
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
