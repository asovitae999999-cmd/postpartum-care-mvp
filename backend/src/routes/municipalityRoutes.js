const express = require('express');
const municipalityController = require('../controllers/municipalityController');
const { authenticateJWT, requireMunicipalityAccess } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateJWT);

router.get(
  '/:municipalityCode/contracts',
  requireMunicipalityAccess,
  municipalityController.getContracts
);
router.put(
  '/:municipalityCode/contracts/:facilityId',
  requireMunicipalityAccess,
  municipalityController.updateContract
);
router.get(
  '/:municipalityCode/reference-numbers',
  requireMunicipalityAccess,
  municipalityController.getReferenceNumbers
);
router.post(
  '/:municipalityCode/reference-numbers',
  requireMunicipalityAccess,
  municipalityController.issueReferenceNumber
);
router.post(
  '/:municipalityCode/reference-numbers/bulk',
  requireMunicipalityAccess,
  municipalityController.bulkIssueReferenceNumbers
);
router.patch(
  '/:municipalityCode/reference-numbers/:refNumber',
  requireMunicipalityAccess,
  municipalityController.updateReferenceNumber
);
router.get(
  '/:municipalityCode/reservations',
  requireMunicipalityAccess,
  municipalityController.getReservations
);
router.get(
  '/:municipalityCode/reservations/csv',
  requireMunicipalityAccess,
  municipalityController.exportReservationsCsv
);
router.get(
  '/:municipalityCode/summary',
  requireMunicipalityAccess,
  municipalityController.getSummary
);
router.get(
  '/:municipalityCode/notification-settings',
  requireMunicipalityAccess,
  municipalityController.getNotificationSettings
);
router.put(
  '/:municipalityCode/notification-settings',
  requireMunicipalityAccess,
  municipalityController.updateNotificationSettings
);

module.exports = router;
