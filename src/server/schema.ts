// The database schema. Kept as code so the deployed website can create its own tables on first set-up.
export const SCHEMA_SQL = `
-- Market Mayhem - Dalal Street Challenge: database schema (PostgreSQL 15 or later)
-- Money and prices are NUMERIC with 2 decimals, never floating point. Rates are NUMERIC with 6 decimals.

create sequence if not exists ledger_seq;

create table if not exists app_settings (
  id                      int primary key default 1 check (id = 1),
  event_name              text not null default 'Market Mayhem · Dalal Street Challenge',
  circuit_pct             numeric(8,6) not null default 0.15,
  circuit_base            int not null default 1 check (circuit_base in (1, 2)),
  news_weight             numeric(8,6) not null default 0.5,
  trading_weight          numeric(8,6) not null default 0.5,
  min_price_setting_value numeric(14,2) not null default 0,
  position_limit_pct      numeric(8,6) not null default 0.35,
  starting_value          numeric(14,2) not null default 1000000,
  phase_minutes           int not null default 20,
  current_phase           int not null default 1 check (current_phase between 1 and 3),
  competition_status      text not null default 'setup' check (competition_status in ('setup', 'live', 'finished')),
  trading_locked          boolean not null default false,
  leaderboard_visible     boolean not null default false,
  ticker_shows_teams      boolean not null default true,
  version                 bigint not null default 1,
  updated_at              timestamptz not null default now()
);

create table if not exists desks (
  code  char(1) primary key check (code in ('A', 'B', 'C')),
  name  text not null
);

create table if not exists assets (
  id                      int primary key,
  name                    text not null unique,
  full_name               text not null,
  code                    text not null unique,
  desk                    char(1) not null references desks(code),
  desk_position           int not null,
  sector                  text not null,
  quote_unit              text not null,
  units_per_lot           numeric(12,6) not null check (units_per_lot > 0),
  lot_label               text not null,
  phase1_opening          numeric(14,2) not null check (phase1_opening > 0),
  opening_source          text not null default '',
  position_limit_override int
);

-- The 15 starting portfolios of the printed cards
create table if not exists portfolios (
  portfolio_no int primary key,
  cash         numeric(14,2) not null check (cash >= 0)
);
create table if not exists portfolio_lots (
  portfolio_no int not null references portfolios(portfolio_no) on delete cascade,
  asset_id     int not null references assets(id),
  lots         int not null check (lots >= 0),
  primary key (portfolio_no, asset_id)
);

create table if not exists teams (
  id              serial primary key,
  name            text not null,
  name_key        text not null unique,
  portfolio_no    int unique references portfolios(portfolio_no),
  active          boolean not null default true,
  login_code      text not null unique,           -- shown to organisers only, so they can hand it out
  login_enabled   boolean not null default true,
  cash            numeric(14,2) not null default 0,
  failed_logins   int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists holdings (
  team_id  int not null references teams(id) on delete cascade,
  asset_id int not null references assets(id),
  lots     int not null check (lots >= 0),
  primary key (team_id, asset_id)
);

create table if not exists users (
  id            serial primary key,
  username      text not null unique,
  display_name  text not null,
  role          text not null check (role in ('organiser', 'broker')),
  desk          char(1) references desks(code),
  password_hash text not null,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists sessions (
  token_hash  text primary key,
  kind        text not null check (kind in ('staff', 'team')),
  user_id     int references users(id) on delete cascade,
  team_id     int references teams(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table if not exists login_attempts (
  id      bigserial primary key,
  ip      text not null,
  at      timestamptz not null default now(),
  ok      boolean not null
);
create index if not exists login_attempts_ip_at on login_attempts (ip, at);

create table if not exists phases (
  no                  int primary key check (no between 1 and 3),
  status              text not null default 'not_started' check (status in
                        ('not_started', 'news_released', 'trading_active', 'trading_paused', 'black_swan_triggered',
                         'trading_closed', 'prices_computed', 'completed')),
  news_released_at    timestamptz,
  trading_started_at  timestamptz,
  ends_at             timestamptz,      -- countdown target while trading is active
  remaining_seconds   int,              -- countdown kept while paused
  closed_at           timestamptz,
  computed_at         timestamptz,
  completed_at        timestamptz
);

create table if not exists phase_assets (
  phase                     int not null references phases(no),
  asset_id                  int not null references assets(id),
  opening                   numeric(14,2),
  impact                    numeric(10,6) not null default 0,
  reference                 numeric(14,2),
  running                   numeric(14,2),
  valid_trades              int not null default 0,
  lots_traded               int not null default 0,
  price_setting_trades      int not null default 0,
  price_setting_after_swan  int not null default 0,
  suggested_next            numeric(14,2),
  confirmed_next            numeric(14,2),
  primary key (phase, asset_id)
);

-- Positions at the start and end of each phase (history, and the base of every replay)
create table if not exists phase_positions (
  phase    int not null references phases(no),
  stage    text not null check (stage in ('start', 'end')),
  team_id  int not null references teams(id) on delete cascade,
  cash     numeric(14,2) not null,
  lots     jsonb not null,
  primary key (phase, stage, team_id)
);

-- CONFIDENTIAL: only organiser pages and the server engine read this table
create table if not exists news_effects (
  phase        int not null references phases(no),
  asset_id     int not null references assets(id),
  effect       numeric(10,6) not null default 0 check (effect between -0.5 and 0.5),
  story_no     int,
  headline     text not null default '',
  real_event   text not null default '',
  explanation  text not null default '',
  real_move    text not null default '',
  source       text not null default '',
  primary key (phase, asset_id)
);

-- Participant-facing news
create table if not exists news_items (
  id            serial primary key,
  phase         int not null references phases(no),
  number        int not null,
  headline      text not null,
  body          text not null,
  status        text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'hidden')),
  publish_at    timestamptz,
  published_at  timestamptz,
  updated_at    timestamptz not null default now()
);

create table if not exists news_intros (
  phase  int primary key references phases(no),
  text   text not null default ''
);

create table if not exists news_documents (
  id          serial primary key,
  phase       int not null references phases(no),
  filename    text not null,
  mime        text not null,
  data        bytea not null,
  published   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists black_swans (
  phase        int primary key references phases(no),
  name         text not null default '',
  read_aloud   text not null default '',
  real_event   text not null default '',
  source       text not null default '',
  status       text not null default 'not_fired' check (status in ('not_fired', 'armed', 'fired')),
  armed_at     timestamptz,
  fired_at     timestamptz,
  fired_by     text,
  cutoff_a     int,
  cutoff_b     int,
  cutoff_c     int,
  fire_seq     bigint
);

create table if not exists black_swan_impacts (
  phase     int not null references phases(no),
  asset_id  int not null references assets(id),
  impact    numeric(10,6) not null default 0 check (impact between -0.5 and 0.5),
  primary key (phase, asset_id)
);

create table if not exists trades (
  id                bigserial primary key,
  seq               bigint not null unique default nextval('ledger_seq'),
  phase             int not null references phases(no),
  desk              char(1) not null references desks(code),
  ticket            int not null,
  buyer_id          int not null references teams(id),
  seller_id         int not null references teams(id),
  asset_id          int not null references assets(id),
  lots              int not null check (lots > 0),
  price             numeric(14,2) not null check (price > 0),
  value             numeric(14,2) not null,
  after_black_swan  boolean not null default false,
  sets_price        boolean not null default true,
  status            text not null default 'executed' check (status in ('executed', 'reversed')),
  buyer_cash_after  numeric(14,2) not null,
  seller_cash_after numeric(14,2) not null,
  idempotency_key   text not null unique,
  entered_by        int references users(id),
  entered_by_name   text not null,
  created_at        timestamptz not null default now(),
  reversed_at       timestamptz,
  reversed_by       text,
  reversal_reason   text,
  unique (phase, desk, ticket)
);
create index if not exists trades_phase_seq on trades (phase, seq);
create index if not exists trades_buyer on trades (buyer_id);
create index if not exists trades_seller on trades (seller_id);

create table if not exists rejected_slips (
  id           bigserial primary key,
  phase        int not null,
  desk         char(1) not null,
  buyer_id     int,
  seller_id    int,
  asset_id     int,
  lots         text,
  price        text,
  code         text not null,
  message      text not null,
  entered_by   int references users(id),
  entered_by_name text not null,
  created_at   timestamptz not null default now()
);

create table if not exists price_corrections (
  id          bigserial primary key,
  seq         bigint not null unique default nextval('ledger_seq'),
  phase       int not null references phases(no),
  asset_id    int not null references assets(id),
  old_price   numeric(14,2) not null,
  new_price   numeric(14,2) not null check (new_price > 0),
  reason      text not null,
  by_name     text not null,
  created_at  timestamptz not null default now()
);

create table if not exists audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor_kind  text not null,
  actor_name  text not null,
  action      text not null,
  entity      text,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  note        text
);
create index if not exists audit_log_at on audit_log (at desc);

-- Version 2: lots of each asset held by all teams when the competition starts. Position limits use it, so adding
-- or deleting a team during the competition never moves the limits.
alter table assets add column if not exists start_total_lots int;
-- Which version of the news and company names the database holds (2 = Finals content pack with the Delhi names)
alter table app_settings add column if not exists content_version int not null default 1;
-- Equity Desks A and B both register all 6 stocks (the commodity desk keeps the 4 commodities)
alter table app_settings add column if not exists equity_desks_shared boolean not null default true;
-- tie rule: the order the organisers recorded for teams the rule cannot separate (team ids, first ranks highest)
alter table app_settings add column if not exists tie_order jsonb not null default '[]'::jsonb;

-- Pages the organiser writes on the website (the participant rulebook)
create table if not exists site_pages (
  slug        text primary key,
  title       text not null,
  body        text not null,
  updated_at  timestamptz not null default now(),
  updated_by  text
);

-- Company and commodity profiles shown to teams, editable by the organiser
create table if not exists asset_profiles (
  asset_id     int primary key references assets(id) on delete cascade,
  what         text not null default '',
  money_label  text not null default '',
  money        jsonb not null default '[]'::jsonb,
  moves        jsonb not null default '[]'::jsonb,
  updated_at   timestamptz not null default now(),
  updated_by   text
);
`;
