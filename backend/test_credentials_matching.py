
import uuid
from app import create_app, db
from app.models import User

def run_test():
    app = create_app()
    client = app.test_client()

    id_a = str(uuid.uuid4())[:8]
    id_b = str(uuid.uuid4())[:8]

    email_a = f"test_user_a_{id_a}@example.com"
    pwd_a = "PasswordA@123"

    email_b = f"test_user_b_{id_b}@example.com"
    pwd_b = "PasswordB@456"

    print("--- STEP 1: Create Account A ---")
    res_sa = client.post("/api/v1/auth/signup", json={
        "name": f"User A {id_a}",
        "email": email_a,
        "password": pwd_a,
        "phone": "98" + str(uuid.uuid4().int)[:8]
    })
    print("Signup A:", res_sa.status_code, res_sa.get_json())
    assert res_sa.status_code == 201

    print("\n--- STEP 2: Login Email A + Password A ---")
    res_la_pa = client.post("/api/v1/auth/login", json={"email": email_a, "password": pwd_a})
    print("Login A+A:", res_la_pa.status_code, res_la_pa.get_json().get("success"))
    assert res_la_pa.status_code == 200

    print("\n--- STEP 3: Login Email A + Password B (Wrong Password) ---")
    res_la_pb = client.post("/api/v1/auth/login", json={"email": email_a, "password": pwd_b})
    print("Login A+B:", res_la_pb.status_code, res_la_pb.get_json().get("success"))
    assert res_la_pb.status_code == 401

    print("\n--- STEP 4: Login Email B (Unregistered) + Password A ---")
    res_lb_pa = client.post("/api/v1/auth/login", json={"email": email_b, "password": pwd_a})
    print("Login B+A:", res_lb_pa.status_code, res_lb_pa.get_json().get("success"))
    assert res_lb_pa.status_code == 401

    print("\n--- STEP 5: Create Account B ---")
    res_sb = client.post("/api/v1/auth/signup", json={
        "name": f"User B {id_b}",
        "email": email_b,
        "password": pwd_b,
        "phone": "97" + str(uuid.uuid4().int)[:8]
    })
    print("Signup B:", res_sb.status_code, res_sb.get_json())
    assert res_sb.status_code == 201

    print("\n--- STEP 6: Login Email B + Password B ---")
    res_lb_pb = client.post("/api/v1/auth/login", json={"email": email_b, "password": pwd_b})
    print("Login B+B:", res_lb_pb.status_code, res_lb_pb.get_json().get("success"))
    assert res_lb_pb.status_code == 200

    print("\n--- STEP 7: Login Email B + Password A ---")
    res_lb_pa2 = client.post("/api/v1/auth/login", json={"email": email_b, "password": pwd_a})
    print("Login B+A (after B created):", res_lb_pa2.status_code, res_lb_pa2.get_json().get("success"))
    assert res_lb_pa2.status_code == 401

    print("\n--- STEP 8: Login Email A + Password B ---")
    res_la_pb2 = client.post("/api/v1/auth/login", json={"email": email_a, "password": pwd_b})
    print("Login A+B (after B created):", res_la_pb2.status_code, res_la_pb2.get_json().get("success"))
    assert res_la_pb2.status_code == 401

    print("\nALL CREDENTIAL MATCHING TESTS PASSED PERFECTLY!")

if __name__ == "__main__":
    run_test()
