import asyncio
import logging
import time
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.auth.deps import require
from app.auth.permissions import Permission
from app.config import configured_domain
from app.core import metadata, source_budget
from app.core import page as sc_page
from app.core.film import get_film_languages
from app.core.tv import get_tv_languages
from app.providers import ProviderRegistry, get_registry
from app.routers._providers import call_provider

logger = logging.getLogger(__name__)

# Searching is the entry point to both flows, so either privilege grants it.
# The language endpoint is part of the same flow: a requester has to see the
# real audio and subtitle tracks before choosing them.
router = APIRouter(
    prefix="/api/search",
    tags=["search"],
    dependencies=[Depends(require(Permission.REQUEST, Permission.DOWNLOAD, mode="or"))],
)


# A coming-soon series' search row has no premiere date (its last_air_date is
# the latest season's), so the card asks its title page, one lookup per row.
# Cached by metadata, budgeted by source_budget; bounded per page: only the
# lookups that may send a request count, so a page seen again gets further.
UPCOMING_DATE_LOOKUPS = 6


def _upcoming_flag(row: dict) -> bool:
    """What puts the "In arrivo" banner on a card (isUpcomingItem in the UI)."""
    return bool(row.get("coming_soon")
                or (row.get("type") == "tv" and row.get("upcoming_seasons")))


def _ahead(row: dict) -> bool:
    return str(row.get("release_date") or "")[:10] > date.today().isoformat()


def _fill_upcoming_series_dates(rows: list[dict], *, films: bool = False,
                                listed: bool = False) -> dict[tuple, dict]:
    """Dates of the titles not out yet, and the flags of those already out.

    films: also look up films with no date. Only the archive asks: on the
    other pages each film lookup is a source request nobody needed.
    listed: *rows* are the source's "In arrivo" section, where a film with no
    day ahead is looked up whatever its flag says.
    Returns the title pages read, by ``(type, id)``.
    """
    version = source_budget.version(configured_domain()) or ""

    def wanted(row):
        if row.get("type") not in ("tv", "movie") or not row.get("slug") or _ahead(row):
            return False
        # Flagged with no day ahead: the source keeps the flag after the
        # release, only the title page tells whether there is something to watch.
        if _upcoming_flag(row):
            return True
        # A series with no season out yet ("0 stagioni" on the site) is looked
        # up too: its date is what tells it is coming.
        if row["type"] == "tv":
            return not row.get("release_date") and row.get("seasons_count") == 0
        # A film with no real date is looked up as well: a list row (the
        # archive's in particular) can carry only the source's 1970
        # placeholder, and the title page is the only place that says the film
        # is still ahead.
        return listed or (films and not row.get("release_date"))

    pages: dict[tuple, dict] = {}
    left = UPCOMING_DATE_LOOKUPS
    # Series first, as their card has no other date.
    for row in sorted(filter(wanted, rows), key=lambda r: r["type"] != "tv" and not listed):
        media_type = row["type"]
        if not metadata.is_cached(media_type, row["id"]):
            if left <= 0:
                continue
            left -= 1
        meta = metadata.title_metadata(
            media_type, str(row["id"]), row["slug"], version, source="streamingcommunity")
        pages[(media_type, str(row["id"]))] = meta
        _apply_title_page(row, meta)
    return pages


def _apply_title_page(row: dict, meta: dict) -> None:
    unaired = row["type"] == "movie" or row.get("seasons_count") == 0
    if meta.get("available"):
        # Something to watch: only a season still to come keeps the banner.
        row["coming_soon"] = False
        if row["type"] == "tv":
            row["upcoming_seasons"] = meta.get("upcoming_seasons") or []
            # Not the premiere of what already aired next to "In arrivo".
            row["release_date"] = meta.get("release_date")
    # The title page's own flag: the announced day can pass with nothing out
    # on the source yet.
    elif meta.get("coming_soon") and unaired:
        row["coming_soon"] = True
    if meta.get("release_date"):
        row["release_date"] = meta["release_date"]
        # Future date and no season out yet (a series), or a film not out yet:
        # the title is coming soon.
        if _ahead(row) and unaired:
            row["coming_soon"] = True


def only_upcoming(rows: list[dict]) -> list[dict]:
    """The source's "In arrivo" section without the titles already out.

    The source leaves a title there after its release. One stays when its day is
    ahead, or when the source has nothing to watch yet (the announced day can
    pass with the watch page still a 404). A title page not read (bound,
    budget, failure) leaves the row's own word: flagged, or no date at all.
    """
    pages: dict[tuple, dict] = {}
    try:
        pages = _fill_upcoming_series_dates(rows, listed=True)
    except Exception:
        logger.warning("Upcoming titles not checked", exc_info=True)

    def still(row):
        if _ahead(row):
            return True
        available = pages.get((row.get("type"), str(row.get("id"))), {}).get("available")
        if available is not None:
            return not available
        if row.get("type") == "tv" and not row.get("seasons_count"):
            return True
        return _upcoming_flag(row) or (row.get("type") == "movie" and not row.get("release_date"))

    kept = [row for row in rows if still(row)]
    fill_years_quietly(kept)
    return kept


# A row whose only date was the source's epoch placeholder (1970-01-01,
# dropped by page.normalize_title, flagged date_placeholder) has no year on
# its card, while the title page carries the premiere (metadata.year, e.g.
# 2008 for "I Pinguini di Madagascar"). One lookup per title, through the
# same metadata cache (a day) and source budget; bounded per page.
PLACEHOLDER_YEAR_LOOKUPS = 6


def fill_placeholder_years(rows: list[dict]) -> None:
    version = source_budget.version(configured_domain()) or ""
    pending: dict[tuple, list[dict]] = {}
    for row in rows:
        if not row.get("date_placeholder") or row.get("year") or not row.get("slug") \
                or row.get("type") not in ("tv", "movie") or row.get("id") is None:
            continue
        key = (row["type"], str(row["id"]))
        if key in pending or len(pending) < PLACEHOLDER_YEAR_LOOKUPS:
            pending.setdefault(key, []).append(row)
    for (media_type, title_id), same in pending.items():
        meta = metadata.title_metadata(
            media_type, title_id, same[0]["slug"], version, source="streamingcommunity")
        year = str(meta.get("year") or meta.get("release_date") or "")[:4]
        if len(year) == 4 and year.isdigit() and int(year) >= 1900:
            for row in same:
                row["year"] = year


def fill_upcoming_quietly(rows: list[dict], *, films: bool = False) -> None:
    """Same fill for the home rails, browse and archive pages: a failed date
    lookup must not fail the page, the card just has no date."""
    try:
        _fill_upcoming_series_dates(rows, films=films)
    except Exception:
        logger.warning("Upcoming dates not filled", exc_info=True)
    fill_years_quietly(rows)


def fill_years_quietly(rows: list[dict]) -> None:
    """fill_placeholder_years that never fails the page: no year, no error."""
    try:
        fill_placeholder_years(rows)
    except Exception:
        logger.warning("Placeholder years not filled", exc_info=True)


def _domain() -> str:
    domain = configured_domain()
    if not domain:
        raise HTTPException(status_code=409, detail="Nessun dominio configurato")
    return domain


@router.get("")
async def search(
    q: str = Query(..., min_length=1, max_length=200),
    # ``all`` is an orchestration mode, not a provider: it queries every
    # registered catalogue in parallel and keeps each result's source.
    source: str = Query(default="streamingcommunity", min_length=1, max_length=64),
    # 1-based, and the same number for both sources even though their pages are
    # different sizes (60 and 30): the caller asks for "the next lot" and each
    # source works out what that means. Bounded so nobody asks the source for a
    # preposterous row offset.
    page: int = Query(default=1, ge=1, le=50),
    # One canonical vocabulary on the wire, lower case; the mapping to
    # AnimeUnity's own capitalisation lives in animeunity.TYPES.
    media_type: str | None = Query(default=None, pattern="^(movie|tv|ova|ona|special)$"),
    dubbed: bool = Query(default=False),
    registry: ProviderRegistry = Depends(get_registry),
    # Last and defaulted: tests call these handlers directly, positionally.
    # FastAPI still injects it, by annotation.
    response: Response = None,
):
    started = time.time()
    if source != "all":
        results = await call_provider(
            registry.search, source, q, page=page, media_type=media_type, dubbed=dubbed)
        rows = [result.to_legacy() for result in results]
        if source == "streamingcommunity":
            await asyncio.to_thread(_fill_upcoming_series_dates, rows)
            await asyncio.to_thread(fill_years_quietly, rows)
            _cache_headers(response, q, page, media_type, started)
        return rows

    # A missing/broken source must not hide results from the other catalogues:
    # each one is asked on its own, and one that fails (RaiPlay answering
    # badly, a domain not configured) contributes no rows and is named in
    # ``X-Source-Errors`` (``raiplay=502``) instead of failing the whole search.
    # The media type goes only to the sources that declare it
    # (capabilities.media_types); the others get None, so a metadata catalogue
    # with no type filter (RaiPlay) is not excluded. The dubbed filter is
    # AnimeUnity's own and is ignored here.
    def _media_for(provider_source: str):
        try:
            supported = registry.get(provider_source).capabilities.media_types
        except Exception:
            return None
        return media_type if media_type in supported else None

    errors: dict[str, int] = {}

    async def search_one(provider_source: str):
        try:
            return await call_provider(
                registry.search, provider_source, q, page=page,
                media_type=_media_for(provider_source), dubbed=False)
        except HTTPException as exc:
            logger.warning("Unified search source %s unavailable: %s", provider_source, exc.detail)
            errors[provider_source] = exc.status_code
            return []

    sources = registry.sources()
    batches = await asyncio.gather(*(search_one(name) for name in sources))
    _cache_headers(response, q, page,
                   _media_for("streamingcommunity") if "streamingcommunity" in sources else None,
                   started)
    if response is not None and errors:
        response.headers["X-Source-Errors"] = ",".join(
            f"{name}={status}" for name, status in sorted(errors.items()))
    merged = []
    for batch in batches:
        merged.extend(result.to_legacy() for result in batch)
    return merged


def _cache_headers(response: Response | None, q: str, page: int,
                   media_type: str | None, started: float) -> None:
    """Say whether the StreamingCommunity answer came from the panel's cache.

    ``X-Cache`` is ``HIT`` when the answer was not fetched for this request,
    ``X-Cache-Updated`` when it was fetched from the source (epoch seconds).
    ``X-Stale: 1`` means its lifetime is over and it was served anyway (the
    source is in backoff or the hourly budget is spent). No I/O.
    """
    domain = configured_domain()
    if response is None or not domain:
        return
    info = sc_page.search_info(q, domain, page=page, media_type=media_type)
    if not info:
        return
    cached = info["updated_at"] < started
    response.headers["X-Cache"] = "HIT" if cached else "MISS"
    response.headers["X-Cache-Updated"] = str(int(info["updated_at"]))
    if not info["fresh"]:
        response.headers["X-Stale"] = "1"


@router.get("/languages/{title_id}")
async def title_languages(
    title_id: int,
    type: str = Query(..., pattern="^(movie|tv)$"),
    slug: str = Query(default=None),
    version: str = Query(default=""),
):
    domain = _domain()
    try:
        if type == "movie":
            langs = await asyncio.to_thread(get_film_languages, title_id, domain)
        else:
            if not slug:
                raise ValueError("slug is required for tv type")
            langs = await asyncio.to_thread(get_tv_languages, title_id, slug, domain, version)
    except Exception as e:
        logger.warning("Languages fetch error for %s %d: %s", type, title_id, e)
        raise HTTPException(status_code=502, detail=str(e))
    return langs
