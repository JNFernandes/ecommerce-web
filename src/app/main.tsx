// First: configures zod before any module builds a schema (see the module).
import '@/app/zodConfig';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { setupFocusEvents } from '@/app/queryClient';
import '@/app/styles.css';

setupFocusEvents();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
