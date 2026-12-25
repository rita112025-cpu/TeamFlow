// =============================================================================
// Supabase 資料庫型別
// -----------------------------------------------------------------------------
// 依 supabase/migrations 手寫，格式與 `supabase gen types typescript` 輸出一致。
// 資料庫啟動後可執行 `npm run db:types` 以自動產生的版本覆蓋本檔（內容應等價）。
// Relationships 讓 supabase-js 能推斷 select("*, assignee:profiles(*)") 等 join 型別。
// =============================================================================

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel<Name extends string, Col extends string, Ref extends string, OneToOne extends boolean = false> = {
  foreignKeyName: Name;
  columns: [Col];
  isOneToOne: OneToOne;
  referencedRelation: Ref;
  referencedColumns: ["id"];
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          locale: "zh-TW" | "en";
          theme: "light" | "dark" | "system";
          is_platform_admin: boolean;
          is_disabled: boolean;
          last_workspace_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          avatar_url?: string | null;
          locale?: "zh-TW" | "en";
          theme?: "light" | "dark" | "system";
          is_platform_admin?: boolean;
          is_disabled?: boolean;
          last_workspace_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
          avatar_url?: string | null;
          locale?: "zh-TW" | "en";
          theme?: "light" | "dark" | "system";
          is_platform_admin?: boolean;
          is_disabled?: boolean;
          last_workspace_id?: string | null;
        };
        Relationships: [Rel<"profiles_last_workspace_fk", "last_workspace_id", "workspaces">];
      };
      plan_limits: {
        Row: {
          plan: Database["public"]["Enums"]["plan_tier"];
          max_projects: number | null;
          max_members: number | null;
          max_storage_mb: number | null;
        };
        Insert: {
          plan: Database["public"]["Enums"]["plan_tier"];
          max_projects?: number | null;
          max_members?: number | null;
          max_storage_mb?: number | null;
        };
        Update: {
          max_projects?: number | null;
          max_members?: number | null;
          max_storage_mb?: number | null;
        };
        Relationships: [];
      };
      workspaces: {
        Row: {
          id: string;
          name: string;
          slug: string;
          logo_url: string | null;
          owner_id: string;
          plan: Database["public"]["Enums"]["plan_tier"];
          task_seq: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          logo_url?: string | null;
          owner_id: string;
          plan?: Database["public"]["Enums"]["plan_tier"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          logo_url?: string | null;
          owner_id?: string;
          plan?: Database["public"]["Enums"]["plan_tier"];
        };
        Relationships: [Rel<"workspaces_owner_id_fkey", "owner_id", "profiles">];
      };
      workspace_members: {
        Row: {
          workspace_id: string;
          user_id: string;
          role: Database["public"]["Enums"]["workspace_role"];
          joined_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          role?: Database["public"]["Enums"]["workspace_role"];
          joined_at?: string;
        };
        Update: {
          role?: Database["public"]["Enums"]["workspace_role"];
        };
        Relationships: [
          Rel<"workspace_members_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"workspace_members_user_id_fkey", "user_id", "profiles">,
        ];
      };
      workspace_invitations: {
        Row: {
          id: string;
          workspace_id: string;
          email: string | null;
          role: Database["public"]["Enums"]["workspace_role"];
          token: string;
          invited_by: string | null;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          email?: string | null;
          role?: Database["public"]["Enums"]["workspace_role"];
          token?: string;
          invited_by?: string | null;
          expires_at?: string;
          created_at?: string;
        };
        Update: {
          revoked_at?: string | null;
        };
        Relationships: [
          Rel<"workspace_invitations_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"workspace_invitations_invited_by_fkey", "invited_by", "profiles">,
          Rel<"workspace_invitations_accepted_by_fkey", "accepted_by", "profiles">,
        ];
      };
      subscriptions: {
        Row: {
          id: string;
          workspace_id: string;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          stripe_price_id: string | null;
          plan: Database["public"]["Enums"]["plan_tier"];
          interval: Database["public"]["Enums"]["billing_interval"] | null;
          status: Database["public"]["Enums"]["subscription_status"];
          current_period_start: string | null;
          current_period_end: string | null;
          cancel_at_period_end: boolean;
          canceled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_price_id?: string | null;
          plan?: Database["public"]["Enums"]["plan_tier"];
          interval?: Database["public"]["Enums"]["billing_interval"] | null;
          status?: Database["public"]["Enums"]["subscription_status"];
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
          canceled_at?: string | null;
        };
        Update: {
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_price_id?: string | null;
          plan?: Database["public"]["Enums"]["plan_tier"];
          interval?: Database["public"]["Enums"]["billing_interval"] | null;
          status?: Database["public"]["Enums"]["subscription_status"];
          current_period_start?: string | null;
          current_period_end?: string | null;
          cancel_at_period_end?: boolean;
          canceled_at?: string | null;
        };
        Relationships: [Rel<"subscriptions_workspace_id_fkey", "workspace_id", "workspaces", true>];
      };
      stripe_unmatched_events: {
        Row: { event_id: string; type: string; customer_id: string | null; subscription_id: string | null; created_at: string };
        Insert: { event_id: string; type: string; customer_id?: string | null; subscription_id?: string | null };
        Update: Record<string, never>;
        Relationships: [];
      };
      stripe_events: {
        Row: { id: string; type: string; processed_at: string };
        Insert: { id: string; type: string; processed_at?: string };
        Update: { type?: string; processed_at?: string };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          workspace_id: string;
          name: string;
          description: string | null;
          color: string;
          icon: string | null;
          key: string;
          status: Database["public"]["Enums"]["project_status"];
          position: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          name: string;
          description?: string | null;
          color?: string;
          icon?: string | null;
          key?: string;
          status?: Database["public"]["Enums"]["project_status"];
          position?: number;
        };
        Update: {
          name?: string;
          description?: string | null;
          color?: string;
          icon?: string | null;
          key?: string;
          status?: Database["public"]["Enums"]["project_status"];
          position?: number;
        };
        Relationships: [
          Rel<"projects_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"projects_created_by_fkey", "created_by", "profiles">,
        ];
      };
      task_statuses: {
        Row: {
          id: string;
          project_id: string;
          workspace_id: string;
          name: string;
          color: string;
          category: Database["public"]["Enums"]["status_category"];
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          // 由 trigger 從專案帶入，前端可省略
          workspace_id?: string;
          name: string;
          color?: string;
          category?: Database["public"]["Enums"]["status_category"];
          position?: number;
        };
        Update: {
          name?: string;
          color?: string;
          category?: Database["public"]["Enums"]["status_category"];
          position?: number;
        };
        Relationships: [
          Rel<"task_statuses_project_id_fkey", "project_id", "projects">,
          Rel<"task_statuses_workspace_id_fkey", "workspace_id", "workspaces">,
        ];
      };
      tasks: {
        Row: {
          id: string;
          workspace_id: string;
          project_id: string;
          status_id: string;
          parent_id: string | null;
          number: number;
          title: string;
          description: string;
          priority: Database["public"]["Enums"]["task_priority"];
          assignee_id: string | null;
          start_date: string | null;
          due_date: string | null;
          position: number;
          completed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          search_vector: unknown;
        };
        Insert: {
          id?: string;
          // 由 trigger 從專案帶入，前端可省略
          workspace_id?: string;
          project_id: string;
          status_id: string;
          parent_id?: string | null;
          title: string;
          description?: string;
          priority?: Database["public"]["Enums"]["task_priority"];
          assignee_id?: string | null;
          start_date?: string | null;
          due_date?: string | null;
          position?: number;
        };
        Update: {
          project_id?: string;
          status_id?: string;
          parent_id?: string | null;
          title?: string;
          description?: string;
          priority?: Database["public"]["Enums"]["task_priority"];
          assignee_id?: string | null;
          start_date?: string | null;
          due_date?: string | null;
          position?: number;
        };
        Relationships: [
          Rel<"tasks_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"tasks_project_id_fkey", "project_id", "projects">,
          Rel<"tasks_status_id_fkey", "status_id", "task_statuses">,
          Rel<"tasks_parent_id_fkey", "parent_id", "tasks">,
          Rel<"tasks_assignee_id_fkey", "assignee_id", "profiles">,
          Rel<"tasks_created_by_fkey", "created_by", "profiles">,
        ];
      };
      labels: {
        Row: { id: string; workspace_id: string; name: string; color: string; created_at: string };
        Insert: { id?: string; workspace_id: string; name: string; color?: string };
        Update: { name?: string; color?: string };
        Relationships: [Rel<"labels_workspace_id_fkey", "workspace_id", "workspaces">];
      };
      task_labels: {
        Row: { task_id: string; label_id: string; workspace_id: string };
        Insert: { task_id: string; label_id: string; workspace_id?: string };
        Update: Record<string, never>;
        Relationships: [
          Rel<"task_labels_task_id_fkey", "task_id", "tasks">,
          Rel<"task_labels_label_id_fkey", "label_id", "labels">,
          Rel<"task_labels_workspace_id_fkey", "workspace_id", "workspaces">,
        ];
      };
      comments: {
        Row: {
          id: string;
          workspace_id: string;
          task_id: string;
          author_id: string | null;
          body: string;
          mentioned_user_ids: string[];
          edited_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string;
          task_id: string;
          author_id?: string | null;
          body: string;
          mentioned_user_ids?: string[];
        };
        Update: {
          body?: string;
          mentioned_user_ids?: string[];
        };
        Relationships: [
          Rel<"comments_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"comments_task_id_fkey", "task_id", "tasks">,
          Rel<"comments_author_id_fkey", "author_id", "profiles">,
        ];
      };
      attachments: {
        Row: {
          id: string;
          workspace_id: string;
          task_id: string;
          uploaded_by: string | null;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string;
          task_id: string;
          uploaded_by?: string | null;
          storage_path: string;
          file_name: string;
          mime_type?: string;
          size_bytes: number;
        };
        Update: Record<string, never>;
        Relationships: [
          Rel<"attachments_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"attachments_task_id_fkey", "task_id", "tasks">,
          Rel<"attachments_uploaded_by_fkey", "uploaded_by", "profiles">,
        ];
      };
      docs: {
        Row: {
          id: string;
          workspace_id: string;
          project_id: string | null;
          parent_id: string | null;
          title: string;
          icon: string | null;
          content: string;
          position: number;
          is_archived: boolean;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
          search_vector: unknown;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          project_id?: string | null;
          parent_id?: string | null;
          title?: string;
          icon?: string | null;
          content?: string;
          position?: number;
          is_archived?: boolean;
        };
        Update: {
          project_id?: string | null;
          parent_id?: string | null;
          title?: string;
          icon?: string | null;
          content?: string;
          position?: number;
          is_archived?: boolean;
        };
        Relationships: [
          Rel<"docs_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"docs_project_id_fkey", "project_id", "projects">,
          Rel<"docs_parent_id_fkey", "parent_id", "docs">,
          Rel<"docs_created_by_fkey", "created_by", "profiles">,
          Rel<"docs_updated_by_fkey", "updated_by", "profiles">,
        ];
      };
      doc_task_links: {
        Row: { doc_id: string; task_id: string; workspace_id: string; created_by: string | null; created_at: string };
        Insert: { doc_id: string; task_id: string; workspace_id?: string };
        Update: Record<string, never>;
        Relationships: [
          Rel<"doc_task_links_doc_id_fkey", "doc_id", "docs">,
          Rel<"doc_task_links_task_id_fkey", "task_id", "tasks">,
          Rel<"doc_task_links_workspace_id_fkey", "workspace_id", "workspaces">,
        ];
      };
      activities: {
        Row: {
          id: number;
          workspace_id: string;
          project_id: string | null;
          task_id: string | null;
          doc_id: string | null;
          actor_id: string | null;
          action: string;
          metadata: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          Rel<"activities_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"activities_project_id_fkey", "project_id", "projects">,
          Rel<"activities_task_id_fkey", "task_id", "tasks">,
          Rel<"activities_doc_id_fkey", "doc_id", "docs">,
          Rel<"activities_actor_id_fkey", "actor_id", "profiles">,
        ];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          workspace_id: string;
          actor_id: string | null;
          type: Database["public"]["Enums"]["notification_type"];
          task_id: string | null;
          doc_id: string | null;
          comment_id: string | null;
          payload: Json;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          workspace_id: string;
          actor_id?: string | null;
          type: Database["public"]["Enums"]["notification_type"];
          task_id?: string | null;
          doc_id?: string | null;
          comment_id?: string | null;
          payload?: Json;
        };
        Update: { read_at?: string | null };
        Relationships: [
          Rel<"notifications_user_id_fkey", "user_id", "profiles">,
          Rel<"notifications_workspace_id_fkey", "workspace_id", "workspaces">,
          Rel<"notifications_actor_id_fkey", "actor_id", "profiles">,
          Rel<"notifications_task_id_fkey", "task_id", "tasks">,
          Rel<"notifications_doc_id_fkey", "doc_id", "docs">,
          Rel<"notifications_comment_id_fkey", "comment_id", "comments">,
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      get_invitation_preview: {
        Args: { p_token: string };
        Returns: {
          workspace_name: string;
          workspace_slug: string;
          workspace_logo: string | null;
          inviter_name: string | null;
          role: Database["public"]["Enums"]["workspace_role"];
          email: string | null;
          status: "valid" | "expired" | "revoked" | "used";
        }[];
      };
      transfer_workspace_ownership: {
        Args: { p_workspace_id: string; p_new_owner_id: string };
        Returns: undefined;
      };
      search_workspace: {
        Args: { p_workspace_id: string; p_query: string; p_limit?: number };
        Returns: {
          kind: "task" | "doc";
          id: string;
          title: string;
          project_id: string | null;
          number: number | null;
          rank: number;
        }[];
      };
      // 只有 service role 可呼叫（Stripe Webhook 的唯一寫入入口）
      apply_stripe_event: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_workspace_id: string;
          p_sync: boolean;
          p_customer_id: string | null;
          p_subscription_id: string | null;
          p_price_id: string | null;
          p_plan: Database["public"]["Enums"]["plan_tier"] | null;
          p_interval: Database["public"]["Enums"]["billing_interval"] | null;
          p_status: Database["public"]["Enums"]["subscription_status"] | null;
          p_period_start: string | null;
          p_period_end: string | null;
          p_cancel_at_period_end: boolean | null;
          p_canceled_at: string | null;
          p_notify_payload: Json | null;
        };
        Returns: string;
      };
      // 帳單頁用量（Admin 以上）
      workspace_usage: {
        Args: { p_workspace_id: string };
        Returns: { active_projects: number; members: number; pending_invitations: number; storage_bytes: number }[];
      };
      // 只有 service role 可呼叫（Storage 孤兒檔案清理排程）
      list_orphan_attachments: { Args: { p_limit?: number }; Returns: { name: string }[] };
      is_workspace_member: { Args: { p_workspace_id: string }; Returns: boolean };
      workspace_role_of: {
        Args: { p_workspace_id: string };
        Returns: Database["public"]["Enums"]["workspace_role"] | null;
      };
    };
    Enums: {
      workspace_role: "owner" | "admin" | "member" | "viewer";
      plan_tier: "free" | "pro" | "team";
      billing_interval: "month" | "year";
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "canceled"
        | "incomplete"
        | "incomplete_expired"
        | "unpaid"
        | "paused";
      project_status: "active" | "archived";
      status_category: "backlog" | "todo" | "in_progress" | "done" | "canceled";
      task_priority: "none" | "low" | "medium" | "high" | "urgent";
      notification_type: "mention" | "assigned" | "comment" | "invite_accepted" | "role_changed" | "billing";
    };
    CompositeTypes: { [_ in never]: never };
  };
};

// -----------------------------------------------------------------------------
// 便利型別：Tables<"tasks">、TablesInsert<"tasks">、Enums<"task_priority">
// -----------------------------------------------------------------------------
type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
