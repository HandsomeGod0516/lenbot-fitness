export interface Exercise {
  id: number
  position: number
  slot: number
  name: string
  target_sets: number | null
  target_reps: number | null
  notes: string | null
}
export interface Group { position: number; exercises: Exercise[] }
export interface MenuSummary {
  id: number
  name: string
  description: string | null
  created_by: number
  created_by_username: string
  created_at: string
  exercise_count: number
}
export interface MenuDetail { menu: MenuSummary; groups: Group[] }

export interface StatRow {
  exercise_name: string
  user_id: number
  username: string
  display_name: string | null
  day: string
  max_weight: string | null
  total_volume: string | null
  set_count: number
}
export interface MyLogRow {
  id: number
  performed_at: string
  menu_id: number | null
  menu_name: string | null
  notes: string | null
  set_count: number
}

// 取代 useAuth (我們沒在這個 sub-project 裡能直接用 portal-main 的 composables)
export interface Me { id: number; username: string; role: string }

export interface InProgressSet {
  id: number
  exerciseId: number
  exerciseName: string
  setNumber: number
  weightKg: number | null
  reps: number | null
}

export interface FeedRow {
  id: number
  user_id: number
  username: string
  display_name: string | null
  menu_id: number | null
  menu_name: string | null
  notes: string
  performed_at: string
  completed_at: string
  set_count: number
  total_volume: string | null
  exercise_count: number
}

export interface DaySetRow {
  log_id: number
  user_id: number
  username: string
  display_name: string | null
  set_number: number
  weight_kg: string | null
  reps: number | null
  exercise_name: string
  performed_at: string
}

export interface ChartUserSeries { userId: number; username: string; points: { day: string; value: number }[] }
export interface ChartData { exerciseName: string; series: ChartUserSeries[] }
