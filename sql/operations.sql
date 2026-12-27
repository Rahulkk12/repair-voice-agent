CREATE TABLE IF NOT EXISTS service_technicians (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS service_bookings (
  id uuid PRIMARY KEY,
  technician_id uuid NOT NULL REFERENCES service_technicians(id),
  visit_date date NOT NULL,
  slot time NOT NULL,
  appliance text NOT NULL,
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS service_booking_slot
  ON service_bookings(technician_id,visit_date,slot) WHERE status='booked';
ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
