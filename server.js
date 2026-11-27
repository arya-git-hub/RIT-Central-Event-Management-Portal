const app = require('./server/server');

if (require.main === module && process.env.NODE_ENV !== 'test') {
  app.startServer();
}

module.exports = app;
