import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { startServiceWorker } from './lib/app/pwa.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element');

startServiceWorker();

export default mount(App, { target });
