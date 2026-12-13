// ESLint flat config. Correctness rules only: this codebase predates linting,
// so style is left to editors/Prettier and `no-unused-vars` stays a warning.
// Browser and Node globals are listed explicitly (no extra dependency).
const nodeGlobals = {
  process: 'readonly', require: 'writable', module: 'writable', exports: 'writable',
  __dirname: 'readonly', __filename: 'readonly', console: 'readonly', Buffer: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  setImmediate: 'readonly', clearImmediate: 'readonly', URL: 'readonly', URLSearchParams: 'readonly',
  TextEncoder: 'readonly', TextDecoder: 'readonly', AbortController: 'readonly', AbortSignal: 'readonly',
  fetch: 'readonly', queueMicrotask: 'readonly', globalThis: 'readonly',
  self: 'readonly', btoa: 'readonly', atob: 'readonly'
};
const browserGlobals = {
  window: 'readonly', document: 'readonly', navigator: 'readonly', location: 'readonly',
  history: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly', alert: 'readonly',
  confirm: 'readonly', prompt: 'readonly', fetch: 'readonly', console: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly', URL: 'readonly',
  URLSearchParams: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly',
  AbortController: 'readonly', AbortSignal: 'readonly', Event: 'readonly', CustomEvent: 'readonly',
  MouseEvent: 'readonly', KeyboardEvent: 'readonly', FocusEvent: 'readonly', InputEvent: 'readonly',
  HTMLElement: 'readonly', HTMLInputElement: 'readonly', HTMLSelectElement: 'readonly',
  HTMLAnchorElement: 'readonly', HTMLButtonElement: 'readonly', HTMLCanvasElement: 'readonly',
  Element: 'readonly', Node: 'readonly', SVGElement: 'readonly', getComputedStyle: 'readonly',
  matchMedia: 'readonly', Image: 'readonly', Blob: 'readonly', File: 'readonly', FileReader: 'readonly',
  FormData: 'readonly', Headers: 'readonly', Request: 'readonly', Response: 'readonly',
  Promise: 'readonly', Symbol: 'readonly', Map: 'readonly', Set: 'readonly', WeakMap: 'readonly',
  WeakSet: 'readonly', JSON: 'readonly', Math: 'readonly', Date: 'readonly', Number: 'readonly',
  String: 'readonly', Boolean: 'readonly', Array: 'readonly', Object: 'readonly', RegExp: 'readonly',
  Error: 'readonly', TypeError: 'readonly', RangeError: 'readonly', SyntaxError: 'readonly',
  parseInt: 'readonly', parseFloat: 'readonly', isNaN: 'readonly', isFinite: 'readonly',
  encodeURIComponent: 'readonly', decodeURIComponent: 'readonly', encodeURI: 'readonly', decodeURI: 'readonly',
  btoa: 'readonly', atob: 'readonly', structuredClone: 'readonly', queueMicrotask: 'readonly',
  crypto: 'readonly', ResizeObserver: 'readonly', IntersectionObserver: 'readonly', MutationObserver: 'readonly',
  speechSynthesis: 'readonly', SpeechSynthesisUtterance: 'readonly', Notification: 'readonly',
  serviceWorker: 'readonly', caches: 'readonly', indexedDB: 'readonly', IDBKeyRange: 'readonly',
  Capacitor: 'readonly', cordova: 'readonly', d3: 'readonly', pdfjsLib: 'readonly', QRCode: 'readonly',
  // More browser globals used across the classic scripts.
  self: 'readonly', innerWidth: 'readonly', innerHeight: 'readonly', scrollX: 'readonly', scrollY: 'readonly',
  screen: 'readonly', Option: 'readonly', DataTransfer: 'readonly', NodeFilter: 'readonly',
  module: 'writable', exports: 'writable', define: 'readonly', // UMD wrappers in public/*.js (receipt.js, vehicle.js)
  // App-wide globals set by other public/*.js scripts (classic scripts share one scope).
  HF: 'writable', FDStore: 'readonly', FDApp: 'readonly', dash: 'readonly',
  FDI18n: 'readonly', FDSample: 'readonly', FDVehicle: 'readonly', FDQR: 'readonly',
  // Defined in business.js (split from page.js) and used in page.js, and vice versa.
  BIZ: 'readonly', hasBiz: 'readonly', BIZ_IDS: 'readonly', BZSEL: 'writable', tripsFor: 'readonly',
  yearData: 'readonly', setYearData: 'readonly', acctMap: 'readonly', sells: 'readonly',
  bizSum: 'readonly', bizYears: 'readonly', lineName: 'readonly', csvEsc: 'readonly',
  bizPickers: 'readonly', BIZ_DRAWS: 'readonly', oneBiz: 'readonly', optBox: 'readonly',
  bzNum: 'readonly', lbl: 'readonly', stat: 'readonly', prefGetC: 'readonly', prefSetC: 'readonly',
  prefRows: 'readonly', prefGet: 'readonly', prefSet: 'readonly', rows: 'readonly', book: 'readonly', rcptKeys: 'readonly', drawTiles: 'readonly',
  claude: 'readonly' // host-injected in some embeds (claude.use('db')); absent in normal browsers
};
const rules = {
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'warn',
  'no-unused-vars': ['warn', { args: 'after-used', ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
  'no-empty': ['warn', { allowEmptyCatch: true }]
};
export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/www/**', '**/vendor/**', '**/*.min.js', 'desktop/app-server/**', 'desktop/runtime/**', 'mobile/android/**', 'mobile/ios/**', 'store-assets/**'] },
  {
    files: ['server.js', 'digest.js', 'core/**/*.js', 'scripts/**/*.js', 'desktop/main.js', 'desktop/runner.js', 'desktop/scripts/**/*.js', 'mobile/scripts/**/*.js', '.github/**/*.mjs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: nodeGlobals },
    rules
  },
  {
    files: ['public/**/*.js', 'apps/**/*.js', 'desktop/ui/**/*.js', 'desktop/preload.js', 'tools/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...browserGlobals, require: 'readonly', process: 'readonly', __dirname: 'readonly' } },
    rules: { ...rules, 'no-unused-vars': 'warn' }
  },
  {
    files: ['test/**/*.mjs', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...nodeGlobals, describe: 'readonly', it: 'readonly', test: 'readonly', before: 'readonly', after: 'readonly', beforeEach: 'readonly', afterEach: 'readonly' } },
    rules
  }
];
