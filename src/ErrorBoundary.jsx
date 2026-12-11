import { Component } from 'react'
// Shows a message + reload button instead of a blank white page if something crashes.
export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error(error, info) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="h-full grid place-items-center p-6 text-center">
        <div className="max-w-md">
          <div className="text-lg font-semibold mb-2">Something went wrong</div>
          <p className="text-sm text-slate-500 mb-4">Your whiteboard work is saved. Reload to continue.</p>
          <button className="px-4 py-2 rounded-lg bg-indigo-600 text-white" onClick={() => location.reload()}>Reload</button>
          <pre className="mt-4 text-xs text-left text-slate-400 whitespace-pre-wrap">{String(this.state.error?.message || this.state.error)}</pre>
        </div>
      </div>
    )
  }
}
