"""Notification dispatch: the bell.

Business logic calls ``notify()``; the message is stored per recipient in
``jf_notification`` and pushed over the SSE stream. No external delivery.
"""

import logging

from app import db
from app.config import get_settings
from app.auth.permissions import Permission
from app.requests import models

logger = logging.getLogger(__name__)

# Events, as stored on the notification row and used by the frontend for icons.
REQUEST_CREATED = "request_created"
REQUEST_JOINED = "request_joined"
REQUEST_APPROVED = "request_approved"
REQUEST_DENIED = "request_denied"
REQUEST_DOWNLOADING = "request_downloading"
REQUEST_COMPLETED = "request_completed"
REQUEST_FAILED = "request_failed"
REQUEST_NEEDS_ATTENTION = "request_needs_attention"
REQUEST_AVAILABLE = "request_available"

# Direct downloads: the path that skips the request queue entirely. A season or
# a series asked for in one go reports once, not once per episode.
DOWNLOAD_COMPLETED = "download_completed"
DOWNLOAD_FAILED = "download_failed"
DOWNLOAD_BATCH_COMPLETED = "download_batch_completed"
DOWNLOAD_BATCH_FAILED = "download_batch_failed"

# The source domain rotating. FOUND asks for a decision — a candidate is only
# ever proposed, never adopted, unless auto-apply is on — so it is the one
# notification here that is worth interrupting somebody for.
SOURCE_DOMAIN_FOUND = "source_domain_found"
SOURCE_DOMAIN_APPLIED = "source_domain_applied"

# Vocabulary ends here: no ALL_EVENTS, no outcome colours. Old bell rows may
# carry event names that are gone; the bell shows them with a default icon.


class InAppChannel:
    """Stores the notification and pushes it over the existing SSE stream."""

    def deliver(self, event: str, user_ids: list[int], message: str, request_id: int | None,
                panel_wide: bool = False):
        # panel_wide writes a single row addressed to nobody, which is what the
        # bell shows when the panel has no accounts. Callers ask for it
        # explicitly: an event that simply found no recipients — approvers on a
        # panel that has none — must stay unsent rather than be broadcast.
        recipients = list(user_ids) or ([None] if panel_wide else [])
        if not recipients:
            return
        timestamp = models.now_iso()
        with db.tx() as conn:
            for user_id in recipients:
                conn.execute(
                    "INSERT INTO jf_notification(user_id, request_id, event, message, created_at) "
                    "VALUES(?, ?, ?, ?, ?)",
                    (user_id, request_id, event, message, timestamp),
                )

        # The SSE stream is shared by everyone connected to it, so the payload is
        # only a signal to re-fetch: the message text and the recipient list stay
        # behind GET /api/notifications, which is scoped to the caller.
        from app.jobs import job_manager
        job_manager.broadcast({"type": "notification"})


_CHANNEL = InAppChannel()


def notify(event: str, message: str, user_ids: list[int], request_id: int | None = None,
           *, panel_wide: bool = False):
    """Deliver one event to the bell, one row per recipient."""
    # The single General preference is a quiet mode: it already controls the
    # confirmation dialogs in the browser and also silences the bell. Local
    # transient toasts are intentionally unaffected.
    if get_settings().get("confirmations_enabled", True) is False:
        return

    unique = list(dict.fromkeys(user_ids))
    try:
        _CHANNEL.deliver(event, unique, message, request_id, panel_wide=panel_wide)
    except Exception:
        logger.exception("Notification delivery failed for %s", event)


def notify_subscribers(event: str, message: str, request: models.Request):
    notify(event, message, models.subscribers(request.id), request.id)


def approver_ids() -> list[int]:
    rows = db.query(
        "SELECT id FROM jf_user WHERE enabled = 1 AND (permissions & ?) != 0",
        (int(Permission.MANAGE_REQUESTS),),
    )
    return [r["id"] for r in rows]


def notify_approvers(event: str, message: str, request: models.Request):
    notify(event, message, approver_ids(), request.id)


def settings_manager_ids() -> list[int]:
    """Who can act on a settings-level problem.

    Selected on MANAGE_SETTINGS rather than on an administrator flag, because
    there isn't one — an account that manages users and never sees settings is
    a supported shape, and telling it about a dead source domain would be
    telling the wrong person.
    """
    rows = db.query(
        "SELECT id FROM jf_user WHERE enabled = 1 AND (permissions & ?) != 0",
        (int(Permission.MANAGE_SETTINGS),),
    )
    return [r["id"] for r in rows]


# ── Reading ────────────────────────────────────────────────────────────────────

# A None user is the panel itself: direct downloads notify it (user_id NULL).
# The local user's bell shows its own rows (requests it filed or must approve)
# plus the panel's, since the panel has one user. Rows addressed to any other
# jf_user id (legacy accounts) are never matched.
def _owner_clause(user_id: int | None) -> tuple[str, tuple]:
    if user_id is None:
        return "user_id IS NULL", ()
    return "(user_id = ? OR user_id IS NULL)", (user_id,)


def list_for_user(user_id: int | None, limit: int = 50) -> list[dict]:
    where, params = _owner_clause(user_id)
    rows = db.query(
        "SELECT id, request_id, event, message, read_at, created_at FROM jf_notification "
        f"WHERE {where} ORDER BY created_at DESC, id DESC LIMIT ?",
        (*params, limit),
    )
    return [dict(r) for r in rows]


def unread_count(user_id: int | None) -> int:
    where, params = _owner_clause(user_id)
    return db.query_one(
        f"SELECT COUNT(*) AS n FROM jf_notification WHERE {where} AND read_at IS NULL",
        params,
    )["n"]


def mark_read(user_id: int | None, notification_ids: list[int] | None = None):
    """Mark notifications read. Always scoped to the caller's own rows."""
    timestamp = models.now_iso()
    where, params = _owner_clause(user_id)
    if notification_ids:
        placeholders = ",".join("?" * len(notification_ids))
        db.execute(
            f"UPDATE jf_notification SET read_at = ? WHERE {where} AND read_at IS NULL "
            f"AND id IN ({placeholders})",
            (timestamp, *params, *notification_ids),
        )
    else:
        db.execute(
            f"UPDATE jf_notification SET read_at = ? WHERE {where} AND read_at IS NULL",
            (timestamp, *params),
        )


def delete(user_id: int | None, notification_ids: list[int] | None = None) -> int:
    """Remove notifications, scoped to the caller's own rows exactly as
    ``mark_read`` is. No ids means every one of them.

    Returns how many rows went, so the caller can tell "deleted" from "those
    were not yours" rather than reporting success for a no-op.
    """
    where, params = _owner_clause(user_id)
    if notification_ids:
        placeholders = ",".join("?" * len(notification_ids))
        cursor = db.execute(
            f"DELETE FROM jf_notification WHERE {where} AND id IN ({placeholders})",
            (*params, *notification_ids),
        )
    else:
        cursor = db.execute(f"DELETE FROM jf_notification WHERE {where}", params)
    return cursor.rowcount
