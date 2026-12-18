import { buildApp } from './index';

const app = buildApp();

app.listen({ port: 3000, host: '0.0.0.0' }, (err) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log('api server listening on http://localhost:3000');
});
