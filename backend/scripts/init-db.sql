-- LOCAL DEVELOPMENT ONLY. Mounted into the PostGIS container by docker-compose.yml
-- and run once, when the database volume is first created.
--
-- The API must not connect as a superuser or as the table owner's superuser
-- login: superusers skip row-level security. This creates the plain role the
-- API uses. Migration 0001 grants it table privileges if it exists.
--
-- In production create this role yourself with a real password, before running
-- the first migration.
CREATE ROLE mwanyi_app LOGIN PASSWORD 'dev_app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
