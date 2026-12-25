const express = require('express');
const hospitalController = require('../controllers/hospitalController');
const { authenticateJWT, requireHospitalAccess } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateJWT);

router.get('/facilities/:facilityId/slots', requireHospitalAccess, hospitalController.getSlots);
router.put('/facilities/:facilityId/slots', requireHospitalAccess, hospitalController.updateSlots);
router.get(
  '/facilities/:facilityId/reservations',
  requireHospitalAccess,
  hospitalController.getReservations
);
router.patch(
  '/facilities/:facilityId/reservations/:reservationId/status',
  requireHospitalAccess,
  hospitalController.updateReservationStatus
);
router.get(
  '/facilities/:facilityId/notification-settings',
  requireHospitalAccess,
  hospitalController.getNotificationSettings
);
router.put(
  '/facilities/:facilityId/notification-settings',
  requireHospitalAccess,
  hospitalController.updateNotificationSettings
);

module.exports = router;
