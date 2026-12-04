/** Einstieg des Einstellungsfensters (eigenes Fenster, gleiches Preload wie das Hauptfenster). */

import { createRoot } from 'react-dom/client';
import { resolveLanguage, setLanguage } from '../shared/i18n';
import { ErrorBoundary } from './components/controls';
import { SettingsWindow } from './components/settings/SettingsWindow';
import './styles.css';

const id = new URLSearchParams(location.search).get('id') ?? '';
document.documentElement.classList.add('settings-root');

async function boot(): Promise<void> {
  const settings = await window.wled.getSettings();
  setLanguage(resolveLanguage(settings.language, navigator.language));
  const root = document.getElementById('root');
  if (root) createRoot(root).render(<ErrorBoundary><SettingsWindow id={id} /></ErrorBoundary>);
}

void boot();
