"""Read-only title cards and episode lists from the provider registry.

``GET /api/titles/{source}/{external_id}`` answers ``registry.details`` as the
legacy card shape. Nothing is written: no job, no request, no cache of the
panel's own. A card from a source that cannot be downloaded carries
``downloadable: false`` and the reason, and holds no stream address (the
TitleDetails contract has no slot for one).
"""
import re

from fastapi import APIRouter, Depends, HTTPException, Path, Query

from app.auth.deps import require
from app.auth.permissions import Permission
from app.config import configured_domain
from app.core.page import site_url
from app.providers import ProviderRegistry, get_registry
from app.routers._providers import call_provider

router = APIRouter(
    prefix="/api/titles",
    tags=["titles"],
    dependencies=[Depends(require(Permission.REQUEST, Permission.DOWNLOAD, mode="or"))],
)


@router.get("/{source}/{external_id:path}/episodes")
async def title_episodes(
    source: str = Path(min_length=1, max_length=64, pattern="^[a-z][a-z0-9_-]{0,63}$"),
    external_id: str = Path(min_length=1, max_length=400),
    season_path: str | None = Query(default=None, min_length=1, max_length=400),
    season_number: int | None = Query(default=None, ge=1, le=9999),
    registry: ProviderRegistry = Depends(get_registry),
):
    def read():
        provider = registry.get(source)
        if not provider.capabilities.episodes or not callable(getattr(provider, "episodes", None)):
            raise HTTPException(status_code=422, detail="Episodi non disponibili per questa sorgente")
        return provider.episodes(external_id, season_path, season_number)
    return await call_provider(read)


@router.get("/{source}/{external_id:path}/watch-url")
async def watch_url(
    source: str = Path(min_length=1, max_length=64, pattern="^[a-z][a-z0-9_-]{0,63}$"),
    external_id: str = Path(min_length=1, max_length=400),
    episode: str | None = Query(default=None, pattern=r"^[0-9]{1,12}$"),
):
    """The source's own watch page for a title or one of its episodes.

    Opens in the browser: no request to the source is made here, and the
    address is never taken from the client, only numeric ids are used. Only
    StreamingCommunity has a watch page.
    """
    if source != "streamingcommunity":
        raise HTTPException(status_code=422, detail="Visione non disponibile per questa sorgente")
    # [0-9], not \d: \d also takes non-ASCII digits ("١٢٣") into the address.
    match = re.match(r"^([0-9]{1,12})", external_id)
    if not match:
        raise HTTPException(status_code=422, detail="Identificativo titolo non valido")
    domain = configured_domain()
    if not domain:
        raise HTTPException(status_code=409, detail="Nessun dominio configurato")
    path = f"/watch/{match.group(1)}" + (f"?e={episode}" if episode else "")
    return {"url": site_url(domain, path)}


@router.get("/{source}/{external_id:path}")
async def title_details(
    source: str = Path(min_length=1, max_length=64, pattern="^[a-z][a-z0-9_-]{0,63}$"),
    # URL-encoded by the caller (RaiPlay ids carry a colon); the provider
    # validates the decoded value strictly before any request.
    external_id: str = Path(min_length=1, max_length=400),
    registry: ProviderRegistry = Depends(get_registry),
):
    details = await call_provider(registry.details, source, external_id)
    card = details.to_legacy()
    # Belt and braces: a source the registry does not let download never
    # reaches the UI as downloadable, whatever its details said.
    if not registry.is_downloadable(source):
        card["downloadable"] = False
        card["download_disabled_reason"] = details.download_disabled_reason or card.get(
            "download_disabled_reason") or "Contenuto non scaricabile dal pannello"
    return card
