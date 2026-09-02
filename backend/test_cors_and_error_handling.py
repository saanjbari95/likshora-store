import uuid
from app import create_app, db
from app.models import User

def run_cors_test():
    app = create_app()
    client = app.test_client()

    origin = "https://likshora.com"
    email = "saanjbari95@gmail.com"

    print("=" * 60)
    print("RUNNING CORS & ERROR RESPONSE HEADER VERIFICATION TEST")
    print("=" * 60)

    # TEST 1: OPTIONS Preflight request
    print(f"\n[TEST 1] OPTIONS Preflight request from Origin: {origin}")
    res1 = client.options(
        "/api/v1/auth/signup",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        }
    )
    print("Preflight Status:", res1.status_code)
    print("Preflight CORS Header:", res1.headers.get("Access-Control-Allow-Origin"))
    assert res1.status_code == 200
    assert res1.headers.get("Access-Control-Allow-Origin") == origin

    # TEST 2: Successful POST request with Origin header
    test_id = str(uuid.uuid4())[:8]
    test_email = f"cors_test_{test_id}@example.com"
    print(f"\n[TEST 2] Successful Signup POST from Origin: {origin}")
    res2 = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "CORS Tester",
            "email": test_email,
            "password": "ValidPassword123",
            "phone": "99" + str(uuid.uuid4().int)[:8]
        },
        headers={"Origin": origin}
    )
    print("Signup Status:", res2.status_code)
    print("Signup Response CORS Header:", res2.headers.get("Access-Control-Allow-Origin"))
    assert res2.status_code == 201
    assert res2.headers.get("Access-Control-Allow-Origin") == origin

    # TEST 3: Duplicate Signup ERROR response with Origin header
    print(f"\n[TEST 3] Duplicate Signup Error (400) POST from Origin: {origin}")
    res3 = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "CORS Duplicate Tester",
            "email": test_email,
            "password": "ValidPassword123",
            "phone": "98" + str(uuid.uuid4().int)[:8]
        },
        headers={"Origin": origin}
    )
    print("Duplicate Signup Error Status:", res3.status_code)
    print("Duplicate Signup Error Data:", res3.get_json())
    print("Duplicate Signup CORS Header:", res3.headers.get("Access-Control-Allow-Origin"))
    assert res3.status_code == 400
    assert res3.get_json()["error"]["code"] == "EMAIL_EXISTS"
    assert res3.headers.get("Access-Control-Allow-Origin") == origin, "ERROR RESPONSE MISSING CORS HEADER!"

    print("\n" + "=" * 60)
    print("CORS & ERROR RESPONSE TESTS PASSED 100%!")
    print("=" * 60)

if __name__ == "__main__":
    run_cors_test()
