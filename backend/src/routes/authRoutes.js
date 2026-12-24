const express = require('express');
const config = require('../config/env');
const authController = require('../controllers/authController');
const { authenticateJWT } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const loginRateLimiter = createRateLimiter({
  windowMs: config.authRateLimitWindowMs,
  max: config.authRateLimitMax,
});

router.post('/login', loginRateLimiter, authController.login);
router.post('/logout', authenticateJWT, authController.logout);
router.get('/me', authenticateJWT, authController.me);

module.exports = router;
