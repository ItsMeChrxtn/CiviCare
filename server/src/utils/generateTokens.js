const jwt = require('jsonwebtoken');

const generateAccessToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES,
  });

const generateRefreshToken = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES,
  });

const generateResetToken = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_RESET_SECRET, { expiresIn: '1h' });

/**
 * Options of the refresh-token cookie. Clearing it must use the same secure/sameSite/path, or the
 * browser ignores the cleared cookie (cross-site, SameSite=None) and a reload signs the user back in.
 */
const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  path: '/api/auth',
});

/** Issues the access/refresh pair and sets the refresh token as an httpOnly cookie. */
const issueAuthTokens = (res, user) => {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  res.cookie('refreshToken', refreshToken, { ...refreshCookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 }); // 7 days

  return accessToken;
};

/** Removes the refresh-token cookie (logout). */
const clearAuthCookie = (res) => res.clearCookie('refreshToken', refreshCookieOptions());

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateResetToken,
  issueAuthTokens,
  clearAuthCookie,
};
