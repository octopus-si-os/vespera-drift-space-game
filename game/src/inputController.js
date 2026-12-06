// Keyboard and mouse input controller for orbital flight and planetary surface rover modes

const PREVENT_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
const KEY_ACTIONS = {
  Space: (cb) => cb.onScan?.(),
  KeyM: (cb) => cb.onToggleChart?.(),
  Tab: (cb) => cb.onToggleChart?.(),
  KeyN: (cb) => cb.onToggleMute?.(),
  KeyL: (cb) => cb.onLandRover?.(),
  KeyR: (cb) => cb.onLaunchOrbit?.(),
  Digit1: (cb) => cb.onUpgradeIndex?.(0),
  Digit2: (cb) => cb.onUpgradeIndex?.(1),
  Digit3: (cb) => cb.onUpgradeIndex?.(2),
  Enter: (cb) => cb.onConfirm?.(),
};

export class InputController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseScreen = { x: 0, y: 0, inside: false, down: false };
    this.attach();
  }

  attach() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('mouseup', () => { this.mouseScreen.down = false; });
    this.canvas.addEventListener('mousemove', (e) => this.updateMouse(e));
    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.callbacks.onZoomDelta?.(e.deltaY > 0 ? -0.08 : 0.08);
    }, { passive: false });
  }

  updateMouse(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreen.x = e.clientX - rect.left;
    this.mouseScreen.y = e.clientY - rect.top;
    this.mouseScreen.inside = true;
  }

  onKeyDown(e) {
    this.callbacks.onUserGesture?.();
    if (PREVENT_KEYS.has(e.code)) e.preventDefault();
    if (this.keys.has(e.code)) return;
    this.keys.add(e.code);
    KEY_ACTIONS[e.code]?.(this.callbacks);
  }

  onMouseDown(e) {
    this.callbacks.onUserGesture?.();
    if (e.button !== 0) return;
    this.updateMouse(e);
    this.mouseScreen.down = true;
    this.callbacks.onCanvasClick?.(this.mouseScreen.x, this.mouseScreen.y);
  }

  readControls(ship, renderer, isSurfaceMode = false) {
    const has = (k) => this.keys.has(k);
    const thrust = has('KeyW') || has('ArrowUp');
    const brake = has('KeyS') || has('ArrowDown') || has('ShiftLeft') || has('ShiftRight');
    const left = has('KeyA') || has('ArrowLeft');
    const right = has('KeyD') || has('ArrowRight');
    let aimAngle = null;
    if (!isSurfaceMode && this.mouseScreen.down && renderer) {
      const world = renderer.screenToWorld(this.mouseScreen.x, this.mouseScreen.y);
      aimAngle = Math.atan2(world.y - ship.y, world.x - ship.x);
    }
    return {
      thrust: isSurfaceMode ? thrust : thrust || (this.mouseScreen.down && !left && !right),
      brake,
      left,
      right,
      interact: has('KeyE'),
      drill: has('Space'),
      aimAngle,
      mouseSteer: this.mouseScreen.down,
    };
  }
}
