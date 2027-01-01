/** What the walker is being asked to do right now. Keys, stick and drag all write here; the village reads it every frame. */
export const control = {
  keys: { left: false, right: false, up: false, down: false },
  stick: { x: 0, y: 0 },
  look: { x: 0, y: 0 },
  zoom: 0,
  jump: false,
  clear() {
    this.keys.left = this.keys.right = this.keys.up = this.keys.down = false;
    this.stick.x = this.stick.y = this.look.x = this.look.y = this.zoom = 0;
    this.jump = false;
  },
};
