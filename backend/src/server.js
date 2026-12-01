const config = require('./config');
const { createApp } = require('./app');

const app = createApp();

app.listen(config.PORT, '0.0.0.0', () => {
  console.log(`HydroRoot SmartDrip API listening on port ${config.PORT} (${config.NODE_ENV})`);
});
