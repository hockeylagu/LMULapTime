import path from 'node:path';
import { Router, static as serveStatic, type Response } from 'express';
import { DataPlugin, dataPlugin } from '../plugins/dataPlugin.js';
import { MAX_TEXTURE_BATCH } from '../../shared/domain/scenery/textureBundle.js';
import { SHA256 } from '../../shared/packageContract/strict.js';

// A texture (KTX2), a model (GLB) or a scenery table (road heights, RealRoad) is stored as one zstd file: the browser undoes the
// encoding while downloading, off the main thread.
const setHeaders = (res: Response, file: string) => {
  if (file.endsWith('.ktx2.zst')) { res.setHeader('Content-Type', 'image/ktx2'); res.setHeader('Content-Encoding', 'zstd'); }
  else if (file.endsWith('.glb.zst')) { res.setHeader('Content-Type', 'model/gltf-binary'); res.setHeader('Content-Encoding', 'zstd'); }
  else if (file.endsWith('.bin.zst')) { res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Content-Encoding', 'zstd'); }
  else if (file.endsWith('.bin')) res.setHeader('Content-Type', 'application/octet-stream');
};

export function createDataPluginRouter(provider:DataPlugin=dataPlugin):Router {
  const router=Router();
  router.use((_req,res,next)=>{
    res.setHeader('Cache-Control','no-store'); next();
  });
  // Logos are large SVGs, loaded separately from telemetry's resolved vehicle records.
  router.get('/vehicles/logos',(_req,res)=>{res.type('application/json').send(provider.logosJson());});
  // One side-view outline SVG per listed car, by car id (`carModelId`); a car with no body has no entry.
  router.get('/vehicles/outlines',(_req,res)=>{res.type('application/json').send(provider.outlinesJson());});
  // Null without a package, or when it does not cover the layout: the package is optional, so that is an answer.
  router.get('/tracks/:layoutKey', (req,res)=>{
    res.type('application/json').send(provider.trackJson(req.params.layoutKey)??'null');
  });
  router.get('/scenery/:layoutKey', (req, res) => {
    const body = provider.sceneryLayoutJson(req.params.layoutKey);
    if (!body) { res.status(404).json({error: '3D scenery unavailable for this layout'}); return; }
    res.type('application/json').send(body);
  });
  router.post('/scenery/texture-bundle', async (req, res) => {
    const hashes: unknown = req.body;
    if (!Array.isArray(hashes) || hashes.length < 2 || hashes.length > MAX_TEXTURE_BATCH
      || !hashes.every((hash: unknown): hash is string => typeof hash === 'string' && SHA256.test(hash)) || new Set(hashes).size !== hashes.length) {
      res.status(400).json({error: 'Invalid scenery texture batch'}); return;
    }
    const bundle = await provider.sceneryTextureBundle(hashes);
    if (!bundle) { res.status(404).json({error: 'Scenery texture bundle unavailable'}); return; }
    res.type('application/octet-stream').set('Content-Encoding', 'zstd').end(bundle);
  });
  // All distinct cloud map `.bin` files concatenated in `cloudMapFiles` order: one request instead of ~52 over HTTP/1.1.
  router.get('/rendering/clouds', (_req, res) => {
    const bundle = provider.cloudsBundle();
    if (!bundle) { res.status(404).json({error: 'Cloud maps unavailable'}); return; }
    res.type('application/octet-stream').send(bundle);
  });
  // Scenery, vehicle body and cloud map files are served as is from the package folder (see `DataPlugin.filesRoot`), uncached like every response here.
  const root = provider.filesRoot();
  const files = (route: string, folder: string, label: string) => {
    if (root) router.use(route, serveStatic(path.join(root, folder), {index: false, etag: false, lastModified: false, cacheControl: false, acceptRanges: false, setHeaders}));
    router.use(route, (_req, res) => { res.status(404).json({error: `${label} unavailable`}); });
  };
  files('/scenery/files', 'scenery', '3D scenery file');
  files('/vehicles/files', 'vehicles', '3D vehicle file');
  // The decoded mip levels of the sky's cloud maps, `<sha256>.bin` (application/octet-stream), sliced by the client from the layout's `mipByteLengths`.
  files('/rendering/files', 'rendering', 'Rendering file');
  router.get('/vehicles/:identity/body', (req, res) => {
    const body = provider.bodyJson(req.params.identity);
    if (!body) { res.status(404).json({error: '3D body unavailable for this vehicle'}); return; }
    res.type('application/json').send(body);
  });
  return router;
}
