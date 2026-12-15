-- Read grants for the metadata catalog, applied in order when the catalog starts.
-- One statement per line: GRANT SELECT ON <db>.* TO <principal>; or REVOKE SELECT ON <db>.* FROM <principal>;
-- `default` is the primary database; `r0` is the shard replica.

-- Feature builder
GRANT SELECT ON default.* TO svc_feature_reader;
-- Shard replicas: explicit grants so per-principal query limits and audit logging apply.
GRANT SELECT ON r0.* TO svc_feature_reader;

-- Admin console (read-only views of every database)
GRANT SELECT ON default.* TO svc_admin_console;
GRANT SELECT ON r0.* TO svc_admin_console;

-- Metrics exporter
GRANT SELECT ON default.* TO svc_metrics;
