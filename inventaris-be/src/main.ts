import { createConfiguredApp } from './app-setup.js';

async function bootstrap() {
  const app = await createConfiguredApp();
  const port = Number(process.env.PORT) || 3001;
  await app.listen(port);
}

void bootstrap();