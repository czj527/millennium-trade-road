import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
import './styles/phone.css';
import './styles/era-filters.css';
import './styles/director.css';
import { requireScenario } from './content/registry';
import { App } from './ui/App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('找不到挂载节点 #root');
}

const pack = requireScenario('_seed-minimal');

createRoot(rootEl).render(
  <StrictMode>
    <App pack={pack} />
  </StrictMode>
);
