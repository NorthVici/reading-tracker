import { Component } from 'react';

// Catches a screen that failed to load (a lazy chunk that is missing, e.g. the app
// was opened before an update and the old file has since been replaced, or there's
// no connection and it was never cached) so the whole app doesn't go blank.
export default class LoadErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="empty-hint" style={{ textAlign: 'center', padding: '40px 20px' }}>
        <p>This screen couldn't be loaded. Check your connection and try again.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
