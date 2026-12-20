export interface AuthUser {
  user_id: string;
  user_name: string;
  role: 'owner' | 'manager' | 'operator' | 'finance' | 'farmer';
  access_token: string;
  must_change_password?: boolean;
}

export interface Village {
  id: string;
  name: string;
  district: string;
  travel_minutes_from_hub: number;
}

export interface Field {
  id: string;
  farmer_id: string;
  label: string;
  area_acres: string;
  original_area: string;
  original_unit: string;
  crop?: string;
}

export interface Farmer {
  id: string;
  name: string;
  phone: string;
  village_id: string;
  preferred_language: string;
  fields: Field[];
}

export interface EquipmentType {
  id: string;
  name: string;
  billing_basis: string;
  default_rate: string;
  is_small_tool: boolean;
}

export interface Equipment {
  id: string;
  asset_code: string;
  name: string;
  brand?: string | null;
  model_name?: string | null;
  purchase_date?: string | null;
  purchase_cost?: string | null;
  condition?: string;
  status: string;
  hour_meter: string;
  next_service_hour: string;
  equipment_type_id: string;
  equipment_type_name: string;
  billing_basis: string;
  default_rate: string;
  is_small_tool: boolean;
}

export interface Operator {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  availability_status: string;
  hourly_wage?: string;
  assigned_equipment_id?: string | null;
  assigned_equipment_label?: string | null;
  total_hours?: string;
  salary_paid?: string;
  salary_pending?: string;
}

export interface Enquiry {
  id: string;
  farmer_id: string;
  field_id: string;
  source: string;
  requested_type_id: string;
  requested_start: string;
  crop?: string;
  notes?: string;
  status: string;
  lost_reason?: string;
  created_at: string;
}

export interface Booking {
  id: string;
  farmer_id: string;
  field_id: string;
  equipment_type_id: string;
  equipment_id?: string;
  operator_id?: string;
  start_at: string;
  end_at: string;
  travel_buffer_minutes: number;
  status: string;
  queue_position?: number;
  quoted_rate: string;
  billing_basis: string;
  group_booking_code?: string;
  priority_reason?: string;
  advance_amount?: string;
  advance_method?: string | null;
  advance_status?: string;
}

export interface Job {
  id: string;
  booking_id: string;
  actual_start?: string;
  actual_end?: string;
  start_meter?: string;
  end_meter?: string;
  measured_area_acres?: string;
  waiting_minutes?: number;
  farmer_confirmed_at?: string;
  disputed_area_acres?: string;
  dispute_reason?: string;
  dispute_status?: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  job_id: string;
  farmer_id: string;
  subtotal: string;
  discount_amount: string;
  total_amount: string;
  paid_amount: string;
  status: string;
  issued_at: string;
}

export interface ToolLoan {
  id: string;
  equipment_id: string;
  farmer_id: string;
  issued_at: string;
  due_at: string;
  returned_at?: string;
  deposit_amount: string;
  daily_rate: string;
  status: string;
  settlement?: {
    rental_charge: string;
    late_fee: string;
    damage_deduction: string;
    refund_amount: string;
  };
}

export interface SparePart {
  id: string;
  name: string;
  sku: string;
  stock_qty: number;
  reorder_level: number;
  unit_cost: string;
  low_stock: boolean;
}

export interface MaintenanceRecord {
  id: string;
  equipment_id: string;
  service_hour: string;
  description: string;
  cost: string;
  mechanic_name?: string;
  status: string;
  opened_at: string;
  completed_at?: string;
}

export interface NotificationItem {
  id: string;
  recipient_phone: string;
  message_hi: string;
  message_en: string;
  status: string;
  created_at: string;
}

export interface OverviewReport {
  total_revenue: string;
  total_collected: string;
  outstanding_dues: string;
  total_running_cost: string;
  total_fuel_cost: string;
  total_maintenance_cost: string;
  total_operator_pay: string;
  pending_enquiries: number;
  active_bookings: number;
  available_equipment: number;
  total_equipment: number;
  maintenance_due_count: number;
  village_dues: { village: string; due_amount: string }[];
  machine_performance: {
    asset_code: string;
    name: string;
    status: string;
    hour_meter: string;
    bookings_count: number;
    fuel_cost: string;
    maintenance_cost: string;
    total_cost: string;
  }[];
  operator_payroll: { operator: string; hours: string; payable: string }[];
  subsidy_claims: { id: string; equipment_id: string; claim_percent: string; claim_amount: string; status: string }[];
}
