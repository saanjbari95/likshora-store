import os
import uuid
from app import create_app, db
from app.models import User

def run_admin_test():
    app = create_app()
    client = app.test_client()

    admin_email = os.environ.get("TEST_ADMIN_EMAIL", "")
    admin_pwd = os.environ.get("TEST_ADMIN_PASSWORD", "")
    if not admin_email or not admin_pwd:
        raise SystemExit("Set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD environment variables before running this test.")

    print("=" * 60)
    print("RUNNING ADMIN LOGIN & AUTHENTICATION INTEGRATION TEST")
    print("=" * 60)

    # 1. Admin Login via unified Supabase Auth login endpoint
    print("\n[TEST 1] Admin Login with valid credentials")
    res1 = client.post("/api/v1/auth/login", json={
        "email": admin_email,
        "password": admin_pwd
    })
    print("TEST 1 Status Code:", res1.status_code)
    data1 = res1.get_json()
    print("TEST 1 Response Data:", data1)
    assert res1.status_code == 200, f"Expected 200, got {res1.status_code}"
    assert data1.get("success") is True, "Expected success=True"
    assert data1["data"]["user"]["role"] == "admin", "Expected role='admin'"
    token = data1["data"]["access_token"]
    assert token is not None, "Expected access_token"
    print("SUCCESS: TEST 1 Passed! Admin authenticated.")

    # 2. Admin Login with WRONG password
    print(f"\n[TEST 2] Admin Login with wrong password: {admin_email}")
    res2 = client.post("/api/v1/admin/login", json={
        "email": admin_email,
        "password": "WrongAdminPassword123"
    })
    print("TEST 2 Status Code:", res2.status_code)
    data2 = res2.get_json()
    print("TEST 2 Response Data:", data2)
    assert res2.status_code == 401, f"Expected 401, got {res2.status_code}"
    assert data2.get("success") is False, "Expected success=False"
    print("SUCCESS: TEST 2 Passed! Wrong password correctly rejected with 401.")

    # 3. Customer user attempting Admin Login
    cust_id = str(uuid.uuid4())[:8]
    cust_email = f"customer_{cust_id}@example.com"
    cust_pwd = "CustPassword123"

    print(f"\n[TEST 3] Create regular customer user: {cust_email}")
    res_c = client.post("/api/v1/auth/signup", json={
        "name": f"Cust {cust_id}",
        "email": cust_email,
        "password": cust_pwd,
        "phone": "99" + str(uuid.uuid4().int)[:8]
    })
    assert res_c.status_code == 201

    print(f"[TEST 3] Customer attempting Admin Login: {cust_email}")
    res3 = client.post("/api/v1/admin/login", json={
        "email": cust_email,
        "password": cust_pwd
    })
    print("TEST 3 Status Code:", res3.status_code)
    data3 = res3.get_json()
    print("TEST 3 Response Data:", data3)
    assert res3.status_code in [401, 403], f"Expected 401/403, got {res3.status_code}"
    assert data3.get("success") is False
    print("SUCCESS: TEST 3 Passed! Non-admin user rejected from Admin Login.")

    # 4. Verify token works for /api/v1/auth/me
    print(f"\n[TEST 4] Verify Admin token against /api/v1/auth/me")
    res4 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    print("TEST 4 Status Code:", res4.status_code)
    data4 = res4.get_json()
    print("TEST 4 Response Data:", data4)
    assert res4.status_code == 200
    assert data4["data"]["role"] == "admin"
    print("SUCCESS: TEST 4 Passed! /api/v1/auth/me authorized admin successfully.")

    # 5. Verify token works for /api/v1/admin/dashboard
    print(f"\n[TEST 5] Verify Admin token against /api/v1/admin/dashboard")
    res5 = client.get("/api/v1/admin/dashboard", headers={"Authorization": f"Bearer {token}"})
    print("TEST 5 Status Code:", res5.status_code)
    data5 = res5.get_json()
    print("TEST 5 Response Data:", data5)
    assert res5.status_code == 200
    assert data5.get("success") is True
    print("SUCCESS: TEST 5 Passed! Admin Dashboard metrics accessible with token.")

    print("\n" + "=" * 60)
    print("ALL ADMIN AUTHENTICATION TESTS PASSED 100%!")
    print("=" * 60)

if __name__ == "__main__":
    run_admin_test()
