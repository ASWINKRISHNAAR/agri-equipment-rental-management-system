export interface AuthUser {
  user_id: string;
  user_name: string;
  role: 'owner' | 'manager' | 'operator' | 'finance';
  access_token: string;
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
}

export interface Job {
  id: string;
  booking_id: string;
  actual_start?: string;
  actual_end?: string;
  start_meter?: string;
  end_meter?: string;
  measured_area_acres?: string;
  farmer_confirmed_at?: string;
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

export interface OverviewReport {
  total_revenue: string;
  total_collected: string;
  outstanding_dues: string;
  total_running_cost: string;
  pending_enquiries: number;
  active_bookings: number;
  available_equipment: number;
  total_equipment: number;
  village_dues: { village: string; due_amount: string }[];
}
