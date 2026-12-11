import React from 'react'
import { createRoot } from 'react-dom/client'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>)
