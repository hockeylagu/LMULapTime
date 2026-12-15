import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.tsx';
import { preloadRoutePage } from './routePages.js';
// oxlint-disable-next-line import/no-unassigned-import -- the app stylesheet loads for its side effect
import './index.css';

preloadRoutePage(window.location.pathname);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
