const adminService = require('../services/adminService');
const ticketService = require('../services/ticketService');

async function listMunicipalities(_req, res, next) {
  try {
    res.json(await adminService.listMunicipalities());
  } catch (err) {
    next(err);
  }
}

async function createMunicipality(req, res, next) {
  try {
    const { code, name, notify_email, is_active } = req.body || {};
    const result = await adminService.createMunicipality({
      code,
      name,
      notifyEmail: notify_email,
      isActive: is_active !== undefined ? Boolean(is_active) : true,
      adminUserId: req.user.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function updateMunicipality(req, res, next) {
  try {
    const { code } = req.params;
    const { name, notify_email, is_active } = req.body || {};
    const result = await adminService.updateMunicipality({
      code,
      name,
      notifyEmail: notify_email,
      isActive: is_active,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function toggleMunicipalityStatus(req, res, next) {
  try {
    const { code } = req.params;
    const { is_active } = req.body || {};
    const result = await adminService.toggleMunicipalityStatus({
      code,
      isActive: is_active,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function listFacilities(_req, res, next) {
  try {
    res.json(await adminService.listFacilities());
  } catch (err) {
    next(err);
  }
}

async function createFacility(req, res, next) {
  try {
    const {
      facility_code,
      name,
      municipality_code,
      area_label,
      default_capacity,
      notify_email,
      is_active,
    } = req.body || {};
    const result = await adminService.createFacility({
      facilityCode: facility_code,
      name,
      municipalityCode: municipality_code,
      areaLabel: area_label,
      defaultCapacity: default_capacity,
      notifyEmail: notify_email,
      isActive: is_active !== undefined ? Boolean(is_active) : true,
      adminUserId: req.user.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function updateFacility(req, res, next) {
  try {
    const { facilityId } = req.params;
    const {
      facility_code,
      name,
      municipality_code,
      area_label,
      default_capacity,
      notify_email,
      is_active,
    } = req.body || {};
    const result = await adminService.updateFacility({
      facilityId,
      facilityCode: facility_code,
      name,
      municipalityCode: municipality_code,
      areaLabel: area_label,
      defaultCapacity: default_capacity,
      notifyEmail: notify_email,
      isActive: is_active,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function toggleFacilityStatus(req, res, next) {
  try {
    const { facilityId } = req.params;
    const { is_active } = req.body || {};
    const result = await adminService.toggleFacilityStatus({
      facilityId,
      isActive: is_active,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function listUsers(_req, res, next) {
  try {
    res.json(await adminService.listUsers());
  } catch (err) {
    next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const { login_id, password, role, facility_id, municipality_code, is_active } = req.body || {};
    const result = await adminService.createUser({
      loginId: login_id,
      password,
      role,
      facilityId: facility_id,
      municipalityCode: municipality_code,
      isActive: is_active !== undefined ? Boolean(is_active) : true,
      adminUserId: req.user.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function toggleUserStatus(req, res, next) {
  try {
    const { userId } = req.params;
    const { is_active } = req.body || {};
    const result = await adminService.toggleUserStatus({
      userId,
      isActive: is_active,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function resetUserPassword(req, res, next) {
  try {
    const { userId } = req.params;
    const { new_password } = req.body || {};
    const result = await adminService.resetUserPassword({
      userId,
      newPassword: new_password,
      adminUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const { from, to, actor_type, action, limit } = req.query;
    const result = await adminService.listAuditLogs({
      from: from || null,
      to: to || null,
      actorType: actor_type || null,
      action: action || null,
      limit,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function listReferenceNumbers(req, res, next) {
  try {
    const { municipality_code, status } = req.query;
    const result = await ticketService.listTickets({
      municipalityCode: municipality_code || null,
      status: status || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function bulkIssueReferenceNumbers(req, res, next) {
  try {
    const { municipality_code, fiscal_year, count, max_nights, expires_at } = req.body || {};
    const result = await ticketService.bulkIssueTickets({
      municipalityCode: municipality_code,
      fiscalYear: fiscal_year,
      count,
      maxNights: max_nights,
      expiresAt: expires_at || null,
      actorType: 'system_admin',
      actorUserId: req.user.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

async function updateReferenceNumber(req, res, next) {
  try {
    const { refNumber } = req.params;
    const { status, expires_at, max_nights } = req.body || {};
    const result = await ticketService.updateTicketLifecycle({
      refNumber,
      expectedMunicipalityCode: null,
      status,
      expiresAt: expires_at,
      maxNights: max_nights,
      actorType: 'system_admin',
      actorUserId: req.user.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listMunicipalities,
  createMunicipality,
  updateMunicipality,
  toggleMunicipalityStatus,
  listFacilities,
  createFacility,
  updateFacility,
  toggleFacilityStatus,
  listUsers,
  createUser,
  toggleUserStatus,
  resetUserPassword,
  listAuditLogs,
  listReferenceNumbers,
  bulkIssueReferenceNumbers,
  updateReferenceNumber,
};
