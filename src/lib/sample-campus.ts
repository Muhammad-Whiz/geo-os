import { db } from '@/lib/db'

// Sample campus: a plausible college layout used to demonstrate the system
// before the real campus survey arrives. Everything is clearly marked as
// sample data, fully editable, and purgeable from Settings. Cameras are
// registered honestly as awaiting_integration with not_configured streams;
// nothing pretends to be connected.

interface BuildingSpec {
  name: string
  code: string
  description: string
  footprint: [number, number][]
  heightM: number
  color: string
  floors: { level: number; name: string }[]
}

const B = (cx: number, cy: number, w: number, h: number): [number, number][] => [
  [cx - w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2],
  [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2],
]

const BUILDINGS: BuildingSpec[] = [
  {
    name: 'Main Academic Building', code: 'MAB', description: 'Primary teaching block with lecture halls and department offices.',
    footprint: B(-20, 38, 84, 42), heightM: 14, color: '#8fa3b8',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }, { level: 2, name: 'Second Floor' }],
  },
  {
    name: 'Administration Block', code: 'ADB', description: 'Principal office, admissions and examination cell.',
    footprint: B(-92, 42, 56, 28), heightM: 11, color: '#9aa8b8',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }],
  },
  {
    name: 'Central Library', code: 'LIB', description: 'Reading halls, stacks and digital archive room.',
    footprint: B(64, 44, 44, 32), heightM: 12, color: '#a3b0a4',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }],
  },
  {
    name: 'Science Laboratories', code: 'SCI', description: 'Physics, chemistry and computer laboratories.',
    footprint: B(-84, -18, 58, 36), heightM: 12, color: '#b0a89f',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }],
  },
  {
    name: 'Engineering Workshop', code: 'WKS', description: 'Mechanical workshops and project labs.',
    footprint: B(2, -26, 58, 34), heightM: 10, color: '#a89f95',
    floors: [{ level: 0, name: 'Ground Floor' }],
  },
  {
    name: 'Student Center', code: 'STC', description: 'Cafeteria, common rooms and student affairs desk.',
    footprint: B(74, -14, 38, 26), heightM: 8, color: '#b3ab9c',
    floors: [{ level: 0, name: 'Ground Floor' }],
  },
  {
    name: 'Sports Complex', code: 'SPT', description: 'Indoor courts, gymnasium and equipment store.',
    footprint: B(-86, -72, 72, 36), heightM: 13, color: '#9fb0b3',
    floors: [{ level: 0, name: 'Ground Floor' }],
  },
  {
    name: 'Hostel Block A', code: 'HSA', description: 'Student residence, block A.',
    footprint: B(28, -74, 46, 30), heightM: 15, color: '#9c9fb3',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }, { level: 2, name: 'Second Floor' }],
  },
  {
    name: 'Hostel Block B', code: 'HSB', description: 'Student residence, block B.',
    footprint: B(86, -72, 42, 28), heightM: 15, color: '#9c9fb3',
    floors: [{ level: 0, name: 'Ground Floor' }, { level: 1, name: 'First Floor' }, { level: 2, name: 'Second Floor' }],
  },
  {
    name: 'Main Gate Complex', code: 'MGT', description: 'Primary entrance, guard house and visitor registry.',
    footprint: B(-6, 88, 34, 12), heightM: 5, color: '#8b9bab',
    floors: [{ level: 0, name: 'Ground Floor' }],
  },
  {
    name: 'West Parking', code: 'PRK-W', description: 'Staff and visitor parking area.',
    footprint: B(-98, 6, 44, 34), heightM: 0.15, color: '#b8b4ad',
    floors: [],
  },
  {
    name: 'East Parking', code: 'PRK-E', description: 'Student two-wheeler parking.',
    footprint: B(88, 6, 36, 26), heightM: 0.15, color: '#b8b4ad',
    floors: [],
  },
]

// [buildingCode, name, category, offsetX, offsetY, headingDeg, fovDeg, floorLevelOrNull]
type CamSpec = [string, string, string, number, number, number, number, number | null]
const CAMERAS: CamSpec[] = [
  ['MGT', 'Main Gate Approach', 'entrance', -10, 96, 180, 90, null],
  ['MGT', 'Main Gate Barrier Line', 'entrance', -6, 86, 180, 120, null],
  ['MGT', 'Visitor Registry Desk', 'reception', 4, 88, 270, 85, 0],
  ['MAB', 'MAB Main Entrance', 'entrance', -20, 60, 180, 95, null],
  ['MAB', 'MAB Central Corridor', 'corridor', -20, 38, 90, 90, 0],
  ['MAB', 'Lecture Hall 101 Door', 'classroom', -46, 30, 135, 80, 0],
  ['MAB', 'Lecture Hall 201 Door', 'classroom', -46, 40, 135, 80, 1],
  ['MAB', 'MAB West Stairwell', 'staircase', -58, 50, 200, 75, 0],
  ['MAB', 'MAB Rear Exit', 'exit', -20, 16, 0, 90, null],
  ['ADB', 'Admin Reception', 'reception', -92, 57, 180, 85, 0],
  ['ADB', 'Examination Cell Corridor', 'corridor', -104, 40, 90, 85, 1],
  ['ADB', 'Strong Room Door', 'other', -80, 36, 90, 70, 0],
  ['LIB', 'Library Main Entrance', 'entrance', 64, 61, 180, 95, null],
  ['LIB', 'Reading Hall A', 'library', 56, 44, 90, 95, 0],
  ['LIB', 'Digital Archive Room', 'library', 74, 40, 90, 75, 1],
  ['SCI', 'Chemistry Lab Entry', 'laboratory', -96, -2, 180, 80, 0],
  ['SCI', 'Physics Lab Entry', 'laboratory', -70, -2, 180, 80, 0],
  ['SCI', 'Computer Lab Room', 'laboratory', -84, -32, 0, 85, 1],
  ['WKS', 'Workshop Main Bay', 'laboratory', 2, -26, 90, 100, 0],
  ['WKS', 'Tool Store Door', 'other', 24, -34, 0, 70, 0],
  ['STC', 'Cafeteria Seating', 'hall', 74, -14, 90, 100, 0],
  ['STC', 'Student Affairs Desk', 'reception', 86, -8, 270, 75, 0],
  ['SPT', 'Sports Complex Entrance', 'entrance', -86, -53, 180, 90, null],
  ['SPT', 'Indoor Court Overview', 'hall', -86, -72, 90, 110, 0],
  ['HSA', 'Hostel A Entrance', 'entrance', 28, -58, 180, 90, null],
  ['HSA', 'Hostel A First Floor Corridor', 'corridor', 28, -74, 90, 85, 1],
  ['HSB', 'Hostel B Entrance', 'entrance', 86, -57, 180, 90, null],
  ['HSB', 'Hostel B Ground Corridor', 'corridor', 86, -72, 90, 85, 0],
  ['PRK-W', 'West Parking Overview', 'parking', -98, 6, 90, 120, null],
  ['PRK-W', 'West Parking Exit Lane', 'exit', -82, 6, 270, 80, null],
  ['PRK-E', 'East Parking Overview', 'parking', 88, 6, 90, 110, null],
  ['EXT', 'Perimeter North Fence', 'exterior', 0, 100, 180, 130, null],
  ['EXT', 'Perimeter West Path', 'exterior', -110, 60, 90, 120, null],
  ['EXT', 'Perimeter South Path', 'exterior', 40, -95, 0, 120, null],
]

const GROUPS: { name: string; description: string; color: string; match: (cat: string, code: string) => boolean }[] = [
  { name: 'Entrance Gates', description: 'All controlled entry points', color: '#b02a2a', match: (_c, code) => code === 'MGT' },
  { name: 'Campus Exterior', description: 'Perimeter and open ground coverage', color: '#64748b', match: (cat) => cat === 'exterior' },
  { name: 'Parking Areas', description: 'Vehicle zones', color: '#8a7f5c', match: (cat) => cat === 'parking' },
  { name: 'Laboratories', description: 'Science and engineering labs', color: '#5f7d6b', match: (cat) => cat === 'laboratory' },
  { name: 'Residence Blocks', description: 'Hostel entrances and corridors', color: '#6b5f7d', match: (_c, code) => code === 'HSA' || code === 'HSB' },
]

export async function installSampleCampus(installedBy: string): Promise<void> {
  const existing = await db.campus.findUnique({ where: { slug: 'sample-campus' } })
  if (existing) return

  const campus = await db.campus.create({
    data: { name: 'Sample College Campus', slug: 'sample-campus', description: 'Demonstration layout. Replace with the surveyed campus plan from Settings.' },
  })

  const buildingIdByCode = new Map<string, string>()
  const floorIdByCodeLevel = new Map<string, string>()

  for (const b of BUILDINGS) {
    const created = await db.building.create({
      data: {
        campusId: campus.id,
        name: b.name,
        code: b.code,
        description: b.description,
        footprint: JSON.stringify(b.footprint),
        heightM: b.heightM,
        color: b.color,
      },
    })
    buildingIdByCode.set(b.code, created.id)
    for (const f of b.floors) {
      const floor = await db.floor.create({
        data: { buildingId: created.id, level: f.level, name: f.name },
      })
      floorIdByCodeLevel.set(`${b.code}:${f.level}`, floor.id)
    }
  }

  let n = 1
  const camIds: string[] = []
  for (const [code, name, category, dx, dy, heading, fov, level] of CAMERAS) {
    const bid = buildingIdByCode.get(code)
    if (!bid && code !== 'EXT') continue
    const bspec = BUILDINGS.find((b) => b.code === code)
    // camera plan position: authored offset from the building center; exterior
    // cameras carry absolute campus coordinates
    let mx: number
    let my: number
    if (!bspec) {
      mx = dx
      my = dy
    } else {
      const cx = (bspec.footprint[0][0] + bspec.footprint[2][0]) / 2
      const cy = (bspec.footprint[0][1] + bspec.footprint[2][1]) / 2
      mx = cx + dx
      my = cy + dy
    }
    const fid = level !== null && bid ? floorIdByCodeLevel.get(`${code}:${level}`) : null
    const cam = await db.camera.create({
      data: {
        code: `CAM-${String(n).padStart(4, '0')}`,
        name: `[Sample] ${name}`,
        description: 'Sample camera record. Replace with the real device inventory when hardware details are provided.',
        buildingId: bid ?? null,
        floorId: fid,
        locationNote: bspec ? bspec.name : 'Campus perimeter',
        category,
        purpose: category === 'entrance' || category === 'exit' ? 'Access control support' : 'Area monitoring',
        streamKind: 'unknown',
        status: 'awaiting_integration',
        integrationStatus: 'not_configured',
        mapX: mx,
        mapY: my,
        heading,
        fovDeg: fov,
        mountHeightM: 3.2,
      },
    })
    n += 1
    camIds.push(cam.id)
  }

  for (const g of GROUPS) {
    await db.cameraGroup.create({
      data: { name: g.name, description: g.description, color: g.color },
    })
  }

  // group membership: match by building code (EXT for perimeter cameras) + category
  const allCams = await db.camera.findMany({ select: { id: true, code: true, category: true, name: true, buildingId: true } })
  const buildingCodeById = new Map<string, string>()
  for (const [code, id] of buildingIdByCode) buildingCodeById.set(id, code)
  for (const g of GROUPS) {
    const group = await db.cameraGroup.findUnique({ where: { name: g.name } })
    if (!group) continue
    for (const cam of allCams) {
      const camCode = cam.buildingId ? (buildingCodeById.get(cam.buildingId) ?? '') : 'EXT'
      if (g.match(cam.category, camCode)) {
        await db.cameraGroupMember.create({ data: { groupId: group.id, cameraId: cam.id } })
      }
    }
  }

  const nvrA = await db.nvrDevice.create({
    data: {
      name: '[Sample] NVR Academic Block',
      deviceType: 'nvr',
      status: 'awaiting_config',
      location: 'Main Academic Building, server room',
      channels: 32,
      notes: 'Sample device record. Register the real NVR/DVR fleet in Infrastructure.',
    },
  })
  const nvrB = await db.nvrDevice.create({
    data: {
      name: '[Sample] NVR Residence and Perimeter',
      deviceType: 'nvr',
      status: 'awaiting_config',
      location: 'Hostel Block A, network cabinet',
      channels: 16,
      notes: 'Sample device record.',
    },
  })
  // assign cameras to the sample NVRs so the relation is visible
  await db.camera.updateMany({ where: { code: { in: camIds.slice(0, 18) } }, data: { nvrId: nvrA.id } })
  await db.camera.updateMany({ where: { code: { in: camIds.slice(18) } }, data: { nvrId: nvrB.id } })

  const creator = await db.user.findUnique({ where: { id: installedBy } })
  if (creator) {
    await db.incident.create({
      data: {
        code: 'INC-2026-0001',
        title: '[Sample] Unauthorized vendor at service gate',
        description: 'Sample incident created to demonstrate the workflow. A vendor without a work permit was recorded at the service gate and redirected by security.',
        category: 'unauthorized_access',
        severity: 'medium',
        status: 'assigned',
        occurredAt: new Date(Date.now() - 26 * 3600 * 1000),
        cameraId: camIds[0] ?? null,
        reporterId: creator.id,
        assigneeId: creator.id,
        recordingRef: 'Pending recording integration',
      },
    })
    await db.incident.create({
      data: {
        code: 'INC-2026-0002',
        title: '[Sample] Projector reported missing from LT-2',
        description: 'Sample incident demonstrating equipment category tracking until real reports exist.',
        category: 'equipment',
        severity: 'low',
        status: 'open',
        occurredAt: new Date(Date.now() - 6 * 3600 * 1000),
        cameraId: camIds[6] ?? null,
        reporterId: creator.id,
      },
    })
    await db.maintenanceRecord.create({
      data: {
        targetType: 'camera',
        cameraId: camIds[1] ?? null,
        type: 'inspection',
        status: 'scheduled',
        title: '[Sample] Quarterly inspection, gate barrier cameras',
        detail: 'Sample maintenance record demonstrating scheduling until real records exist.',
        technician: 'Unassigned',
        scheduledAt: new Date(Date.now() + 3 * 24 * 3600 * 1000),
        createdById: creator.id,
      },
    })
    await db.maintenanceRecord.create({
      data: {
        targetType: 'nvr',
        nvrId: nvrA.id,
        type: 'storage',
        status: 'completed',
        title: '[Sample] Storage array firmware check',
        detail: 'Sample completed record demonstrating history rendering.',
        technician: 'Sample technician entry',
        completedAt: new Date(Date.now() - 9 * 24 * 3600 * 1000),
        result: 'No action required (sample data)',
        createdById: creator.id,
      },
    })
  }

  await db.systemSetting.upsert({
    where: { key: 'sample_data_installed' },
    update: { value: JSON.stringify(true), updatedBy: installedBy },
    create: { key: 'sample_data_installed', value: JSON.stringify(true), updatedBy: installedBy },
  })
}

export async function purgeSampleCampus(): Promise<number> {
  const campus = await db.campus.findUnique({ where: { slug: 'sample-campus' } })
  if (!campus) return 0
  // delete everything tagged sample: cameras by name prefix, buildings cascade floors,
  // groups, nvrs, incidents, maintenance tagged [Sample]
  const cams = await db.camera.findMany({ where: { name: { startsWith: '[Sample]' } }, select: { id: true } })
  const camsNoPrefix = await db.camera.findMany({
    where: { building: { code: { in: BUILDINGS.map((b) => b.code) } } },
    select: { id: true },
  })
  const ids = new Set([...cams.map((c) => c.id), ...camsNoPrefix.map((c) => c.id)])
  await db.camera.deleteMany({ where: { id: { in: [...ids] } } })
  await db.cameraGroup.deleteMany({ where: { name: { in: GROUPS.map((g) => g.name) } } })
  await db.nvrDevice.deleteMany({ where: { name: { startsWith: '[Sample]' } } })
  await db.incident.deleteMany({ where: { title: { startsWith: '[Sample]' } } })
  await db.maintenanceRecord.deleteMany({ where: { title: { startsWith: '[Sample]' } } })
  await db.building.deleteMany({ where: { campusId: campus.id } })
  await db.campus.delete({ where: { id: campus.id } })
  await db.systemSetting.deleteMany({ where: { key: 'sample_data_installed' } })
  return ids.size
}
