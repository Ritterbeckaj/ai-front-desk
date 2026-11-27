// node_modules/agents/dist/classPrivateFieldGet2-DZBYAB34.js
function _checkPrivateRedeclaration(e, t) {
  if (t.has(e)) throw new TypeError("Cannot initialize the same private elements twice on an object");
}
function _classPrivateFieldInitSpec(e, t, a) {
  _checkPrivateRedeclaration(e, t), t.set(e, a);
}
function _assertClassBrand(e, t, n) {
  if ("function" == typeof e ? e === t : e.has(t)) return arguments.length < 3 ? t : n;
  throw new TypeError("Private element is not present on this object");
}
function _classPrivateFieldSet2(s, a, r) {
  return s.set(_assertClassBrand(s, a), r), r;
}
function _classPrivateFieldGet2(s, a) {
  return s.get(_assertClassBrand(s, a));
}

// node_modules/agents/dist/classPrivateMethodInitSpec-qMjJ6sHQ.js
function _classPrivateMethodInitSpec(e, a) {
  _checkPrivateRedeclaration(e, a), a.add(e);
}

// node_modules/agents/dist/voice/errors.js
var VoiceProviderError = class extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "VoiceProviderError";
    if (options.code !== void 0) this.code = options.code;
    if (options.status !== void 0) this.status = options.status;
    if (options.closeCode !== void 0) this.closeCode = options.closeCode;
    if (options.closeReason !== void 0) this.closeReason = options.closeReason;
    if (options.wasClean !== void 0) this.wasClean = options.wasClean;
  }
};
function toVoiceError(error, fallback) {
  return error instanceof Error ? error : new Error(fallback);
}

// node_modules/agents/dist/diagnostics-C4jcz3VK.js
var MAX_STRING_LENGTH = 160;
var PRIVATE_KEY = /(^|_)(audio|body|contents?|exceptions?|messages?|prompts?|query|results?|stack|text|tokens?|tools?|transcripts?|arguments?)(_|$)/i;
function boundedString(value, maxLength = MAX_STRING_LENGTH) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}\u2026`;
}
function diagnosticErrorData(error) {
  const summary = {
    name: boundedString(error.name || "Error"),
    message: boundedString(error.message || "Unknown error")
  };
  if (error instanceof VoiceProviderError) {
    if (error.code !== void 0) summary.code = error.code;
    if (error.status !== void 0) summary.status = error.status;
    if (error.closeCode !== void 0) summary.closeCode = error.closeCode;
    if (error.closeReason !== void 0) summary.closeReason = boundedString(error.closeReason);
    if (error.wasClean !== void 0) summary.wasClean = error.wasClean;
  }
  return summary;
}
function sanitizeDiagnosticData(data) {
  if (!data) return void 0;
  const sanitized = {};
  for (const [key, value] of Object.entries(data)) {
    if (PRIVATE_KEY.test(key)) continue;
    sanitized[key] = value instanceof Error ? diagnosticErrorData(value) : typeof value === "string" ? boundedString(value) : value;
  }
  return Object.keys(sanitized).length > 0 ? sanitized : void 0;
}
function createDiagnosticEvent(event, data, timestamp = Date.now()) {
  const safeData = sanitizeDiagnosticData(data);
  return {
    event,
    timestamp,
    ...safeData ? { data: safeData } : {}
  };
}
var _enabled = /* @__PURE__ */ new WeakMap();
var _ClientDiagnostics_brand = /* @__PURE__ */ new WeakSet();
var ClientDiagnostics = class {
  constructor() {
    _classPrivateMethodInitSpec(this, _ClientDiagnostics_brand);
    _classPrivateFieldInitSpec(this, _enabled, false);
  }
  setEnabled(enabled) {
    _classPrivateFieldSet2(_enabled, this, enabled);
  }
  emit(event, data) {
    if (!_classPrivateFieldGet2(_enabled, this)) return;
    _assertClassBrand(_ClientDiagnostics_brand, this, _log).call(this, "client", createDiagnosticEvent(event, data));
  }
  receive(event) {
    if (!_classPrivateFieldGet2(_enabled, this)) return;
    _assertClassBrand(_ClientDiagnostics_brand, this, _log).call(this, "server", event);
  }
};
function _log(origin, event) {
  try {
    console.info(`[voice:${origin}] ${event.event}`, {
      timestamp: event.timestamp,
      ...event.data ?? {}
    });
  } catch {
  }
}

// node_modules/partysocket/dist/ws.js
if (!globalThis.EventTarget || !globalThis.Event)
  console.error(`
  PartySocket requires a global 'EventTarget' class to be available!
  You can polyfill this global by adding this to your code before any partysocket imports: 
  
  \`\`\`
  import 'partysocket/event-target-polyfill';
  \`\`\`
  Please file an issue at https://github.com/partykit/partykit if you're still having trouble.
`);
var ErrorEvent = class extends Event {
  message;
  error;
  constructor(error, target) {
    super("error", target);
    this.message = error.message;
    this.error = error;
  }
};
var CloseEvent = class extends Event {
  code;
  reason;
  wasClean = true;
  constructor(code = 1e3, reason = "", target) {
    super("close", target);
    this.code = code;
    this.reason = reason;
  }
};
var Events = {
  Event,
  ErrorEvent,
  CloseEvent
};
function assert(condition, msg) {
  if (!condition) throw new Error(msg);
}
function cloneEventBrowser(e) {
  return new e.constructor(e.type, e);
}
function cloneEventNode(e) {
  if ("data" in e) return new MessageEvent(e.type, e);
  if ("code" in e || "reason" in e)
    return new CloseEvent(e.code || 1999, e.reason || "unknown reason", e);
  if ("error" in e) return new ErrorEvent(e.error, e);
  return new Event(e.type, e);
}
var isNode = typeof process !== "undefined" && typeof process.versions?.node !== "undefined";
var isReactNative = typeof navigator !== "undefined" && navigator.product === "ReactNative";
var cloneEvent = isNode || isReactNative ? cloneEventNode : cloneEventBrowser;
var DEFAULT = {
  maxReconnectionDelay: 1e4,
  minReconnectionDelay: 3e3,
  minUptime: 5e3,
  reconnectionDelayGrowFactor: 1.3,
  connectionTimeout: 4e3,
  maxRetries: Number.POSITIVE_INFINITY,
  maxEnqueuedMessages: Number.POSITIVE_INFINITY,
  startClosed: false,
  debug: false
};
var didWarnAboutMissingWebSocket = false;
function absorbError() {
}
var ReconnectingWebSocket = class ReconnectingWebSocket2 extends EventTarget {
  _ws;
  _retryCount = -1;
  _uptimeTimeout;
  _connectTimeout;
  _shouldReconnect = true;
  _connectLock = false;
  _binaryType = "blob";
  _closeCalled = false;
  _didWarnAboutClosedSend = false;
  _messageQueue = [];
  _debugLogger = console.log.bind(console);
  _url;
  _protocols;
  _options;
  constructor(url, protocols, options = {}) {
    super();
    this._url = url;
    this._protocols = protocols;
    this._options = options;
    if (this._options.startClosed) this._shouldReconnect = false;
    if (this._options.debugLogger)
      this._debugLogger = this._options.debugLogger;
    this._connect();
  }
  static get CONNECTING() {
    return 0;
  }
  static get OPEN() {
    return 1;
  }
  static get CLOSING() {
    return 2;
  }
  static get CLOSED() {
    return 3;
  }
  get CONNECTING() {
    return ReconnectingWebSocket2.CONNECTING;
  }
  get OPEN() {
    return ReconnectingWebSocket2.OPEN;
  }
  get CLOSING() {
    return ReconnectingWebSocket2.CLOSING;
  }
  get CLOSED() {
    return ReconnectingWebSocket2.CLOSED;
  }
  get binaryType() {
    return this._ws ? this._ws.binaryType : this._binaryType;
  }
  set binaryType(value) {
    this._binaryType = value;
    if (this._ws) this._ws.binaryType = value;
  }
  /**
   * Returns the number or connection retries
   */
  get retryCount() {
    return Math.max(this._retryCount, 0);
  }
  /**
   * The number of bytes of data that have been queued using calls to send() but not yet
   * transmitted to the network. This value resets to zero once all queued data has been sent.
   * This value does not reset to zero when the connection is closed; if you keep calling send(),
   * this will continue to climb. Read only
   */
  get bufferedAmount() {
    return this._messageQueue.reduce((acc, message) => {
      if (typeof message === "string") acc += message.length;
      else if (message instanceof Blob) acc += message.size;
      else acc += message.byteLength;
      return acc;
    }, 0) + (this._ws ? this._ws.bufferedAmount : 0);
  }
  /**
   * The extensions selected by the server. This is currently only the empty string or a list of
   * extensions as negotiated by the connection
   */
  get extensions() {
    return this._ws ? this._ws.extensions : "";
  }
  /**
   * A string indicating the name of the sub-protocol the server selected;
   * this will be one of the strings specified in the protocols parameter when creating the
   * WebSocket object
   */
  get protocol() {
    return this._ws ? this._ws.protocol : "";
  }
  /**
   * The current state of the connection; this is one of the Ready state constants
   */
  get readyState() {
    if (this._closeCalled) return ReconnectingWebSocket2.CLOSED;
    if (this._ws) return this._ws.readyState;
    return this._options.startClosed ? ReconnectingWebSocket2.CLOSED : ReconnectingWebSocket2.CONNECTING;
  }
  /**
   * The URL as resolved by the constructor
   */
  get url() {
    return this._ws ? this._ws.url : "";
  }
  /**
   * Whether the websocket object is now in reconnectable state
   */
  get shouldReconnect() {
    return this._shouldReconnect;
  }
  /**
   * An event listener to be called when the WebSocket connection's readyState changes to CLOSED
   */
  onclose = null;
  /**
   * An event listener to be called when an error occurs
   */
  onerror = null;
  /**
   * An event listener to be called when a message is received from the server
   */
  onmessage = null;
  /**
   * An event listener to be called when the WebSocket connection's readyState changes to OPEN;
   * this indicates that the connection is ready to send and receive data
   */
  onopen = null;
  /**
   * Closes the WebSocket connection or connection attempt, if any. If the connection is already
   * CLOSED or CLOSING, this method does nothing.
   *
   * The `close` event is dispatched synchronously (mirroring how
   * `reconnect()` dispatches its synthetic close). This guarantees
   * consumers observe a terminal event for every explicit close, even
   * if their listeners are detached right after this call — previously
   * the real (asynchronous) browser close event could fire after
   * listeners were removed and go unobserved entirely.
   */
  close(code = 1e3, reason) {
    this._closeCalled = true;
    this._shouldReconnect = false;
    this._clearTimeouts();
    if (!this._ws) {
      this._debug("close enqueued: no ws instance");
      return;
    }
    if (this._ws.readyState === this.CLOSED || this._ws.readyState === this.CLOSING) {
      this._debug("close: already closing or closed");
      return;
    }
    this._disconnect(code, reason);
  }
  /**
   * Closes the WebSocket connection or connection attempt and connects again.
   * Resets retry counter;
   */
  reconnect(code, reason) {
    this._shouldReconnect = true;
    this._closeCalled = false;
    this._didWarnAboutClosedSend = false;
    this._retryCount = -1;
    if (!this._ws || this._ws.readyState === this.CLOSED || this._ws.readyState === this.CLOSING)
      this._connect();
    else {
      this._disconnect(code, reason);
      this._connect();
    }
  }
  /**
   * Enqueue specified data to be transmitted to the server over the WebSocket connection.
   *
   * @returns `true` if the message was transmitted immediately over an open
   * connection; `false` if it was buffered (sent when the connection next
   * opens — the buffer is always flushed before the `open` event is
   * dispatched) or dropped because `maxEnqueuedMessages` was reached.
   */
  send(data) {
    if (this._ws && this._ws.readyState === this.OPEN) {
      this._debug("send", data);
      this._ws.send(data);
      return true;
    }
    if (this._closeCalled && !this._didWarnAboutClosedSend) {
      this._didWarnAboutClosedSend = true;
      console.warn(
        "ReconnectingWebSocket: send() was called after close(). The message has been buffered, but it will only be delivered if reconnect() is called on this socket. If this socket has been discarded, the message is lost \u2014 this usually means a stale socket reference is being used."
      );
    }
    const { maxEnqueuedMessages = DEFAULT.maxEnqueuedMessages } = this._options;
    if (this._messageQueue.length < maxEnqueuedMessages) {
      this._debug("enqueue", data);
      this._messageQueue.push(data);
    }
    return false;
  }
  /**
   * Removes and returns all messages that were passed to send() but never
   * transmitted (they were buffered while the connection wasn't open).
   *
   * Useful when a socket is being discarded and replaced (e.g. the React
   * hooks recreate the socket when connection options change): the
   * replacement socket can re-send these messages, instead of them being
   * silently lost with the old instance.
   */
  drainQueuedMessages() {
    const queue = this._messageQueue;
    this._messageQueue = [];
    return queue;
  }
  _debug(...args) {
    if (this._options.debug) this._debugLogger("RWS>", ...args);
  }
  _getNextDelay() {
    const {
      reconnectionDelayGrowFactor = DEFAULT.reconnectionDelayGrowFactor,
      minReconnectionDelay = DEFAULT.minReconnectionDelay,
      maxReconnectionDelay = DEFAULT.maxReconnectionDelay
    } = this._options;
    let delay = 0;
    if (this._retryCount > 0) {
      delay = minReconnectionDelay * reconnectionDelayGrowFactor ** (this._retryCount - 1);
      if (delay > maxReconnectionDelay) delay = maxReconnectionDelay;
    }
    this._debug("next delay", delay);
    return delay;
  }
  _wait() {
    return new Promise((resolve) => {
      setTimeout(resolve, this._getNextDelay());
    });
  }
  _getNextProtocols(protocolsProvider) {
    if (!protocolsProvider) return Promise.resolve(null);
    if (typeof protocolsProvider === "string" || Array.isArray(protocolsProvider))
      return Promise.resolve(protocolsProvider);
    if (typeof protocolsProvider === "function") {
      const protocols = protocolsProvider();
      if (!protocols) return Promise.resolve(null);
      if (typeof protocols === "string" || Array.isArray(protocols))
        return Promise.resolve(protocols);
      if (protocols.then) return protocols;
    }
    throw Error("Invalid protocols");
  }
  _getNextUrl(urlProvider) {
    if (typeof urlProvider === "string") return Promise.resolve(urlProvider);
    if (typeof urlProvider === "function") {
      const url = urlProvider();
      if (typeof url === "string") return Promise.resolve(url);
      if (url.then) return url;
    }
    throw Error("Invalid URL");
  }
  _connect() {
    if (this._connectLock || !this._shouldReconnect) return;
    this._connectLock = true;
    const {
      maxRetries = DEFAULT.maxRetries,
      connectionTimeout = DEFAULT.connectionTimeout
    } = this._options;
    if (this._retryCount >= maxRetries) {
      this._debug("max retries reached", this._retryCount, ">=", maxRetries);
      this._connectLock = false;
      return;
    }
    this._retryCount++;
    this._debug("connect", this._retryCount);
    this._removeListeners();
    this._wait().then(
      () => Promise.all([
        this._getNextUrl(this._url),
        this._getNextProtocols(this._protocols || null)
      ])
    ).then(([url, protocols]) => {
      if (this._closeCalled) {
        this._connectLock = false;
        return;
      }
      if (!this._options.WebSocket && typeof WebSocket === "undefined" && !didWarnAboutMissingWebSocket) {
        console.error(`\u203C\uFE0F No WebSocket implementation available. You should define options.WebSocket. 

For example, if you're using node.js, run \`npm install ws\`, and then in your code:

import PartySocket from 'partysocket';
import WS from 'ws';

const partysocket = new PartySocket({
  host: "127.0.0.1:1999",
  room: "test-room",
  WebSocket: WS
});

`);
        didWarnAboutMissingWebSocket = true;
      }
      const WS = this._options.WebSocket || WebSocket;
      this._debug("connect", {
        url,
        protocols
      });
      this._ws = protocols ? new WS(url, protocols) : new WS(url);
      this._ws.binaryType = this._binaryType;
      this._connectLock = false;
      this._addListeners();
      this._connectTimeout = setTimeout(
        () => this._handleTimeout(),
        connectionTimeout
      );
    }).catch((err) => {
      this._connectLock = false;
      this._handleError(new Events.ErrorEvent(Error(err.message), this));
    });
  }
  _handleTimeout() {
    this._debug("timeout event");
    this._handleError(new Events.ErrorEvent(Error("TIMEOUT"), this));
  }
  _disconnect(code = 1e3, reason) {
    this._clearTimeouts();
    if (!this._ws) return;
    this._removeListeners();
    try {
      if (this._ws.readyState === this.OPEN || this._ws.readyState === this.CONNECTING)
        this._ws.close(code, reason);
      this._handleClose(new Events.CloseEvent(code, reason, this));
    } catch (_error2) {
    }
  }
  _acceptOpen() {
    this._debug("accept open");
    this._retryCount = 0;
  }
  _handleOpen = (event) => {
    this._debug("open event");
    const { minUptime = DEFAULT.minUptime } = this._options;
    clearTimeout(this._connectTimeout);
    this._uptimeTimeout = setTimeout(() => this._acceptOpen(), minUptime);
    assert(this._ws, "WebSocket is not defined");
    this._ws.binaryType = this._binaryType;
    this._messageQueue.forEach((message) => {
      this._ws?.send(message);
    });
    this._messageQueue = [];
    if (this.onopen) this.onopen(event);
    this.dispatchEvent(cloneEvent(event));
  };
  _handleMessage = (event) => {
    this._debug("message event");
    if (this.onmessage) this.onmessage(event);
    this.dispatchEvent(cloneEvent(event));
  };
  _handleError = (event) => {
    this._debug("error event", event.message);
    this._disconnect(void 0, event.message === "TIMEOUT" ? "timeout" : void 0);
    if (this.onerror) this.onerror(event);
    this._debug("exec error listeners");
    this.dispatchEvent(cloneEvent(event));
    this._connect();
  };
  _handleClose = (event) => {
    this._debug("close event");
    this._clearTimeouts();
    if (this._options.shouldReconnectOnClose && !this._options.shouldReconnectOnClose(event))
      this._shouldReconnect = false;
    if (this._shouldReconnect) this._connect();
    if (this.onclose) this.onclose(event);
    this.dispatchEvent(cloneEvent(event));
  };
  _removeListeners() {
    if (!this._ws) return;
    this._debug("removeListeners");
    this._ws.removeEventListener("open", this._handleOpen);
    this._ws.removeEventListener("close", this._handleClose);
    this._ws.removeEventListener("message", this._handleMessage);
    this._ws.removeEventListener("error", this._handleError);
    this._ws.addEventListener("error", absorbError);
  }
  _addListeners() {
    if (!this._ws) return;
    this._debug("addListeners");
    this._ws.addEventListener("open", this._handleOpen);
    this._ws.addEventListener("close", this._handleClose);
    this._ws.addEventListener("message", this._handleMessage);
    this._ws.addEventListener("error", this._handleError);
  }
  _clearTimeouts() {
    clearTimeout(this._connectTimeout);
    clearTimeout(this._uptimeTimeout);
  }
};

// node_modules/partysocket/dist/index.js
var valueIsNotNil = (keyValuePair) => keyValuePair[1] !== null && keyValuePair[1] !== void 0;
function generateUUID() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  let d = Date.now();
  let d2 = performance?.now && performance.now() * 1e3 || 0;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
    let r = Math.random() * 16;
    if (d > 0) {
      r = (d + r) % 16 | 0;
      d = Math.floor(d / 16);
    } else {
      r = (d2 + r) % 16 | 0;
      d2 = Math.floor(d2 / 16);
    }
    return (c === "x" ? r : r & 3 | 8).toString(16);
  });
}
function getPartyInfo(partySocketOptions, defaultProtocol, defaultParams = {}) {
  const {
    host: rawHost,
    path: rawPath,
    protocol: rawProtocol,
    room,
    party,
    basePath,
    prefix,
    query
  } = partySocketOptions;
  let host = rawHost.replace(/^(http|https|ws|wss):\/\//, "");
  if (host.endsWith("/")) host = host.slice(0, -1);
  if (rawPath?.startsWith("/"))
    throw new Error("path must not start with a slash");
  const name = party ?? "main";
  const path = rawPath ? `/${rawPath}` : "";
  const protocol = rawProtocol || (host.startsWith("localhost:") || host.startsWith("127.0.0.1:") || host.startsWith("192.168.") || host.startsWith("10.") || host.startsWith("172.") && host.split(".")[1] >= "16" && host.split(".")[1] <= "31" || host.startsWith("[::ffff:7f00:1]:") ? defaultProtocol : `${defaultProtocol}s`);
  const baseUrl = `${protocol}://${host}/${basePath || `${prefix || "parties"}/${name}/${room}`}${path}`;
  const makeUrl = (query2 = {}) => `${baseUrl}?${new URLSearchParams([...Object.entries(defaultParams), ...Object.entries(query2).filter(valueIsNotNil)])}`;
  const urlProvider = typeof query === "function" ? async () => makeUrl(await query()) : makeUrl(query);
  return {
    host,
    path,
    room,
    name,
    protocol,
    partyUrl: baseUrl,
    urlProvider
  };
}
var PartySocket = class extends ReconnectingWebSocket {
  _pk;
  _pkurl;
  name;
  room;
  host;
  path;
  basePath;
  constructor(partySocketOptions) {
    const wsOptions = getWSOptions(partySocketOptions);
    super(wsOptions.urlProvider, wsOptions.protocols, wsOptions.socketOptions);
    this.partySocketOptions = partySocketOptions;
    this.setWSProperties(wsOptions);
    if (!partySocketOptions.startClosed && !this.room && !this.basePath) {
      this.close();
      throw new Error(
        "Either room or basePath must be provided to connect. Use startClosed: true to create a socket and set them via updateProperties before calling reconnect()."
      );
    }
    if (!partySocketOptions.disableNameValidation) {
      if (partySocketOptions.party?.includes("/"))
        console.warn(
          `PartySocket: party name "${partySocketOptions.party}" contains forward slash which may cause routing issues. Consider using a name without forward slashes or set disableNameValidation: true to bypass this warning.`
        );
      if (partySocketOptions.room?.includes("/"))
        console.warn(
          `PartySocket: room name "${partySocketOptions.room}" contains forward slash which may cause routing issues. Consider using a name without forward slashes or set disableNameValidation: true to bypass this warning.`
        );
    }
  }
  updateProperties(partySocketOptions) {
    const wsOptions = getWSOptions({
      ...this.partySocketOptions,
      ...partySocketOptions,
      host: partySocketOptions.host ?? this.host,
      room: partySocketOptions.room ?? this.room,
      path: partySocketOptions.path ?? this.path,
      basePath: partySocketOptions.basePath ?? this.basePath
    });
    this._url = wsOptions.urlProvider;
    this._protocols = wsOptions.protocols;
    this._options = wsOptions.socketOptions;
    this.setWSProperties(wsOptions);
  }
  setWSProperties(wsOptions) {
    const { _pk, _pkurl, name, room, host, path, basePath } = wsOptions;
    this._pk = _pk;
    this._pkurl = _pkurl;
    this.name = name;
    this.room = room;
    this.host = host;
    this.path = path;
    this.basePath = basePath;
  }
  reconnect(code, reason) {
    if (!this.host)
      throw new Error(
        "The host must be set before connecting, use `updateProperties` method to set it or pass it to the constructor."
      );
    if (!this.room && !this.basePath)
      throw new Error(
        "The room (or basePath) must be set before connecting, use `updateProperties` method to set it or pass it to the constructor."
      );
    super.reconnect(code, reason);
  }
  get id() {
    return this._pk;
  }
  /**
   * Exposes the static PartyKit room URL without applying query parameters.
   * To access the currently connected WebSocket url, use PartySocket#url.
   */
  get roomUrl() {
    return this._pkurl;
  }
  static async fetch(options, init) {
    const party = getPartyInfo(options, "http");
    const url = typeof party.urlProvider === "string" ? party.urlProvider : await party.urlProvider();
    return (options.fetch ?? fetch)(url, init);
  }
};
function getWSOptions(partySocketOptions) {
  const {
    id,
    host: _host,
    path: _path,
    party: _party,
    room: _room,
    protocol: _protocol,
    query: _query,
    protocols,
    ...socketOptions
  } = partySocketOptions;
  const _pk = id || generateUUID();
  const party = getPartyInfo(partySocketOptions, "ws", { _pk });
  return {
    _pk,
    _pkurl: party.partyUrl,
    name: party.name,
    room: party.room,
    host: party.host,
    path: party.path,
    basePath: partySocketOptions.basePath,
    protocols,
    socketOptions,
    urlProvider: party.urlProvider
  };
}

// node_modules/agents/dist/voice/client.js
function camelCaseToKebabCase(str) {
  if (str === str.toUpperCase() && str !== str.toLowerCase()) return str.toLowerCase().replace(/_/g, "-");
  let kebabified = str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  kebabified = kebabified.startsWith("-") ? kebabified.slice(1) : kebabified;
  return kebabified.replace(/_/g, "-").replace(/-$/, "");
}
var UNSUPPORTED_OUTPUT_DEVICE_ERROR = "Audio output device selection is not supported in this browser.";
var OUTPUT_DEVICE_SWITCH_ERROR = "Could not switch audio output device.";
var WORKLET_PROCESSOR = `
class AudioCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.sampleRate = sampleRate;
    this.targetRate = 16000;
    this.ratio = this.sampleRate / this.targetRate;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channelData = input[0];

    // Linear interpolation resampling (e.g. 48kHz \u2192 16kHz).
    // Nearest-neighbor (picking every Nth sample) introduces aliasing
    // artifacts, especially on sibilants (s, f, th). Linear interpolation
    // blends adjacent samples, acting as a basic low-pass filter.
    for (let i = 0; i < channelData.length; i += this.ratio) {
      const idx = Math.floor(i);
      const frac = i - idx;
      if (idx + 1 < channelData.length) {
        this.buffer.push(channelData[idx] * (1 - frac) + channelData[idx + 1] * frac);
      } else if (idx < channelData.length) {
        this.buffer.push(channelData[idx]);
      }
    }

    if (this.buffer.length >= 1600) {
      const chunk = new Float32Array(this.buffer);
      this.port.postMessage({ type: 'audio', samples: chunk }, [chunk.buffer]);
      this.buffer = [];
    }

    return true;
  }
}

registerProcessor('audio-capture-processor', AudioCaptureProcessor);
`;
function floatTo16BitPCM(samples) {
  const buffer = /* @__PURE__ */ new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 32768 : s * 32767, true);
  }
  return buffer;
}
function computeRMS(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}
var _socket = /* @__PURE__ */ new WeakMap();
var _options = /* @__PURE__ */ new WeakMap();
var WebSocketVoiceTransport = class {
  constructor(options) {
    _classPrivateFieldInitSpec(this, _socket, null);
    _classPrivateFieldInitSpec(this, _options, void 0);
    this.onopen = null;
    this.onclose = null;
    this.onerror = null;
    this.onmessage = null;
    _classPrivateFieldSet2(_options, this, options);
  }
  get connected() {
    return _classPrivateFieldGet2(_socket, this)?.readyState === WebSocket.OPEN;
  }
  sendJSON(data) {
    if (_classPrivateFieldGet2(_socket, this)?.readyState === WebSocket.OPEN) _classPrivateFieldGet2(_socket, this).send(JSON.stringify(data));
  }
  sendBinary(data) {
    if (_classPrivateFieldGet2(_socket, this)?.readyState === WebSocket.OPEN) _classPrivateFieldGet2(_socket, this).send(data);
  }
  connect() {
    if (_classPrivateFieldGet2(_socket, this)) return;
    const socket = new PartySocket({
      party: camelCaseToKebabCase(_classPrivateFieldGet2(_options, this).agent),
      room: _classPrivateFieldGet2(_options, this).name ?? "default",
      host: _classPrivateFieldGet2(_options, this).host ?? window.location.host,
      prefix: "agents",
      query: _classPrivateFieldGet2(_options, this).query
    });
    socket.onopen = () => this.onopen?.();
    socket.onclose = (event) => this.onclose?.(event ? {
      code: event.code,
      reason: event.reason,
      wasClean: event.wasClean
    } : void 0);
    socket.onerror = (event) => this.onerror?.(event);
    socket.onmessage = (event) => {
      this.onmessage?.(event.data);
    };
    _classPrivateFieldSet2(_socket, this, socket);
  }
  disconnect() {
    _classPrivateFieldGet2(_socket, this)?.close();
    _classPrivateFieldSet2(_socket, this, null);
  }
};
var _status = /* @__PURE__ */ new WeakMap();
var _transcript = /* @__PURE__ */ new WeakMap();
var _metrics = /* @__PURE__ */ new WeakMap();
var _turnMetrics = /* @__PURE__ */ new WeakMap();
var _audioLevel = /* @__PURE__ */ new WeakMap();
var _isMuted = /* @__PURE__ */ new WeakMap();
var _connected = /* @__PURE__ */ new WeakMap();
var _error = /* @__PURE__ */ new WeakMap();
var _outputDeviceError = /* @__PURE__ */ new WeakMap();
var _lastCustomMessage = /* @__PURE__ */ new WeakMap();
var _audioFormat = /* @__PURE__ */ new WeakMap();
var _sampleRate = /* @__PURE__ */ new WeakMap();
var _interimTranscript = /* @__PURE__ */ new WeakMap();
var _serverProtocolVersion = /* @__PURE__ */ new WeakMap();
var _inCall = /* @__PURE__ */ new WeakMap();
var _callGeneration = /* @__PURE__ */ new WeakMap();
var _serverCallAcknowledged = /* @__PURE__ */ new WeakMap();
var _diagnostics = /* @__PURE__ */ new WeakMap();
var _audioReceivedForCurrentTurn = /* @__PURE__ */ new WeakMap();
var _diagnosticTurnId = /* @__PURE__ */ new WeakMap();
var _silenceThreshold = /* @__PURE__ */ new WeakMap();
var _silenceDurationMs = /* @__PURE__ */ new WeakMap();
var _interruptThreshold = /* @__PURE__ */ new WeakMap();
var _interruptChunks = /* @__PURE__ */ new WeakMap();
var _maxTranscriptMessages = /* @__PURE__ */ new WeakMap();
var _transport = /* @__PURE__ */ new WeakMap();
var _options2 = /* @__PURE__ */ new WeakMap();
var _audioContext = /* @__PURE__ */ new WeakMap();
var _workletRegistered = /* @__PURE__ */ new WeakMap();
var _workletNode = /* @__PURE__ */ new WeakMap();
var _stream = /* @__PURE__ */ new WeakMap();
var _silenceTimer = /* @__PURE__ */ new WeakMap();
var _isSpeaking = /* @__PURE__ */ new WeakMap();
var _playbackQueue = /* @__PURE__ */ new WeakMap();
var _isPlaying = /* @__PURE__ */ new WeakMap();
var _isScheduling = /* @__PURE__ */ new WeakMap();
var _scheduledSources = /* @__PURE__ */ new WeakMap();
var _playbackCursor = /* @__PURE__ */ new WeakMap();
var _lastPlaybackEnd = /* @__PURE__ */ new WeakMap();
var _playbackElement = /* @__PURE__ */ new WeakMap();
var _playbackDestination = /* @__PURE__ */ new WeakMap();
var _playbackDestinationPromise = /* @__PURE__ */ new WeakMap();
var _useDefaultPlaybackDestination = /* @__PURE__ */ new WeakMap();
var _outputDeviceId = /* @__PURE__ */ new WeakMap();
var _outputDeviceSwitchGeneration = /* @__PURE__ */ new WeakMap();
var _playbackOutputGeneration = /* @__PURE__ */ new WeakMap();
var _playbackGeneration = /* @__PURE__ */ new WeakMap();
var _interruptChunkCount = /* @__PURE__ */ new WeakMap();
var _listeners = /* @__PURE__ */ new WeakMap();
var _VoiceClient_brand = /* @__PURE__ */ new WeakSet();
var VoiceClient = class {
  constructor(options) {
    _classPrivateMethodInitSpec(this, _VoiceClient_brand);
    _classPrivateFieldInitSpec(this, _status, "idle");
    _classPrivateFieldInitSpec(this, _transcript, []);
    _classPrivateFieldInitSpec(this, _metrics, null);
    _classPrivateFieldInitSpec(this, _turnMetrics, null);
    _classPrivateFieldInitSpec(this, _audioLevel, 0);
    _classPrivateFieldInitSpec(this, _isMuted, false);
    _classPrivateFieldInitSpec(this, _connected, false);
    _classPrivateFieldInitSpec(this, _error, null);
    _classPrivateFieldInitSpec(this, _outputDeviceError, null);
    _classPrivateFieldInitSpec(this, _lastCustomMessage, null);
    _classPrivateFieldInitSpec(this, _audioFormat, null);
    _classPrivateFieldInitSpec(this, _sampleRate, 16e3);
    _classPrivateFieldInitSpec(this, _interimTranscript, null);
    _classPrivateFieldInitSpec(this, _serverProtocolVersion, null);
    _classPrivateFieldInitSpec(this, _inCall, false);
    _classPrivateFieldInitSpec(this, _callGeneration, 0);
    _classPrivateFieldInitSpec(this, _serverCallAcknowledged, false);
    _classPrivateFieldInitSpec(this, _diagnostics, new ClientDiagnostics());
    _classPrivateFieldInitSpec(this, _audioReceivedForCurrentTurn, false);
    _classPrivateFieldInitSpec(this, _diagnosticTurnId, null);
    _classPrivateFieldInitSpec(this, _silenceThreshold, void 0);
    _classPrivateFieldInitSpec(this, _silenceDurationMs, void 0);
    _classPrivateFieldInitSpec(this, _interruptThreshold, void 0);
    _classPrivateFieldInitSpec(this, _interruptChunks, void 0);
    _classPrivateFieldInitSpec(this, _maxTranscriptMessages, void 0);
    _classPrivateFieldInitSpec(this, _transport, null);
    _classPrivateFieldInitSpec(this, _options2, void 0);
    _classPrivateFieldInitSpec(this, _audioContext, null);
    _classPrivateFieldInitSpec(this, _workletRegistered, false);
    _classPrivateFieldInitSpec(this, _workletNode, null);
    _classPrivateFieldInitSpec(this, _stream, null);
    _classPrivateFieldInitSpec(this, _silenceTimer, null);
    _classPrivateFieldInitSpec(this, _isSpeaking, false);
    _classPrivateFieldInitSpec(this, _playbackQueue, []);
    _classPrivateFieldInitSpec(this, _isPlaying, false);
    _classPrivateFieldInitSpec(this, _isScheduling, false);
    _classPrivateFieldInitSpec(this, _scheduledSources, /* @__PURE__ */ new Set());
    _classPrivateFieldInitSpec(this, _playbackCursor, 0);
    _classPrivateFieldInitSpec(this, _lastPlaybackEnd, null);
    _classPrivateFieldInitSpec(this, _playbackElement, null);
    _classPrivateFieldInitSpec(this, _playbackDestination, null);
    _classPrivateFieldInitSpec(this, _playbackDestinationPromise, null);
    _classPrivateFieldInitSpec(this, _useDefaultPlaybackDestination, false);
    _classPrivateFieldInitSpec(this, _outputDeviceId, void 0);
    _classPrivateFieldInitSpec(this, _outputDeviceSwitchGeneration, 0);
    _classPrivateFieldInitSpec(this, _playbackOutputGeneration, 0);
    _classPrivateFieldInitSpec(this, _playbackGeneration, 0);
    _classPrivateFieldInitSpec(this, _interruptChunkCount, 0);
    _classPrivateFieldInitSpec(this, _listeners, /* @__PURE__ */ new Map());
    _classPrivateFieldSet2(_options2, this, options);
    _classPrivateFieldSet2(_silenceThreshold, this, options.silenceThreshold ?? 0.04);
    _classPrivateFieldSet2(_silenceDurationMs, this, options.silenceDurationMs ?? 500);
    _classPrivateFieldSet2(_interruptThreshold, this, options.interruptThreshold ?? 0.05);
    _classPrivateFieldSet2(_interruptChunks, this, options.interruptChunks ?? 2);
    _classPrivateFieldSet2(_maxTranscriptMessages, this, options.maxTranscriptMessages ?? 200);
    _classPrivateFieldSet2(_outputDeviceId, this, options.outputDeviceId ?? "default");
  }
  get status() {
    return _classPrivateFieldGet2(_status, this);
  }
  get transcript() {
    return _classPrivateFieldGet2(_transcript, this);
  }
  get metrics() {
    return _classPrivateFieldGet2(_metrics, this);
  }
  /** Last stable terminal summary received for any speech or text turn. */
  get turnMetrics() {
    return _classPrivateFieldGet2(_turnMetrics, this);
  }
  get audioLevel() {
    return _classPrivateFieldGet2(_audioLevel, this);
  }
  get isMuted() {
    return _classPrivateFieldGet2(_isMuted, this);
  }
  get connected() {
    return _classPrivateFieldGet2(_connected, this);
  }
  get error() {
    return _classPrivateFieldGet2(_error, this);
  }
  get outputDeviceError() {
    return _classPrivateFieldGet2(_outputDeviceError, this);
  }
  /**
  * The current interim (partial) transcript from streaming STT.
  * Updates in real time as the user speaks. Cleared when the final
  * transcript is produced or the call reaches a terminal reset.
  * null when no interim text is available.
  */
  get interimTranscript() {
    return _classPrivateFieldGet2(_interimTranscript, this);
  }
  /**
  * The protocol version reported by the server.
  * null until the server sends its welcome message.
  */
  get serverProtocolVersion() {
    return _classPrivateFieldGet2(_serverProtocolVersion, this);
  }
  addEventListener(event, listener) {
    let set = _classPrivateFieldGet2(_listeners, this).get(event);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      _classPrivateFieldGet2(_listeners, this).set(event, set);
    }
    set.add(listener);
  }
  removeEventListener(event, listener) {
    _classPrivateFieldGet2(_listeners, this).get(event)?.delete(listener);
  }
  connect() {
    if (_classPrivateFieldGet2(_transport, this)) return;
    const transport = _classPrivateFieldGet2(_options2, this).transport ?? new WebSocketVoiceTransport({
      agent: _classPrivateFieldGet2(_options2, this).agent,
      name: _classPrivateFieldGet2(_options2, this).name,
      host: _classPrivateFieldGet2(_options2, this).host,
      query: _classPrivateFieldGet2(_options2, this).query
    });
    transport.onopen = () => {
      _classPrivateFieldSet2(_connected, this, true);
      _classPrivateFieldSet2(_error, this, null);
      transport.sendJSON({
        type: "hello",
        protocol_version: 1
      });
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "connectionchange", true);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", null);
      if (_classPrivateFieldGet2(_inCall, this)) {
        _classPrivateFieldSet2(_serverCallAcknowledged, this, false);
        transport.sendJSON({ type: "start_call" });
      }
    };
    transport.onclose = (info) => {
      _classPrivateFieldGet2(_diagnostics, this).emit("connection.closed", {
        ...info?.code === void 0 ? {} : { code: info.code },
        clean: info?.wasClean ?? false
      });
      _classPrivateFieldSet2(_connected, this, false);
      _assertClassBrand(_VoiceClient_brand, this, _clearInterimTranscript).call(this);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "connectionchange", false);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "connectiondiagnostic", {
        type: "close",
        ...info
      });
    };
    transport.onerror = (cause) => {
      _classPrivateFieldGet2(_diagnostics, this).emit("connection.error", { error: toVoiceError(cause, "Connection failed") });
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "connectiondiagnostic", {
        type: "error",
        cause
      });
      _classPrivateFieldSet2(_error, this, "Connection lost. Reconnecting...");
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", _classPrivateFieldGet2(_error, this));
    };
    transport.onmessage = (data) => {
      if (typeof data === "string") _assertClassBrand(_VoiceClient_brand, this, _handleJSONMessage).call(this, data);
      else if (data instanceof Blob) data.arrayBuffer().then((buffer) => {
        _assertClassBrand(_VoiceClient_brand, this, _recordAudioReceived).call(this, buffer.byteLength);
        _classPrivateFieldGet2(_playbackQueue, this).push(buffer);
        _assertClassBrand(_VoiceClient_brand, this, _processPlaybackQueue).call(this);
      });
      else if (data instanceof ArrayBuffer) {
        _assertClassBrand(_VoiceClient_brand, this, _recordAudioReceived).call(this, data.byteLength);
        _classPrivateFieldGet2(_playbackQueue, this).push(data);
        _assertClassBrand(_VoiceClient_brand, this, _processPlaybackQueue).call(this);
      }
    };
    _classPrivateFieldSet2(_transport, this, transport);
    transport.connect();
  }
  disconnect() {
    this.endCall();
    _classPrivateFieldGet2(_diagnostics, this).emit("connection.disconnecting");
    _classPrivateFieldGet2(_transport, this)?.disconnect();
    _classPrivateFieldSet2(_transport, this, null);
    _classPrivateFieldSet2(_connected, this, false);
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "connectionchange", false);
  }
  async startCall() {
    var _this$callGeneration;
    if (!_classPrivateFieldGet2(_transport, this)?.connected) {
      _classPrivateFieldSet2(_error, this, "Cannot start call: not connected. Call connect() first.");
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", _classPrivateFieldGet2(_error, this));
      return;
    }
    if (_classPrivateFieldGet2(_inCall, this)) return;
    _assertClassBrand(_VoiceClient_brand, this, _clearInterimTranscript).call(this);
    const callGeneration = _classPrivateFieldSet2(_callGeneration, this, (_this$callGeneration = _classPrivateFieldGet2(_callGeneration, this), ++_this$callGeneration));
    _classPrivateFieldSet2(_inCall, this, true);
    _classPrivateFieldSet2(_serverCallAcknowledged, this, false);
    _classPrivateFieldSet2(_error, this, null);
    _classPrivateFieldSet2(_metrics, this, null);
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", null);
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "metricschange", null);
    const startMsg = { type: "start_call" };
    if (_classPrivateFieldGet2(_options2, this).preferredFormat) startMsg.preferred_format = _classPrivateFieldGet2(_options2, this).preferredFormat;
    _classPrivateFieldGet2(_diagnostics, this).emit("call.starting");
    _classPrivateFieldGet2(_transport, this).sendJSON(startMsg);
    const ctx = await _assertClassBrand(_VoiceClient_brand, this, _getAudioContext).call(this);
    if (_assertClassBrand(_VoiceClient_brand, this, _abortStaleCallStartup).call(this, callGeneration)) return;
    await _assertClassBrand(_VoiceClient_brand, this, _getPlaybackDestination).call(this, ctx);
    if (_assertClassBrand(_VoiceClient_brand, this, _abortStaleCallStartup).call(this, callGeneration)) return;
    if (_classPrivateFieldGet2(_options2, this).audioInput) {
      _classPrivateFieldGet2(_diagnostics, this).emit("microphone.starting", { source: "custom" });
      _classPrivateFieldGet2(_options2, this).audioInput.onAudioLevel = (rms) => _assertClassBrand(_VoiceClient_brand, this, _processAudioLevel).call(this, rms);
      _classPrivateFieldGet2(_options2, this).audioInput.onAudioData = (pcm) => {
        if (_classPrivateFieldGet2(_transport, this)?.connected && !_classPrivateFieldGet2(_isMuted, this)) _classPrivateFieldGet2(_transport, this).sendBinary(pcm);
      };
      await _classPrivateFieldGet2(_options2, this).audioInput.start();
      _classPrivateFieldGet2(_diagnostics, this).emit("microphone.ready", { source: "custom" });
    } else await _assertClassBrand(_VoiceClient_brand, this, _startMic).call(this);
    if (!_assertClassBrand(_VoiceClient_brand, this, _abortStaleCallStartup).call(this, callGeneration)) _classPrivateFieldGet2(_diagnostics, this).emit("call.local_ready");
  }
  endCall() {
    var _this$callGeneration2;
    const wasInCall = _classPrivateFieldGet2(_inCall, this);
    _classPrivateFieldSet2(_callGeneration, this, (_this$callGeneration2 = _classPrivateFieldGet2(_callGeneration, this), _this$callGeneration2++, _this$callGeneration2));
    _classPrivateFieldSet2(_inCall, this, false);
    _classPrivateFieldSet2(_serverCallAcknowledged, this, false);
    if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({ type: "end_call" });
    _assertClassBrand(_VoiceClient_brand, this, _stopLocalCall).call(this);
    _assertClassBrand(_VoiceClient_brand, this, _clearInterimTranscript).call(this);
    _classPrivateFieldSet2(_status, this, "idle");
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "statuschange", "idle");
    if (wasInCall) _classPrivateFieldGet2(_diagnostics, this).emit("call.ended", { reason: "requested" });
  }
  toggleMute() {
    _classPrivateFieldSet2(_isMuted, this, !_classPrivateFieldGet2(_isMuted, this));
    if (_classPrivateFieldGet2(_isMuted, this)) {
      _classPrivateFieldSet2(_audioLevel, this, 0);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "audiolevelchange", 0);
    }
    if (_classPrivateFieldGet2(_isMuted, this) && _classPrivateFieldGet2(_isSpeaking, this)) {
      _classPrivateFieldSet2(_isSpeaking, this, false);
      if (_classPrivateFieldGet2(_silenceTimer, this)) {
        clearTimeout(_classPrivateFieldGet2(_silenceTimer, this));
        _classPrivateFieldSet2(_silenceTimer, this, null);
      }
      if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({ type: "end_of_speech" });
    }
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "mutechange", _classPrivateFieldGet2(_isMuted, this));
  }
  /**
  * Send a text message to the agent. The agent processes it through
  * `onTurn()` (bypassing STT) and responds with text transcript and
  * TTS audio (if in a call) or text-only (if not).
  */
  sendText(text) {
    if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({
      type: "text_message",
      text
    });
  }
  /**
  * Send arbitrary JSON to the agent. Use this for app-level messages
  * that are not part of the voice protocol (e.g. `{ type: "kick_speaker" }`).
  * The server receives these in the consumer's `onMessage()` handler.
  */
  sendJSON(data) {
    if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON(data);
  }
  /**
  * Set the preferred audio output device for assistant playback.
  * Unsupported browsers continue playing through the default output.
  */
  async setOutputDevice(outputDeviceId) {
    var _this$outputDeviceSwi;
    _classPrivateFieldSet2(_outputDeviceId, this, outputDeviceId ?? "default");
    const generation = _classPrivateFieldSet2(_outputDeviceSwitchGeneration, this, (_this$outputDeviceSwi = _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this), ++_this$outputDeviceSwi));
    if (_classPrivateFieldGet2(_playbackElement, this)) await _assertClassBrand(_VoiceClient_brand, this, _applyOutputDevice).call(this, _classPrivateFieldGet2(_playbackElement, this), generation);
  }
  /**
  * The last custom (non-voice-protocol) message received from the server.
  * Listen for the `"custommessage"` event to be notified when this changes.
  */
  get lastCustomMessage() {
    return _classPrivateFieldGet2(_lastCustomMessage, this);
  }
  /**
  * The audio format the server declared for binary payloads.
  * Set when the server sends `audio_config` at call start.
  */
  get audioFormat() {
    return _classPrivateFieldGet2(_audioFormat, this);
  }
  /**
  * The sample rate (Hz) the server declared for raw pcm16 payloads.
  * Set when the server sends `audio_config` at call start. Defaults to 16000.
  */
  get sampleRate() {
    return _classPrivateFieldGet2(_sampleRate, this);
  }
};
function _emit(event, data) {
  const set = _classPrivateFieldGet2(_listeners, this).get(event);
  if (set) for (const listener of set) listener(data);
}
function _trimTranscript() {
  if (_classPrivateFieldGet2(_transcript, this).length > _classPrivateFieldGet2(_maxTranscriptMessages, this)) _classPrivateFieldSet2(_transcript, this, _classPrivateFieldGet2(_transcript, this).slice(-_classPrivateFieldGet2(_maxTranscriptMessages, this)));
}
function _setOutputDeviceError(error) {
  if (_classPrivateFieldGet2(_outputDeviceError, this) === error) return;
  _classPrivateFieldSet2(_outputDeviceError, this, error);
  _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "outputdeviceerror", error);
}
function _clearInterimTranscript() {
  _classPrivateFieldSet2(_interimTranscript, this, null);
  _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "interimtranscript", null);
}
function _isCurrentCallStartup(callGeneration) {
  return _classPrivateFieldGet2(_inCall, this) && _classPrivateFieldGet2(_callGeneration, this) === callGeneration;
}
function _abortStaleCallStartup(callGeneration) {
  if (_assertClassBrand(_VoiceClient_brand, this, _isCurrentCallStartup).call(this, callGeneration)) return false;
  if (!_classPrivateFieldGet2(_inCall, this)) _assertClassBrand(_VoiceClient_brand, this, _stopLocalCall).call(this);
  return true;
}
function _stopLocalCall() {
  if (_classPrivateFieldGet2(_options2, this).audioInput) {
    _classPrivateFieldGet2(_options2, this).audioInput.stop();
    _classPrivateFieldGet2(_options2, this).audioInput.onAudioLevel = null;
    _classPrivateFieldGet2(_options2, this).audioInput.onAudioData = null;
  } else _assertClassBrand(_VoiceClient_brand, this, _stopMic).call(this);
  _assertClassBrand(_VoiceClient_brand, this, _stopPlayback).call(this);
  _assertClassBrand(_VoiceClient_brand, this, _closeAudioContext).call(this);
  _assertClassBrand(_VoiceClient_brand, this, _resetDetection).call(this);
}
function _recordAudioReceived(bytes) {
  if (_classPrivateFieldGet2(_audioReceivedForCurrentTurn, this)) return;
  _classPrivateFieldSet2(_audioReceivedForCurrentTurn, this, true);
  _classPrivateFieldGet2(_diagnostics, this).emit("audio.received", {
    bytes,
    ..._classPrivateFieldGet2(_diagnosticTurnId, this) === null ? {} : { turn_id: _classPrivateFieldGet2(_diagnosticTurnId, this) }
  });
}
function _handleJSONMessage(data) {
  let msg;
  try {
    msg = JSON.parse(data);
  } catch {
    return;
  }
  switch (msg.type) {
    case "welcome": {
      const diagnosticsEnabled = (typeof msg.diagnostics === "object" && msg.diagnostics !== null ? msg.diagnostics : null)?.browser_console === true;
      _classPrivateFieldGet2(_diagnostics, this).setEnabled(diagnosticsEnabled);
      if (diagnosticsEnabled) _classPrivateFieldGet2(_diagnostics, this).emit("connection.ready", { protocol_version: msg.protocol_version });
      _classPrivateFieldSet2(_serverProtocolVersion, this, msg.protocol_version);
      if (msg.protocol_version !== 1) console.warn(`[VoiceClient] Protocol version mismatch: client=1, server=${msg.protocol_version}`);
      break;
    }
    case "diagnostic":
      if (typeof msg.event === "string" && typeof msg.timestamp === "number" && Number.isFinite(msg.timestamp)) {
        const data2 = typeof msg.data === "object" && msg.data !== null ? msg.data : void 0;
        if (msg.event === "audio.first_sent" && typeof data2?.turn_id === "string") {
          _classPrivateFieldSet2(_diagnosticTurnId, this, data2.turn_id);
          _classPrivateFieldSet2(_audioReceivedForCurrentTurn, this, false);
        }
        _classPrivateFieldGet2(_diagnostics, this).receive({
          event: msg.event,
          timestamp: msg.timestamp,
          ...data2 === void 0 ? {} : { data: data2 }
        });
      }
      break;
    case "audio_config":
      _classPrivateFieldSet2(_serverCallAcknowledged, this, true);
      _classPrivateFieldSet2(_audioFormat, this, msg.format);
      _classPrivateFieldSet2(_sampleRate, this, typeof msg.sampleRate === "number" && msg.sampleRate > 0 ? msg.sampleRate : 16e3);
      break;
    case "status":
      _classPrivateFieldSet2(_status, this, msg.status);
      if (msg.status === "thinking" || msg.status === "speaking") {
        _classPrivateFieldSet2(_audioReceivedForCurrentTurn, this, false);
        if (msg.status === "thinking") _classPrivateFieldSet2(_diagnosticTurnId, this, null);
      }
      if (msg.status === "idle" && _classPrivateFieldGet2(_inCall, this)) {
        var _this$callGeneration4;
        if (!(_classPrivateFieldGet2(_serverCallAcknowledged, this) || _classPrivateFieldGet2(_error, this) !== null)) {
          _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "statuschange", _classPrivateFieldGet2(_status, this));
          break;
        }
        _classPrivateFieldSet2(_callGeneration, this, (_this$callGeneration4 = _classPrivateFieldGet2(_callGeneration, this), _this$callGeneration4++, _this$callGeneration4));
        _classPrivateFieldSet2(_inCall, this, false);
        _classPrivateFieldSet2(_serverCallAcknowledged, this, false);
        _assertClassBrand(_VoiceClient_brand, this, _stopLocalCall).call(this);
        _assertClassBrand(_VoiceClient_brand, this, _clearInterimTranscript).call(this);
      }
      if (msg.status === "listening") {
        _classPrivateFieldSet2(_serverCallAcknowledged, this, true);
        _classPrivateFieldSet2(_error, this, null);
        _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", null);
      } else if (msg.status === "thinking" || msg.status === "speaking") _classPrivateFieldSet2(_serverCallAcknowledged, this, true);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "statuschange", _classPrivateFieldGet2(_status, this));
      break;
    case "transcript_interim":
      _classPrivateFieldSet2(_interimTranscript, this, msg.text);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "interimtranscript", _classPrivateFieldGet2(_interimTranscript, this));
      break;
    case "playback_interrupt":
      _assertClassBrand(_VoiceClient_brand, this, _stopPlayback).call(this, "server_interrupt");
      break;
    case "transcript":
      _classPrivateFieldSet2(_interimTranscript, this, null);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "interimtranscript", null);
      if (msg.role === "user" && _classPrivateFieldGet2(_isPlaying, this)) _assertClassBrand(_VoiceClient_brand, this, _stopPlayback).call(this, "user_utterance");
      _classPrivateFieldSet2(_transcript, this, [..._classPrivateFieldGet2(_transcript, this), {
        role: msg.role,
        text: msg.text,
        timestamp: Date.now()
      }]);
      _assertClassBrand(_VoiceClient_brand, this, _trimTranscript).call(this);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "transcriptchange", _classPrivateFieldGet2(_transcript, this));
      break;
    case "transcript_start":
      _classPrivateFieldSet2(_transcript, this, [..._classPrivateFieldGet2(_transcript, this), {
        role: "assistant",
        text: "",
        timestamp: Date.now()
      }]);
      _assertClassBrand(_VoiceClient_brand, this, _trimTranscript).call(this);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "transcriptchange", _classPrivateFieldGet2(_transcript, this));
      break;
    case "transcript_delta": {
      if (_classPrivateFieldGet2(_transcript, this).length === 0) break;
      const updated = [..._classPrivateFieldGet2(_transcript, this)];
      const last = updated[updated.length - 1];
      if (last.role === "assistant") {
        updated[updated.length - 1] = {
          ...last,
          text: last.text + msg.text
        };
        _classPrivateFieldSet2(_transcript, this, updated);
        _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "transcriptchange", _classPrivateFieldGet2(_transcript, this));
      }
      break;
    }
    case "transcript_end": {
      if (_classPrivateFieldGet2(_transcript, this).length === 0) break;
      const updated = [..._classPrivateFieldGet2(_transcript, this)];
      const last = updated[updated.length - 1];
      if (last.role === "assistant") {
        updated[updated.length - 1] = {
          ...last,
          text: msg.text
        };
        _classPrivateFieldSet2(_transcript, this, updated);
        _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "transcriptchange", _classPrivateFieldGet2(_transcript, this));
      }
      break;
    }
    case "metrics":
      _classPrivateFieldSet2(_metrics, this, {
        llm_ms: msg.llm_ms,
        tts_ms: msg.tts_ms,
        first_audio_ms: msg.first_audio_ms,
        total_ms: msg.total_ms
      });
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "metricschange", _classPrivateFieldGet2(_metrics, this));
      break;
    case "turn_metrics": {
      const { type: _type, ...payload } = msg;
      const metrics = payload;
      _classPrivateFieldSet2(_turnMetrics, this, metrics);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "turnmetrics", metrics);
      break;
    }
    case "completion_outcome": {
      const outcome = {
        code: msg.code,
        stage: "llm",
        ...msg.finishReason !== void 0 ? { finishReason: msg.finishReason } : {},
        partialOutput: msg.partialOutput
      };
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "completionoutcome", outcome);
      break;
    }
    case "error": {
      const voiceError = {
        message: msg.message,
        ...msg.code !== void 0 ? { code: msg.code } : {},
        ...msg.stage !== void 0 ? { stage: msg.stage } : {},
        ...msg.retryable !== void 0 ? { retryable: msg.retryable } : {}
      };
      _classPrivateFieldSet2(_error, this, voiceError.message);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "voiceerror", voiceError);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", _classPrivateFieldGet2(_error, this));
      break;
    }
    default:
      _classPrivateFieldSet2(_lastCustomMessage, this, msg);
      _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "custommessage", msg);
      break;
  }
}
async function _getAudioContext() {
  if (!_classPrivateFieldGet2(_audioContext, this)) _classPrivateFieldSet2(_audioContext, this, new AudioContext({ sampleRate: 48e3 }));
  if (_classPrivateFieldGet2(_audioContext, this).state === "suspended") await _classPrivateFieldGet2(_audioContext, this).resume();
  return _classPrivateFieldGet2(_audioContext, this);
}
function _closeAudioContext() {
  if (_classPrivateFieldGet2(_audioContext, this)) {
    _assertClassBrand(_VoiceClient_brand, this, _closePlaybackOutput).call(this);
    _classPrivateFieldGet2(_audioContext, this).close().catch(() => {
    });
    _classPrivateFieldSet2(_audioContext, this, null);
    _classPrivateFieldSet2(_workletRegistered, this, false);
  }
}
async function _getPlaybackDestination(ctx) {
  if (_classPrivateFieldGet2(_playbackDestinationPromise, this)) return _classPrivateFieldGet2(_playbackDestinationPromise, this);
  if (_classPrivateFieldGet2(_playbackDestination, this)) return _classPrivateFieldGet2(_playbackDestination, this);
  if (_classPrivateFieldGet2(_useDefaultPlaybackDestination, this)) return ctx.destination;
  const outputGeneration = _classPrivateFieldGet2(_playbackOutputGeneration, this);
  const promise = _assertClassBrand(_VoiceClient_brand, this, _initializePlaybackDestination).call(this, ctx, outputGeneration);
  _classPrivateFieldSet2(_playbackDestinationPromise, this, promise);
  try {
    return await promise;
  } finally {
    if (_classPrivateFieldGet2(_playbackDestinationPromise, this) === promise) _classPrivateFieldSet2(_playbackDestinationPromise, this, null);
  }
}
async function _initializePlaybackDestination(ctx, outputGeneration) {
  try {
    const destination = ctx.createMediaStreamDestination();
    const audio = new Audio();
    audio.autoplay = true;
    audio.srcObject = destination.stream;
    _classPrivateFieldSet2(_playbackElement, this, audio);
    _classPrivateFieldSet2(_playbackDestination, this, destination);
    await _assertClassBrand(_VoiceClient_brand, this, _applyOutputDevice).call(this, audio, _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this));
    if (!_assertClassBrand(_VoiceClient_brand, this, _isCurrentPlaybackOutput).call(this, audio, outputGeneration)) {
      _assertClassBrand(_VoiceClient_brand, this, _releasePlaybackElement).call(this, audio);
      return ctx.destination;
    }
    await audio.play();
    if (!_assertClassBrand(_VoiceClient_brand, this, _isCurrentPlaybackOutput).call(this, audio, outputGeneration)) {
      _assertClassBrand(_VoiceClient_brand, this, _releasePlaybackElement).call(this, audio);
      return ctx.destination;
    }
    return destination;
  } catch (err) {
    console.warn("[VoiceClient] HTMLAudioElement playback output unavailable; using default AudioContext destination.", err);
    _assertClassBrand(_VoiceClient_brand, this, _closePlaybackOutput).call(this);
    _classPrivateFieldSet2(_useDefaultPlaybackDestination, this, true);
    return ctx.destination;
  }
}
function _isCurrentPlaybackOutput(audio, outputGeneration) {
  return _classPrivateFieldGet2(_playbackElement, this) === audio && _classPrivateFieldGet2(_playbackOutputGeneration, this) === outputGeneration;
}
async function _applyOutputDevice(audio, generation) {
  const sinkId = _classPrivateFieldGet2(_outputDeviceId, this);
  const setSinkId = audio.setSinkId;
  if (!setSinkId) {
    if (sinkId === "default") {
      _assertClassBrand(_VoiceClient_brand, this, _setOutputDeviceError).call(this, null);
      return;
    }
    _assertClassBrand(_VoiceClient_brand, this, _setOutputDeviceError).call(this, UNSUPPORTED_OUTPUT_DEVICE_ERROR);
    return;
  }
  try {
    await setSinkId.call(audio, sinkId);
    if (generation !== _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this) || sinkId !== _classPrivateFieldGet2(_outputDeviceId, this)) {
      if (_classPrivateFieldGet2(_playbackElement, this) === audio) await _assertClassBrand(_VoiceClient_brand, this, _applyOutputDevice).call(this, audio, _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this));
      return;
    }
    if (_classPrivateFieldGet2(_outputDeviceError, this) === UNSUPPORTED_OUTPUT_DEVICE_ERROR || _classPrivateFieldGet2(_outputDeviceError, this) === OUTPUT_DEVICE_SWITCH_ERROR) _assertClassBrand(_VoiceClient_brand, this, _setOutputDeviceError).call(this, null);
  } catch {
    if (generation !== _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this) || sinkId !== _classPrivateFieldGet2(_outputDeviceId, this)) {
      if (_classPrivateFieldGet2(_playbackElement, this) === audio) await _assertClassBrand(_VoiceClient_brand, this, _applyOutputDevice).call(this, audio, _classPrivateFieldGet2(_outputDeviceSwitchGeneration, this));
      return;
    }
    _assertClassBrand(_VoiceClient_brand, this, _setOutputDeviceError).call(this, OUTPUT_DEVICE_SWITCH_ERROR);
  }
}
function _closePlaybackOutput() {
  var _this$playbackOutputG;
  _classPrivateFieldSet2(_playbackOutputGeneration, this, (_this$playbackOutputG = _classPrivateFieldGet2(_playbackOutputGeneration, this), _this$playbackOutputG++, _this$playbackOutputG));
  if (_classPrivateFieldGet2(_playbackElement, this)) {
    _assertClassBrand(_VoiceClient_brand, this, _releasePlaybackElement).call(this, _classPrivateFieldGet2(_playbackElement, this));
    _classPrivateFieldSet2(_playbackElement, this, null);
  }
  _classPrivateFieldSet2(_playbackDestination, this, null);
  _classPrivateFieldSet2(_playbackDestinationPromise, this, null);
  _classPrivateFieldSet2(_useDefaultPlaybackDestination, this, false);
}
function _releasePlaybackElement(audio) {
  audio.pause();
  audio.srcObject = null;
}
async function _playAudio(audioData, generation) {
  try {
    const ctx = await _assertClassBrand(_VoiceClient_brand, this, _getAudioContext).call(this);
    let audioBuffer;
    if (_classPrivateFieldGet2(_audioFormat, this) === "pcm16") {
      const int16 = new Int16Array(audioData);
      audioBuffer = ctx.createBuffer(1, int16.length, _classPrivateFieldGet2(_sampleRate, this));
      const channel = audioBuffer.getChannelData(0);
      for (let i = 0; i < int16.length; i++) channel[i] = int16[i] / 32768;
    } else audioBuffer = await ctx.decodeAudioData(audioData.slice(0));
    if (generation !== _classPrivateFieldGet2(_playbackGeneration, this)) return;
    if (_classPrivateFieldGet2(_playbackElement, this) && _classPrivateFieldGet2(_scheduledSources, this).size === 0 && _classPrivateFieldGet2(_lastPlaybackEnd, this) !== null && ctx.currentTime - _classPrivateFieldGet2(_lastPlaybackEnd, this) > 0.3) _assertClassBrand(_VoiceClient_brand, this, _closePlaybackOutput).call(this);
    const destination = await _assertClassBrand(_VoiceClient_brand, this, _getPlaybackDestination).call(this, ctx);
    if (generation !== _classPrivateFieldGet2(_playbackGeneration, this)) return;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(destination);
    _classPrivateFieldGet2(_scheduledSources, this).add(source);
    source.onended = () => {
      _classPrivateFieldGet2(_scheduledSources, this).delete(source);
      if (generation === _classPrivateFieldGet2(_playbackGeneration, this) && !_classPrivateFieldGet2(_isScheduling, this) && _classPrivateFieldGet2(_scheduledSources, this).size === 0 && _classPrivateFieldGet2(_playbackQueue, this).length === 0) {
        _classPrivateFieldSet2(_isPlaying, this, false);
        _classPrivateFieldGet2(_diagnostics, this).emit("playback.completed");
      }
    };
    const startAt = Math.max(ctx.currentTime, _classPrivateFieldGet2(_playbackCursor, this));
    _classPrivateFieldSet2(_playbackCursor, this, startAt + audioBuffer.duration);
    _classPrivateFieldSet2(_lastPlaybackEnd, this, _classPrivateFieldGet2(_playbackCursor, this));
    source.start(startAt);
  } catch (err) {
    _classPrivateFieldGet2(_diagnostics, this).emit("playback.error", { error: toVoiceError(err, "Playback failed") });
    console.error("[VoiceClient] Audio playback error:", err);
  }
}
async function _processPlaybackQueue() {
  if (_classPrivateFieldGet2(_isScheduling, this) || _classPrivateFieldGet2(_playbackQueue, this).length === 0) return;
  _classPrivateFieldSet2(_isScheduling, this, true);
  _classPrivateFieldSet2(_isPlaying, this, true);
  _classPrivateFieldGet2(_diagnostics, this).emit("playback.started", { chunks: _classPrivateFieldGet2(_playbackQueue, this).length });
  const generation = _classPrivateFieldGet2(_playbackGeneration, this);
  while (generation === _classPrivateFieldGet2(_playbackGeneration, this) && _classPrivateFieldGet2(_playbackQueue, this).length > 0) {
    const audioData = _classPrivateFieldGet2(_playbackQueue, this).shift();
    await _assertClassBrand(_VoiceClient_brand, this, _playAudio).call(this, audioData, generation);
  }
  if (generation === _classPrivateFieldGet2(_playbackGeneration, this)) {
    _classPrivateFieldSet2(_isScheduling, this, false);
    if (_classPrivateFieldGet2(_scheduledSources, this).size === 0) _classPrivateFieldSet2(_isPlaying, this, false);
  }
}
function _stopPlayback(reason = "stopped") {
  var _this$playbackGenerat;
  const wasActive = _classPrivateFieldGet2(_isPlaying, this) || _classPrivateFieldGet2(_isScheduling, this) || _classPrivateFieldGet2(_playbackQueue, this).length > 0 || _classPrivateFieldGet2(_scheduledSources, this).size > 0;
  _classPrivateFieldSet2(_playbackGeneration, this, (_this$playbackGenerat = _classPrivateFieldGet2(_playbackGeneration, this), _this$playbackGenerat++, _this$playbackGenerat));
  const sources = [..._classPrivateFieldGet2(_scheduledSources, this)];
  _classPrivateFieldGet2(_scheduledSources, this).clear();
  for (const source of sources) try {
    source.stop();
  } catch {
  }
  _classPrivateFieldSet2(_playbackQueue, this, []);
  _classPrivateFieldSet2(_isPlaying, this, false);
  _classPrivateFieldSet2(_isScheduling, this, false);
  _classPrivateFieldSet2(_playbackCursor, this, 0);
  _classPrivateFieldSet2(_lastPlaybackEnd, this, _classPrivateFieldGet2(_audioContext, this) ? _classPrivateFieldGet2(_audioContext, this).currentTime : null);
  if (wasActive) _classPrivateFieldGet2(_diagnostics, this).emit("playback.stopped", { reason });
}
async function _startMic() {
  _classPrivateFieldGet2(_diagnostics, this).emit("microphone.starting", { source: "browser" });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: {
      sampleRate: { ideal: 48e3 },
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    } });
    _classPrivateFieldSet2(_stream, this, stream);
    const ctx = await _assertClassBrand(_VoiceClient_brand, this, _getAudioContext).call(this);
    if (!_classPrivateFieldGet2(_workletRegistered, this)) {
      const blob = new Blob([WORKLET_PROCESSOR], { type: "application/javascript" });
      const workletUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(workletUrl);
      URL.revokeObjectURL(workletUrl);
      _classPrivateFieldSet2(_workletRegistered, this, true);
    }
    const source = ctx.createMediaStreamSource(stream);
    const workletNode = new AudioWorkletNode(ctx, "audio-capture-processor");
    _classPrivateFieldSet2(_workletNode, this, workletNode);
    workletNode.port.onmessage = (event) => {
      if (event.data.type === "audio" && !_classPrivateFieldGet2(_isMuted, this)) {
        const samples = event.data.samples;
        const rms = computeRMS(samples);
        const pcm = floatTo16BitPCM(samples);
        if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendBinary(pcm);
        _assertClassBrand(_VoiceClient_brand, this, _processAudioLevel).call(this, rms);
      }
    };
    source.connect(workletNode);
    workletNode.connect(ctx.destination);
    _classPrivateFieldGet2(_diagnostics, this).emit("microphone.ready", { source: "browser" });
  } catch (err) {
    _classPrivateFieldGet2(_diagnostics, this).emit("microphone.error", { error: toVoiceError(err, "Microphone failed") });
    console.error("[VoiceClient] Mic error:", err);
    _classPrivateFieldSet2(_error, this, "Microphone access denied. Please allow microphone access and try again.");
    _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "error", _classPrivateFieldGet2(_error, this));
  }
}
function _stopMic() {
  const wasActive = _classPrivateFieldGet2(_workletNode, this) !== null || _classPrivateFieldGet2(_stream, this) !== null;
  _classPrivateFieldGet2(_workletNode, this)?.disconnect();
  _classPrivateFieldSet2(_workletNode, this, null);
  _classPrivateFieldGet2(_stream, this)?.getTracks().forEach((track) => track.stop());
  _classPrivateFieldSet2(_stream, this, null);
  if (wasActive) _classPrivateFieldGet2(_diagnostics, this).emit("microphone.stopped");
  _assertClassBrand(_VoiceClient_brand, this, _resetDetection).call(this);
}
function _processAudioLevel(rms) {
  if (_classPrivateFieldGet2(_isMuted, this)) return;
  _classPrivateFieldSet2(_audioLevel, this, rms);
  _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "audiolevelchange", rms);
  if (_classPrivateFieldGet2(_isPlaying, this) && rms > _classPrivateFieldGet2(_interruptThreshold, this)) {
    var _this$interruptChunkC;
    _classPrivateFieldSet2(_interruptChunkCount, this, (_this$interruptChunkC = _classPrivateFieldGet2(_interruptChunkCount, this), _this$interruptChunkC++, _this$interruptChunkC));
    if (_classPrivateFieldGet2(_interruptChunkCount, this) >= _classPrivateFieldGet2(_interruptChunks, this)) {
      _classPrivateFieldGet2(_diagnostics, this).emit("speech.interrupt_detected");
      _assertClassBrand(_VoiceClient_brand, this, _stopPlayback).call(this, "speech_interrupt");
      _classPrivateFieldSet2(_interruptChunkCount, this, 0);
      if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({ type: "interrupt" });
    }
  } else _classPrivateFieldSet2(_interruptChunkCount, this, 0);
  if (rms > _classPrivateFieldGet2(_silenceThreshold, this)) {
    if (!_classPrivateFieldGet2(_isSpeaking, this)) {
      _classPrivateFieldSet2(_isSpeaking, this, true);
      _classPrivateFieldGet2(_diagnostics, this).emit("speech.started");
      if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({ type: "start_of_speech" });
    }
    if (_classPrivateFieldGet2(_silenceTimer, this)) {
      clearTimeout(_classPrivateFieldGet2(_silenceTimer, this));
      _classPrivateFieldSet2(_silenceTimer, this, null);
    }
  } else if (_classPrivateFieldGet2(_isSpeaking, this)) {
    if (!_classPrivateFieldGet2(_silenceTimer, this)) _classPrivateFieldSet2(_silenceTimer, this, setTimeout(() => {
      _classPrivateFieldSet2(_isSpeaking, this, false);
      _classPrivateFieldSet2(_silenceTimer, this, null);
      _classPrivateFieldGet2(_diagnostics, this).emit("speech.ended");
      if (_classPrivateFieldGet2(_transport, this)?.connected) _classPrivateFieldGet2(_transport, this).sendJSON({ type: "end_of_speech" });
    }, _classPrivateFieldGet2(_silenceDurationMs, this)));
  }
}
function _resetDetection() {
  if (_classPrivateFieldGet2(_silenceTimer, this)) {
    clearTimeout(_classPrivateFieldGet2(_silenceTimer, this));
    _classPrivateFieldSet2(_silenceTimer, this, null);
  }
  _classPrivateFieldSet2(_isSpeaking, this, false);
  _classPrivateFieldSet2(_interruptChunkCount, this, 0);
  _classPrivateFieldSet2(_audioLevel, this, 0);
  _assertClassBrand(_VoiceClient_brand, this, _emit).call(this, "audiolevelchange", 0);
}

// src/client.js
var $ = (id) => document.getElementById(id);
var transcriptEl = $("transcript");
var interimEl = $("interim");
var statusEl = $("status");
var metricsEl = $("metrics");
var errorEl = $("error");
var startBtn = $("startCall");
var muteBtn = $("muteBtn");
var chatForm = $("chatForm");
var chatInput = $("chatInput");
var businessNameEl = $("businessName");
var client = null;
var inCall = false;
var chatMessages = [];
function addMessage(role, text) {
  if (!text) return;
  const row = document.createElement("div");
  row.className = `msg ${role === "assistant" || role === "agent" ? "agent" : "caller"}`;
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = role === "assistant" || role === "agent" ? "FRONT DESK" : "YOU";
  const body = document.createElement("span");
  body.textContent = text;
  row.append(who, body);
  transcriptEl.append(row);
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
}
function renderTranscript(messages) {
  transcriptEl.innerHTML = "";
  for (const message of messages || []) addMessage(message.role, message.text);
}
function ensureClient() {
  if (client) return client;
  client = new VoiceClient({ agent: "FrontDeskAgent" });
  client.addEventListener("statuschange", (status) => {
    statusEl.textContent = String(status);
    statusEl.dataset.state = String(status);
    startBtn.textContent = status === "idle" ? "Start voice call" : "End call";
  });
  client.addEventListener("transcriptchange", (messages) => renderTranscript(messages));
  client.addEventListener("interimtranscript", (text) => {
    interimEl.textContent = text || "";
  });
  client.addEventListener("metricschange", (metrics) => {
    if (!metrics) return;
    metricsEl.textContent = `first audio ${metrics.first_audio_ms ?? "?"} ms \xB7 LLM ${metrics.llm_ms ?? "?"} ms \xB7 TTS ${metrics.tts_ms ?? "?"} ms`;
  });
  client.addEventListener("error", (err) => {
    errorEl.textContent = err ? String(err) : "";
  });
  client.connect();
  return client;
}
startBtn.addEventListener("click", async () => {
  const c = ensureClient();
  if (!inCall) {
    await c.startCall();
    inCall = true;
    startBtn.textContent = "End call";
  } else {
    c.endCall();
    inCall = false;
    startBtn.textContent = "Start voice call";
    interimEl.textContent = "";
  }
});
muteBtn.addEventListener("click", () => {
  const c = ensureClient();
  if (typeof c.toggleMute === "function") {
    c.toggleMute();
    muteBtn.textContent = c.isMuted ? "Unmute" : "Mute";
  }
});
chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  chatInput.value = "";
  addMessage("user", text);
  chatMessages.push({ role: "user", content: text });
  statusEl.textContent = "thinking";
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: chatMessages })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    chatMessages.push({ role: "assistant", content: data.text });
    addMessage("assistant", data.text);
    statusEl.textContent = "idle";
  } catch (err) {
    errorEl.textContent = String(err);
    statusEl.textContent = "idle";
  }
});
fetch("/api/config").then((response) => response.json()).then((config) => {
  businessNameEl.textContent = config.name || "AI Front Desk";
  document.title = `${config.name || "AI Front Desk"} \xB7 AI Front Desk`;
  const serviceHint = document.getElementById("serviceHint");
  if (serviceHint) serviceHint.textContent = `Services: ${config.services}`;
}).catch(() => {
});
