CREATE TABLE IF NOT EXISTS demo_runs (
  id uuid PRIMARY KEY, visit_date date NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customers (
  run_id uuid REFERENCES demo_runs(id) ON DELETE CASCADE, id text, name text NOT NULL,
  language text NOT NULL, opted_out boolean NOT NULL DEFAULT false, PRIMARY KEY(run_id,id)
);
CREATE TABLE IF NOT EXISTS technicians (
  run_id uuid REFERENCES demo_runs(id) ON DELETE CASCADE, id text, name text NOT NULL,
  PRIMARY KEY(run_id,id)
);
CREATE TABLE IF NOT EXISTS visits (
  run_id uuid, id text, customer_id text NOT NULL, appliance text NOT NULL, status text NOT NULL,
  PRIMARY KEY(run_id,id), FOREIGN KEY(run_id,customer_id) REFERENCES customers(run_id,id)
);
CREATE TABLE IF NOT EXISTS waiting_list (
  run_id uuid, visit_id text, position integer NOT NULL, PRIMARY KEY(run_id,visit_id),
  FOREIGN KEY(run_id,visit_id) REFERENCES visits(run_id,id)
);
CREATE TABLE IF NOT EXISTS schedule (
  run_id uuid, visit_id text, technician_id text NOT NULL, slot text NOT NULL,
  PRIMARY KEY(run_id,visit_id), UNIQUE(run_id,technician_id,slot),
  FOREIGN KEY(run_id,visit_id) REFERENCES visits(run_id,id),
  FOREIGN KEY(run_id,technician_id) REFERENCES technicians(run_id,id)
);
CREATE TABLE IF NOT EXISTS sessions (
  run_id uuid REFERENCES demo_runs(id) ON DELETE CASCADE, id uuid, data jsonb NOT NULL,
  PRIMARY KEY(run_id,id)
);
CREATE TABLE IF NOT EXISTS call_responses (
  run_id uuid REFERENCES demo_runs(id) ON DELETE CASCADE, event_id uuid, session_id uuid NOT NULL,
  input jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(run_id,event_id)
);
CREATE TABLE IF NOT EXISTS document_outbox (
  run_id uuid REFERENCES demo_runs(id) ON DELETE CASCADE, session_id uuid, revision integer NOT NULL,
  data jsonb NOT NULL, delivered boolean NOT NULL DEFAULT false, PRIMARY KEY(run_id,session_id,revision)
);
CREATE INDEX IF NOT EXISTS outbox_pending ON document_outbox(delivered) WHERE NOT delivered;

