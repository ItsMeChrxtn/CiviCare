/**
 * Permanently removes one person's email from the database: their account, any
 * pending registration, their entries in the Archive list and activity log lines
 * that mention the email.
 *
 * Dry run by default — it only reports what it would delete:
 *   node scripts/purge-user.js someone@example.com
 * Delete for real:
 *   node scripts/purge-user.js someone@example.com --confirm
 *
 * Records the person created (incidents, donations, feedback...) are left as they are.
 * The super admin account is refused.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User');
const PendingRegistration = require('../src/models/PendingRegistration');
const Archive = require('../src/models/Archive');
const Log = require('../src/models/Log');

const email = (process.argv[2] || '').trim().toLowerCase();
const confirm = process.argv.includes('--confirm');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const main = async () => {
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    console.error('Usage: node scripts/purge-user.js <email> [--confirm]');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`[MongoDB] Connected: ${mongoose.connection.host} / ${mongoose.connection.name}`);

  const emailExact = new RegExp(`^${escapeRegex(email)}$`, 'i');
  const users = await User.find({ email: emailExact }).select('_id email role isSuperAdmin isArchived');

  if (users.some((u) => u.isSuperAdmin)) {
    console.error('Refusing: this email belongs to the super admin account.');
    process.exit(1);
  }

  const userIds = users.map((u) => u._id);
  const filters = {
    users: { _id: { $in: userIds } },
    pendingRegistrations: { email: emailExact },
    archives: {
      module: 'user',
      $or: [{ documentId: { $in: userIds } }, { 'snapshot.email': emailExact }],
    },
    logs: { description: new RegExp(escapeRegex(email), 'i') },
  };

  const counts = {
    users: await User.countDocuments(filters.users),
    pendingRegistrations: await PendingRegistration.countDocuments(filters.pendingRegistrations),
    archives: await Archive.countDocuments(filters.archives),
    logs: await Log.countDocuments(filters.logs),
  };

  users.forEach((u) => console.log(`  account: ${u.email} (${u.role}${u.isArchived ? ', archived' : ''})`));
  console.table(counts);

  if (!confirm) {
    console.log('Dry run — nothing deleted. Add --confirm to delete these.');
  } else {
    await User.deleteMany(filters.users);
    await PendingRegistration.deleteMany(filters.pendingRegistrations);
    await Archive.deleteMany(filters.archives);
    await Log.deleteMany(filters.logs);
    console.log('Deleted.');
  }

  await mongoose.disconnect();
};

main().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
