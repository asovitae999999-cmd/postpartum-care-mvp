const express = require('express');
const publicController = require('../controllers/publicController');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// 整理番号照会・仮予約APIへのブルートフォース対策レート制限
router.use(createRateLimiter());

router.post('/verify-ref', publicController.verifyRef);
router.get('/availability', publicController.getAvailability);
router.post('/reservations', publicController.createReservation);
router.get('/reservations', publicController.getReservations);
router.patch('/reservations/:reservationCode/cancel', publicController.cancelReservation);

module.exports = router;
