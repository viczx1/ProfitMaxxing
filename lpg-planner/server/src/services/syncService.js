const { getIo } = require('../config/socket');
const { CHANNELS } = require('../config/redis');

function safeEmit(channel, payload) {
  try {
    const io = getIo();
    io.to('org:lpg').emit(channel, payload);
  } catch (err) {
    // Ignore when socket.io isn't initialized (e.g., isolated scripts)
  }
}

function broadcastPlanUpdated(planData) {
  safeEmit(CHANNELS.PLAN_UPDATED, {
    type: 'PLAN_UPDATED',
    timestamp: new Date().toISOString(),
    data: planData,
  });
}

function broadcastLegUpdated(legData) {
  safeEmit(CHANNELS.LEG_UPDATED, {
    type: 'LEG_UPDATED',
    timestamp: new Date().toISOString(),
    data: legData,
  });
}

function broadcastSettingsUpdated(settingsData) {
  safeEmit(CHANNELS.SETTINGS_UPDATED, {
    type: 'SETTINGS_UPDATED',
    timestamp: new Date().toISOString(),
    data: settingsData,
  });
}

function broadcastMasterDataChanged(entityType, data) {
  safeEmit(CHANNELS.MASTER_DATA_CHANGED, {
    type: 'MASTER_DATA_CHANGED',
    entityType,
    timestamp: new Date().toISOString(),
    data,
  });
}

module.exports = {
  broadcastPlanUpdated,
  broadcastLegUpdated,
  broadcastSettingsUpdated,
  broadcastMasterDataChanged,
};
