CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'coordinator' CHECK (role IN ('admin', 'coordinator', 'operator')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE villages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  district text NOT NULL,
  state text NOT NULL,
  postal_code text,
  UNIQUE (name, district, state)
);

CREATE TABLE village_travel_times (
  origin_village_id bigint NOT NULL REFERENCES villages(id),
  destination_village_id bigint NOT NULL REFERENCES villages(id),
  minutes integer NOT NULL CHECK (minutes >= 0),
  distance_km numeric(8, 2) CHECK (distance_km >= 0),
  PRIMARY KEY (origin_village_id, destination_village_id),
  CHECK (origin_village_id <> destination_village_id)
);

CREATE TABLE farmers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL UNIQUE CHECK (phone ~ '^\+?[1-9][0-9]{7,14}$'),
  village_id bigint NOT NULL REFERENCES villages(id),
  address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE farmer_contacts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^\+?[1-9][0-9]{7,14}$'),
  relationship text
);

CREATE TABLE farmer_groups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  village_id bigint REFERENCES villages(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE farmer_group_members (
  group_id bigint NOT NULL REFERENCES farmer_groups(id) ON DELETE CASCADE,
  farmer_id bigint NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  PRIMARY KEY (group_id, farmer_id)
);

CREATE TABLE fields (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id),
  name text NOT NULL,
  area numeric(10, 3) NOT NULL CHECK (area > 0),
  area_unit text NOT NULL DEFAULT 'acre',
  village_id bigint NOT NULL REFERENCES villages(id),
  location_note text,
  UNIQUE (farmer_id, name)
);

CREATE TABLE unit_conversions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_unit text NOT NULL,
  to_unit text NOT NULL,
  factor numeric(16, 8) NOT NULL CHECK (factor > 0),
  UNIQUE (from_unit, to_unit),
  CHECK (from_unit <> to_unit)
);

CREATE TABLE machine_types (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text,
  default_hourly_rate numeric(12, 2) NOT NULL CHECK (default_hourly_rate >= 0),
  requires_operator boolean NOT NULL DEFAULT true
);

CREATE TABLE machines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  machine_type_id bigint NOT NULL REFERENCES machine_types(id),
  name text NOT NULL,
  serial_number text NOT NULL UNIQUE,
  home_village_id bigint REFERENCES villages(id),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'in_use', 'maintenance', 'retired')),
  hour_meter numeric(12, 2) NOT NULL DEFAULT 0 CHECK (hour_meter >= 0),
  acquired_at date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE machine_documents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  machine_id bigint NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  reference_number text,
  expires_at date,
  file_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operators (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint UNIQUE REFERENCES users(id),
  name text NOT NULL,
  phone text NOT NULL UNIQUE CHECK (phone ~ '^\+?[1-9][0-9]{7,14}$'),
  active boolean NOT NULL DEFAULT true,
  hourly_rate numeric(12, 2) NOT NULL DEFAULT 0 CHECK (hourly_rate >= 0)
);

CREATE TABLE operator_availability (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  operator_id bigint NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  available_from timestamptz NOT NULL,
  available_to timestamptz NOT NULL,
  CHECK (available_to > available_from)
);

CREATE TABLE tool_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  asset_tag text NOT NULL UNIQUE,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  daily_rate numeric(12, 2) NOT NULL CHECK (daily_rate >= 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'maintenance', 'retired'))
);

CREATE TABLE bookings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id),
  field_id bigint REFERENCES fields(id),
  machine_id bigint NOT NULL REFERENCES machines(id),
  operator_id bigint REFERENCES operators(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  travel_buffer_minutes integer NOT NULL DEFAULT 0 CHECK (travel_buffer_minutes >= 0),
  slot_with_buffer tstzrange NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes text,
  created_by bigint REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  EXCLUDE USING gist (machine_id WITH =, slot_with_buffer WITH &&) WHERE (status <> 'cancelled'),
  EXCLUDE USING gist (operator_id WITH =, slot_with_buffer WITH &&) WHERE (status <> 'cancelled' AND operator_id IS NOT NULL)
);

CREATE FUNCTION set_booking_slot_with_buffer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.slot_with_buffer := tstzrange(
    NEW.start_at - make_interval(mins => NEW.travel_buffer_minutes),
    NEW.end_at + make_interval(mins => NEW.travel_buffer_minutes),
    '[)'
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER bookings_set_buffered_slot
BEFORE INSERT OR UPDATE OF start_at, end_at, travel_buffer_minutes ON bookings
FOR EACH ROW EXECUTE FUNCTION set_booking_slot_with_buffer();

CREATE TABLE booking_queue_overrides (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  previous_position integer NOT NULL CHECK (previous_position > 0),
  new_position integer NOT NULL CHECK (new_position > 0),
  reason text NOT NULL,
  changed_by bigint NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE booking_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  changed_by bigint REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assignments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  machine_id bigint NOT NULL REFERENCES machines(id),
  operator_id bigint REFERENCES operators(id),
  assigned_by bigint REFERENCES users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id)
);

CREATE TABLE jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL UNIQUE REFERENCES bookings(id),
  start_meter numeric(12, 2) NOT NULL CHECK (start_meter >= 0),
  end_meter numeric(12, 2) CHECK (end_meter >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  notes text,
  CHECK (end_meter IS NULL OR end_meter >= start_meter),
  CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at)
);

CREATE TABLE job_photos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id bigint NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  caption text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE job_adjustments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id bigint NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  created_by bigint REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE fuel_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  machine_id bigint NOT NULL REFERENCES machines(id),
  job_id bigint REFERENCES jobs(id),
  quantity_liters numeric(10, 2) NOT NULL CHECK (quantity_liters > 0),
  cost numeric(12, 2) NOT NULL CHECK (cost >= 0),
  logged_at timestamptz NOT NULL DEFAULT now(),
  notes text
);

CREATE TABLE tool_rentals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id),
  tool_item_id bigint NOT NULL REFERENCES tool_items(id),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'returned', 'cancelled')),
  CHECK (end_at > start_at)
);

CREATE TABLE work_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  machine_id bigint NOT NULL REFERENCES machines(id),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  due_meter numeric(12, 2) CHECK (due_meter >= 0),
  completed_at timestamptz,
  created_by bigint REFERENCES users(id)
);

CREATE TABLE spare_parts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  part_number text NOT NULL UNIQUE,
  name text NOT NULL,
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  unit_cost numeric(12, 2) NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE work_order_parts (
  work_order_id bigint NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  spare_part_id bigint NOT NULL REFERENCES spare_parts(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_cost numeric(12, 2) NOT NULL CHECK (unit_cost >= 0),
  PRIMARY KEY (work_order_id, spare_part_id)
);

CREATE TABLE invoices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id),
  invoice_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'partially_paid', 'paid', 'void')),
  issued_at timestamptz,
  due_at date,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax numeric(12, 2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total numeric(12, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  created_by bigint REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total = subtotal + tax)
);

CREATE TABLE invoice_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  job_id bigint REFERENCES jobs(id),
  tool_rental_id bigint REFERENCES tool_rentals(id),
  CHECK (job_id IS NULL OR tool_rental_id IS NULL)
);

CREATE UNIQUE INDEX invoice_lines_one_per_job ON invoice_lines(job_id) WHERE job_id IS NOT NULL;
CREATE UNIQUE INDEX invoice_lines_one_per_tool_rental ON invoice_lines(tool_rental_id) WHERE tool_rental_id IS NOT NULL;

CREATE TABLE payments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  farmer_id bigint NOT NULL REFERENCES farmers(id),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('cash', 'bank_transfer', 'upi', 'card', 'other')),
  reference text,
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by bigint REFERENCES users(id)
);

CREATE TABLE payment_allocations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id bigint NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  invoice_id bigint NOT NULL REFERENCES invoices(id),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  UNIQUE (payment_id, invoice_id)
);

CREATE TABLE pricing_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  machine_type_id bigint REFERENCES machine_types(id),
  village_id bigint REFERENCES villages(id),
  name text NOT NULL,
  hourly_rate numeric(12, 2) CHECK (hourly_rate >= 0),
  per_acre_rate numeric(12, 2) CHECK (per_acre_rate >= 0),
  minimum_hours numeric(8, 2) NOT NULL DEFAULT 0 CHECK (minimum_hours >= 0),
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  active boolean NOT NULL DEFAULT true,
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK (hourly_rate IS NOT NULL OR per_acre_rate IS NOT NULL)
);

CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint REFERENCES users(id) ON DELETE CASCADE,
  farmer_id bigint REFERENCES farmers(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'sms', 'email')),
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR farmer_id IS NOT NULL)
);

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint REFERENCES users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id bigint,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION prevent_locked_invoice_line_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_invoice_id bigint;
  invoice_status text;
BEGIN
  target_invoice_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
  SELECT status INTO invoice_status FROM invoices WHERE id = target_invoice_id FOR UPDATE;
  IF invoice_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Invoice lines can only be changed while the invoice is a draft' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.invoice_id <> NEW.invoice_id THEN
    SELECT status INTO invoice_status FROM invoices WHERE id = OLD.invoice_id FOR UPDATE;
    IF invoice_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'Invoice lines can only be changed while the invoice is a draft' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER invoice_lines_locked
BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines
FOR EACH ROW EXECUTE FUNCTION prevent_locked_invoice_line_change();

CREATE FUNCTION require_job_photo_for_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed')
     AND NOT EXISTS (SELECT 1 FROM job_photos WHERE job_id = NEW.id) THEN
    RAISE EXCEPTION 'A photo is required before a job can be confirmed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER jobs_require_photo
BEFORE INSERT OR UPDATE OF status ON jobs
FOR EACH ROW EXECUTE FUNCTION require_job_photo_for_confirmation();

CREATE VIEW farmer_dues AS
SELECT i.farmer_id, f.name AS farmer_name, i.id AS invoice_id, i.invoice_number,
       i.due_at, i.total,
       COALESCE(sum(pa.amount), 0)::numeric(12, 2) AS amount_paid,
       (i.total - COALESCE(sum(pa.amount), 0))::numeric(12, 2) AS amount_due
FROM invoices i
JOIN farmers f ON f.id = i.farmer_id
LEFT JOIN payment_allocations pa ON pa.invoice_id = i.id
WHERE i.status NOT IN ('draft', 'void')
GROUP BY i.id, f.name;

CREATE VIEW machine_performance AS
SELECT m.id AS machine_id, m.name AS machine_name,
       count(j.id) FILTER (WHERE j.status = 'completed')::int AS completed_jobs,
       COALESCE(sum(j.end_meter - j.start_meter) FILTER (WHERE j.status = 'completed'), 0)::numeric(12, 2) AS hours_used
FROM machines m
LEFT JOIN bookings b ON b.machine_id = m.id
LEFT JOIN jobs j ON j.booking_id = b.id
GROUP BY m.id, m.name;

CREATE VIEW service_due AS
SELECT wo.id AS work_order_id, wo.machine_id, m.name AS machine_name,
       wo.title, wo.status, wo.due_at, wo.due_meter, m.hour_meter,
       (wo.due_at IS NOT NULL AND wo.due_at <= CURRENT_DATE)
         OR (wo.due_meter IS NOT NULL AND wo.due_meter <= m.hour_meter) AS is_due
FROM work_orders wo
JOIN machines m ON m.id = wo.machine_id
WHERE wo.status IN ('open', 'in_progress');

CREATE VIEW operator_hours AS
SELECT o.id AS operator_id, o.name AS operator_name,
       COALESCE(sum(j.end_meter - j.start_meter) FILTER (WHERE j.status = 'completed'), 0)::numeric(12, 2) AS hours_worked,
       count(j.id) FILTER (WHERE j.status = 'completed')::int AS completed_jobs
FROM operators o
LEFT JOIN bookings b ON b.operator_id = o.id
LEFT JOIN jobs j ON j.booking_id = b.id
GROUP BY o.id, o.name;

CREATE VIEW village_revenue AS
SELECT v.id AS village_id, v.name AS village_name,
       COALESCE(sum(i.total), 0)::numeric(14, 2) AS invoiced_total,
       COALESCE(sum(paid.amount_paid), 0)::numeric(14, 2) AS paid_total
FROM villages v
LEFT JOIN farmers f ON f.village_id = v.id
LEFT JOIN invoices i ON i.farmer_id = f.id AND i.status NOT IN ('draft', 'void')
LEFT JOIN LATERAL (
  SELECT sum(pa.amount) AS amount_paid
  FROM payment_allocations pa
  WHERE pa.invoice_id = i.id
) paid ON true
GROUP BY v.id, v.name;