-- A busy platform after a few years, for measurements only. Run on a freshly migrated, EMPTY database.
-- 300 practices; the first has 2,000 clients, 20,000 tasks and 20,000 documents.
set session_replication_role = replica; -- the rows below fit together; checking each one takes minutes
set synchronous_commit = off;
-- u(kind, n): a fixed id per row, so tables can refer to each other without lookups.
create function pg_temp.u(kind text, n bigint) returns text language sql immutable as
  $$ select overlay(overlay(md5(kind || n) placing '4' from 13) placing '8' from 17)::uuid::text $$;
-- Which practice a row belongs to: the first gets a large share, the rest is spread out.
create function pg_temp.w(n bigint, big bigint) returns bigint language sql immutable as
  $$ select case when n <= big then 1 else 2 + n % 299 end $$;

insert into users (id, email, name, "passwordHash", role, status, "emailVerifiedAt", "updatedAt")
select pg_temp.u('pro', n), 'pro' || n || '@example.com', 'Professional ' || n, :'hash', 'CHARTERED_ACCOUNTANT'::"UserRole", 'ACTIVE'::"UserStatus", now(), now()
from generate_series(1, 300) n
union all
select pg_temp.u('client', n), 'client' || n || '@example.com', 'Client ' || n, :'hash', 'CLIENT', 'ACTIVE', now(), now()
from generate_series(1, 5000) n
union all
select pg_temp.u('admin', 1), 'admin@example.com', 'Admin', :'hash', 'SUPER_ADMIN', 'ACTIVE', now(), now();

insert into workspaces (id, name, "updatedAt") select pg_temp.u('w', n), 'Practice ' || n, now() from generate_series(1, 300) n;
insert into memberships (id, "userId", "workspaceId", role) select pg_temp.u('m', n), pg_temp.u('pro', n), pg_temp.u('w', n), 'OWNER' from generate_series(1, 300) n;
insert into professional_profiles (id, "userId", "workspaceId", slug, profession, headline, bio, city, state, "experienceYears", languages, "feeFrom", expertise, "isListed", "updatedAt")
select pg_temp.u('p', n), pg_temp.u('pro', n), pg_temp.u('w', n), 'professional-' || n,
  (enum_range(null::"Profession"))[1 + n % 6], 'Tax and compliance for small businesses', repeat('Works with small businesses. ', 10),
  (array['Mumbai','Pune','Ahmedabad','Delhi','Bengaluru','Chennai'])[1 + n % 6], 'India', n % 30, array['English','Hindi'], 500 + n, array['GST','Income tax'], true, now()
from generate_series(1, 300) n;
insert into verification_submissions (id, "profileId", status, "registrationBody", "registrationNumber")
select pg_temp.u('v', n), pg_temp.u('p', n), 'APPROVED', 'ICAI', (100000 + n)::text from generate_series(1, 300) n;
insert into availability_rules (id, "profileId", weekday, "startMin", "endMin")
select pg_temp.u('ar', n * 10 + d), pg_temp.u('p', n), d, 600, 1080 from generate_series(1, 300) n, generate_series(1, 5) d;

insert into client_records (id, "workspaceId", "clientUserId", "displayName", "businessName", email, phone, gstin, tags, "createdAt", "updatedAt")
select pg_temp.u('c', n), pg_temp.u('w', pg_temp.w(n, 2000)), case when n <= 5000 then pg_temp.u('client', n) end,
  'Client ' || n, 'Company ' || n, 'client' || n || '@example.com', '+9198' || lpad(n::text, 8, '0'), null, array['GST'], now() - n * interval '1 hour', now()
from generate_series(1, 25000) n;

insert into tasks (id, "workspaceId", "clientRecordId", title, status, priority, "dueAt", "assigneeId", "clientVisible", "createdById", "createdAt", "updatedAt", "completedAt")
select pg_temp.u('t', n), pg_temp.u('w', w), case when w = 1 then pg_temp.u('c', 1 + n % 2000) end, 'Task ' || n, s, 'MEDIUM',
  now() + (n % 700 - 500) * interval '1 day', pg_temp.u('pro', w), n % 3 = 0, pg_temp.u('pro', w), now() - (n % 900) * interval '1 day', now(), case when s = 'DONE' then now() - (n % 900) * interval '1 day' end
from (select n, pg_temp.w(n, 20000) w, (case when n % 20 = 0 then 'TODO' when n % 20 = 1 then 'IN_PROGRESS' when n % 20 = 2 then 'WAITING_ON_CLIENT' else 'DONE' end)::"TaskStatus" s from generate_series(1, 80000) n) x;

insert into stored_files (id, "workspaceId", "uploaderId", "storageKey", filename, "mimeType", "sizeBytes", status, purpose, "createdAt")
select pg_temp.u('f', n), pg_temp.u('w', w), pg_temp.u('pro', w), 'perf/' || n, 'file-' || n || '.pdf', 'application/pdf', 100000 + n, 'READY', 'document', now() - (n % 900) * interval '1 day'
from (select n, pg_temp.w(n, 20000) w from generate_series(1, 60000) n) x;
insert into documents (id, "workspaceId", "clientRecordId", name, folder, category, "sharedWithClient", "reviewStatus", "createdById", "createdAt", "updatedAt")
select pg_temp.u('d', n), pg_temp.u('w', w), case when w = 1 then pg_temp.u('c', 1 + n % 2000) end, 'Document ' || n, 'FY 20' || 20 + n % 7, 'TAX', n % 2 = 0,
  (case when n % 50 = 0 then 'PENDING' else 'NOT_REQUIRED' end)::"DocumentReviewStatus", pg_temp.u('pro', w), now() - (n % 900) * interval '1 day', now() - (n % 900) * interval '1 day'
from (select n, pg_temp.w(n, 20000) w from generate_series(1, 60000) n) x;
insert into document_versions (id, "documentId", "fileId", version, "createdById") select pg_temp.u('dv', n), pg_temp.u('d', n), pg_temp.u('f', n), 1, pg_temp.u('pro', pg_temp.w(n, 20000)) from generate_series(1, 60000) n;
insert into document_requests (id, "workspaceId", "clientRecordId", title, status, "fulfilledById", "dueAt", "createdById")
select pg_temp.u('dr', n), pg_temp.u('w', 1), pg_temp.u('c', 1 + n % 2000), 'Request ' || n, (case when n % 10 = 0 then 'OPEN' else 'FULFILLED' end)::"DocumentRequestStatus", case when n % 10 <> 0 then pg_temp.u('d', n) end, now() + (n % 60 - 30) * interval '1 day', pg_temp.u('pro', 1) from generate_series(1, 10000) n;

insert into appointments (id, "workspaceId", "clientRecordId", "assigneeId", title, "startsAt", "endsAt", status, "createdById")
select pg_temp.u('a', n), pg_temp.u('w', w), case when w = 1 then pg_temp.u('c', 1 + n % 2000) end, pg_temp.u('pro', w), 'Meeting ' || n, s, s + interval '30 minutes',
  (case when s < now() then 'COMPLETED' else 'SCHEDULED' end)::"AppointmentStatus", pg_temp.u('pro', w)
from (select n, pg_temp.w(n, 5000) w, now() + (n - 4800) * interval '4 hours' s from generate_series(1, 5000) n
  union all select n, pg_temp.w(n, 5000), now() - (n % 900) * interval '1 day' from generate_series(5001, 20000) n) x;
insert into consultation_requests (id, "groupId", "workspaceId", "clientUserId", "clientRecordId", message, status, "createdAt")
select pg_temp.u('cr', n), pg_temp.u('g', n), pg_temp.u('w', pg_temp.w(n, 3000)), pg_temp.u('client', 1 + n % 5000), null, 'Please help', (case when n % 30 = 0 then 'PENDING' else 'DECLINED' end)::"ConsultationStatus", now() - n * interval '1 hour' from generate_series(1, 15000) n;

insert into conversations (id, "workspaceId", "clientRecordId", "lastMessageAt") select pg_temp.u('cv', n), pg_temp.u('w', 1), pg_temp.u('c', n), now() - n * interval '1 hour' from generate_series(1, 2000) n;
insert into messages (id, "conversationId", "senderId", body, "createdAt")
select pg_temp.u('msg', n), pg_temp.u('cv', c), case when n % 2 = 0 then pg_temp.u('pro', 1) else pg_temp.u('client', c) end, 'Message number ' || n, now() - n * interval '1 minute'
from (select n, case when n <= 20000 then 1 else 1 + n % 2000 end c from generate_series(1, 100000) n) x;
insert into notifications (id, "userId", type, title, "readAt", "createdAt")
select pg_temp.u('n', n), case when n <= 10000 then pg_temp.u('pro', 1) else pg_temp.u('client', 1 + n % 5000) end, 'task.assigned', 'Notification ' || n, case when n % 40 <> 0 then now() end, now() - n * interval '1 minute' from generate_series(1, 100000) n;
insert into activity_logs (id, "workspaceId", "actorId", "clientRecordId", verb, "entityType", summary, "createdAt")
select pg_temp.u('al', n), pg_temp.u('w', w), pg_temp.u('pro', w), case when w = 1 then pg_temp.u('c', 1 + n % 2000) end, 'task.created', 'task', 'Task created', now() - n * interval '1 minute'
from (select n, pg_temp.w(n, 50000) w from generate_series(1, 150000) n) x;
insert into audit_logs (id, at, "actorId", "workspaceId", action, outcome)
select pg_temp.u('au', n), now() - n * interval '1 minute', pg_temp.u('pro', w), pg_temp.u('w', w), (array['auth.login','file.download','client.update','task.create'])[1 + n % 4], case when n % 50 = 0 then 'deny' else 'allow' end
from (select n, 1 + n % 300 w from generate_series(1, 300000) n) x;
analyze;
