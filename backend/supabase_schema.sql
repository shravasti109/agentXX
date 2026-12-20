-- CivicResolve Supabase PostgreSQL + PostGIS + pgvector Schema
-- Run this in your Supabase SQL Editor to enable live cloud persistence.

create extension if not exists postgis;
create extension if not exists vector;

create table if not exists public.citizens (
  id text primary key,
  username text unique not null,
  trust_score double precision not null default 0.85,
  total_reports integer not null default 0,
  verified_reports integer not null default 0,
  fraud_count integer not null default 0,
  red_dot_flagged boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id text primary key,
  citizen_id text references public.citizens(id),
  citizen_name text not null,
  title text not null,
  description text not null,
  category text not null,
  department text not null,
  urgency text not null,
  status text not null default 'open',
  lava_decision text not null,
  lat double precision not null,
  lng double precision not null,
  location_geom geography(point, 4326),
  address text not null,
  image_url text,
  redacted_image_url text,
  faces_blurred integer default 0,
  plates_blurred integer default 0,
  image_embedding vector(768),
  duplicate_similarity double precision default 0,
  satellite_verdict text,
  satellite_notes text,
  weather_summary jsonb,
  risk_score double precision,
  laya_classification jsonb,
  explainability jsonb,
  emergency_count integer not null default 0,
  crowd_still_exists integer not null default 0,
  crowd_fixed integer not null default 0,
  salary_deduction_usd integer not null default 0,
  sla_deadline timestamptz not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists complaints_embedding_idx
  on public.complaints using ivfflat (image_embedding vector_cosine_ops)
  with (lists = 50);

create index if not exists complaints_geo_idx
  on public.complaints using gist (location_geom);

create table if not exists public.audit_logs (
  id text primary key,
  complaint_id text references public.complaints(id),
  actor_name text not null,
  actor_role text not null,
  action text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.agent_traces (
  id text primary key,
  complaint_id text references public.complaints(id),
  workflow_name text not null,
  status text not null,
  total_latency_ms integer not null,
  estimated_cost_usd double precision not null,
  spans jsonb not null,
  error_message text,
  created_at timestamptz not null default now()
);
