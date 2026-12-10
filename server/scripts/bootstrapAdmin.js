/**
 * UrbanResolve AI — One-Time Secure Admin Bootstrap Script
 *
 * Usage:
 *   Set ADMIN_EMAIL, ADMIN_PASSWORD (min 8 chars), and optionally ADMIN_NAME
 *   in server/.env or your shell environment, then run from server/:
 *     npm run bootstrap:admin
 *
 * Security guarantees:
 * - Reads credentials strictly from environment variables (never hardcoded).
 * - Creates an admin account ONLY when no admin account currently exists.
 * - Refuses to escalate an existing user account with the same email.
 * - Hashes the password using the User model's bcryptjs pre-save hook.
 * - Never prints passwords, hashes, or connection strings to stdout/stderr.
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const User = require('../models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function bootstrapAdmin() {
  const mongoURI = process.env.MONGODB_URI;
  const rawEmail = process.env.ADMIN_EMAIL;
  const rawPassword = process.env.ADMIN_PASSWORD;
  const rawName = process.env.ADMIN_NAME || 'Municipal Administrator';

  if (!mongoURI || typeof mongoURI !== 'string' || !mongoURI.trim()) {
    console.error('[BootstrapAdmin] Error: MONGODB_URI environment variable is required.');
    process.exit(1);
  }

  if (!rawEmail || typeof rawEmail !== 'string' || !rawEmail.trim()) {
    console.error('[BootstrapAdmin] Error: ADMIN_EMAIL environment variable is required.');
    process.exit(1);
  }

  const cleanEmail = rawEmail.trim().toLowerCase();
  if (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
    console.error('[BootstrapAdmin] Error: ADMIN_EMAIL must be a valid email address.');
    process.exit(1);
  }

  if (!rawPassword || typeof rawPassword !== 'string' || !rawPassword.trim()) {
    console.error('[BootstrapAdmin] Error: ADMIN_PASSWORD environment variable is required.');
    process.exit(1);
  }

  if (rawPassword.length < 8 || rawPassword.length > 128) {
    console.error('[BootstrapAdmin] Error: ADMIN_PASSWORD must be between 8 and 128 characters long.');
    process.exit(1);
  }

  const cleanName = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : 'Municipal Administrator';
  if (cleanName.length < 2 || cleanName.length > 100) {
    console.error('[BootstrapAdmin] Error: ADMIN_NAME must be between 2 and 100 characters long.');
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoURI.trim());

    // Refuse creation if an admin account already exists
    const existingAdmin = await User.exists({ role: 'admin' });
    if (existingAdmin) {
      console.log('[BootstrapAdmin] Notice: An admin account already exists. No changes made.');
      return;
    }

    // Refuse accidental privilege escalation if email is already registered as citizen or officer
    const existingEmailUser = await User.findOne({ email: cleanEmail }).select('_id role').lean();
    if (existingEmailUser) {
      console.error(
        `[BootstrapAdmin] Error: An account with this email already exists with role '${existingEmailUser.role}'. Refusing privilege escalation.`
      );
      process.exitCode = 1;
      return;
    }

    const adminUser = new User({
      name: cleanName,
      email: cleanEmail,
      password: rawPassword,
      role: 'admin',
      department: 'Municipal Administration'
    });

    await adminUser.save();
    console.log('[BootstrapAdmin] Initial admin account created successfully.');
  } catch (error) {
    console.error('[BootstrapAdmin] Failed to bootstrap admin account:', error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  }
}

bootstrapAdmin();
