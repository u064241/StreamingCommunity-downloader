"""Panel permission bits.

The panel is single-user: the local user (app/auth/deps.py LOCAL_USER) holds
every bit. The bits are kept because each route still declares what it does
through ``require(...)``; MANAGE_USERS is no longer checked anywhere, since
there is no user list to manage.
"""

from enum import IntFlag


class Permission(IntFlag):
    NONE = 0
    DOWNLOAD = 1 << 0          # start a download directly, bypassing the request queue
    REQUEST = 1 << 1           # create requests
    MANAGE_REQUESTS = 1 << 2   # see the queue, approve, deny, fix
    MANAGE_USERS = 1 << 3      # retired: user management is gone, no route checks it
    MANAGE_SETTINGS = 1 << 4   # source domain, libraries, performance
    MANAGE_FILES = 1 << 5      # move, rename, delete in the file manager
    VIEW_LIBRARY = 1 << 6      # browse and stream the library


ALL_PERMISSIONS = (
    Permission.DOWNLOAD
    | Permission.REQUEST
    | Permission.MANAGE_REQUESTS
    | Permission.MANAGE_USERS
    | Permission.MANAGE_SETTINGS
    | Permission.MANAGE_FILES
    | Permission.VIEW_LIBRARY
)

def has(value: int, *required: Permission, mode: str = "and") -> bool:
    """Bitwise check of ``required`` against a stored permissions integer."""
    if not required:
        return True
    checks = [bool(value & int(p)) for p in required]
    return all(checks) if mode == "and" else any(checks)


def to_names(value: int) -> list[str]:
    """Permission names held by ``value``, for the API and the frontend."""
    return [p.name for p in Permission if p is not Permission.NONE and value & int(p)]




def sanitize(value: int) -> int:
    """Drop any bit that does not map to a defined permission."""
    return int(value) & int(ALL_PERMISSIONS)
