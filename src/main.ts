import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { startInstall } from './lib/app/install.svelte';
import { startServiceWorker } from './lib/app/pwa.svelte';
import { applyTextSize } from './lib/app/settings';
import { applyTheme } from './lib/ui/theme';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element');

applyTheme();
applyTextSize();
startServiceWorker();
startInstall();

export default mount(App, { target });
