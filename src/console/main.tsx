import { createRoot } from 'react-dom/client'
import ConsoleApp from './ConsoleApp'
import './console.css'

const host = document.getElementById('root')
if (host) createRoot(host).render(<ConsoleApp />)
