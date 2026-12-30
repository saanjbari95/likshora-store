import os
import requests
import json

url = os.environ.get("API_BASE_URL", "https://likshora-store.onrender.com") + "/api/v1/auth/login"
payload = {
    "email": os.environ.get("TEST_EMAIL", ""),
    "password": os.environ.get("TEST_PASSWORD", "")
}
if not payload["email"] or not payload["password"]:
    raise SystemExit("Set TEST_EMAIL and TEST_PASSWORD environment variables before running this script.")
headers = {"Content-Type": "application/json"}

try:
    print("Connecting to live production API...")
    res = requests.post(url, json=payload, headers=headers)
    print(f"Status Code: {res.status_code}")
    print(json.dumps(res.json(), indent=2))
except Exception as e:
    print(f"Internal error test: {e}")
