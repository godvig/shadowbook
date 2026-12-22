// Takes the place of a part that did not load, or that crashed, so that everything around it stays usable.
import { Component, Suspense, type ReactNode } from 'react';
import { countEvent } from '../lib/counter';

interface Props {
  children: ReactNode;
  /** Shown while a part that loads when it is opened is on its way. */
  loading?: ReactNode;
  /** A way out to show beside the button, for a part that lies below a page of its own. */
  exit?: ReactNode;
  /** The last resort around the whole app, where the message is all there is on the page. */
  outermost?: boolean;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // A bare total: neither the error nor the address is sent.
    countEvent('not-loaded', 'A part of the site did not load');
  }

  render() {
    if (!this.state.failed) return <Suspense fallback={this.props.loading}>{this.props.children}</Suspense>;
    const message = (
      <section className="card" role="alert">
        <h2>This part of Shadowbook did not load</h2>
        <p>You may be offline, or a new version was just published.</p>
        <div className="row">
          {/* React keeps a failed import, so only loading the page again helps. */}
          <button className="btn primary" onClick={() => location.reload()}>
            Reload the page
          </button>
          {this.props.exit}
        </div>
      </section>
    );
    return this.props.outermost ? <main className="page">{message}</main> : message;
  }
}
