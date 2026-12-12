"""RaiPlay "Guarda" from the API's own answer to the card on screen.

The payloads are what /api/home and /api/search return for RaiPlay, built by
the real router handlers over the real provider and parser, fed by the
anonymised fixtures (tests/fixtures/raiplay): no network. They are then handed,
unchanged, to the real page scripts (page-search.js, page-title.js) in Node:
the start page (renderShelves), a genre page, the search grid (RaiPlay and
"Tutte le fonti") and the title page's "Correlati". Every RaiPlay card must
carry "Guarda", and its click must open only the title's www.raiplay.it page.
"""
import asyncio
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from app.providers import ProviderRegistry
from app.providers.raiplay import RaiPlayProvider
from app.providers.raiplay.client import RaiPlayClient
from app.routers import home as home_router
from app.routers import search as search_router
from tests.test_raiplay_provider import FakeTransport, _no_real_network  # noqa: F401  (autouse guard)

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")

# Runs in Node with the payloads on stdin; prints one JSON report.
RENDER = r"""
const vm = require('node:vm');
const fs = require('node:fs');
const payloads = JSON.parse(fs.readFileSync(0, 'utf8'));
const opened = [], apiCalls = [], actions = {}, elements = new Map();
const node = () => ({dataset: {}, innerHTML: '', style: {}, hidden: true, children: [],
  classList: {toggle() {}, add() {}, remove() {}, contains: () => false},
  querySelector() { return this._rail || (this._rail = node()); },
  querySelectorAll: () => [],
  appendChild(child) { this.children.push(child); return child; },
  replaceChildren() { this.children = []; },
  insertAdjacentHTML() {}});
const element = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
// The same escaping as core.js, so the attributes are read back as a browser would.
const escapeHtml = s => s ? String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;') : '';
const unescape = s => s.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const context = vm.createContext({
  URLSearchParams, AbortController,
  location: {hash: '#/search'}, history: {length: 1},
  sessionStorage: {getItem: () => null, setItem() {}},
  window: {addEventListener() {}, open: (...args) => { opened.push(args); return null; }},
  document: {referrer: '', getElementById: element, querySelector: () => null,
    querySelectorAll: () => [], addEventListener() {}, createElement: node},
  // app.js's globals.
  currentSource: 'raiplay', currentDomain: null, _searchResults: [], _requestStatus: {},
  registerActions: entries => Object.assign(actions, entries),
  // The card's accessible name is the catalog's "Apri {name}".
  t: (key, p) => (key === 'ui.search.openItem' ? `Apri ${p.name}` : key), escapeHtml, itemYear: () => null, imageUrl: x => x, posterUrl: i => i.poster,
  setTimeout: () => 1, clearTimeout() {}, showToast() {},
  api: {get: async (...args) => { apiCalls.push(args); throw new Error('no network in tests'); },
        post: async (...args) => { apiCalls.push(args); throw new Error('no network in tests'); }},
});
const run = code => vm.runInContext(code, context);
for (const file of ['router.js', 'page-search.js', 'page-title.js']) {
  run(fs.readFileSync(`app/static/${file}`, 'utf8'));
}
// Layout and request status are not under test: nothing may reach the network.
for (const name of ['_wireShelfArrows', '_unwireShelfArrows', 'applyClientFilter',
                    'loadRequestStatuses', '_renderHeroArt']) context[name] = () => () => {};

const cardsOf = list => list.map(card => {
  const html = card.innerHTML;
  // Start page cards carry no title under the artwork (2026-12-02): their name
  // is the card's accessible name, "Apri <title>".
  const name = (html.match(/class="card-title-text" title="([^"]*)"/)
             || html.match(/aria-label="Apri ([^"]*)"/) || [])[1];
  const button = html.match(/<button type="button" class="card-watch" data-action="([^"]+)"(?: data-url="([^"]*)")?/);
  return {name, action: button && button[1], url: button && button[2] != null ? unescape(button[2]) : null};
});

const report = {};
// The start page and a genre page: renderShelves() over /api/home's answer.
for (const [key, body] of [['home', payloads.home], ['genre', payloads.genre]]) {
  context.__body = body;
  run(`currentSource = 'raiplay'; _rpGenre = null;
       _homeCache[_homeKey()] = {shelves: __body.shelves, genres: __body.genres, stamp: null, expires: Date.now() + 60000};
       renderShelves();`);
  const host = element('home-shelves');
  report[key] = cardsOf(host.children.flatMap(section => section._rail ? section._rail.children : []));
  host.children = [];
}
// The search grid, as doSearch() renders /api/search's answer.
for (const [key, source, body] of [['search', 'raiplay', payloads.search], ['all', 'all', payloads.all]]) {
  const grid = node();
  context.__grid = grid; context.__body = body;
  run(`currentSource = ${JSON.stringify(source)}; _searchResults = [];
       renderResultCards(__body, __grid, 0); _searchResults = __body;`);
  report[key] = cardsOf(grid.children);
}
// "Correlati" on the title page of the first search result.
context.__results = payloads.search;
run(`currentSource = 'raiplay'; _searchResults = __results;
     _tp = {id: __results[0].id, type: __results[0].type, source: 'raiplay'}; _tpRenderRelated();`);
report.related = cardsOf(element('th-related-rail').children);
// A click on each "Guarda", through the action the button names.
for (const card of [...report.home, ...report.search, ...report.related]) {
  if (card.action && actions[card.action]) actions[card.action]({url: card.url});
}
report.opened = opened;
report.apiCalls = apiCalls.length;
process.stdout.write(JSON.stringify(report));
"""


def _payloads():
    transport = FakeTransport()
    transport.routes["/tipologia/documentari/index.json"] = "genre_documentari.json"
    registry = ProviderRegistry()
    registry.register(RaiPlayProvider(client=RaiPlayClient(transport=transport, sleep=lambda s: None)))

    async def collect():
        return {
            "home": await home_router.home("raiplay", registry, None, None),
            "genre": await home_router.home("raiplay", registry, None, "documentari"),
            "search": await search_router.search("esempio", "raiplay", 1, None, False, registry, None),
            "all": await search_router.search("esempio", "all", 1, None, False, registry, None),
        }

    # Through JSON, as the browser receives it.
    return json.loads(json.dumps(asyncio.run(collect())))


@pytest.fixture
def rendered():
    if NODE is None:
        pytest.skip("node is not installed")
    payloads = _payloads()
    # The script goes as -e, the payloads on stdin.
    done = subprocess.run([NODE, "-e", RENDER], input=json.dumps(payloads), cwd=ROOT,
                          capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert done.returncode == 0, done.stderr
    return payloads, json.loads(done.stdout)


def _page(card_id):
    return "https://www.raiplay.it/" + card_id.replace(":", "/")


def test_payloads_are_raiplay_cards_with_their_public_page():
    payloads = _payloads()
    home = [i for s in payloads["home"]["shelves"] for i in s["items"]]
    genre = [i for s in payloads["genre"]["shelves"] for i in s["items"]]
    for card in home + genre + payloads["search"] + payloads["all"]:
        assert card["source"] == "raiplay"
        assert card["page_url"] == _page(card["id"])
    assert home and genre and len(payloads["search"]) >= 2


@pytest.mark.parametrize("view", ["home", "genre", "search", "all"])
def test_every_raiplay_card_shows_guarda_with_its_page(rendered, view):
    payloads, report = rendered
    cards = report[view]
    rows = ([i for s in payloads[view]["shelves"] for i in s["items"]]
            if view in ("home", "genre") else payloads[view])
    assert [c["name"] for c in cards] == [r["name"] for r in rows]
    for card, row in zip(cards, rows):
        assert card["action"] == "search:watchPage", f"{view}: {row['name']} has no Guarda"
        assert card["url"] == _page(row["id"])


def test_related_cards_show_guarda(rendered):
    payloads, report = rendered
    others = [r for r in payloads["search"][1:] if r["type"] == payloads["search"][0]["type"]]
    assert others, "the fixture must give the title page at least one related title"
    assert [c["name"] for c in report["related"]] == [r["name"] for r in others]
    for card, row in zip(report["related"], others):
        assert card["action"] == "search:watchPage"
        assert card["url"] == _page(row["id"])


def test_guarda_opens_only_the_raiplay_page_and_calls_no_api(rendered):
    _payloads_, report = rendered
    assert report["opened"], "no click opened anything"
    for url, target, features in report["opened"]:
        assert url.startswith("https://www.raiplay.it/")
        assert target == "_blank"
        assert "noopener" in features
    assert report["apiCalls"] == 0
