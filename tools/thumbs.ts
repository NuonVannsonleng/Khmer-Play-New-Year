/**
 * The eight pictures on the signs and tiles, photographed in the running game at the moment each game turns on.
 * BASE=… npx tsx tools/thumbs.ts outDir [mode,mode]
 */
import sharp from 'sharp';
import { launch, open, ready } from '../tests/browser/lib';
import { startPilot } from '../tests/browser/pilot';
const out = process.argv[2],
  only = process.argv[3]?.split(',');
type Cam = { at: [number, number, number]; yaw: number; pitch: number; d: number };
/** variant, an expression over (s = snapshot, e = event types this frame) that says "now", seconds to wait after it, camera */
const SHOTS: Record<string, [string, string, number, Cam]> = {
  'chol-chhoung': [
    'classic',
    `e.includes('catch') && s.catcher === 0`,
    0.1,
    { at: [-3.1, 1.3, 0], yaw: 1.15, pitch: 0.08, d: 3.2 },
  ],
  'bos-angkunh': ['classic', `s.phase === 'aim' && s.charging`, 0.35, { at: [0.1, 0.35, 1.5], yaw: 0.5, pitch: 0.36, d: 2.7 }],
  'teanh-proat': ['classic', `s.phase === 'pull' && s.pt > 2.2`, 0, { at: [-1.35, 0.8, 0], yaw: 0.6, pitch: 0.14, d: 4.5 }],
  'leak-kanseng': ['classic', `s.phase === 'chase' && s.pt > 0.7`, 0, { at: [0, 0.4, 0], yaw: 0.4, pitch: 0.52, d: 6.7 }],
  'chab-kon-khlaeng': [
    'classic',
    `s.hawkPhase === 'dash' && s.pt > 2`,
    0.12,
    { at: [0, 0.8, 0], yaw: 0.35, pitch: 0.26, d: 5.6 },
  ],
  'sdaech-chong': [
    'classic',
    `e.includes('match') || e.includes('nomatch')`,
    0.5,
    { at: [0, 1.05, 0], yaw: 0.1, pitch: 0.1, d: 4.4 },
  ],
  'kouh-traloak': ['race', `s.time > 2.4`, 0, { at: [0, 0.75, 0], yaw: 0.75, pitch: 0.06, d: 3.0 }],
  'lort-antaek': ['classic', `s.phase === 'air' && s.pt > 0.22`, 0, { at: [0, 0.85, 0], yaw: 0.9, pitch: 0.2, d: 5.0 }],
};
const b = await launch(),
  q = Object.keys(SHOTS).filter((m) => !only || only.includes(m));
await Promise.all(
  [0, 1, 2].map(async () => {
    for (let m = q.shift(); m; m = q.shift()) {
      const [variant, when, wait, cam] = SHOTS[m],
        { page, errors } = await open(b, [960, 600], { quality: 'high' });
      await ready(page);
      await page.evaluate(
        ([mode, v]) => {
          const k = (window as any).khmerPlay;
          return k.session.open({
            matchId: 'thumb',
            mode,
            variant: v,
            practice: false,
            difficulty: 'normal',
            assist: false,
            seed: 50,
            players: ['dara', 'sreypov'].map((a, i) => ({
              id: a,
              displayName: a,
              avatar: a,
              team: i,
              kind: i ? 'bot' : 'human',
              ready: true,
            })),
          });
        },
        [m, variant],
      );
      await startPilot(page);
      await page.addStyleTag({ content: '.in-match, .hud-card, .toast, main, nextjs-portal { visibility: hidden !important }' });
      await page.evaluate(
        ([w, delay, c, follow]) => {
          const d = (window as any).khmerPlay.director,
            sim = d.match.sim,
            test = new Function('s', 'e', `return ${w as string}`),
            step = sim.fixedStep.bind(sim),
            cam = c as any;
          let left = -1;
          sim.fixedStep = () => {
            const ev = step();
            if (
              left < 0 &&
              test(
                sim.snapshot(),
                ev.map((x: any) => x.type),
              )
            )
              left = delay as number;
            else if (left >= 0) left -= 1 / 60;
            if (left <= 1e-6 && left > -1 && !(window as any).__shot && (left !== -1 || delay === 0)) {
              if (left >= 0 || delay) (window as any).__shot = true;
            }
            return ev;
          };
          // the picture's own camera: over the action, close enough to read at 140 px
          d.__cam = () => {
            const at = [...cam.at],
              s = sim.snapshot();
            if (follow === 'chab-kon-khlaeng') {
              at[0] = (s.hen.x + s.chain[3].x + s.hawk.x) / 3;
              at[2] = (s.hen.z + s.chain[3].z + s.hawk.z) / 3;
            }
            if (follow === 'kouh-traloak' || follow === 'chol-chhoung') {
              const a = d.match.root.getObjectByName('actor-dara').position;
              at[0] = a.x;
              at[2] = a.z;
            }
            const C = d.camera;
            C.position.set(
              at[0] + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.d,
              at[1] + Math.sin(cam.pitch) * cam.d,
              at[2] + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.d,
            );
            C.fov = 40;
            C.updateProjectionMatrix();
            C.lookAt(at[0], at[1], at[2]);
            C.updateMatrixWorld();
          };
        },
        [when, wait, cam, m] as const,
      );
      await page.waitForFunction(() => (window as any).__shot, null, { timeout: 55000 });
      const data = await page.evaluate(() => {
        const k = (window as any).khmerPlay,
          d = k.director;
        k.session.pause?.();
        d.__cam();
        k.gl.render(d.scene, d.camera);
        return (k.gl.domElement as HTMLCanvasElement).toDataURL('image/png').split(',')[1];
      });
      const img = sharp(Buffer.from(data, 'base64')).resize(480, 300, { fit: 'cover' });
      await img.webp({ quality: 84 }).toFile(`${out}/${m}.webp`);
      console.log(m, errors.slice(0, 2));
      await page.context().close();
    }
  }),
);
await b.close();
