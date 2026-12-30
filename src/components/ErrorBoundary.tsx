import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Keeps a crash in one screen from leaving a blank page. Saved data is never touched. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Screen crashed', error, info.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>This screen stopped working</h1>
        <p className="sub">Your savings are safe. Reload to carry on; if it happens again, download a backup from Settings.</p>
        <div className="button-row">
          <button className="btn primary" onClick={() => window.location.reload()}>Reload</button>
          <a className="btn" href="#settings" onClick={() => this.setState({ error: null })}>Go to settings</a>
        </div>
      </div>
    )
  }
}
