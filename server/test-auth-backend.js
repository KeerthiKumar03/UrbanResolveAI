require('dotenv').config();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Complaint = require('./models/Complaint');
const { getJwtSecret } = require('./config/jwt');

const API = 'http://localhost:5000/api';

async function runAuthTests() {
  console.log('=== URBANRESOLVE AUTHENTICATION INTEGRATION TEST SUITE ===\n');

  // Connect to DB directly for assertions
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve');
  console.log('Connected to MongoDB directly for verification assertions.');

  const testEmail1 = `citizen_${Date.now()}@example.com`;
  const testPassword1 = 'SecurePass123!';
  const testName1 = 'Priya Sharma';

  const testEmail2 = `another_${Date.now()}@example.com`;
  const testPassword2 = 'AnotherPass456!';
  const testName2 = 'Rahul Varma';

  let token1 = null;
  let cookieHeader1 = null;
  let user1Id = null;

  let token2 = null;
  let cookieHeader2 = null;
  let user2Id = null;

  let createdComplaintId = null;

  // TEST 1: Public Registration creates citizen account
  console.log('\n--- TEST 1: POST /api/auth/register (Citizen Registration) ---');
  {
    const res = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: testName1,
        email: testEmail1.toUpperCase(), // Test case normalization
        password: testPassword1,
        role: 'admin' // Attempt privilege escalation, should be ignored/enforced as citizen
      })
    });
    const data = await res.json();
    console.log(`Status: ${res.status}`);
    console.log('Response:', data);

    if (res.status !== 201) throw new Error(`Expected 201 Created, got ${res.status}`);
    if (!data.success) throw new Error('Expected success: true');
    if (data.user.role !== 'citizen') throw new Error(`Expected role to be citizen, got ${data.user.role}`);
    if (data.user.password || data.password) throw new Error('Security violation: password hash returned in response!');
    if (!data.token) throw new Error('Expected token in response');

    // Check Set-Cookie header
    const rawSetCookie = res.headers.get('set-cookie');
    console.log('Set-Cookie header received:', rawSetCookie ? 'YES (HttpOnly cookie set)' : 'NO');
    if (rawSetCookie) {
      cookieHeader1 = rawSetCookie.split(';')[0];
    }

    token1 = data.token;
    user1Id = data.user.id || data.user._id;

    // Verify user in MongoDB
    const dbUser = await User.findById(user1Id).select('+password');
    if (!dbUser) throw new Error('User not found in MongoDB');
    if (dbUser.email !== testEmail1.toLowerCase()) throw new Error('Email was not normalized to lowercase');
    if (dbUser.password === testPassword1) throw new Error('Security violation: password stored in plaintext!');
    const isPasswordHashed = await bcrypt.compare(testPassword1, dbUser.password);
    if (!isPasswordHashed) throw new Error('Password hash does not match original password');
    console.log('MongoDB verification: User persisted, email normalized, password securely hashed.');
  }

  // TEST 2: Duplicate email registration rejection
  console.log('\n--- TEST 2: POST /api/auth/register (Duplicate Email Rejection) ---');
  {
    const res = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Imposter',
        email: testEmail1.toLowerCase(),
        password: 'SomeOtherPassword123'
      })
    });
    const data = await res.json();
    console.log(`Status: ${res.status} (Expected 409)`);
    console.log('Response:', data);

    if (res.status !== 409) throw new Error(`Expected 409 Conflict, got ${res.status}`);
    if (data.success) throw new Error('Expected duplicate registration to fail');
    console.log('Duplicate email successfully rejected.');
  }

  // TEST 3: Login with invalid credentials
  console.log('\n--- TEST 3: POST /api/auth/login (Invalid Credentials) ---');
  {
    const resBadPass = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail1, password: 'WrongPassword999' })
    });
    const dataBadPass = await resBadPass.json();
    console.log(`Bad Password Status: ${resBadPass.status} (Expected 401)`);
    console.log('Bad Password Message:', dataBadPass.message);
    if (resBadPass.status !== 401) throw new Error(`Expected 401, got ${resBadPass.status}`);

    const resBadEmail = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@example.com', password: testPassword1 })
    });
    const dataBadEmail = await resBadEmail.json();
    console.log(`Bad Email Status: ${resBadEmail.status} (Expected 401)`);
    console.log('Bad Email Message:', dataBadEmail.message);
    if (resBadEmail.status !== 401) throw new Error(`Expected 401, got ${resBadEmail.status}`);
  }

  // TEST 4: Login with valid credentials
  console.log('\n--- TEST 4: POST /api/auth/login (Valid Credentials) ---');
  {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail1.toUpperCase(), password: testPassword1 })
    });
    const data = await res.json();
    console.log(`Status: ${res.status} (Expected 200)`);
    console.log('Response User:', data.user);

    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (!data.token) throw new Error('Expected token in login response');
    if (data.user.password) throw new Error('Password returned in login response!');
    token1 = data.token;
  }

  // TEST 5: GET /api/auth/me with Bearer Token and with Cookie
  console.log('\n--- TEST 5: GET /api/auth/me (Protected Route Verification) ---');
  {
    // 5a. With Authorization Bearer header
    const resHeader = await fetch(`${API}/auth/me`, {
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    const dataHeader = await resHeader.json();
    console.log(`With Bearer Header Status: ${resHeader.status}`);
    console.log('User Profile:', dataHeader.user);
    if (resHeader.status !== 200) throw new Error(`Expected 200, got ${resHeader.status}`);
    if (dataHeader.user.email !== testEmail1.toLowerCase()) throw new Error('Incorrect user returned');

    // 5b. With HttpOnly Cookie
    if (cookieHeader1) {
      const resCookie = await fetch(`${API}/auth/me`, {
        headers: { 'Cookie': cookieHeader1 }
      });
      const dataCookie = await resCookie.json();
      console.log(`With Cookie Status: ${resCookie.status}`);
      if (resCookie.status !== 200) throw new Error(`Expected 200 with cookie, got ${resCookie.status}`);
    }

    // 5c. Without Token (Should return 401)
    const resNoAuth = await fetch(`${API}/auth/me`);
    const dataNoAuth = await resNoAuth.json();
    console.log(`Without Auth Status: ${resNoAuth.status} (Expected 401)`);
    console.log('No Auth Message:', dataNoAuth.message);
    if (resNoAuth.status !== 401) throw new Error(`Expected 401, got ${resNoAuth.status}`);
  }

  // TEST 6: Invalid and Expired JWT handling
  console.log('\n--- TEST 6: Invalid & Expired Token Handling ---');
  {
    // Invalid token
    const resInvalid = await fetch(`${API}/auth/me`, {
      headers: { 'Authorization': 'Bearer this.is.an.invalid.token' }
    });
    const dataInvalid = await resInvalid.json();
    console.log(`Invalid Token Status: ${resInvalid.status} (Expected 401)`);
    console.log('Invalid Token Code:', dataInvalid.code);
    if (resInvalid.status !== 401) throw new Error(`Expected 401, got ${resInvalid.status}`);

    // Expired token (create a token expired 1 hour ago)
    const secret = getJwtSecret();
    const expiredToken = jwt.sign(
      { id: user1Id, email: testEmail1 },
      secret,
      { expiresIn: '-1h' }
    );
    const resExpired = await fetch(`${API}/auth/me`, {
      headers: { 'Authorization': `Bearer ${expiredToken}` }
    });
    const dataExpired = await resExpired.json();
    console.log(`Expired Token Status: ${resExpired.status} (Expected 401)`);
    console.log('Expired Token Code:', dataExpired.code);
    if (resExpired.status !== 401) throw new Error(`Expected 401, got ${resExpired.status}`);
    if (dataExpired.code !== 'TOKEN_EXPIRED') throw new Error('Expected TOKEN_EXPIRED code');
  }

  // Register Second User for Ownership & Authorization testing
  console.log('\n--- Registering Second Citizen User ---');
  {
    const res2 = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: testName2,
        email: testEmail2,
        password: testPassword2
      })
    });
    const data2 = await res2.json();
    token2 = data2.token;
    user2Id = data2.user.id || data2.user._id;
    console.log(`Registered Second User: ${testName2} (${user2Id})`);
  }

  // TEST 7: Protected complaint creation
  console.log('\n--- TEST 7: POST /api/complaints (Protected Complaint Submission) ---');
  {
    // 7a. Unauthenticated submission attempt (Should fail with 401)
    const resUnauth = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Sector 4 Ring Road',
        description: 'Dangerous pothole'
      })
    });
    console.log(`Unauthenticated Submission Status: ${resUnauth.status} (Expected 401)`);
    if (resUnauth.status !== 401) throw new Error(`Expected 401, got ${resUnauth.status}`);

    // 7b. Authenticated submission by User 1
    const resAuth = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token1}`
      },
      body: JSON.stringify({
        category: 'pothole',
        title: 'Deep crater on Ring Road',
        location: 'Ring Road Pillar 45',
        description: 'Vehicles swerving dangerously',
        coordinates: { lat: 17.4501, lng: 78.3802 },
        imageUrl: 'https://example.com/pothole.jpg'
      })
    });
    const dataAuth = await resAuth.json();
    console.log(`Authenticated Submission Status: ${resAuth.status} (Expected 201)`);
    console.log('Outcome:', dataAuth.outcome);
    console.log('Created Complaint ID:', dataAuth.complaint?.complaintId);
    if (resAuth.status !== 201) throw new Error(`Expected 201, got ${resAuth.status}`);
    createdComplaintId = dataAuth.complaint.complaintId;

    // Verify complaint bound to User 1 in DB
    const dbComplaint = await Complaint.findOne({ complaintId: createdComplaintId });
    if (!dbComplaint) throw new Error('Complaint not found in DB');
    if (dbComplaint.userId !== user1Id) throw new Error(`Complaint userId does not match User 1 ID! Got: ${dbComplaint.userId}`);
    console.log(`Verified in DB: Complaint ${createdComplaintId} is bound to User 1 (${user1Id}).`);
  }

  // TEST 8: Duplicate detection preserved after login
  console.log('\n--- TEST 8: Duplicate Detection under Authenticated Submission ---');
  {
    const resDup = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token1}`
      },
      body: JSON.stringify({
        category: 'pothole',
        title: 'Duplicate pothole report',
        location: 'Ring Road Pillar 45',
        description: 'Deep crater right here',
        coordinates: { lat: 17.4503, lng: 78.3804 } // Within duplicate radius
      })
    });
    const dataDup = await resDup.json();
    console.log(`Duplicate Submission Status: ${resDup.status}`);
    console.log('Outcome:', dataDup.outcome);
    if (dataDup.outcome !== 'POSSIBLE_DUPLICATE') throw new Error(`Expected POSSIBLE_DUPLICATE, got ${dataDup.outcome}`);
    console.log('Duplicate detection verified functioning properly under authenticated workflow.');
  }

  // TEST 9: Citizen Dashboard & Personal Complaints retrieval
  console.log('\n--- TEST 9: GET /api/complaints/my (Personal Complaints Filter) ---');
  {
    // User 1 sees their complaint
    const res1 = await fetch(`${API}/complaints/my`, {
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    const data1 = await res1.json();
    console.log(`User 1 Complaints Count: ${data1.count}`);
    const foundUser1 = data1.complaints.some(c => c.complaintId === createdComplaintId);
    if (!foundUser1) throw new Error('User 1 complaints does not include created complaint');

    // User 2 does NOT see User 1's complaint
    const res2 = await fetch(`${API}/complaints/my`, {
      headers: { 'Authorization': `Bearer ${token2}` }
    });
    const data2 = await res2.json();
    console.log(`User 2 Complaints Count: ${data2.count}`);
    const foundInUser2 = data2.complaints.some(c => c.complaintId === createdComplaintId);
    if (foundInUser2) throw new Error('Privacy violation: User 2 sees User 1 personal complaints!');
    console.log('Personal complaint isolation verified: User 2 cannot see User 1 complaints.');
  }

  // TEST 10: Private complaint details and ownership authorization
  console.log('\n--- TEST 10: GET /api/complaints/:complaintId (Ownership Verification) ---');
  {
    // 10a. Unauthenticated user attempt (Should return 401)
    const resUnauth = await fetch(`${API}/complaints/${createdComplaintId}`);
    console.log(`Unauthenticated Detail Status: ${resUnauth.status} (Expected 401)`);
    if (resUnauth.status !== 401) throw new Error(`Expected 401, got ${resUnauth.status}`);

    // 10b. Owner (User 1) can access private details
    const resOwner = await fetch(`${API}/complaints/${createdComplaintId}`, {
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    const dataOwner = await resOwner.json();
    console.log(`Owner Detail Status: ${resOwner.status} (Expected 200)`);
    console.log('Complaint Title:', dataOwner.complaint?.title);
    if (resOwner.status !== 200) throw new Error(`Expected 200, got ${resOwner.status}`);

    // 10c. Non-owner (User 2) is FORBIDDEN (403) from viewing User 1 private complaint
    const resOtherUser = await fetch(`${API}/complaints/${createdComplaintId}`, {
      headers: { 'Authorization': `Bearer ${token2}` }
    });
    console.log(`Non-Owner Detail Status: ${resOtherUser.status} (Expected 403 Forbidden)`);
    if (resOtherUser.status !== 403) throw new Error(`Expected 403 Forbidden, got ${resOtherUser.status}`);
    console.log('Ownership verification confirmed: Non-owner citizen is strictly forbidden (403).');
  }

  // TEST 11: Public Tracking endpoint (Limited non-sensitive info only)
  console.log('\n--- TEST 11: GET /api/complaints/track/:complaintId (Public Safe Tracking) ---');
  {
    const resTrack = await fetch(`${API}/complaints/track/${createdComplaintId}`);
    const dataTrack = await resTrack.json();
    console.log(`Public Tracking Status: ${resTrack.status} (Expected 200)`);
    console.log('Public Tracking Data:', dataTrack.complaint);

    if (resTrack.status !== 200) throw new Error(`Expected 200, got ${resTrack.status}`);
    if (dataTrack.complaint.userId) throw new Error('Privacy violation: userId exposed in public tracker!');
    if (dataTrack.complaint.citizen) throw new Error('Privacy violation: citizen identity exposed in public tracker!');
    console.log('Public tracking verified: Limited non-sensitive info disclosed safely without personal citizen data.');
  }

  // TEST 12: Logout
  console.log('\n--- TEST 12: POST /api/auth/logout ---');
  {
    const resLogout = await fetch(`${API}/auth/logout`, {
      method: 'POST'
    });
    const dataLogout = await resLogout.json();
    console.log(`Logout Status: ${resLogout.status} (Expected 200)`);
    console.log('Logout Message:', dataLogout.message);
    if (resLogout.status !== 200) throw new Error(`Expected 200, got ${resLogout.status}`);
  }

  await mongoose.disconnect();
  console.log('\n======================================================');
  console.log('ALL BACKEND AUTH & AUTHORIZATION TESTS PASSED PERFECTLY!');
  console.log('======================================================\n');
}

runAuthTests().catch(async (err) => {
  console.error('\nTEST SUITE FAILED:', err);
  try { await mongoose.disconnect(); } catch (_) {}
  process.exit(1);
});
