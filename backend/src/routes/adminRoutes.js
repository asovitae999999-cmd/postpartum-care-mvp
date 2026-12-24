const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticateJWT, requireSystemAdmin } = require('../middleware/auth');

const router = express.Router();

// /api/admin/* 配下はすべて system_admin ロールのみ許可（未認証401 / 権限外403）
router.use(authenticateJWT, requireSystemAdmin);

// 自治体マスタ
router.get('/municipalities', adminController.listMunicipalities);
router.post('/municipalities', adminController.createMunicipality);
router.put('/municipalities/:code', adminController.updateMunicipality);
router.patch('/municipalities/:code/status', adminController.toggleMunicipalityStatus);

// 病院（施設）マスタ
router.get('/facilities', adminController.listFacilities);
router.post('/facilities', adminController.createFacility);
router.put('/facilities/:facilityId', adminController.updateFacility);
router.patch('/facilities/:facilityId/status', adminController.toggleFacilityStatus);

// スタッフアカウント管理
router.get('/users', adminController.listUsers);
router.post('/users', adminController.createUser);
router.patch('/users/:userId/status', adminController.toggleUserStatus);
router.patch('/users/:userId/password', adminController.resetUserPassword);

// 監査ログ閲覧
router.get('/audit-logs', adminController.listAuditLogs);

// 整理番号ライフサイクル管理（全自治体対象）
router.get('/reference-numbers', adminController.listReferenceNumbers);
router.post('/reference-numbers/bulk', adminController.bulkIssueReferenceNumbers);
router.patch('/reference-numbers/:refNumber', adminController.updateReferenceNumber);

module.exports = router;
