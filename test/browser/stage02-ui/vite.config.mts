import config from '../../../vite.config.ts';
export default {...config,build:{outDir:'var/stage02-browser-test',rollupOptions:{input:'test/browser/stage02-ui/index.html'}}};
