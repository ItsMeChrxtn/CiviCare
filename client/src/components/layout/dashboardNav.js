import {
  FiHome,
  FiUser,
  FiAlertCircle,
  FiCalendar,
  FiFileText,
  FiMessageSquare,
  FiUsers,
  FiMap,
  FiPhoneCall,
  FiSettings,
  FiClipboard,
  FiArchive,
  FiBarChart2,
  FiKey,
  FiDatabase,
  FiHelpCircle,
  FiVolume2,
  FiCheckSquare,
  FiSun,
  FiActivity,
  FiGift,
} from 'react-icons/fi';

/**
 * Sidebar navigation per portal. `labelKey` is translated at render time.
 * `main` mirrors the docu screens (Figures 6-19); `more` holds the extra modules.
 * Panel revision: the resident Assistant and Contact Us pages were removed (FAQs and contacts live on the landing page).
 * Panel revision: `permission` hides a page when the super admin removed that permission from the user's role.
 * Panel revision: Notifications and My Profile were removed from More; they stay in the top bar (bell and profile menu).
 */
export const RESIDENT_NAV = {
  main: [
    { to: '/resident', labelKey: 'nav.overview', icon: FiHome, end: true },
    { to: '/resident/announcements', labelKey: 'nav.announcements', icon: FiVolume2 },
    { to: '/resident/incidents', labelKey: 'nav.incidentReporting', icon: FiAlertCircle },
    { to: '/resident/documents', labelKey: 'nav.serviceRequest', icon: FiFileText },
    { to: '/resident/events', labelKey: 'nav.events', icon: FiCheckSquare },
    { to: '/resident/emergency-hub', labelKey: 'nav.emergencyHub', icon: FiSun },
    { to: '/resident/donations', labelKey: 'nav.donations', icon: FiGift },
  ],
  more: [
    { to: '/resident/feedback', labelKey: 'nav.feedback', icon: FiMessageSquare },
  ],
};

const STAFF_MAIN = [
  { to: '/official/residents', labelKey: 'nav.residents', icon: FiUser, permission: 'manage_users' },
  { to: '/official/incidents', labelKey: 'nav.incidents', icon: FiAlertCircle, permission: 'manage_incidents' },
  { to: '/official/documents', labelKey: 'nav.serviceRequest', icon: FiCheckSquare, permission: 'manage_documents' },
  { to: '/official/events', labelKey: 'nav.events', icon: FiFileText, permission: 'manage_events' },
  { to: '/official/broadcast', labelKey: 'nav.emergencySms', icon: FiMessageSquare, permission: 'broadcast_sms' },
];

const STAFF_MORE = [
  { to: '/official/donations', labelKey: 'nav.donations', icon: FiGift, permission: 'manage_donations' },
  { to: '/official/announcements', labelKey: 'nav.announcements', icon: FiVolume2, permission: 'manage_announcements' },
  { to: '/official/hazards', labelKey: 'nav.hazardMap', icon: FiMap, permission: 'manage_hazards' },
  { to: '/official/feedback', labelKey: 'nav.feedback', icon: FiMessageSquare, permission: 'manage_feedback' },
  { to: '/official/reports', labelKey: 'nav.reports', icon: FiBarChart2, permission: 'view_reports' },
  // Panel revision: only the super admin sees the archive of soft-deleted records.
  { to: '/official/archive', labelKey: 'nav.archive', icon: FiArchive, superAdminOnly: true },
];

export const OFFICIAL_NAV = {
  main: [{ to: '/official', labelKey: 'nav.dashboard', icon: FiHome, end: true }, ...STAFF_MAIN],
  more: [
    ...STAFF_MORE,
    { to: '/official/users', labelKey: 'nav.manageUsers', icon: FiUsers, permission: 'manage_users' },
  ],
};

export const ADMIN_NAV = {
  main: [{ to: '/admin', labelKey: 'nav.dashboard', icon: FiHome, end: true }, ...STAFF_MAIN],
  more: STAFF_MORE,
  system: [
    { to: '/admin/status', labelKey: 'nav.status', icon: FiBarChart2, permission: 'view_reports' },
    { to: '/admin/users', labelKey: 'nav.users', icon: FiUsers, permission: 'manage_users' },
    { to: '/admin/roles', labelKey: 'nav.roles', icon: FiKey, permission: 'manage_roles' },
    { to: '/admin/faq', labelKey: 'nav.faq', icon: FiHelpCircle, permission: 'manage_chatbot' },
    { to: '/admin/hotlines', labelKey: 'nav.hotlines', icon: FiPhoneCall, permission: 'manage_hazards' },
    { to: '/admin/settings', labelKey: 'nav.settings', icon: FiSettings, permission: 'manage_settings' },
    { to: '/admin/backup', labelKey: 'nav.backup', icon: FiDatabase, permission: 'manage_settings' },
    { to: '/admin/logs', labelKey: 'nav.logs', icon: FiClipboard, permission: 'view_audit_logs' },
    { to: '/admin/analytics', labelKey: 'nav.analytics', icon: FiActivity, permission: 'view_reports' },
  ],
};

export const NAV_BY_ROLE = { resident: RESIDENT_NAV, official: OFFICIAL_NAV, admin: ADMIN_NAV };

/** Finds the nav entry for the current path (longest matching prefix) to title the top bar. */
export const findNavItem = (role, pathname) => {
  const nav = NAV_BY_ROLE[role];
  if (!nav) return null;
  // Pages reached from the top bar only (not listed in the sidebar) still get a title.
  const topbarOnly = [
    { to: `/${role}/notifications`, labelKey: 'nav.notifications' },
    { to: `/${role}/profile`, labelKey: 'nav.profile' },
  ];
  const all = [...nav.main, ...(nav.more || []), ...(nav.system || []), ...topbarOnly];
  return all
    .filter((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0];
};
