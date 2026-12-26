"""JSON-backed store for paused download batches.

A paused batch lives in memory like every job. This store keeps its recipe
(the request that made it) on disk while it is paused, so a restart brings the
batch back paused instead of losing the rest of the series. Only the recipe is
saved: the jobs carry an expiring stream token, and the token is fetched again
when the batch is rebuilt.

Each entry:
  {
    "batch_id": str,
    "recipe": { "kind": "season" | "series", "label": str,
                "user_id": int | null, "body": {...} }
            | { "kind": "jobs", "batch_kind": str, "label": str,
                "user_id": int | null, "items": [{...}, ...] }
  }

"jobs" is everything else (a film, one episode, anime, RaiPlay): one item per
paused job. A download with no batch is filed under its own job id, and comes
back as a batch of one with that id.
"""

import json
import logging
import threading
from pathlib import Path

from app.config import atomic_write_text, quarantine_corrupt_file

logger = logging.getLogger(__name__)


class PausedBatchStore:
    def __init__(self, path: Path):
        self._path = Path(path)
        self._lock = threading.Lock()
        self._entries: list[dict] = []
        self._load()

    def _load(self):
        try:
            text = self._path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return
        try:
            entries = json.loads(text)
            if not isinstance(entries, list):
                raise ValueError(f"expected a JSON list, found {type(entries).__name__}")
        except ValueError as exc:
            # Set aside, never overwritten: the next save would wipe every
            # paused batch on disk.
            try:
                moved = quarantine_corrupt_file(self._path)
                logger.error("Paused batches file %s is corrupt (%s): moved to %s",
                             self._path, exc, moved)
            except OSError as move_exc:
                logger.error("Paused batches file %s is corrupt (%s) and could not be set aside: %s",
                             self._path, exc, move_exc)
                raise
            return
        self._entries = [e for e in entries if isinstance(e, dict) and e.get("batch_id")]

    def _save(self):
        try:
            atomic_write_text(
                self._path, json.dumps(self._entries, ensure_ascii=False, indent=2))
        except Exception as e:
            logger.error("Could not save paused batches file %s: %s", self._path, e)
            raise

    def add(self, batch_id: str, recipe: dict) -> None:
        """Persist a paused batch. Raises when the file cannot be written."""
        with self._lock:
            self._entries = [e for e in self._entries if e["batch_id"] != batch_id]
            self._entries.append({"batch_id": batch_id, "recipe": recipe})
            self._save()

    def remove(self, batch_id: str) -> bool:
        with self._lock:
            kept = [e for e in self._entries if e["batch_id"] != batch_id]
            if len(kept) == len(self._entries):
                return False
            self._entries = kept
            self._save()
            return True

    def list_all(self) -> list[dict]:
        with self._lock:
            return [dict(e) for e in self._entries]

def paused_job_ids(store: "PausedBatchStore") -> frozenset:
    """Job ids of the paused downloads saved in *store*.

    A restart rebuilds each one under the id it had, so its staging folder
    (TMP_DIR/<id>) is what the resume continues from and must survive the
    startup purge.
    """
    ids = set()
    for entry in store.list_all():
        for item in ((entry.get("recipe") or {}).get("items") or []):
            if item.get("job_id"):
                ids.add(item["job_id"])
    return frozenset(ids)
