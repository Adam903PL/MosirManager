
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "access_credentials": {
                  Row: {
                    "created_at": string,"entry_id": string | null,"facility_id": string,"id": string,"kind": Database["public"]['Enums']["credential_kind"],"pin": string,"qr_token": string,"revoked_at": string | null,"series_id": string | null,"valid_from": string,"valid_to": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entry_id"?: string | null,"facility_id": string,"id"?: string,"kind": Database["public"]['Enums']["credential_kind"],"pin": string,"qr_token"?: string,"revoked_at"?: string | null,"series_id"?: string | null,"valid_from": string,"valid_to": string
                  }
                  Update: {
                    "created_at"?: string,"entry_id"?: string | null,"facility_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["credential_kind"],"pin"?: string,"qr_token"?: string,"revoked_at"?: string | null,"series_id"?: string | null,"valid_from"?: string,"valid_to"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_credentials_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "calendar_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "access_credentials_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "access_credentials_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "reservation_series"
      referencedColumns: ["id"]
    }
                  ]
                },"access_paths": {
                  Row: {
                    "device_id": string,"facility_id": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "device_id": string,"facility_id": string,"position": number
                  }
                  Update: {
                    "device_id"?: string,"facility_id"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_paths_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "access_paths_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_invitations": {
                  Row: {
                    "created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"school_id": string,"status": Database["public"]['Enums']["invitation_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"expires_at": string,"id"?: string,"invited_by"?: string | null,"school_id": string,"status"?: Database["public"]['Enums']["invitation_status"]
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"school_id"?: string,"status"?: Database["public"]['Enums']["invitation_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admin_invitations_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    }
                  ]
                },"alerts": {
                  Row: {
                    "created_at": string,"device_id": string | null,"event_id": number | null,"facility_id": string,"id": string,"status": Database["public"]['Enums']["alert_status"],"type": Database["public"]['Enums']["event_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_id"?: string | null,"event_id"?: number | null,"facility_id": string,"id"?: string,"status"?: Database["public"]['Enums']["alert_status"],"type": Database["public"]['Enums']["event_type"]
                  }
                  Update: {
                    "created_at"?: string,"device_id"?: string | null,"event_id"?: number | null,"facility_id"?: string,"id"?: string,"status"?: Database["public"]['Enums']["alert_status"],"type"?: Database["public"]['Enums']["event_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "alerts_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alerts_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alerts_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"at": string,"id": number,"payload": NonNullable<Json>,"recorded_at": string,"target_id": string | null,"target_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"at"?: string,"id"?: never,"payload"?: NonNullable<Json>,"recorded_at"?: string,"target_id"?: string | null,"target_type"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"at"?: string,"id"?: never,"payload"?: NonNullable<Json>,"recorded_at"?: string,"target_id"?: string | null,"target_type"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_entries": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_at": string | null,"facility_id": string,"id": string,"kind": Database["public"]['Enums']["entry_kind"],"organizer_id": string | null,"people_count": number | null,"period": unknown,"reason": string | null,"series_id": string | null,"status": Database["public"]['Enums']["entry_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"facility_id": string,"id"?: string,"kind": Database["public"]['Enums']["entry_kind"],"organizer_id"?: string | null,"people_count"?: number | null,"period": unknown,"reason"?: string | null,"series_id"?: string | null,"status": Database["public"]['Enums']["entry_status"]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"facility_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["entry_kind"],"organizer_id"?: string | null,"people_count"?: number | null,"period"?: unknown,"reason"?: string | null,"series_id"?: string | null,"status"?: Database["public"]['Enums']["entry_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_entries_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_entries_organizer_id_fkey"
      columns: ["organizer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_entries_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "reservation_series"
      referencedColumns: ["id"]
    }
                  ]
                },"device_secrets": {
                  Row: {
                    "device_id": string,"secret": string
                  }
                  ComputedFields: never
                  Insert: {
                    "device_id": string,"secret"?: string
                  }
                  Update: {
                    "device_id"?: string,"secret"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_secrets_device_id_fkey"
      columns: ["device_id"]
isOneToOne: true
      referencedRelation: "devices"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "battery_pct": number | null,"created_at": string,"facility_id": string,"id": string,"kind": Database["public"]['Enums']["device_kind"],"name": string,"online": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "battery_pct"?: number | null,"created_at"?: string,"facility_id": string,"id"?: string,"kind": Database["public"]['Enums']["device_kind"],"name": string,"online"?: boolean
                  }
                  Update: {
                    "battery_pct"?: number | null,"created_at"?: string,"facility_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["device_kind"],"name"?: string,"online"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "actor_id": string | null,"at": string,"device_id": string | null,"entry_id": string | null,"facility_id": string | null,"id": number,"payload": NonNullable<Json>,"recorded_at": string,"type": Database["public"]['Enums']["event_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"device_id"?: string | null,"entry_id"?: string | null,"facility_id"?: string | null,"id"?: never,"payload"?: NonNullable<Json>,"recorded_at"?: string,"type": Database["public"]['Enums']["event_type"]
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"device_id"?: string | null,"entry_id"?: string | null,"facility_id"?: string | null,"id"?: never,"payload"?: NonNullable<Json>,"recorded_at"?: string,"type"?: Database["public"]['Enums']["event_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "calendar_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"facilities": {
                  Row: {
                    "access_mode": Database["public"]['Enums']["access_mode"],"capacity": number,"description": string | null,"has_locker_room": boolean,"id": string,"name": string,"price_per_hour_pln": number,"school_id": string,"type": Database["public"]['Enums']["facility_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "access_mode": Database["public"]['Enums']["access_mode"],"capacity": number,"description"?: string | null,"has_locker_room"?: boolean,"id"?: string,"name": string,"price_per_hour_pln": number,"school_id": string,"type": Database["public"]['Enums']["facility_type"]
                  }
                  Update: {
                    "access_mode"?: Database["public"]['Enums']["access_mode"],"capacity"?: number,"description"?: string | null,"has_locker_room"?: boolean,"id"?: string,"name"?: string,"price_per_hour_pln"?: number,"school_id"?: string,"type"?: Database["public"]['Enums']["facility_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "facilities_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"entry_id": string | null,"id": string,"read_at": string | null,"recorded_at": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"entry_id"?: string | null,"id"?: string,"read_at"?: string | null,"recorded_at"?: string,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"entry_id"?: string | null,"id"?: string,"read_at"?: string | null,"recorded_at"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "calendar_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"operator_hours": {
                  Row: {
                    "close_time": string,"facility_id": string,"open_time": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "close_time": string,"facility_id": string,"open_time": string,"weekday": number
                  }
                  Update: {
                    "close_time"?: string,"facility_id"?: string,"open_time"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_hours_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_pln": number,"created_at": string,"entry_id": string | null,"id": string,"paid_at": string | null,"provider_tx_id": string | null,"series_id": string | null,"status": Database["public"]['Enums']["payment_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_pln": number,"created_at"?: string,"entry_id"?: string | null,"id"?: string,"paid_at"?: string | null,"provider_tx_id"?: string | null,"series_id"?: string | null,"status"?: Database["public"]['Enums']["payment_status"]
                  }
                  Update: {
                    "amount_pln"?: number,"created_at"?: string,"entry_id"?: string | null,"id"?: string,"paid_at"?: string | null,"provider_tx_id"?: string | null,"series_id"?: string | null,"status"?: Database["public"]['Enums']["payment_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "calendar_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "reservation_series"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "blocked_at": string | null,"created_at": string,"display_name": string | null,"id": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"id": string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "blocked_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    
                  ]
                },"reservation_series": {
                  Row: {
                    "created_at": string,"end_time": string,"facility_id": string,"from_date": string,"id": string,"organizer_id": string,"people_count": number,"start_time": string,"to_date": string,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_time": string,"facility_id": string,"from_date": string,"id"?: string,"organizer_id": string,"people_count": number,"start_time": string,"to_date": string,"weekdays": (number)[]
                  }
                  Update: {
                    "created_at"?: string,"end_time"?: string,"facility_id"?: string,"from_date"?: string,"id"?: string,"organizer_id"?: string,"people_count"?: number,"start_time"?: string,"to_date"?: string,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reservation_series_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reservation_series_organizer_id_fkey"
      columns: ["organizer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"school_admins": {
                  Row: {
                    "school_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "school_id": string,"user_id": string
                  }
                  Update: {
                    "school_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "school_admins_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "school_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"school_timetable": {
                  Row: {
                    "end_time": string,"facility_id": string,"id": string,"reason": string,"start_time": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "end_time": string,"facility_id": string,"id"?: string,"reason"?: string,"start_time": string,"weekday": number
                  }
                  Update: {
                    "end_time"?: string,"facility_id"?: string,"id"?: string,"reason"?: string,"start_time"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "school_timetable_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"schools": {
                  Row: {
                    "address": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "address"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"service_tasks": {
                  Row: {
                    "alert_id": string | null,"created_at": string,"description": string,"device_id": string | null,"facility_id": string,"id": string,"status": Database["public"]['Enums']["task_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_id"?: string | null,"created_at"?: string,"description": string,"device_id"?: string | null,"facility_id": string,"id"?: string,"status"?: Database["public"]['Enums']["task_status"]
                  }
                  Update: {
                    "alert_id"?: string | null,"created_at"?: string,"description"?: string,"device_id"?: string | null,"facility_id"?: string,"id"?: string,"status"?: Database["public"]['Enums']["task_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_tasks_alert_id_fkey"
      columns: ["alert_id"]
isOneToOne: false
      referencedRelation: "alerts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_tasks_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_tasks_facility_id_fkey"
      columns: ["facility_id"]
isOneToOne: false
      referencedRelation: "facilities"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "key": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"wallet_transactions": {
                  Row: {
                    "amount_pln": number,"created_at": string,"id": string,"kind": Database["public"]['Enums']["wallet_tx_kind"],"payment_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_pln": number,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["wallet_tx_kind"],"payment_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "amount_pln"?: number,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["wallet_tx_kind"],"payment_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wallet_transactions_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wallet_transactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_operator_block":
{ Args: { "p_end": string,"p_facility_id": string,"p_reason": string,"p_start": string }; Returns: {
              "block_id": string,"displaced": number
            }[]
                           },
"add_school_block":
{ Args: { "p_emergency"?: boolean,"p_end": string,"p_facility_id": string,"p_reason": string,"p_start": string }; Returns: {
              "block_id": string,"displaced": number
            }[]
                           },
"app_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"apply_admin_invitation":
{ Args: { "p_email": string,"p_user_id": string }; Returns: undefined
                           },
"assert_bookable":
{ Args: { "p_end": string,"p_facility_id": string,"p_start": string }; Returns: undefined
                           },
"assert_lesson_override":
{ Args: { "p_action": string,"p_during_lesson": boolean,"p_emergency": boolean,"p_reason": string }; Returns: undefined
                           },
"assert_super_admin":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"assign_school_admin":
{ Args: { "p_replace"?: boolean,"p_school_id": string,"p_user_id": string }; Returns: undefined
                           },
"block_school_admin":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"cancel_reservation":
{ Args: { "p_entry_id": string }; Returns: Database["public"]['Enums']["entry_status"]
                           },
"complete_service_task":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"confirm_payment":
{ Args: { "p_payment_id": string,"p_provider_tx_id": string }; Returns: {
              "entry_id": string,"payment_status": Database["public"]['Enums']["payment_status"]
            }[]
                           },
"create_admin_invitation":
{ Args: { "p_email": string,"p_school_id": string }; Returns: {
              "existing_user": boolean,"invitation_id": string
            }[]
                           },
"create_reservation":
{ Args: { "p_facility_id": string,"p_hours": number,"p_people": number,"p_start": string }; Returns: {
              "amount_pln": number,"entry_id": string,"expires_at": string,"payment_id": string,"server_now": string
            }[]
                           },
"demo_payments_enabled":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"displace_reservations":
{ Args: { "p_actor_id": string,"p_facility_id": string,"p_period": unknown,"p_reason": string }; Returns: number
                           },
"expire_pending":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"extend_school_timetable":
{ Args: { "p_days"?: number }; Returns: number
                           },
"generate_pin":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_availability":
{ Args: { "p_facility_id": string,"p_from": string,"p_to": string }; Returns: {
              "slot_end": string,"slot_start": string
            }[]
                           },
"is_facility_admin":
{ Args: { "p_facility_id": string }; Returns: boolean
                           },
"is_school_admin":
{ Args: { "p_school_id": string }; Returns: boolean
                           },
"is_super_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_credential":
{ Args: { "p_entry_id": string,"p_facility_id": string,"p_kind": Database["public"]['Enums']["credential_kind"],"p_valid_from": string,"p_valid_to": string }; Returns: string
                           },
"issue_service_code":
{ Args: { "p_emergency"?: boolean,"p_facility_id": string,"p_minutes"?: number,"p_reason"?: string }; Returns: {
              "credential_id": string,"pin": string,"qr_token": string,"valid_to": string
            }[]
                           },
"list_school_admins":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"email": string,"school_ids": (string)[],"school_names": (string)[],"status": string,"user_id": string
            }[]
                           },
"list_wallets":
{ Args: Record<PropertyKey, never>; Returns: {
              "balance_pln": number,"display_name": string,"email": string,"last_tx_at": string,"user_id": string
            }[]
                           },
"pay_reservation":
{ Args: { "p_payment_id": string,"p_source"?: string }; Returns: {
              "entry_id": string,"payment_status": Database["public"]['Enums']["payment_status"]
            }[]
                           },
"pilot_report":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "booked_hours": number,"cancelled_reservations": number,"entries": number,"expired_reservations": number,"facility_id": string,"facility_name": string,"facility_type": string,"incidents": number,"offered_hours": number,"paid_reservations": number,"revenue_pln": number,"school_id": string,"school_name": string,"utilization_pct": number
            }[]
                           },
"preview_school_block":
{ Args: { "p_end": string,"p_facility_id": string,"p_start": string }; Returns: {
              "ends_at": string,"entry_id": string,"people_count": number,"starts_at": string,"status": Database["public"]['Enums']["entry_status"]
            }[]
                           },
"purge_old_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"remote_open":
{ Args: { "p_device_id": string,"p_emergency"?: boolean,"p_reason"?: string }; Returns: number
                           },
"remove_school_block":
{ Args: { "p_block_id": string }; Returns: undefined
                           },
"report_device_status":
{ Args: { "p_battery_pct": number,"p_device_id": string,"p_device_secret": string,"p_online": boolean }; Returns: {
              "alert_id": string,"alert_type": Database["public"]['Enums']["event_type"]
            }[]
                           },
"resolve_conflict":
{ Args: { "p_entry_id": string,"p_new_start"?: string }; Returns: Database["public"]['Enums']["entry_status"]
                           },
"run_light_automation":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"school_time_overlaps":
{ Args: { "p_facility_id": string,"p_period": unknown }; Returns: boolean
                           },
"set_alert_status":
{ Args: { "p_alert_id": string,"p_status": Database["public"]['Enums']["alert_status"] }; Returns: Database["public"]['Enums']["alert_status"]
                           },
"set_demo_time":
{ Args: { "p_offset": string }; Returns: string
                           },
"top_up_wallet":
{ Args: { "p_amount_pln": number }; Returns: number
                           },
"validate_access":
{ Args: { "p_code": string,"p_device_id": string,"p_device_secret": string }; Returns: {
              "granted": boolean,"reason": string
            }[]
                           },
"wallet_balance":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            "access_mode": "SELF_SERVICE"|"SELF_SERVICE_PATH"|"STAFFED","alert_status": "OPEN"|"ACK"|"RESOLVED","app_role": "user"|"school_admin"|"super_admin","credential_kind": "BOOKING"|"SERIES"|"SERVICE","device_kind": "PADLOCK"|"DOOR_READER"|"TURNSTILE"|"ALARM_ZONE"|"LIGHT"|"INTERCOM","entry_kind": "SCHOOL_BLOCK"|"OPERATOR_BLOCK"|"RESERVATION","entry_status": "ACTIVE"|"PENDING"|"PAID"|"EXPIRED"|"CANCELLED"|"TO_RESCHEDULE"|"REFUNDED","event_type": "OPEN_OK"|"OPEN_DENIED"|"WRONG_CODE"|"ALERT_BRUTE_FORCE"|"ALERT_BATTERY"|"ALERT_OFFLINE"|"REMOTE_OPEN"|"SERVICE_CODE"|"LIGHT_ON"|"LIGHT_OFF"|"INTERCOM_CALL"|"BLOCK_CONFLICT","facility_type": "orlik"|"hall"|"pool","invitation_status": "pending"|"accepted"|"revoked","payment_status": "PENDING"|"PAID"|"EXPIRED"|"REFUNDED","task_status": "TODO"|"DONE","wallet_tx_kind": "TOP_UP"|"PAYMENT"|"REFUND"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "access_mode": ["SELF_SERVICE", "SELF_SERVICE_PATH", "STAFFED"],"alert_status": ["OPEN", "ACK", "RESOLVED"],"app_role": ["user", "school_admin", "super_admin"],"credential_kind": ["BOOKING", "SERIES", "SERVICE"],"device_kind": ["PADLOCK", "DOOR_READER", "TURNSTILE", "ALARM_ZONE", "LIGHT", "INTERCOM"],"entry_kind": ["SCHOOL_BLOCK", "OPERATOR_BLOCK", "RESERVATION"],"entry_status": ["ACTIVE", "PENDING", "PAID", "EXPIRED", "CANCELLED", "TO_RESCHEDULE", "REFUNDED"],"event_type": ["OPEN_OK", "OPEN_DENIED", "WRONG_CODE", "ALERT_BRUTE_FORCE", "ALERT_BATTERY", "ALERT_OFFLINE", "REMOTE_OPEN", "SERVICE_CODE", "LIGHT_ON", "LIGHT_OFF", "INTERCOM_CALL", "BLOCK_CONFLICT"],"facility_type": ["orlik", "hall", "pool"],"invitation_status": ["pending", "accepted", "revoked"],"payment_status": ["PENDING", "PAID", "EXPIRED", "REFUNDED"],"task_status": ["TODO", "DONE"],"wallet_tx_kind": ["TOP_UP", "PAYMENT", "REFUND"]
          }
        }
} as const
