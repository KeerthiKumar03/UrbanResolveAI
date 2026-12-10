const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '.env') });

const isolatedUploadsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'urbanresolve_phaseA_uploads_'));
process.env.UPLOADS_DIR = isolatedUploadsRoot;

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'isolated_test_jwt_secret_for_phaseA_foundation_only_32chars';
}

const mongoose = require('mongoose');
const User = require('./models/User');
const Complaint = require('./models/Complaint');
const { createApp } = require('./server');
const {
  CATEGORY_IDS,
  CATEGORY_DEFINITIONS,
  CANONICAL_DEPARTMENTS,
  isValidCategoryId,
  getDepartmentForCategory,
  getDefaultPriorityForCategory,
  normalizeDepartmentName
} = require('./config/departments');
const {
  getOfficerActiveWorkloads,
  findResponsibleAdminsForDepartment
} = require('./services/responsibilityService');

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  return setCookie.split(';')[0];
}

async function runTests() {
  console.log('=== PHASE A: DEPARTMENT & ASSIGNMENT FOUNDATION VERIFICATION ===\n');

  const isolatedDbName = `urbanresolve_phaseA_test_${Date.now()}`;
  const baseUri = (process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve').replace(/\/[^/?]+(\?.*)?$/, '');
  const isolatedUri = `${baseUri}/${isolatedDbName}`;
  let httpServer = null;

  try {
    // -------------------------------------------------------------------------
    // 1. Department Registry Validation (aligned with client CIVIC_CATEGORIES)
    // -------------------------------------------------------------------------
    console.log('1. Validating canonical department registry...');
    assert.deepStrictEqual(
      CATEGORY_IDS,
      ['pothole', 'garbage', 'water_leak', 'drainage', 'streetlight', 'tree_hazard']
    );
    assert.strictEqual(CANONICAL_DEPARTMENTS.length, 6);
    assert.strictEqual(getDepartmentForCategory('pothole'), 'Roads & Infrastructure Department');
    assert.strictEqual(getDefaultPriorityForCategory('pothole'), 'High');
    assert.strictEqual(getDepartmentForCategory('water_leak'), 'Water Supply & Sewerage Board');
    assert.strictEqual(getDefaultPriorityForCategory('water_leak'), 'Critical');
    assert.strictEqual(getDefaultPriorityForCategory('streetlight'), 'Low');
    assert.strictEqual(isValidCategoryId('POTHOLE'), true);
    assert.strictEqual(isValidCategoryId('invalid_cat'), false);
    assert.strictEqual(
      normalizeDepartmentName('roads & infrastructure department'),
      'Roads & Infrastructure Department'
    );
    assert.strictEqual(normalizeDepartmentName('Custom Legacy Dept'), 'Custom Legacy Dept');
    console.log('   Department registry validation passed.\n');

    // -------------------------------------------------------------------------
    // Start Isolated Express + MongoDB
    // -------------------------------------------------------------------------
    console.log(`2. Starting isolated Express + MongoDB (${isolatedDbName})...`);
    await mongoose.connect(isolatedUri);

    const app = createApp({
      allowedOrigins: ['http://localhost:5173'],
      rateLimits: {
        login: { windowMs: 60000, max: 100 },
        register: { windowMs: 60000, max: 100 },
        upload: { windowMs: 60000, max: 100 },
        complaintCreate: { windowMs: 60000, max: 100 },
        track: { windowMs: 60000, max: 100 }
      }
    });

    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = httpServer.address().port;
    const API = `http://127.0.0.1:${port}/api`;
    console.log(`   Listening on http://127.0.0.1:${port}\n`);

    // -------------------------------------------------------------------------
    // 2. Department API Response
    // -------------------------------------------------------------------------
    console.log('3. Testing GET /api/departments...');
    const deptRes = await fetch(`${API}/departments`);
    const deptBody = await deptRes.json();
    assert.strictEqual(deptRes.status, 200);
    assert.strictEqual(deptBody.success, true);
    assert.strictEqual(deptBody.categories.length, CATEGORY_DEFINITIONS.length);
    assert.strictEqual(deptBody.departments.length, 6);
    console.log('   GET /api/departments returned canonical categories, departments, and default priorities.\n');

    // -------------------------------------------------------------------------
    // 3 & 4. Legacy Admin & Officer Account Backward Compatibility
    // -------------------------------------------------------------------------
    console.log('4. Testing legacy admin and officer account compatibility...');

    const centralAdmin = await User.create({
      name: 'Central Admin',
      email: 'central.admin@test.local',
      password: 'Password123!',
      role: 'admin',
      department: 'Municipal Administration'
    });
    const deptAdmin = await User.create({
      name: 'Roads Dept Admin',
      email: 'roads.admin@test.local',
      password: 'Password123!',
      role: 'admin',
      department: 'Roads & Infrastructure Department'
    });
    const citizen = await User.create({
      name: 'Citizen Tester',
      email: 'citizen.phasea@test.local',
      password: 'Password123!',
      role: 'citizen'
    });

    // Simulate a legacy officer doc stored without any Phase A operational fields
    const legacyOfficerId = new mongoose.Types.ObjectId();
    await User.collection.insertOne({
      _id: legacyOfficerId,
      name: 'Legacy Officer',
      email: 'legacy.officer@test.local',
      password: centralAdmin.toObject().password || '$2a$10$abcdefghijklmnopqrstuv', // not logged in directly here
      role: 'officer',
      department: 'Roads & Infrastructure Department',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    // Also create a normal officer account for login authorization tests
    const regularOfficer = await User.create({
      name: 'Active Officer',
      email: 'active.officer@test.local',
      password: 'Password123!',
      role: 'officer',
      department: 'Roads & Infrastructure Department'
    });

    async function signIn(email) {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email, password: 'Password123!' })
      });
      const d = await r.json();
      assert.strictEqual(r.status, 200, `Login failed for ${email}: ${JSON.stringify(d)}`);
      return { cookie: extractSessionCookie(r), user: d.user };
    }

    const adminSession = await signIn(centralAdmin.email);
    const citizenSession = await signIn(citizen.email);
    const officerSession = await signIn(regularOfficer.email);

    assert.strictEqual(adminSession.user.overseesAllDepartments, true);
    assert.deepStrictEqual(adminSession.user.managedDepartments, []);
    assert.strictEqual(officerSession.user.isActive, true);
    assert.strictEqual(officerSession.user.isAvailable, true);
    assert.strictEqual(officerSession.user.maxActiveWorkload, 10);

    // -------------------------------------------------------------------------
    // 10. Authorization Regression Check on Admin Endpoints
    // -------------------------------------------------------------------------
    console.log('5. Verifying Citizen/Officer/Admin RBAC boundaries on new admin endpoints...');
    assert.strictEqual((await fetch(`${API}/admin/officers`)).status, 401);
    assert.strictEqual(
      (await fetch(`${API}/admin/officers`, { headers: { Cookie: citizenSession.cookie } })).status,
      403
    );
    assert.strictEqual(
      (await fetch(`${API}/admin/officers`, { headers: { Cookie: officerSession.cookie } })).status,
      403
    );
    assert.strictEqual(
      (await fetch(`${API}/admin/admins`, { headers: { Cookie: officerSession.cookie } })).status,
      403
    );
    assert.strictEqual(
      (await fetch(`${API}/admin/officers/${regularOfficer._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: officerSession.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({ isActive: false })
      })).status,
      403
    );
    console.log('   RBAC checks passed (401 unauth, 403 non-admin).\n');

    // -------------------------------------------------------------------------
    // 5. Officer Creation, Specialization & Jurisdiction Validation
    // -------------------------------------------------------------------------
    console.log('6. Testing officer specialization & jurisdiction validation + creation...');

    // Invalid specialization -> 400
    const badSpecRes = await fetch(`${API}/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        name: 'Bad Spec Officer',
        email: 'bad.spec@test.local',
        password: 'Password123!',
        department: 'Roads & Infrastructure Department',
        specializations: ['unknown_category']
      })
    });
    assert.strictEqual(badSpecRes.status, 400);

    // Invalid jurisdiction coordinates -> 400
    const badJurisdictionRes = await fetch(`${API}/admin/officers/${regularOfficer._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        jurisdiction: { center: { lat: 120, lng: 77 }, radiusMeters: 2000 }
      })
    });
    assert.strictEqual(badJurisdictionRes.status, 400);

    // Valid creation with specializations, zero-valued valid coordinates (0, 0), and workload cap
    const createSpecOfficerRes = await fetch(`${API}/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        name: 'Drainage Specialist',
        email: 'drainage.spec@test.local',
        password: 'Password123!',
        department: 'stormwater drainage division', // Tests canonical normalization
        specializations: ['drainage', 'water_leak'],
        jurisdiction: {
          zones: ['Ward 01', 'Ward 04'],
          center: { lat: 0, lng: 0 },
          radiusMeters: 3500
        },
        maxActiveWorkload: 6
      })
    });
    const createSpecBody = await createSpecOfficerRes.json();
    assert.strictEqual(createSpecOfficerRes.status, 201, JSON.stringify(createSpecBody));
    assert.strictEqual(createSpecBody.user.department, 'Stormwater Drainage Division');
    assert.deepStrictEqual(createSpecBody.user.specializations, ['drainage', 'water_leak']);
    assert.deepStrictEqual(createSpecBody.user.jurisdiction.center, { lat: 0, lng: 0 });
    assert.strictEqual(createSpecBody.user.maxActiveWorkload, 6);
    assert.strictEqual(createSpecBody.user.activeWorkload, 0);
    console.log('   Officer operational creation, normalization, and validation passed.\n');

    // -------------------------------------------------------------------------
    // 6. Officer Live Workload Calculation
    // -------------------------------------------------------------------------
    console.log('7. Testing live officer workload calculation from non-terminal complaints...');
    await Complaint.create([
      {
        complaintId: 'UR-A101',
        userId: citizen._id.toString(),
        category: 'pothole',
        location: 'Workload Street 1',
        assignedOfficer: regularOfficer._id,
        assignedDepartment: 'Roads & Infrastructure Department',
        status: 'Submitted' // Active
      },
      {
        complaintId: 'UR-A102',
        userId: citizen._id.toString(),
        category: 'pothole',
        location: 'Workload Street 2',
        assignedOfficer: regularOfficer._id,
        assignedDepartment: 'Roads & Infrastructure Department',
        status: 'In Progress' // Active
      },
      {
        complaintId: 'UR-A103',
        userId: citizen._id.toString(),
        category: 'pothole',
        location: 'Workload Street 3',
        assignedOfficer: regularOfficer._id,
        assignedDepartment: 'Roads & Infrastructure Department',
        status: 'Resolved' // Terminal — must NOT count
      },
      {
        complaintId: 'UR-A104',
        userId: citizen._id.toString(),
        category: 'pothole',
        location: 'Workload Street 4',
        assignedOfficer: regularOfficer._id,
        assignedDepartment: 'Roads & Infrastructure Department',
        status: 'Rejected', // Terminal — must NOT count
        rejectionReason: 'Duplicate offline'
      }
    ]);

    const workloadMap = await getOfficerActiveWorkloads([regularOfficer._id, legacyOfficerId]);
    assert.strictEqual(workloadMap.get(regularOfficer._id.toString()), 2);
    assert.strictEqual(workloadMap.get(legacyOfficerId.toString()) || 0, 0);

    const listOfficersRes = await fetch(`${API}/admin/officers?active=true`, {
      headers: { Cookie: adminSession.cookie }
    });
    const listOfficersBody = await listOfficersRes.json();
    assert.strictEqual(listOfficersRes.status, 200);
    const activeOfficerSummary = listOfficersBody.officers.find(
      (o) => o.id === regularOfficer._id.toString()
    );
    const legacyOfficerSummary = listOfficersBody.officers.find(
      (o) => o.id === legacyOfficerId.toString()
    );
    assert(activeOfficerSummary);
    assert(legacyOfficerSummary, 'Legacy officer missing isActive must still appear under active=true');
    assert.strictEqual(activeOfficerSummary.activeWorkload, 2);
    assert.strictEqual(legacyOfficerSummary.maxActiveWorkload, 10);
    console.log('   Live workload calculation & legacy officer listing passed.\n');

    // -------------------------------------------------------------------------
    // 7. Active/Inactive Officer Filtering & Inactive Assignment Protection
    // -------------------------------------------------------------------------
    console.log('8. Testing active/inactive filtering and inactive officer assignment rejection...');
    const deactivateRes = await fetch(`${API}/admin/officers/${legacyOfficerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ isActive: false, isAvailable: false })
    });
    assert.strictEqual(deactivateRes.status, 200);

    const onlyActiveList = await (
      await fetch(`${API}/admin/officers?active=true`, { headers: { Cookie: adminSession.cookie } })
    ).json();
    assert(!onlyActiveList.officers.some((o) => o.id === legacyOfficerId.toString()));

    const onlyInactiveList = await (
      await fetch(`${API}/admin/officers?active=false`, { headers: { Cookie: adminSession.cookie } })
    ).json();
    assert(onlyInactiveList.officers.some((o) => o.id === legacyOfficerId.toString()));

    // Assigning complaint to inactive officer -> 400
    const assignInactiveRes = await fetch(`${API}/complaints/UR-A101/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ officerId: legacyOfficerId.toString() })
    });
    assert.strictEqual(assignInactiveRes.status, 400);
    console.log('   Active/inactive filtering and inactive assignment block passed.\n');

    // -------------------------------------------------------------------------
    // 8. Administrator Departmental Responsibility Mapping
    // -------------------------------------------------------------------------
    console.log('9. Testing administrator managedDepartments responsibility mapping...');

    // Before departmental scoping, both admins are central -> CENTRAL_ADMIN_FALLBACK
    const initialResp = await findResponsibleAdminsForDepartment('Roads & Infrastructure Department');
    assert.strictEqual(initialResp.mode, 'CENTRAL_ADMIN_FALLBACK');
    assert.strictEqual(initialResp.admins.length, 2);

    // Scope deptAdmin specifically to Roads & Infrastructure Department
    const updateDeptAdminRes = await fetch(`${API}/admin/admins/${deptAdmin._id}/departments`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ managedDepartments: ['Roads & Infrastructure Department'] })
    });
    const updateDeptAdminBody = await updateDeptAdminRes.json();
    assert.strictEqual(updateDeptAdminRes.status, 200);
    assert.strictEqual(updateDeptAdminBody.admin.overseesAllDepartments, false);

    // Roads resolves directly to DEPARTMENT_ADMIN; Water falls back to centralAdmin (CENTRAL_ADMIN_FALLBACK)
    const roadsResp = await findResponsibleAdminsForDepartment('Roads & Infrastructure Department');
    assert.strictEqual(roadsResp.mode, 'DEPARTMENT_ADMIN');
    assert.strictEqual(roadsResp.admins.length, 1);
    assert.strictEqual(roadsResp.admins[0].id, deptAdmin._id.toString());

    const waterResp = await findResponsibleAdminsForDepartment('Water Supply & Sewerage Board');
    assert.strictEqual(waterResp.mode, 'CENTRAL_ADMIN_FALLBACK');
    assert.strictEqual(waterResp.admins.length, 1);
    assert.strictEqual(waterResp.admins[0].id, centralAdmin._id.toString());

    // Confirm centralAdmin still oversees all departments
    const listAdminsRes = await fetch(`${API}/admin/admins`, {
      headers: { Cookie: adminSession.cookie }
    });
    const listAdminsBody = await listAdminsRes.json();
    assert.strictEqual(listAdminsRes.status, 200);
    assert.strictEqual(
      listAdminsBody.admins.find((a) => a.id === centralAdmin._id.toString()).overseesAllDepartments,
      true
    );
    console.log('   Department responsibility mapping & fallback passed.\n');

    // -------------------------------------------------------------------------
    // 9. Lifecycle Separation & Terminal Reassignment/Priority Protection
    // -------------------------------------------------------------------------
    console.log('10. Testing separation of assignment/verification and terminal complaint guards...');

    // Assigning active complaint UR-A101 keeps status as 'Submitted' (never auto-verifies)
    const manualAssignRes = await fetch(`${API}/complaints/UR-A101/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        officerId: createSpecBody.user.id,
        department: 'Roads & Infrastructure Department',
        remarks: 'Reassigning for verification'
      })
    });
    const manualAssignBody = await manualAssignRes.json();
    assert.strictEqual(manualAssignRes.status, 200);
    assert.strictEqual(
      manualAssignBody.complaint.status,
      'Submitted',
      'Assigning an officer must NOT automatically mark complaint as Verified'
    );

    // Terminal Resolved complaint UR-A103 cannot be reassigned or re-prioritized -> 400
    assert.strictEqual(
      (await fetch(`${API}/complaints/UR-A103/assign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminSession.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({ officerId: regularOfficer._id.toString() })
      })).status,
      400
    );
    assert.strictEqual(
      (await fetch(`${API}/complaints/UR-A103/priority`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminSession.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({ priority: 'Critical' })
      })).status,
      400
    );

    // Terminal Rejected complaint UR-A104 cannot be reassigned or re-prioritized -> 400
    assert.strictEqual(
      (await fetch(`${API}/complaints/UR-A104/assign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminSession.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({ officerId: regularOfficer._id.toString() })
      })).status,
      400
    );
    assert.strictEqual(
      (await fetch(`${API}/complaints/UR-A104/priority`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminSession.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({ priority: 'High' })
      })).status,
      400
    );

    console.log('   Terminal guards & assignment/verification separation passed.\n');
    console.log('PHASE_A_FOUNDATION_PASSED');
  } finally {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    fs.rmSync(isolatedUploadsRoot, { recursive: true, force: true });
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
}

runTests().catch((err) => {
  console.error('\nPHASE A TEST FAILURE:', err);
  process.exit(1);
});
