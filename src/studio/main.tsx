import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/tokens.css';
import '../styles/app.css';
import '../styles/era-filters.css';
import './studio.css';
import { StudioApp } from './StudioApp';

const rootEl = document.getElementById('studio-root');
if (!rootEl) {
  throw new Error('找不到挂载节点 #studio-root');
}

createRoot(rootEl).render(
  <StrictMode>
    <StudioApp />
  </StrictMode>
);
