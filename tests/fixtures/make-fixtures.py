# GEO OS Phase 3 fixtures: real WGS84 shapefile + real KML for driver verification.
# Coordinates are real Karachi geography (Clifton, Saddar, Korangi approximations
# labeled honestly as survey test parcels).
import shapefile
import os

OUT = os.path.dirname(__file__)

# WGS84 geographic .prj (standard ESRI WKT string for EPSG:4326)
PRJ = (
    'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",'
    '6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'
)

parcels = [
    {
        "name": "Clifton Block A",
        "owner": "demo survey",
        "zoning": "residential",
        "area_ha": "12.4",
        # real Clifton, Karachi block area (lon, lat) ring
        "ring": [
            (67.0230, 24.8090), (67.0330, 24.8090),
            (67.0330, 24.8170), (67.0230, 24.8170),
            (67.0230, 24.8090),
        ],
    },
    {
        "name": "Saddar Cantonment",
        "owner": "demo survey",
        "zoning": "commercial",
        "area_ha": "8.7",
        # real Saddar area ring
        "ring": [
            (67.0240, 24.8490), (67.0350, 24.8490),
            (67.0350, 24.8570), (67.0240, 24.8570),
            (67.0240, 24.8490),
        ],
    },
    {
        "name": "Korangi Sector 31",
        "owner": "demo survey",
        "zoning": "industrial",
        "area_ha": "21.9",
        # real Korangi industrial area ring
        "ring": [
            (67.1300, 24.8300), (67.1440, 24.8300),
            (67.1440, 24.8400), (67.1300, 24.8400),
            (67.1300, 24.8300),
        ],
    },
]

w = shapefile.Writer(os.path.join(OUT, "karachi-parcels"), shapeType=shapefile.POLYGON)
w.field("parcel_name", "C", size=60)
w.field("owner", "C", size=40)
w.field("zoning", "C", size=20)
w.field("area_ha", "C", size=12)
for p in parcels:
    w.poly([p["ring"]])
    w.record(p["name"], p["owner"], p["zoning"], p["area_ha"])
w.close()
with open(os.path.join(OUT, "karachi-parcels.prj"), "w") as f:
    f.write(PRJ)
print("shapefile written:", os.listdir(OUT))

# Real KML 2.2 document: same parcels + a survey route line + a ground station point
kml = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Karachi survey run 42</name>
    <Placemark>
      <name>Clifton Block A</name>
      <description>parcel polygon, zoning residential</description>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>
        67.0230,24.8090,0 67.0330,24.8090,0 67.0330,24.8170,0 67.0230,24.8170,0 67.0230,24.8090,0
      </coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark>
    <Placemark>
      <name>Saddar Cantonment</name>
      <description>parcel polygon, zoning commercial</description>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>
        67.0240,24.8490,0 67.0350,24.8490,0 67.0350,24.8570,0 67.0240,24.8570,0 67.0240,24.8490,0
      </coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark>
    <Placemark>
      <name>Survey route day 1</name>
      <description>vehicle track from Clifton to Korangi</description>
      <LineString><coordinates>
        67.0280,24.8130,0 67.0300,24.8350,0 67.0260,24.8520,0 67.0900,24.8420,0 67.1370,24.8350,0
      </coordinates></LineString>
    </Placemark>
    <Placemark>
      <name>Ground control station A1</name>
      <description>GNSS base station</description>
      <Point><coordinates>67.0315,24.8300,12</coordinates></Point>
    </Placemark>
  </Document>
</kml>
"""
with open(os.path.join(OUT, "karachi-survey.kml"), "w") as f:
    f.write(kml)
print("kml written")
