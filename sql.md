## Step 21 — Client-to-posting workflow (run after Step 20)

Safe to run more than once. Videos already exported are marked as approved by Shanjeev, and past shoots are marked as completed, so old work doesn't go back a step.

```sql
-- Shoots: Planned → Confirmed → Completed
ALTER TABLE shoots ADD COLUMN IF NOT EXISTS status text;
UPDATE shoots SET status = CASE WHEN date < CURRENT_DATE THEN 'Completed' ELSE 'Planned' END WHERE status IS NULL;
ALTER TABLE shoots ALTER COLUMN status SET DEFAULT 'Planned';

-- Which shoot a reel came from
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS shoot_id uuid;

-- Shanjeev's approval, the link to review, and the changes asked for
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS founder_approval    text;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS founder_approved_at timestamptz;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_link         text;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS change_note         text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS founder_approval    text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS founder_approved_at timestamptz;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS review_link         text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS change_note         text;

UPDATE tasks SET founder_approval = CASE WHEN status = 'Exported' THEN 'Approved' ELSE 'Pending' END
  WHERE founder_approval IS NULL;
UPDATE posts SET founder_approval = CASE WHEN caption_status IN ('Exported','Approved') THEN 'Approved' ELSE 'Pending' END
  WHERE founder_approval IS NULL;
ALTER TABLE tasks ALTER COLUMN founder_approval SET DEFAULT 'Pending';
ALTER TABLE posts ALTER COLUMN founder_approval SET DEFAULT 'Pending';

-- Post Pipeline buttons (skipped if you already have these columns)
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS is_exported     boolean DEFAULT false;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS client_approved boolean DEFAULT false;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS is_posted       boolean DEFAULT false;
```

---

## Step 20 — Upload link + reel engagement (run after Step 19)

```sql
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS upload_link text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS upload_link text;

ALTER TABLE client_reels ADD COLUMN IF NOT EXISTS likes    integer DEFAULT 0;
ALTER TABLE client_reels ADD COLUMN IF NOT EXISTS comments integer DEFAULT 0;
ALTER TABLE client_reels ADD COLUMN IF NOT EXISTS shares   integer DEFAULT 0;
ALTER TABLE client_reels ADD COLUMN IF NOT EXISTS saves    integer DEFAULT 0;
```

---

## Step 19 — Link published reels to Client Audit (run after Step 18)

```sql
ALTER TABLE client_reels ADD COLUMN IF NOT EXISTS source_id uuid;
```

**Optional** — add reels that were already marked Published before this change:

```sql
INSERT INTO client_reels (client_name, title, posted_date, views, source_id)
  SELECT client, name, COALESCE(scheduled_upload_date, CURRENT_DATE), 0, id
  FROM tasks
  WHERE upload_status = 'Published' AND (type ILIKE '%reel%' OR type ILIKE '%short%' OR name ILIKE '%reel%')
    AND id NOT IN (SELECT source_id FROM client_reels WHERE source_id IS NOT NULL);
```

---

## Step 18 — Task update times for the attendance report (run after Step 17)

```sql
ALTER TABLE daily_updates ADD COLUMN IF NOT EXISTS before_lunch_done_at timestamptz;
ALTER TABLE daily_updates ADD COLUMN IF NOT EXISTS after_lunch_done_at  timestamptz;
```

---

## Step 17 — Content Team role (run after Step 16)

```sql
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('owner', 'manager', 'editor', 'content'));
```

---

## Step 16 — Attendance time (run after Step 15)

```sql
ALTER TABLE daily_updates ADD COLUMN IF NOT EXISTS checked_in_at timestamptz;
```

---

## Step 15 — Client Audit: weekly followers + reel views (run after Step 14)

```sql
CREATE TABLE IF NOT EXISTS client_followers (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at  timestamptz DEFAULT now(),
  client_name text NOT NULL,
  week_date   date NOT NULL,
  followers   integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS client_reels (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at       timestamptz DEFAULT now(),
  client_name      text NOT NULL,
  title            text,
  link             text,
  posted_date      date,
  views            integer DEFAULT 0,
  views_updated_at timestamptz
);

ALTER TABLE client_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_reels     ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_all" ON client_followers FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "auth_all" ON client_reels     FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
```

---

## Step 14 — Clients list (run after Step 13)

```sql
CREATE TABLE IF NOT EXISTS clients (
  id         uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  name       text NOT NULL UNIQUE
);

ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_all" ON clients FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- Fill the list with every client already used in tasks
INSERT INTO clients (name)
  SELECT DISTINCT trim(client) FROM tasks WHERE client IS NOT NULL AND trim(client) <> ''
  ON CONFLICT (name) DO NOTHING;
```

---

## Step 13 — Uploads: client approval + publishing (run after Step 12)

```sql
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS client_approval       text DEFAULT 'Pending';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS scheduled_upload_date date;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS upload_status         text DEFAULT 'Pending';

ALTER TABLE posts ADD COLUMN IF NOT EXISTS client_approval       text DEFAULT 'Pending';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS scheduled_upload_date date;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS upload_status         text DEFAULT 'Pending';
```

**Optional** — mark videos exported before today as already approved and published, so old work doesn't fill up the Uploads page:

```sql
UPDATE tasks SET client_approval = 'Approved', upload_status = 'Published'
  WHERE status = 'Exported' AND COALESCE(status_updated_at, created_at) < CURRENT_DATE;
UPDATE posts SET client_approval = 'Approved', upload_status = 'Published'
  WHERE caption_status IN ('Exported','Approved') AND COALESCE(status_updated_at, created_at) < CURRENT_DATE;
```

---

## Step 12 — Ideas table (run after Step 11)

```sql
CREATE TABLE IF NOT EXISTS ideas (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at       timestamptz DEFAULT now(),
  title            text NOT NULL,
  description      text,
  content_type     text DEFAULT 'Short Form',
  brand            text,
  category         text,
  status           text DEFAULT 'Not Started',
  priority         text DEFAULT 'Medium',
  execution_flag   text DEFAULT 'Park for Later',
  assigned_to      text,
  script           text,
  shot_list        text,
  references_text  text,
  converted_to_task boolean DEFAULT false
);

ALTER TABLE ideas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_all" ON ideas FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');
```

---

## Step 11 — Shoot Day column (run after Step 10)

```sql
ALTER TABLE daily_updates ADD COLUMN IF NOT EXISTS is_shoot_day boolean DEFAULT false;
```

---

## Step 10 — Daily Expenses table (run in Supabase SQL editor)

```sql
CREATE TABLE IF NOT EXISTS expenses (
  id                uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at        timestamptz DEFAULT now(),
  date              date NOT NULL,
  member_name       text,
  client_name       text,
  category          text,
  amount            numeric DEFAULT 0,
  description       text,
  payment_method    text,
  is_shoot          boolean DEFAULT false,
  shoot_name        text,
  location          text,
  transport_expense numeric DEFAULT 0,
  food_expense      numeric DEFAULT 0,
  stay_expense      numeric DEFAULT 0,
  other_expense     numeric DEFAULT 0
);

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_all" ON expenses FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');
```

## Step 9 — Daily Update table (run after Step 8)

```sql
CREATE TABLE IF NOT EXISTS daily_updates (
  id            uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at    timestamptz DEFAULT now(),
  member_name   text NOT NULL,
  update_date   date NOT NULL DEFAULT CURRENT_DATE,
  before_lunch  jsonb DEFAULT '[]',
  after_lunch   jsonb DEFAULT '[]',
  morning_done  boolean DEFAULT false,
  eod_done      boolean DEFAULT false,
  UNIQUE(member_name, update_date)
);

ALTER TABLE daily_updates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON daily_updates;
CREATE POLICY "auth_all" ON daily_updates FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
```

---

## Step 8 — Client Follow-Up tables (run after Step 7)

```sql
CREATE TABLE IF NOT EXISTS client_followups (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at  timestamptz DEFAULT now(),
  client_name text NOT NULL,
  shoot_date  date NOT NULL,
  notes       text,
  manual_date date,
  manual_note text
);

CREATE TABLE IF NOT EXISTS client_reviews (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at  timestamptz DEFAULT now(),
  followup_id uuid REFERENCES client_followups(id) ON DELETE SET NULL,
  client_name text NOT NULL,
  review_text text,
  sentiment   text DEFAULT 'positive',
  review_date date DEFAULT CURRENT_DATE
);

ALTER TABLE client_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_reviews   ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_all" ON client_followups FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "auth_all" ON client_reviews   FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');
```

---

## Step 7 — Advance field in payments (run after Step 6)

```sql
ALTER TABLE payments ADD COLUMN IF NOT EXISTS advance numeric DEFAULT 0;
```

---

## Step 6 — Daily tracking + Caption workflow (run after Step 5)

```sql
-- Track when a task/post status was last changed (used for daily + monthly counts)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS status_updated_at timestamptz;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS status_updated_at timestamptz;

-- Caption workflow: manager marks caption work as done, notifying the editor
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS caption_done boolean DEFAULT false;
```

---

## Step 5 — Assign editor to posts (run after Step 4)

```sql
ALTER TABLE posts ADD COLUMN IF NOT EXISTS assigned_editor text;
```

---

## Step 4 — Role rename + Pipeline redesign (run after Step 3)

Run this in your Supabase **SQL Editor**:

```sql
-- Rename 'admin' role to 'manager' in profiles table
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('owner', 'manager', 'editor'));

-- Update any existing admin rows to manager
UPDATE profiles SET role = 'manager' WHERE role = 'admin';

-- Add new pipeline columns for per-content-item tracking
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS content_title text;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS task_id uuid;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS content_status text DEFAULT 'Planned';
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS planned_date date;
ALTER TABLE pipeline ADD COLUMN IF NOT EXISTS posted_date date;
```

---

## Step 3 — Approval System (run after Step 2)

```sql
-- Add approval status to profiles
alter table profiles add column status text not null default 'pending'
  check (status in ('pending', 'approved'));

-- Trigger: auto-approves owner email, all others start as pending
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, role, status)
  values (
    new.id,
    new.raw_user_meta_data->>'name',
    case when new.email = 'shanjeevsivasankar@gmail.com' then 'owner' else new.raw_user_meta_data->>'role' end,
    case when new.email = 'shanjeevsivasankar@gmail.com' then 'approved' else 'pending' end
  );
  return new;
end;
$$ language plpgsql security definer;

-- Allow Shanju to approve/reject users
create policy "profiles_update" on profiles for update
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "profiles_delete" on profiles for delete
  using (auth.role() = 'authenticated');
```

---

## Step 2 — Auth & Roles (run this AFTER Step 1)

Run this in your Supabase **SQL Editor**:

```sql
-- Profiles table: maps each Supabase auth user to a team member + role
create table profiles (
  id   uuid references auth.users(id) on delete cascade primary key,
  name text not null,
  role text not null check (role in ('owner', 'admin', 'editor')),
  created_at timestamptz default now()
);

alter table profiles enable row level security;
create policy "profiles_read" on profiles for select using (auth.role() = 'authenticated');

-- Profile is created automatically via trigger (see below) — no insert policy needed

-- Auto-create profile when a user signs up
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    new.raw_user_meta_data->>'name',
    new.raw_user_meta_data->>'role'
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- Update all existing table policies to require login
drop policy "allow all" on tasks;
drop policy "allow all" on shoots;
drop policy "allow all" on posts;
drop policy "allow all" on pipeline;
drop policy "allow all" on payments;
drop policy "allow all" on invoices;

create policy "auth_all" on tasks    for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "auth_all" on shoots   for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "auth_all" on posts    for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "auth_all" on pipeline for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "auth_all" on payments for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "auth_all" on invoices for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
```

**Also do this in Supabase Dashboard:**
- Go to **Authentication → Providers → Email**
- Turn OFF "Confirm email" — so team members can log in immediately after signing up

---

### Default accounts (suggested credentials)

| Name    | Email                      | Password     | Role   |
|---------|----------------------------|--------------|--------|
| Shanju  | shanju@shanjumedia.com     | Shanju@2025  | owner  |
| Bava    | bava@shanjumedia.com       | Bava@2025    | admin  |
| Bharath | bharath@shanjumedia.com    | Bharath@2025 | editor |
| Minhaaj | minhaaj@shanjumedia.com    | Minhaaj@2025 | editor |
| Gowtham | gowtham@shanjumedia.com    | Gowtham@2025 | editor |

Each person signs up once using the Sign Up tab — role is assigned automatically based on their name.

---

## Step 1 — Initial tables (run this first)

This is the SQL initially claude made me run:

```create table tasks (id uuid default gen_random_uuid() primary key, created_at timestamptz default now(), client text, name text, type text, owner text, deadline date, status text default 'Not started', priority text default 'Medium', blocker text, next_step text, done boolean default false);

create table shoots (id uuid default gen_random_uuid() primary key, created_at timestamptz default now(), client text, date date, type text, owner text, notes text);

create table posts (id uuid default gen_random_uuid() primary key, created_at timestamptz default now(), client text, date date, platform text, content_type text, caption_status text, notes text);

create table pipeline (id uuid default gen_random_uuid() primary key, client text, planned int default 2, shot boolean default false, edit boolean default false, qc boolean default false, approved boolean default false, caption boolean default false, scheduled boolean default false, posted int default 0);

create table payments (id uuid default gen_random_uuid() primary key, created_at timestamptz default now(), client text, amount numeric, type text, status text, due_date date, project text, notes text);

create table invoices (id uuid default gen_random_uuid() primary key, created_at timestamptz default now(), client text, invoice_num text, total numeric, advance numeric default 0, invoice_date date, due_date date, services text, status text default 'Unpaid');

alter table tasks enable row level security;
alter table shoots enable row level security;
alter table posts enable row level security;
alter table pipeline enable row level security;
alter table payments enable row level security;
alter table invoices enable row level security;

create policy "allow all" on tasks for all using (true) with check (true);
create policy "allow all" on shoots for all using (true) with check (true);
create policy "allow all" on posts for all using (true) with check (true);
create policy "allow all" on pipeline for all using (true) with check (true);
create policy "allow all" on payments for all using (true) with check (true);
create policy "allow all" on invoices for all using (true) with check (true);
```