import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-dark-bg p-6">
          <div className="glass-panel p-8 max-w-md w-full text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-dark-danger mx-auto" />
            <h1 className="text-xl font-display font-bold text-dark-text">Something went wrong</h1>
            <p className="text-sm text-dark-muted break-words">
              {this.state.error?.message || 'An unexpected error occurred in the interface.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              <RefreshCw className="w-4 h-4" /> Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
