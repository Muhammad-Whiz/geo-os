// GEO OS terrain3d API: POST a GeoTIFF DEM (multipart, 8 MB cap, magic check)
// plus an exaggeration factor and get back react-three-fiber ready vertices,
// indices, hypsometric colors, the decimated grid dump and a numeric summary.
// Every error is returned verbatim in the JSON body, never blanked.
import { gridFromTiff, vertices, indices, summary, assertExaggeration, MAX_EXAGGERATION } from "@/lib/geoos/terrain3d";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB cap on the uploaded GeoTIFF

export async function GET() {
  return Response.json({
    capability: "terrain3d",
    description: "GeoTIFF DEM to 3D terrain mesh (vertices, indices, hypsometric vertex colors, summary)",
    method: "POST multipart/form-data",
    fields: {
      file: "GeoTIFF elevation raster (.tif/.tiff/.cog); band 1 is used as elevation",
      exaggeration: "number greater than 0 and at most 1000; the UI slider range is 1-10",
    },
    limits: { maxFileBytes: MAX_BYTES, maxGridDim: 128, maxExaggeration: MAX_EXAGGERATION },
    response: {
      summary: "minElev, maxElev, exaggeration, metersPerLon, metersPerLat, cols, rows, bbox, unitsNote",
      positions: "flat Float32 vertex positions, cols*rows*3",
      elevations: "per-vertex elevation in meters, cols*rows",
      colors: "per-vertex rgb 0-255, cols*rows*3",
      indices: "triangle indices, (cols-1)*(rows-1)*6",
      grid: "decimated grid dump (values row-major, row 0 is the north edge)",
      warnings: "honest notes about decimation, band choice and nodata pinning",
    },
    model: "horizontal plane in meters via 111320*cos(latMid) per degree lon and 110540 per degree lat; vertical axis is normalized elevation (0 at min, 1 at max) times exaggeration",
  });
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return Response.json(
        { error: `expected multipart/form-data with fields "file" (GeoTIFF DEM) and "exaggeration" (number); received content-type ${contentType || "(none)"}` },
        { status: 400 },
      );
    }
    let form: FormData;
    try {
      form = await req.formData();
    } catch (e) {
      return Response.json({ error: `multipart body could not be parsed: ${(e as Error).message}` }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: `field "file" is required and must be a GeoTIFF elevation raster (.tif/.tiff/.cog)` }, { status: 400 });
    }
    if (file.size === 0) {
      return Response.json({ error: `uploaded file is empty (0 bytes); terrain3d needs a real GeoTIFF DEM` }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return Response.json(
        { error: `uploaded file is ${(file.size / 1048576).toFixed(2)} MB; the limit is 8.00 MB` },
        { status: 400 },
      );
    }
    const exRaw = form.get("exaggeration");
    if (exRaw === null || typeof exRaw !== "string" || exRaw.trim() === "") {
      return Response.json(
        { error: `field "exaggeration" is required as a number string greater than 0 (UI slider range 1-10); received ${exRaw === null ? "nothing" : JSON.stringify(exRaw)}` },
        { status: 400 },
      );
    }
    const exaggeration = Number(exRaw);
    try {
      assertExaggeration(exaggeration);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const grid = await gridFromTiff(buf); // throws verbatim parse errors -> 400 below
    const mesh = vertices(grid, exaggeration);
    const sum = summary(grid, exaggeration);
    const tri = indices(grid.cols, grid.rows);

    const warnings: string[] = [];
    if (grid.decimated) {
      warnings.push(`source raster ${grid.sourceWidth}x${grid.sourceHeight} decimated to ${grid.cols}x${grid.rows} (nearest neighbor) for the 3D mesh`);
    }
    if (grid.bandCount > 1) {
      warnings.push(`raster has ${grid.bandCount} bands; band 1 is used as elevation`);
    }
    if (mesh.nodataCount > 0) {
      warnings.push(`${mesh.nodataCount} nodata or NaN cells are pinned to the minimum elevation and tinted gray in the mesh`);
    }

    return Response.json({
      ok: true,
      summary: sum,
      cols: grid.cols,
      rows: grid.rows,
      positions: Array.from(mesh.positions),
      elevations: Array.from(mesh.elevations),
      colors: Array.from(mesh.colors),
      indices: Array.from(tri),
      nodataCount: mesh.nodataCount,
      grid: {
        cols: grid.cols,
        rows: grid.rows,
        values: Array.from(grid.values),
        nodata: grid.nodata,
        bbox: grid.bbox,
        unitsNote: grid.unitsNote,
        sourceWidth: grid.sourceWidth,
        sourceHeight: grid.sourceHeight,
        bandCount: grid.bandCount,
        decimated: grid.decimated,
      },
      warnings,
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
