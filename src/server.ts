import { buildApp } from './app.js';

const start = async (): Promise<void> => {
  const app = await buildApp();

  const port = app.config.PORT;
  const host = '0.0.0.0';

  try {
    await app.listen({ port, host });
    app.log.info(`Server listening on http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

const shutdown = async (): Promise<void> => {
  const app = await buildApp();
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
};

process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down gracefully...');
  void shutdown();
});

process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  void shutdown();
});

void start();
