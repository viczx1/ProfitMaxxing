const EventEmitter = require('events');

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

// Simple pub/sub compatible with the socket/sync service interface
const pub = {
  publish(channel, message) {
    emitter.emit(channel, message);
    return 1;
  },
  quit() {
    return Promise.resolve();
  },
};

const sub = {
  subscribe(...channels) {
    channels.forEach((ch) => {
      // Already listening via emitter
    });
  },
  on(event, handler) {
    if (event === 'message') {
      // We'll handle this differently - the socket sets up its own listener
    }
    return this;
  },
  quit() {
    return Promise.resolve();
  },
};

// Bridge: forward emitter events to sub's message handler
let messageHandler = null;
sub.setMessageHandler = (handler) => {
  messageHandler = handler;
  Object.keys(CHANNELS).forEach((ch) => {
    emitter.on(CHANNELS[ch], (msg) => {
      if (messageHandler) messageHandler(CHANNELS[ch], msg);
    });
  });
};

const CHANNELS = {
  PLAN_UPDATED: 'lpg:plan:updated',
  LEG_UPDATED: 'lpg:leg:updated',
  SETTINGS_UPDATED: 'lpg:settings:updated',
  MASTER_DATA_CHANGED: 'lpg:master:changed',
};

module.exports = { pub, sub, CHANNELS };
