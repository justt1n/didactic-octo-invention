import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { mirrorLocal, restoreLocal } from '@/lib/comfy'

// the page state saved in the data folder first, so App reads it from localStorage as usual
restoreLocal().finally(() => {
  mirrorLocal()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
