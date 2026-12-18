import type { StringKey } from "../i18n/strings";

/** Maps an API / client error to a user text key (never shows raw server messages for unknown errors). */
export function errorKey(error: unknown): StringKey {
  const code = (error as { code?: string } | null)?.code ?? (error instanceof Error ? error.message : "");
  switch (code) {
    case "network_error":
    case "timeout": return "common.offline";
    case "planner_disabled": return "common.disabled";
    case "not_installed": return "common.notInstalled";
    case "version_conflict": return "common.versionConflict";
    case "upload_too_large": return "media.tooLarge";
    case "media_limit_reached": return "media.limit";
    case "ai_unavailable": return "ai.unavailable";
    case "malware_scanning_unavailable":
    case "storage_unavailable": return "media.uploadsPaused";
    case "design_disabled": return "design.disabled";
    case "design_limit_reached": return "design.limit";
    case "content_blocked": return "design.blocked";
    case "plan_unreadable": return "import.unreadable";
    case "board_name_required": return "boards.nameRequired";
    case "board_limit":
    case "board_full": return "boards.limit";
    default: return "common.error";
  }
}
