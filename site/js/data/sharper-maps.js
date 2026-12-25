/* =====================================================================
   SHARPER MAPS
   Public map servers of NASA and USGS that hand out a world in small tiles. At zoom level z
   the whole map is `width` × 2^z pixels wide; tiles are counted from 180° west and from the
   north pole. `last` is the deepest level worth loading.
   ===================================================================== */

// Solar System Treks, NASA/JPL: ready-made tiles.
const trek = (world, layer, last, type = 'jpg') => ({
  from: 'NASA Solar System Treks',
  px: 256,
  width: 512,
  last,
  url: (z, x, y) =>
    `https://trek.nasa.gov/tiles/${world}/EQ/${layer}/1.0.0/default/default028mm/${z}/${y}/${x}.${type}`,
});

// USGS Astrogeology: any piece of a map, cut to order.
const usgs = (map, layer, last) => ({
  from: 'USGS Astrogeology',
  gaps: true, // black where nothing was photographed
  px: 512,
  width: 512,
  last,
  url: (z, x, y) => {
    const span = 360 / 2 ** z;
    const box = [x * span - 180, 90 - (y + 1) * span, (x + 1) * span - 180, 90 - y * span];
    return (
      `https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/${map}_simp_cyl.map&SERVICE=WMS&VERSION=1.1.1` +
      `&REQUEST=GetMap&LAYERS=${layer}&STYLES=&SRS=EPSG:4326&BBOX=${box}&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg`
    );
  },
});

// Global Imagery Browse Services, NASA: its zoom levels start from 288° tiles.
const gibs = (layer, last) => ({
  from: 'NASA GIBS',
  px: 512,
  width: 640,
  last,
  url: (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/${layer}/default/500m/${z}/${y}/${x}.jpeg`,
});

export const SHARPER_MAPS = {
  mercury: { ...trek('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_LOI_Mosaic_Global_166m', 7), gaps: true },
  venus: usgs('venus/venus', 'MAGELLAN', 7),
  earth: gibs('BlueMarble_NextGeneration', 7),
  moon: trek('Moon', 'LRO_WAC_Mosaic_Global_303ppd_v02', 8),
  mars: trek('Mars', 'Mars_Viking_MDIM21_ClrMosaic_global_232m', 7),
  phobos: usgs('mars/phobos', 'VIKING', 4),
  deimos: usgs('mars/deimos', 'VIKING', 4),
  vesta: trek('Vesta', 'Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd', 6),
  ceres: usgs('asteroid_belt/ceres', 'Ceres_FC_global', 6),
  io: usgs('jupiter/io', 'SSI_VGR_color', 5),
  europa: usgs('jupiter/europa', 'GALILEO_VOYAGER', 5),
  ganymede: usgs('jupiter/ganymede', 'GALILEO_VOYAGER', 5),
  callisto: usgs('jupiter/callisto', 'GALILEO_VOYAGER', 5),
  titan: usgs('saturn/titan', 'Titan_ISS_Controlled_Mosaic', 4),
  mimas: usgs('saturn/mimas', 'CASSINI_MIMAS_MOSAIC', 4),
  tethys: usgs('saturn/tethys', 'CASSINI', 5),
  dione: usgs('saturn/dione', 'CASSINI_VOYAGER', 5),
  iapetus: usgs('saturn/iapetus', 'CASSINI_VOYAGER', 5),
  rhea: usgs('saturn/rhea', 'CASSINI_VOYAGER', 5),
  enceladus: trek('Enceladus', 'Enceladus_Cassini_ISS_Global_Mosaic_100m_HPF', 5, 'png'),
  triton: usgs('neptune/triton', 'TRITON_VOYAGER2', 5),
  pluto: usgs('pluto/pluto', 'NEWHORIZONS_PLUTO_MOSAIC', 6),
  charon: usgs('pluto/charon', 'NEWHORIZONS_CHARON_MOSAIC', 5),
};

// Worlds with measured ground: maps/<id>-relief.jpg holds how steeply it rises, see tools/data/pack-relief.js.
export const RELIEF = ['mercury', 'venus', 'earth', 'moon', 'mars', 'vesta', 'ceres', 'pluto', 'charon'];
