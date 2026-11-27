const ApiError = require('../utils/ApiError');

/** Restricts a route to the given built-in role(s), e.g. restrictTo('admin', 'official'). */
const restrictTo =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('You do not have permission to perform this action.'));
    }
    next();
  };

/** Super admin only (an admin account flagged isSuperAdmin). */
const requireSuperAdmin = (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!req.user.isSuperAdmin) return next(ApiError.forbidden('Only the super admin can perform this action.'));
  next();
};

/**
 * Panel revision: checks the permission the super admin gave the user's role in Roles & Permissions.
 * The super admin always passes; a role without a permission list falls back to the built-in role rules.
 */
const requirePermission = (permissionKey) => async (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  try {
    const { hasPermission } = require('../services/permission.service');
    if (await hasPermission(req.user, permissionKey)) return next();
    return next(ApiError.forbidden('Your role does not have permission to do this. Please ask the super admin.'));
  } catch (err) {
    return next(err);
  }
};

module.exports = { restrictTo, requirePermission, requireSuperAdmin };
