import http from 'node:http';
import { getApp } from './app.js';
import config from './config.js';

const app = await getApp(config);
const server = http.createServer(app);

server.listen(config.PORT, config.HOST, () => {
  console.log(`Server running at http://${config.HOST}:${config.PORT}/`);
});
