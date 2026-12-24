const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const authRoutes = require('./routes/authRoutes');
const publicRoutes = require('./routes/publicRoutes');
const hospitalRoutes = require('./routes/hospitalRoutes');
const municipalityRoutes = require('./routes/municipalityRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', config.trustProxy);
  }

  app.use(helmet());
  const allowedOrigins =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: false,
    })
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'postpartum-care-mvp',
      zero_pii: true,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/hospital', hospitalRoutes);
  app.use('/api/municipality', municipalityRoutes);
  app.use('/api/admin', adminRoutes);

  // 将来のフロントエンド（HTML/CSS/Vanilla JS）静的配信
  const frontendDir = path.resolve(__dirname, '../../frontend');
  app.use(express.static(frontendDir));

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
