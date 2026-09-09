import type { Json } from '@/lib/persistence/game-repository';

export type Database = {
  public: {
    Tables: {
      game_rooms: {
        Row: {
          id: string; host_id: string; settings: Json; game_state: Json; state_version: number;
          status: string; last_activity_at: string; expires_at: string; ended_at: string | null;
          created_at: string; updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      game_players: {
        Row: {
          id: string; room_id: string; name: string; seat: number; status: string; connected: boolean;
          last_seen_at: string; buy_ins: number; total_buy_in: number; created_at: string; updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      game_commands: { Row: never; Insert: never; Update: never; Relationships: [] };
      game_action_events: {
        Row: { id: number; room_id: string; hand_number: number; sequence: number; state_version: number; event: Json; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      game_hands: {
        Row: { id: number; room_id: string; hand_number: number; summary: Json; settled_at: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_room: {
        Args: { p_room_id: string; p_name: string; p_participant_id: string; p_settings: Json; p_initial_state: Json };
        Returns: Json;
      };
      join_room: { Args: { p_room_id: string; p_name: string; p_participant_id: string }; Returns: Json };
      commit_game_command: {
        Args: {
          p_room_id: string; p_expected_version: number; p_command_id: string; p_command_type: string;
          p_player_id: string; p_next_state: Json; p_events: Json;
        };
        Returns: Json;
      };
      undo_last_command: {
        Args: { p_room_id: string; p_expected_version: number; p_command_id: string; p_player_id: string };
        Returns: Json;
      };
      set_participant_presence: {
        Args: { p_room_id: string; p_participant_id: string; p_connected: boolean };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
