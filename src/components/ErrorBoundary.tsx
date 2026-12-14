import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F9F9F7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-zinc-200 rounded-xl p-8">
            <h1 className="font-display text-2xl font-semibold text-zinc-900 mb-2">
              Studio Workspace Recovery
            </h1>
            <p className="text-sm text-zinc-600 mb-4 leading-relaxed">
              Something interrupted the studio session. Your local drafts remain saved in your browser.
            </p>
            <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-xs font-mono-script text-zinc-700 mb-6 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium bg-[#18181B] text-white rounded-lg hover:bg-zinc-800 transition-colors"
            >
              Return to Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
