// Reads the artwork cache generation the server put in a <meta> tag, so that
// /api/image URLs change when the cache is refreshed. Replaces an inline
// <script>, which the panel's CSP blocks.
window.IMAGE_GEN = document.querySelector('meta[name="image-generation"]')?.getAttribute('content') || '';
