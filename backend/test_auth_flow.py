import uuid
from app import create_app, db
from app.models import User, CustomerLoginLog

def run_all_tests():
    app = create_app()
    client = app.test_client()

    test_id = str(uuid.uuid4())[:8]
    email = f"cust_{test_id}@likshoraflow.com"
    password = "TestPassword123!"
    name = f"Flow Test User {test_id}"
    phone = "98765" + str(uuid.uuid4().int)[:5]

    print("=" * 60)
    print("RUNNING FULL AUTHENTICATION VERIFICATION TEST SUITE")
    print("=" * 60)

    # TEST 1: SIGNUP
    print(f"\n[TEST 1] Create Account for new user: {email}")
    res1 = client.post("/api/v1/auth/signup", json={
        "name": name,
        "email": email,
        "password": password,
        "phone": phone
    })
    print("TEST 1 Status Code:", res1.status_code)
    data1 = res1.get_json()
    print("TEST 1 Response Data:", data1)
    assert res1.status_code == 201, f"Expected 201, got {res1.status_code}"
    assert data1.get("success") is True, "Expected success=True"
    assert data1["data"]["email"] == email, "Expected email match"
    created_user_id = data1["data"]["user_id"]
    print("SUCCESS: TEST 1 Passed!")

    # TEST 4: Verify user exists in PostgreSQL Database
    print("\n[TEST 4] Database Verification in PostgreSQL:")
    with app.app_context():
        db_user = User.query.filter_by(email=email).first()
        assert db_user is not None, "User not found in PostgreSQL database!"
        print(f"User in DB: id={db_user.id}, supabase_uid={db_user.supabase_uid}, email={db_user.email}, name={db_user.name}, phone={db_user.phone}, role={db_user.role}, status={db_user.status}")
        assert db_user.email == email
        assert db_user.name == name
        assert db_user.role == "customer"
        assert db_user.status == "Active"
        print("SUCCESS: Customer record successfully verified in Supabase PostgreSQL database!")

    # TEST 2: LOGIN with correct credentials
    print(f"\n[TEST 2] Login with same valid credentials: {email}")
    res2 = client.post("/api/v1/auth/login", json={
        "email": email,
        "password": password
    })
    print("TEST 2 Status Code:", res2.status_code)
    data2 = res2.get_json()
    print("TEST 2 Response Data:", {k: v for k, v in data2.items() if k != "data"}, "Access Token Present:", bool(data2.get("data", {}).get("access_token")))
    assert res2.status_code == 200, f"Expected 200, got {res2.status_code}"
    assert data2.get("success") is True, "Expected success=True"
    assert data2["data"]["user"]["email"] == email, "Expected user email match"
    assert data2["data"]["access_token"] is not None, "Expected access_token"
    print("SUCCESS: TEST 2 Passed! Customer successfully logged in.")

    # Verify CustomerLoginLog recorded
    with app.app_context():
        login_log = CustomerLoginLog.query.filter_by(user_email=email).first()
        assert login_log is not None, "CustomerLoginLog was not recorded!"
        print(f"Login audit log recorded: user_id={login_log.user_id}, timestamp={login_log.timestamp}, day={login_log.day_of_week}")

    # TEST 3: LOGIN with wrong password
    print("\n[TEST 3] Login with correct email but wrong password:")
    res3 = client.post("/api/v1/auth/login", json={
        "email": email,
        "password": "WrongPassword999!"
    })
    print("TEST 3 Status Code:", res3.status_code)
    data3 = res3.get_json()
    print("TEST 3 Response Data:", data3)
    assert res3.status_code == 401, f"Expected 401, got {res3.status_code}"
    assert data3.get("success") is False, "Expected success=False"
    assert data3["error"]["code"] == "INVALID_CREDENTIALS", f"Expected INVALID_CREDENTIALS, got {data3['error']['code']}"
    print("SUCCESS: TEST 3 Passed! Correctly returned 401 Invalid Credentials without 500 error.")

    # TEST: Duplicate Signup with same email
    print("\n[EXTRA TEST] Duplicate Signup with same email:")
    res4 = client.post("/api/v1/auth/signup", json={
        "name": name,
        "email": email,
        "password": password,
        "phone": phone
    })
    print("Duplicate Signup Status Code:", res4.status_code)
    data4 = res4.get_json()
    print("Duplicate Signup Response:", data4)
    assert res4.status_code == 400, f"Expected 400, got {res4.status_code}"
    assert data4["error"]["code"] == "EMAIL_EXISTS", "Expected EMAIL_EXISTS"
    print("SUCCESS: Duplicate signup handled cleanly with 400 EMAIL_EXISTS.")

    print("\n" + "=" * 60)
    print("ALL AUTHENTICATION INTEGRATION TESTS PASSED 100%!")
    print("=" * 60)

if __name__ == "__main__":
    run_all_tests()

