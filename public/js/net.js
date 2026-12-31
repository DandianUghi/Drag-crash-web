export class NetClient {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.ws = null;
    this.connected = false;
    this.playerId = null;
    this.onlineCount = 0;
    this.serverOffset = 0; // serverNow - localDateNow
    this.lastSendAt = 0;
  }

  connect() {
    if (location.protocol === 'file:') {
      this.onEvent({ type: 'offline' });
      return;
    }
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}`;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.connected = true;
        this.send({ type: 'ping', t: Date.now() });
        this.onEvent({ type: 'connected' });
      });

      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          this.playerId = msg.playerId;
          this.onlineCount = msg.onlineCount || 1;
          this.serverOffset = msg.serverNow - Date.now();
        } else if (msg.type === 'pong') {
          const rtt = Date.now() - msg.t;
          this.serverOffset = msg.serverNow + rtt * 0.5 - Date.now();
        } else if (msg.type === 'online_count') {
          this.onlineCount = msg.count;
        }
        this.onEvent(msg);
      });

      ws.addEventListener('close', () => {
        this.connected = false;
        this.onEvent({ type: 'disconnected' });
      });

      ws.addEventListener('error', () => {
        this.connected = false;
        this.onEvent({ type: 'offline' });
      });
    } catch {
      this.onEvent({ type: 'offline' });
    }
  }

  serverNow() {
    return Date.now() + this.serverOffset;
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  sendTelemetry(state, elapsed, force = false) {
    const now = performance.now();
    if (!force && now - this.lastSendAt < 48) return; // ~20Hz
    this.lastSendAt = now;
    this.send({
      type: 'telemetry',
      x: state.x,
      v: state.v,
      rpm: state.rpm,
      gear: state.gear,
      wheelie: state.wheelieAngle,
      nitro: state.nitroActive,
      elapsed,
    });
  }
}
