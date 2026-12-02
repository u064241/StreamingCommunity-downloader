"""StreamingCommunity titles keep their genre names when the source sends them."""
from app.core import page


def test_genres_kept_as_names():
    t = page.normalize_title({"id": 1, "name": "X", "genres": [{"id": 5, "name": "Documentario"}, "Commedia", {"name": " "}]})
    assert t["genres"] == ["Documentario", "Commedia"]


def test_missing_or_malformed_genres_give_empty_list():
    assert page.normalize_title({"id": 1, "name": "X"})["genres"] == []
    assert page.normalize_title({"id": 1, "name": "X", "genres": "Azione"})["genres"] == []
