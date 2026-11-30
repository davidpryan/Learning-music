import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installAudioUnlock } from './audio';
import { loadNotation } from './notation';

installAudioUnlock();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// The engraver is a big download of its own: start it now, so scores are ready by the time a lesson opens.
loadNotation().catch(() => {});
// Offline support, where the browser and hosting allow it (not inside an embedded frame).
try { if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {}); } catch { /* embedded */ }
