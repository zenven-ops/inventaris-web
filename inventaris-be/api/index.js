import { createConfiguredApp } from '../dist/app-setup.js';

let cachedServerPromise;

async function getServer() {
  if (!cachedServerPromise) {
    cachedServerPromise = (async () => {
      const app = await createConfiguredApp();
      await app.init();
      return app.getHttpAdapter().getInstance();
    })().catch((err) => {
      cachedServerPromise = undefined;
      throw err;
    });
  }
  return cachedServerPromise;
}

export default async function handler(req, res) {
  const server = await getServer();
  return server(req, res);
}