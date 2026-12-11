<?xml version="1.0" encoding="UTF-8"?>
<wfs:FeatureCollection
  xmlns:wfs="http://www.opengis.net/wfs/2.0"
  xmlns:gml="http://www.opengis.net/gml/3.2"
  xmlns:sv="http://www.example.com/karachi/survey">
  <wfs:member>
    <sv:Parcel gml:id="parcel.1">
      <sv:name>Clifton block survey parcel 1</sv:name>
      <sv:zone>residential</sv:zone>
      <sv:areaHa>6.8</sv:areaHa>
      <sv:boundary>
        <gml:Polygon gml:id="poly.1" srsName="EPSG:4326">
          <gml:exterior>
            <gml:LinearRing>
              <gml:posList>67.001 24.851 67.009 24.851 67.009 24.858 67.001 24.858 67.001 24.851</gml:posList>
            </gml:LinearRing>
          </gml:exterior>
          <gml:interior>
            <gml:LinearRing>
              <gml:posList>67.004 24.854 67.006 24.854 67.006 24.856 67.004 24.856 67.004 24.854</gml:posList>
            </gml:LinearRing>
          </gml:interior>
        </gml:Polygon>
      </sv:boundary>
    </sv:Parcel>
  </wfs:member>
  <wfs:member>
    <sv:Parcel gml:id="parcel.2">
      <sv:name>Clifton block survey parcel 2</sv:name>
      <sv:zone>commercial</sv:zone>
      <sv:areaHa>5.5</sv:areaHa>
      <sv:boundary>
        <gml:MultiSurface srsName="EPSG:4326">
          <gml:surfaceMember>
            <gml:Polygon>
              <gml:exterior>
                <gml:LinearRing>
                  <gml:posList>67.011 24.852 67.019 24.852 67.019 24.857 67.011 24.857 67.011 24.852</gml:posList>
                </gml:LinearRing>
              </gml:exterior>
            </gml:Polygon>
          </gml:surfaceMember>
        </gml:MultiSurface>
      </sv:boundary>
    </sv:Parcel>
  </wfs:member>
  <wfs:member>
    <sv:Route gml:id="route.1">
      <sv:name>Access traverse line</sv:name>
      <sv:geometry>
        <gml:LineString srsName="urn:ogc:def:crs:EPSG::4326">
          <gml:posList>24.851 67.010 24.856 67.018 24.862 67.025</gml:posList>
        </gml:LineString>
      </sv:geometry>
    </sv:Route>
  </wfs:member>
  <wfs:member>
    <sv:ControlPoint gml:id="gcp.1">
      <sv:name>GCP-01</sv:name>
      <sv:elevM>8.4</sv:elevM>
      <sv:geometry>
        <gml:Point srsName="EPSG:4326">
          <gml:pos>67.002 24.860</gml:pos>
        </gml:Point>
      </sv:geometry>
    </sv:ControlPoint>
  </wfs:member>
</wfs:FeatureCollection>
