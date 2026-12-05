// Keyboard and mouse input controller for Vespera Drift

export class InputController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseScreen = { x: 0, y: 0, inside: false, down: false };
    this.boundHandlers = {};
    this.attach();
  }

  attach() {
    this.boundHandlers.keydown = (e) => this.onKeyDown(e);
    this.boundHandlers.keyup = (e) => this.onKeyUp(e);
    this.boundHandlers.mousemove = (e) => this.onMouseMove(e);
    this.boundHandlers.mousedown = (e) => this.onMouseDown(e);
    this.boundHandlers.mouseup = () => {
      this.mouseScreen.down = false;
    };
    this.boundHandlers.wheel = (e) => this.onWheel(e);

    window.addEventListener('keydown', this.boundHandlers.keydown);
    window.addEventListener('keyup', this.boundHandlers.keyup);
    this.canvas.addEventListener('mousemove', this.boundHandlers.mousemove);
    this.canvas.addEventListener('mousedown', this.boundHandlers.mousedown);
    window.addEventListener('mouseup', this.boundHandlers.mouseup);
    this.canvas.addEventListener('wheel', this.boundHandlers.wheel, { passive: false });
  }

  onKeyDown(e) {
    if (this.callbacks.onUserGesture) this.callbacks.onUserGesture();
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (wasDown) return;

    if (code === 'Space' && this.callbacks.onScan) {
      this.callbacks.onScan();
    } else if ((code === 'KeyM' || code === 'Tab') && this.callbacks.onToggleChart) {
      this.callbacks.onToggleChart();
    } else if (code === 'KeyN' && this.callbacks.onToggleMute) {
      this.callbacks.onToggleMute();
    } else if (code === 'Digit1' && this.callbacks.onUpgradeIndex) {
      this.callbacks.onUpgradeIndex(0);
    } else if (code === 'Digit2' && this.callbacks.onUpgradeIndex) {
      this.callbacks.onUpgradeIndex(1);
    } else if (code === 'Digit3' && this.callbacks.onUpgradeIndex) {
      this.callbacks.onUpgradeIndex(2);
    } else if (code === 'Enter' && this.callbacks.onConfirm) {
      this.callbacks.onConfirm();
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  onMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreen.x = e.clientX - rect.left;
    this.mouseScreen.y = e.clientY - rect.top;
    this.mouseScreen.inside = true;
  }

  onMouseDown(e) {
    if (this.callbacks.onUserGesture) this.callbacks.onUserGesture();
    if (e.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    this.mouseScreen.x = sx;
    this.mouseScreen.y = sy;
    this.mouseScreen.down = true;
    if (this.callbacks.onCanvasClick) {
      this.callbacks.onCanvasClick(sx, sy);
    }
  }

  onWheel(e) {
    e.preventDefault();
    if (this.callbacks.onZoomDelta) {
      this.callbacks.onZoomDelta(e.deltaY > 0 ? -0.08 : 0.08);
    }
  }

  readControls(ship, renderer) {
    const thrust = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const interact = this.keys.has('KeyE');

    let aimAngle = null;
    if (this.mouseScreen.down && renderer) {
      const world = renderer.screenToWorld(this.mouseScreen.x, this.mouseScreen.y);
      aimAngle = Math.atan2(world.y - ship.y, world.x - ship.x);
    }

    return {
      thrust: thrust || (this.mouseScreen.down && !left && !right),
      brake,
      left,
      right,
      interact,
      aimAngle,
      mouseSteer: this.mouseScreen.down,
    };
  }
}
