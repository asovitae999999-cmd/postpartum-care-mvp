const municipalityService = require('../services/municipalityService');
const ticketService = require('../services/ticketService');

async function getContracts(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const result = await municipalityService.getContracts(municipalityCode);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function updateContract(req, res, next) {
  try {
    const { municipalityCode, facilityId } = req.params;
    const { is_active, contract_start_date, contract_end_date } = req.body || {};
    const result = await municipalityService.upsertContract({
      municipalityCode,
      facilityId,
      isActive: is_active,
      contractStartDate: contract_start_date || null,
      contractEndDate: contract_end_date || null,
      userId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getReferenceNumbers(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { status } = req.query;
    const result = await ticketService.listTickets({
      municipalityCode,
      status: status || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function issueReferenceNumber(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { fiscal_year, max_nights, expires_at } = req.body || {};
    const result = await ticketService.bulkIssueTickets({
      municipalityCode,
      fiscalYear: fiscal_year,
      count: 1,
      maxNights: max_nights,
      expiresAt: expires_at || null,
      actorType: 'municipality',
      actorUserId: req.user.userId,
    });
    res.status(201).json(result.reference_numbers[0]);
  } catch (err) {
    next(err);
  }
}

async function bulkIssueReferenceNumbers(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { fiscal_year, count, max_nights, expires_at } = req.body || {};
    const result = await ticketService.bulkIssueTickets({
      municipalityCode,
      fiscalYear: fiscal_year,
      count,
      maxNights: max_nights,
      expiresAt: expires_at || null,
      actorType: 'municipality',
      actorUserId: req.user.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function updateReferenceNumber(req, res, next) {
  try {
    const { municipalityCode, refNumber } = req.params;
    const { status, expires_at, max_nights } = req.body || {};
    const result = await ticketService.updateTicketLifecycle({
      refNumber,
      expectedMunicipalityCode: municipalityCode,
      status,
      expiresAt: expires_at,
      maxNights: max_nights,
      actorType: 'municipality',
      actorUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getReservations(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { status, from, to, facility_id, format } = req.query;
    const result = await municipalityService.getReservations({
      municipalityCode,
      status: status || null,
      from: from || null,
      to: to || null,
      facilityId: facility_id || null,
    });

    if (format === 'csv') {
      const csv = municipalityService.buildReservationsCsv(result.reservations);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="reservations_${municipalityCode}.csv"`
      );
      return res.send(csv);
    }

    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function exportReservationsCsv(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { status, from, to, facility_id } = req.query;
    const result = await municipalityService.getReservations({
      municipalityCode,
      status: status || null,
      from: from || null,
      to: to || null,
      facilityId: facility_id || null,
    });

    const csv = municipalityService.buildReservationsCsv(result.reservations);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="reservations_${municipalityCode}.csv"`
    );
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

async function getSummary(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const result = await municipalityService.getSummary(municipalityCode);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getNotificationSettings(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const result = await municipalityService.getNotificationSettings(municipalityCode);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function updateNotificationSettings(req, res, next) {
  try {
    const { municipalityCode } = req.params;
    const { notify_email } = req.body || {};
    const result = await municipalityService.updateNotificationSettings({
      municipalityCode,
      notifyEmail: notify_email,
      userId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getContracts,
  updateContract,
  getReferenceNumbers,
  issueReferenceNumber,
  bulkIssueReferenceNumbers,
  updateReferenceNumber,
  getReservations,
  exportReservationsCsv,
  getSummary,
  getNotificationSettings,
  updateNotificationSettings,
};
