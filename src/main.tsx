import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { applyWorkspaceFromUrl } from './lib/settings';
import './index.css';

// Opening a workspace recovery link (/?ws=<id>) restores that workspace.
const restored = applyWorkspaceFromUrl();
if (restored) sessionStorage.setItem('atoms-demo:ws-restored', '1');

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
