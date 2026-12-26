import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ExtractApp } from './ExtractApp';

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');
createRoot(root).render(
  <StrictMode>
    <ExtractApp />
  </StrictMode>,
);
