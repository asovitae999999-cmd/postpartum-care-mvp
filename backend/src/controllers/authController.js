const authService = require('../services/authService');

async function login(req, res, next) {
  try {
    const { login_id, password } = req.body || {};
    const result = await authService.login({ loginId: login_id, password });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const result = await authService.logout(req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getMe(req.user.userId);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

module.exports = { login, logout, me };
