import path from 'node:path';
import { Router, static as serveStatic, type Response } from 'express';
import { DataPlugin, dataPlugin } from '../plugins/dataPlugin.js';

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
  router.get('/vehicles/logos',(_req,res)=>res.json({packageRevision:provider.status.revision,logos:provider.logos()}));
  // One side-view outline SVG per listed car, by car id (`carModelId`); a car with no body has no entry.
  router.get('/vehicles/outlines',(_req,res)=>res.json({packageRevision:provider.status.revision,outlines:provider.outlines()}));
  router.get('/tracks/:layoutKey', (req,res)=>{
    const record=provider.track(req.params.layoutKey);
    if(!record){res.status(404).json({error:'Track data unavailable'});return;}
    res.json({packageRevision:provider.status.revision,...record});
  });
  router.get('/scenery/:layoutKey', (req, res) => {
    const layout = provider.sceneryLayout(req.params.layoutKey);
    if (!layout) { res.status(404).json({error: '3D scenery unavailable for this layout'}); return; }
    res.json(layout);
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
    const body = provider.body(req.params.identity);
    if (!body) { res.status(404).json({error: '3D body unavailable for this vehicle'}); return; }
    res.json(body);
  });
  return router;
}
