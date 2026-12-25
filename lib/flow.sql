-- The Flow page's history, in data/flow.db. The `dashboard` command and the website both run this file when they open it.
-- Times are UTC text, 2026-12-23T08:06:02Z, so they sort as text.
pragma journal_mode = wal;
create table if not exists issue (id text primary key, size text not null);
create table if not exists step_run (
  id integer primary key,
  issue text not null,
  step text not null,
  run integer not null,
  started text not null,
  ended text,                -- null while it runs
  result text,               -- done, failed or skipped
  note text not null default '',
  pr integer,
  app text not null default '',   -- the Claude app session, local_...
  title text not null default '', -- that session's title
  cli text not null default '',   -- its transcript's id, which blocked calls carry
  unique (issue, step, run)
);
create table if not exists pr (
  n integer primary key, title text not null, state text not null, draft integer not null, status text not null,
  target text not null, url text not null, created text not null, merged text, issues text not null, parts text not null, branch text not null default ''
);
create table if not exists pr_event (pr integer not null, kind text not null, at text not null, primary key (pr, kind, at));
create table if not exists ci_run (
  id integer primary key, pr integer not null, status text not null, at text not null, ended text, sec integer,
  job text, job_sec integer  -- the slowest job
);
create table if not exists release (id integer primary key, at text not null, ended text not null);
create table if not exists queue (pr integer primary key, place integer, priority text not null default 'normal', cli text not null default '');
create table if not exists blocked (id text primary key, at text not null, by text not null, tool text not null, reason text not null, cli text not null);
-- Every cli column is a Claude session's transcript id; this table says which app session that is.
create table if not exists session (cli text primary key, app text not null, title text not null);
-- A push seen in a session's log. It ties a branch, so its pull request and CI runs, to the session.
create table if not exists push (
  id text primary key, branch text not null, at text not null, ended text not null, cli text not null,
  rebase text,               -- when the rebase before it started
  checked integer not null   -- 1 when the pre-push document check ran in it
);
-- One subagent's work on one step, timed by its own log.
create table if not exists agent_run (id text not null, issue text not null, step text not null, at text not null, ended text not null, note text not null, cli text not null, primary key (id, issue));
create table if not exists scanned (file text primary key, size integer not null);
-- One value per key: when GitLab was last read, and the last good answers for the costs widget (cost:AWS, ...) and the unreleased list.
create table if not exists meta (key text primary key, value text not null);
create index if not exists step_run_started on step_run (started);
create index if not exists ci_run_pr on ci_run (pr);
create index if not exists push_branch on push (branch);
create index if not exists blocked_at on blocked (at);
