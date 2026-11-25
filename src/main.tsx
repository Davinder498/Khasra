import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './web/App';
import 'ol/ol.css';
import './style.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
