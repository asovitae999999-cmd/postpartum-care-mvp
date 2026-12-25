const publicService = require('../services/publicService');

async function verifyRef(req, res, next) {
  try {
    const { ref_number } = req.body || {};
    const result = await publicService.verifyRefNumber(ref_number);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getAvailability(req, res, next) {
  try {
    const { ref_number, from, to } = req.query;
    const result = await publicService.getWideAreaAvailability({
      refNumber: ref_number,
      from,
      to,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createReservation(req, res, next) {
  try {
    const { ref_number, facility_id, checkin_date, nights, care_type, confirm_email } =
      req.body || {};
    const result = await publicService.createProvisionalReservation({
      refNumber: ref_number,
      facilityId: facility_id,
      checkinDate: checkin_date,
      nights,
      careType: care_type,
      confirmEmail: confirm_email,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function getReservations(req, res, next) {
  try {
    const { ref_number } = req.query;
    const result = await publicService.getReservationsByRef(ref_number);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function cancelReservation(req, res, next) {
  try {
    const { reservationCode } = req.params;
    const { ref_number } = req.body || {};
    const result = await publicService.cancelReservationByRef({
      reservationCode,
      refNumber: ref_number,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  verifyRef,
  getAvailability,
  createReservation,
  getReservations,
  cancelReservation,
};
