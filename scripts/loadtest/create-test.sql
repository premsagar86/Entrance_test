-- Creates a published 10-question load-test paper in the local load-test database.
-- Usage (PowerShell):
--   Get-Content scripts\loadtest\create-test.sql -Raw | docker exec -i entrance-loadtest-pg psql -U aptitude -d loadtest2 -v ON_ERROR_STOP=1 -v id=lttest2001 -v assign=false
-- assign=true is needed for the signup flow (k6-signup-exam.js).
INSERT INTO tests (id, admin_id, title, duration_min, total_marks, status, assign_all, start_at, end_at, created_at)
SELECT :'id', id, 'Load test ' || :'id', 60, 10, 'PUBLISHED', :assign, now() - interval '1 hour', now() + interval '5 hours', now()
FROM admins WHERE role = 'ADMIN' ORDER BY "createdAt" LIMIT 1;

INSERT INTO questions (id, test_id, text, options, correct_option, marks, "order")
SELECT :'id' || 'q' || g, :'id', 'Question ' || g, '["A","B","C","D"]'::jsonb, g % 4, 1, g
FROM generate_series(1, 10) g;
