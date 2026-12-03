-- Seed file: Create your first admin user
-- After signing up through the app, run this to promote yourself to admin:

UPDATE profiles 
SET role = 'admin' 
WHERE email = 'your-admin-email@example.com';

-- Or insert directly (replace with actual auth.users UUID):
-- INSERT INTO profiles (id, username, email, role)
-- VALUES ('your-auth-uuid-here', 'Admin', 'admin@example.com', 'admin')
-- ON CONFLICT (id) DO UPDATE SET role = 'admin';
