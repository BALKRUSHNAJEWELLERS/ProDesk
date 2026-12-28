-- Found by measuring with a few years of data (tests/perf)

-- The audit log, newest first
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- A practice's tasks by deadline, whatever their status
CREATE INDEX "tasks_workspaceId_dueAt_idx" ON "tasks"("workspaceId", "dueAt");

-- The hourly clean-up looks for abandoned uploads
CREATE INDEX "stored_files_status_createdAt_idx" ON "stored_files"("status", "createdAt");
