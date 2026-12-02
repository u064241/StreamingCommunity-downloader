"""The TMDB key, set from Impostazioni. Only the settings permission may see or change it."""

import asyncio

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth.deps import require
from app.auth.permissions import Permission
from app.core import tmdb

router = APIRouter(prefix="/api/tmdb", tags=["tmdb"])

CAN_MANAGE = [Depends(require(Permission.MANAGE_SETTINGS))]


class KeyBody(BaseModel):
    api_key: str


@router.get("/key", dependencies=CAN_MANAGE)
def get_key_status():
    return tmdb.status()


@router.put("/key", dependencies=CAN_MANAGE)
async def set_key(body: KeyBody):
    try:
        return await asyncio.to_thread(tmdb.save_key, body.api_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/key", dependencies=CAN_MANAGE)
async def remove_key():
    return await asyncio.to_thread(tmdb.clear_key)
