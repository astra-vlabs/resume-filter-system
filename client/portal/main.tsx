import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FeedbackProvider } from '../src/components/ui';
import { PortalApp } from './PortalApp';
import '@fontsource-variable/inter';
import '../src/styles.css';
import './portal.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FeedbackProvider>
      <PortalApp />
    </FeedbackProvider>
  </StrictMode>,
);
