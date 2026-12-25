const hospitalService = require('../services/hospitalService');

async function getSlots(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const { from, to } = req.query;
    const result = await hospitalService.getFacilitySlots({ facilityId, from, to });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function updateSlots(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const slots = Array.isArray(req.body) ? req.body : req.body?.slots;
    const result = await hospitalService.upsertFacilitySlots({
      facilityId,
      slots,
      userId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getReservations(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const { status, from, to } = req.query;
    const result = await hospitalService.getFacilityReservations({
      facilityId,
      status: status || null,
      from: from || null,
      to: to || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function updateReservationStatus(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const { reservationId } = req.params;
    const { status } = req.body || {};
    const result = await hospitalService.updateReservationStatus({
      facilityId,
      reservationId,
      status,
      userId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getNotificationSettings(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const result = await hospitalService.getNotificationSettings(facilityId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function updateNotificationSettings(req, res, next) {
  try {
    const facilityId = Number(req.params.facilityId);
    const { notify_email } = req.body || {};
    const result = await hospitalService.updateNotificationSettings({
      facilityId,
      notifyEmail: notify_email,
      userId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSlots,
  updateSlots,
  getReservations,
  updateReservationStatus,
  getNotificationSettings,
  updateNotificationSettings,
};
