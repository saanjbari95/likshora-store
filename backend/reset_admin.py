"""Deprecated local admin reset helper.

Admin passwords are managed exclusively by Supabase Auth.
Use the Forgot Password flow or Supabase Dashboard -> Authentication -> Users.
"""
raise SystemExit("Admin passwords must be reset via Supabase Auth, not local password_hash.")
