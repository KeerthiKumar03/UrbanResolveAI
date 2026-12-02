const mongoose = require('mongoose');

async function runTests() {
  console.log('=== URBANRESOLVE BACKEND INTEGRATION TEST SUITE ===\n');

  // Helper fetch function using native Node 18+ fetch
  const API = 'http://localhost:5000/api';

  // TEST 1: Health endpoint
  console.log('--- TEST 1: GET /api/health ---');
  const resHealth = await fetch(`${API}/health`);
  const dataHealth = await resHealth.json();
  console.log(`Status: ${resHealth.status}`);
  console.log('Response:', JSON.stringify(dataHealth, null, 2));

  // TEST 2: Initial GET /api/complaints
  console.log('\n--- TEST 2: GET /api/complaints (Initial) ---');
  const resComplaintsInit = await fetch(`${API}/complaints`);
  const dataComplaintsInit = await resComplaintsInit.json();
  console.log(`Status: ${resComplaintsInit.status}`);
  console.log(`Complaint Count: ${dataComplaintsInit.count}`);

  // TEST 3: POST /api/complaints (First complaint)
  console.log('\n--- TEST 3: POST /api/complaints (Create First Complaint) ---');
  const complaint1Payload = {
    category: 'pothole',
    description: 'Large dangerous pothole near the bus stand',
    location: 'Main Road near the bus stop',
    coordinates: {
      lat: 17.4435,
      lng: 78.3772
    },
    imageUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7'
  };

  const resPost1 = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(complaint1Payload)
  });
  const dataPost1 = await resPost1.json();
  console.log(`Status: ${resPost1.status}`);
  console.log('Response:', JSON.stringify(dataPost1, null, 2));
  const createdId1 = dataPost1.complaint?.complaintId;

  // TEST 4: POST /api/complaints (Duplicate complaint within 100m, same category)
  console.log('\n--- TEST 4: POST /api/complaints (Duplicate within 100m) ---');
  const duplicatePayload = {
    category: 'pothole',
    description: 'Deep pothole right beside the bus stand',
    location: 'Main Road near the bus stop',
    coordinates: {
      lat: 17.4437, // ~25-30m away
      lng: 78.3774
    },
    imageUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7'
  };

  const resPost2 = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(duplicatePayload)
  });
  const dataPost2 = await resPost2.json();
  console.log(`Status: ${resPost2.status}`);
  console.log('Response:', JSON.stringify(dataPost2, null, 2));

  // TEST 5: POST /api/complaints (Different location - should succeed)
  console.log('\n--- TEST 5: POST /api/complaints (Different Location) ---');
  const complaint2Payload = {
    category: 'pothole',
    description: 'Pothole in residential lane',
    location: 'Road No 12, Banjara Hills',
    coordinates: {
      lat: 17.4150,
      lng: 78.4350
    },
    imageUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7'
  };

  const resPost3 = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(complaint2Payload)
  });
  const dataPost3 = await resPost3.json();
  console.log(`Status: ${resPost3.status}`);
  console.log('Response:', JSON.stringify(dataPost3, null, 2));
  const createdId2 = dataPost3.complaint?.complaintId;

  // TEST 6: Mark first complaint as Resolved in DB, then test non-blocking behavior
  console.log('\n--- TEST 6: Resolved complaint does NOT block new report ---');
  const Complaint = require('./models/Complaint');
  await mongoose.connect('mongodb://localhost:27017/urbanresolve');
  await Complaint.updateOne({ complaintId: createdId1 }, { status: 'Resolved' });
  console.log(`Marked ${createdId1} as 'Resolved' in MongoDB.`);

  const resPostAfterResolve = await fetch(`${API}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(complaint1Payload)
  });
  const dataPostAfterResolve = await resPostAfterResolve.json();
  console.log(`Status: ${resPostAfterResolve.status}`);
  console.log('Outcome:', dataPostAfterResolve.outcome);
  console.log('Created ID:', dataPostAfterResolve.complaint?.complaintId);

  // TEST 7: GET /api/complaints/:complaintId (Lookup and 404 test)
  console.log('\n--- TEST 7: GET /api/complaints/:complaintId ---');
  const resGetExisting = await fetch(`${API}/complaints/${createdId1}`);
  const dataGetExisting = await resGetExisting.json();
  console.log(`Lookup ${createdId1} Status: ${resGetExisting.status}`);
  console.log('Found Complaint:', dataGetExisting.complaint?.complaintId, '| Status:', dataGetExisting.complaint?.status);

  const resGet404 = await fetch(`${API}/complaints/UR-9999`);
  const dataGet404 = await resGet404.json();
  console.log(`Lookup UR-9999 Status: ${resGet404.status}`);
  console.log('404 Message:', dataGet404.message);

  // TEST 8: Direct MongoDB document count & verification
  console.log('\n--- TEST 8: Direct MongoDB Verification ---');
  const collections = await mongoose.connection.db.listCollections().toArray();
  const collectionNames = collections.map(c => c.name);
  console.log('Collections in urbanresolve:', collectionNames);

  const count = await Complaint.countDocuments();
  console.log('Total documents in complaints collection:', count);

  const allDocs = await Complaint.find({}, { complaintId: 1, category: 1, status: 1, verificationStatus: 1 }).lean();
  console.log('Documents in database:');
  console.table(allDocs);

  await mongoose.disconnect();
  console.log('\n=== TEST SUITE COMPLETED SUCCESSFULLY ===');
}

runTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
