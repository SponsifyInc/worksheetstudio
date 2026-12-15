import { useEffect, useState } from 'react'
// Fullscreen toggle (handy on interactive boards). Hidden where the browser can't do it.
export default function Fullscreen() {
  const [on, setOn] = useState(!!document.fullscreenElement)
  useEffect(() => { const f = () => setOn(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  if (!document.documentElement.requestFullscreen) return null
  return (
    <button className="btn" title={on ? 'Exit full screen' : 'Full screen'}
      onClick={() => (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>{on ? '⤡' : '⤢'}</button>
  )
}
