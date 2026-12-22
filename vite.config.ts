import { defineConfig } from 'vite';
export default defineConfig({ base: './', plugins: [{ name: 'plain-tags', enforce: 'post', transformIndexHtml: h => h.replace(/ crossorigin/g, '') }] });
