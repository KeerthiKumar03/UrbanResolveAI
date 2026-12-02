const mongoose = require('mongoose');

const API = 'http://localhost:5000/api';

async function runE2E() {
  console.log('=== URBANRESOLVE FULL WORKFLOW REGRESSION TEST ===\n');

  // 1. Visitor visits homepage (public)
  console.log('1. Visitor checks homepage/health endpoints without login:');
  const resHealth = await fetch(`${API}/health`);
  const dataHealth = await resHealth.json();
  console.log('   /api/health status:', resHealth.status, dataHealth.status);

  // 2. Unauthenticated user attempts protected actions
  console.log('\n2. Unauthenticated user attempts protected endpoints:');
  const resNoAuth1 = await fetch(`${API}/complaints/my`);
  console.log('   GET /api/complaints/my without login:', resNoAuth1.status, '(Expected 401)');
  if (resNoAuth1.status !== 401) throw new Error('Expected 401');

  const resNoAuth2 = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'pothole', location: 'Gandhi Nagar' })
  });
  console.log('   POST /api/complaints without login:', resNoAuth2.status, '(Expected 401)');
  if (resNoAuth2.status !== 401) throw new Error('Expected 401');

  // 3. User registers as Citizen
  const citizenEmail = `citizen_journey_${Date.now()}@example.com`;
  const citizenPass = 'CitizenSafePass2026!';
  const citizenName = 'Sunita Rao';

  console.log(`\n3. Citizen registers account (${citizenEmail}):`);
  const resReg = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: citizenName,
      email: citizenEmail,
      password: citizenPass
    })
  });
  const dataReg = await resReg.json();
  console.log('   Register status:', resReg.status, '| Role:', dataReg.user?.role);
  if (resReg.status !== 201) throw new Error('Registration failed');
  const token = dataReg.token;
  const cookie = resReg.headers.get('set-cookie')?.split(';')[0];
  console.log('   HttpOnly Cookie received:', !!cookie);

  // 4. Session verification (simulating refresh /auth/me)
  console.log('\n4. Page refresh session restoration check (/api/auth/me):');
  const resMe = await fetch(`${API}/auth/me`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      ...(cookie ? { 'Cookie': cookie } : {})
    }
  });
  const dataMe = await resMe.json();
  console.log('   Restored session user:', dataMe.user?.name, '| Email:', dataMe.user?.email);
  if (resMe.status !== 200) throw new Error('Session restoration failed');

  // 5. Citizen submits a grievance
  console.log('\n5. Citizen submits complaint after login:');
  const complaintPayload = {
    category: 'streetlight',
    title: 'Broken street lamp post #42',
    description: 'Completely dark stretch near community hall',
    location: 'Sector 8 Park Road',
    coordinates: { lat: 17.4380, lng: 78.3910 }
  };
  const resSubmit = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(complaintPayload)
  });
  const dataSubmit = await resSubmit.json();
  console.log('   Submission status:', resSubmit.status, '| Outcome:', dataSubmit.outcome);
  const complaintId = dataSubmit.complaint?.complaintId;
  console.log('   Grievance ID:', complaintId);
  if (resSubmit.status !== 201) throw new Error('Submission failed');

  // 6. Duplicate detection test for same citizen within 100m
  console.log('\n6. Duplicate detection check within 100 meters:');
  const dupPayload = {
    category: 'streetlight',
    title: 'Dark streetlight',
    description: 'Streetlight broken near community hall',
    location: 'Sector 8 Park Road',
    coordinates: { lat: 17.4382, lng: 78.3912 }
  };
  const resDup = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(dupPayload)
  });
  const dataDup = await resDup.json();
  console.log('   Duplicate status:', resDup.status, '| Outcome:', dataDup.outcome);
  if (dataDup.outcome !== 'POSSIBLE_DUPLICATE') throw new Error('Expected duplicate detection');

  // 7. My Complaints retrieval
  console.log('\n7. Citizen checks My Complaints:');
  const resMy = await fetch(`${API}/complaints/my`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const dataMy = await resMy.json();
  console.log('   My complaints count:', dataMy.count);
  const hasComplaint = dataMy.complaints?.some(c => c.complaintId === complaintId);
  console.log('   Created complaint present in personal list:', hasComplaint);
  if (!hasComplaint) throw new Error('Complaint missing from My Complaints');

  // 8. Public tracking check (unauthenticated visitor tracks complaint)
  console.log('\n8. Public visitor tracks complaint status (/api/complaints/track/:id):');
  const resTrack = await fetch(`${API}/complaints/track/${complaintId}`);
  const dataTrack = await resTrack.json();
  console.log('   Track status:', resTrack.status);
  console.log('   Public data exposed:', Object.keys(dataTrack.complaint));
  console.log('   Contains user ID or citizen name:', ('userId' in dataTrack.complaint || 'citizen' in dataTrack.complaint));
  if ('userId' in dataTrack.complaint || 'citizen' in dataTrack.complaint) {
    throw new Error('Privacy breach: Personal data disclosed in public tracking!');
  }

  // 9. Citizen logs out
  console.log('\n9. Citizen logs out:');
  const resLogout = await fetch(`${API}/auth/logout`, { method: 'POST' });
  const dataLogout = await resLogout.json();
  console.log('   Logout status:', resLogout.status, dataLogout.message);

  console.log('\n=== ALL REGRESSION CHECKS PASSED ===\n');
}

runE2E().catch(err => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
