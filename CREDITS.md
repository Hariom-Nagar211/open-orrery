# Credits

The code is under the [MIT License](LICENSE). The maps, data and libraries below come from others and keep their own terms.

## Maps (`site/maps/`)

All maps were resized and re-saved for this project. Black-and-white maps were tinted, and unphotographed areas were filled in, on moons with a plain tone. NASA and USGS material is generally free to reuse, with credit and without implying endorsement ([NASA guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/), [USGS Astrogeology policy](https://astrogeology.usgs.gov/about/using-our-images)).

| World | Source |
| --- | --- |
| Mercury | MESSENGER MDIS low-incidence mosaic, from NASA Solar System Treks. NASA / JHUAPL / Carnegie Institution of Washington |
| Venus | Magellan radar mosaic. NASA / JPL / USGS |
| Earth | Blue Marble and VIIRS 2012 city lights, from NASA GIBS (see below) |
| Earth's clouds | Made from VIIRS true-color pictures of 25 and 26 September 2025 by the Suomi NPP, NOAA-20 and NOAA-21 satellites, from NASA Worldview Snapshots and GIBS (see below). NASA / NOAA |
| Moon | Lunar Reconnaissance Orbiter color, and relief from its LOLA laser altimeter. NASA / GSFC / ASU / MIT / USGS |
| Mars | Viking MDIM 2.1 color mosaic and MOLA relief. NASA / JPL / GSFC / USGS |
| Vesta, Ceres | Dawn framing camera mosaics and shape models. NASA / JPL-Caltech / UCLA / MPS / DLR / IDA / USGS |
| Jupiter, Saturn, Uranus, Neptune | Hubble maps, 2019 to 2026, from the [OPAL program](https://archive.stsci.edu/hlsp/opal). NASA / ESA / STScI (see below) |
| Phobos, Deimos | Viking mosaics. NASA / JPL / USGS. Shape of Phobos: see below |
| Io, Europa, Ganymede, Callisto | Galileo and Voyager mosaics. NASA / JPL / USGS |
| Titan, Rhea, Enceladus | Cassini mosaics (Rhea with Voyager). NASA / JPL / Space Science Institute / USGS |
| Mimas, Tethys, Dione, Iapetus | Cassini mosaics (Dione and Iapetus with Voyager), NASA / JPL / Space Science Institute / USGS, for Mimas also DLR. Colors from the Cassini color maps [PIA18437](https://science.nasa.gov/photojournal/color-maps-of-mimas-2014/), [PIA18439](https://science.nasa.gov/photojournal/color-maps-of-tethys-2014/), [PIA18434](https://science.nasa.gov/photojournal/color-maps-of-dione-2014/) and [PIA18436](https://science.nasa.gov/photojournal/color-maps-of-iapetus-2014/). NASA / JPL-Caltech / Space Science Institute / Lunar and Planetary Institute |
| Miranda, Ariel, Umbriel, Titania, Oberon | Voyager 2 mosaics by the USGS, from JPL's [Solar System Simulator](https://space.jpl.nasa.gov/tmaps/uranus.html). Caltech / JPL / USGS |
| Triton | Voyager 2 color mosaic. NASA / JPL / USGS |
| Pluto, Charon | New Horizons maps. NASA / JHUAPL / SwRI / USGS |
| Milky Way | [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), NASA / GSFC Scientific Visualization Studio, using Gaia DR2 (ESA / Gaia / DPAC) |
| `oldest-light.jpg` | Nine-year internal linear combination map of the spacecraft [WMAP](https://lambda.gsfc.nasa.gov/product/wmap/dr5/ilc_map_get.html), Bennett et al. 2013, Astrophysical Journal Supplement 208, 20, [doi:10.1088/0067-0049/208/2/20](https://doi.org/10.1088/0067-0049/208/2/20). NASA / WMAP Science Team, from NASA's archive LAMBDA |

This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are available at http://dx.doi.org/10.17909/T9G593.

We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).

### Relief (`site/maps/*-relief.jpg`)

Slopes calculated from published elevation models by `tools/data/pack-relief.js`, which links to the exact files. On Mercury, Vesta, Ceres, Pluto and Charon, the shading that these slopes explain was also taken out of the photographed maps.

| World | Elevation model |
| --- | --- |
| Moon, Mars | LOLA and MOLA laser altimeters. NASA / GSFC / MIT |
| Mercury | MESSENGER stereo model, 665 m. NASA / JHUAPL / Carnegie Institution of Washington / DLR / USGS |
| Venus | Magellan radar altimetry, 4,641 m. NASA / JPL / USGS |
| Earth | ETOPO 2022, 60 arc-seconds, [doi:10.25921/fd45-gt74](https://doi.org/10.25921/fd45-gt74). NOAA National Centers for Environmental Information, public domain |
| Vesta, Ceres | Dawn stereo models from the high-altitude mapping orbit. NASA / JPL-Caltech / UCLA / MPS / DLR / IDA / USGS |
| Pluto, Charon | New Horizons stereo models, 300 m: Schenk et al. 2018, Icarus 314, 400 and 315, 124. NASA / JHUAPL / SwRI / LPI / USGS |
| Phobos (shape only) | From Mars Express HRSC and Viking pictures: Willner et al. 2010, Earth and Planetary Science Letters 294, 541. ESA / DLR / FU Berlin / USGS |

### Ground at the stops (`site/ground/`)

Heights and brightness around six places, cut into rings by `tools/data/pack-ground.js`, which links to the exact files.

| Place | Source |
| --- | --- |
| Apollo 17 | [Lunar Reconnaissance Orbiter Camera stereo models, 2 m and 5 m](https://data.lroc.im-ldi.com/lroc/view_rdr_product/NAC_DTM_APOLLO17_2M), and the photo that goes with them. NASA / GSFC / Arizona State University, public domain |
| Perseverance | USGS maps for the Mars 2020 landing from [HiRISE](https://doi.org/10.5066/P9REJ9JN) (1 m heights, 25 cm photo) and [CTX](https://doi.org/10.5066/P906QQT8) (20 m and 5 m) pictures. USGS / NASA / JPL-Caltech / University of Arizona / MSSS, public domain |
| The horizon beyond those maps | LOLA (Moon) and MOLA (Mars) laser altimeters, 16 heights per degree. NASA / GSFC / MIT |
| Where the stops are | Apollo 17: Haase et al. 2019, Earth and Space Science 6, 59, [doi:10.1029/2018EA000408](https://doi.org/10.1029/2018EA000408). Perseverance: its [PLACES archive](https://pds-geosciences.wustl.edu/missions/mars2020/places.htm), NASA Planetary Data System. Courtesy NASA/JPL-Caltech |

### Apollo 11's landing

| What | Source |
| --- | --- |
| The ground | [Lunar Reconnaissance Orbiter Camera, NAC_DTM_APOLLO11](https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_DTM_APOLLO11): heights every 2 m and photo M150361817, half a meter to a pixel. NASA / GSFC / Arizona State University, public domain. Farther land: LOLA. `tools/data/pack-apollo11.js` joins them: small slopes are worked out from the brightness in the photo |
| Where it landed | Wagner et al. 2017, Icarus 283, 92, [doi:10.1016/j.icarus.2016.05.011](https://doi.org/10.1016/j.icarus.2016.05.011) |
| The flight below 124 m | Height and tilt: [NASA/TM-20220007267](https://ntrs.nasa.gov/citations/20220007267), figure 14, after the plots in Bennett 1970 (NASA TM X-58040). Public domain. Read by `tools/data/read-descent.js`, which explains how the way forward was found |
| The words | [NASA's raw transcript of 1969](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11transcript_tec.html), public domain, with its spelling eased |
| Times of the alarms and of the touchdown | [NASA SP-4029, Apollo by the Numbers](https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_11i_Timeline.htm) |
| The code | Luminary 099, written at the MIT Instrumentation Laboratory, public domain, from [chrislgarry/Apollo-11](https://github.com/chrislgarry/Apollo-11), which was transcribed by the [Virtual AGC project](https://www.ibiblio.org/apollo/) |

### Loaded while you explore

Up close, the page loads map tiles directly from [NASA Solar System Treks](https://trek.nasa.gov) (NASA / JPL-Caltech), [USGS Astrogeology](https://astrogeology.usgs.gov) and [NASA GIBS](https://www.earthdata.nasa.gov/gibs). `site/js/data/sharper-maps.js` lists the exact layers. Pictures of Earth on the day shown are the daily corrected reflectance (true color) of the VIIRS instruments on Suomi NPP, NOAA-20 and NOAA-21 and the MODIS instruments on Terra and Aqua, also from NASA GIBS and listed in `site/js/data/earth-days.js`. Sunspots of days newer than the built-in record come from the [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov).

The orbit of the Space Station comes from [CelesTrak](https://celestrak.org/NORAD/elements/), which republishes the elements of the U.S. Space Force. The model that goes with them, SGP4, follows Spacetrack Report No. 3 (Hoots and Roehrich 1980) and its revision (Vallado and others, AIAA 2006-6753).

## Sounds (`site/sounds/`)

All clips were cut, brought to a similar loudness and re-saved by `tools/data/pack-sounds.js`, which links to the exact files. The Earth, Jupiter, Saturn and Voyager clips are used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): original space audio recordings provided courtesy of NASA and The University of Iowa, [space-audio.org](https://space-audio.org/).

| File | Source |
| --- | --- |
| `mars-wind.mp3` | [Wind on Mars](https://science.nasa.gov/resource/first-audio-recording-of-sounds-on-mars/): Perseverance’s SuperCam microphone, 19 February 2021. NASA / JPL-Caltech / LANL / CNES / CNRS / ISAE-Supaéro |
| `mars-wheels.mp3` | [Perseverance driving](https://science.nasa.gov/resource/sounds-of-perseverance-mars-rover-driving-sol-16-90-second-highlights/): Perseverance’s landing microphone, 7 March 2021, noise partly filtered by NASA. NASA / JPL-Caltech |
| `mars-helicopter.mp3` | [Ingenuity flying, in the wind](https://science.nasa.gov/resource/listen-to-nasas-ingenuity-mars-helicopter-in-flight-2/): Perseverance’s SuperCam microphone, 30 April 2021, hum of the blades made louder by NASA. NASA / JPL-Caltech / LANL / CNES / CNRS / ISAE-Supaéro |
| `earth-chorus.mp3` | [Earth’s “dawn chorus”](https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/EarthChorus/EarthChorus.html): Injun 3. NASA / University of Iowa |
| `earth-whistlers.mp3` | [Whistlers from lightning](https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/EarthWhistlers/EarthWhistlers.html): Injun 3. NASA / University of Iowa |
| `jupiter.mp3` | [Plasma waves at Jupiter](https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/JupiterChorus/JovianChorus.html): Voyager 1, 5 March 1979, slowed down 4 times. NASA / University of Iowa |
| `saturn.mp3` | [Radio waves from Saturn’s auroras](https://space.physics.uiowa.edu/space-audio/cassini/SKR1/): Cassini, 20 November 2003, shifted down 44 times. NASA / University of Iowa |
| `voyager.mp3` | [Radio waves from the edge of the Sun’s realm](https://space.physics.uiowa.edu/plasma-wave/space-audio/vgr-helio.html): Voyager 1, 1982 to 2003, sped up. NASA / University of Iowa |
| `music.mp3` | [Space Music: Out There](https://opengameart.org/content/space-music-out-there) by yd, public domain ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). Fades added at both ends |

## Data (`site/data/`)

| File | Source |
| --- | --- |
| `ephemeris.json`, `spacecraft.json`, `more-paths.json`, `flight-*.json`, `small-bodies.json` | Fitted to [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) and the JPL Small-Body Database. Courtesy NASA/JPL-Caltech |
| `asteroids.b64`, `asteroid-names.txt` | Orbits, sizes, brightness, rotation, types and names of 63,976 asteroids from the [JPL Small-Body Database](https://ssd.jpl.nasa.gov/tools/sbdb_query.html). Courtesy NASA/JPL-Caltech. How the planets move them along from 1900 to 2100 is calculated by `tools/data/pack-asteroids.js` |
| `asteroid-shapes.json` | Shapes, sizes and axes of 28 asteroids from [DAMIT](https://damit.cuni.cz/projects/damit/), the Database of Asteroid Models from Inversion Techniques (Ďurech et al. 2010), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Measured by Brož et al. 2023, Carry et al. 2010 and 2019, Hanuš et al. 2017 and 2020, Marsset et al. 2020, Vernazza et al. 2018, 2020 and 2021, Viikinkoski et al. 2015, 2017 and 2018, and Yang et al. 2020; `tools/data/pack-asteroid-shapes.js` tells which is whose, and the panel of each asteroid links to its model. Changed: rounded and repacked |
| `shapes.json` | Vesta and Ceres, from the Dawn shape models, and Phobos, from Mars Express (as above) |
| `saturn-rings.b64` | How dense Saturn's rings are, from three passages of the star Beta Centauri behind them, seen by Cassini's ultraviolet spectrograph: Colwell et al. 2010, Astronomical Journal 140, 1569, [doi:10.1088/0004-6256/140/6/1569](https://doi.org/10.1088/0004-6256/140/6/1569), data set CO-SR-UVIS-HSP-2/4-OCC-V3.0, [PDS Ring-Moon Systems Node](https://pds-rings.seti.org/). Combined by `tools/data/pack-rings.js` |
| `saturn-ring-albedo.b64` | How bright the rings are, calculated by `tools/data/pack-ring-albedo.js` from Cassini photo W1556221531 (NASA/JPL-Caltech/Space Science Institute), calibrated by the [PDS Ring-Moon Systems Node](https://pds-rings.seti.org/) |
| `ring-patches.json` | Where the pieces of ice are at four places in Saturn's rings. Nobody has measured that: it is calculated by `tools/data/make-ring-patches.js` from the amounts in `saturn-rings.b64` and the papers below |
| `mars-sky.json` | Calculated by `tools/data/mars-sky.js` from the dust described in Schneegans et al. 2024, Computer Graphics Forum 43, [doi:10.1111/cgf.15010](https://doi.org/10.1111/cgf.15010), after Ehlers et al. 2014 and Shaposhnikov et al. 2018 |
| `stars.b64` | [d3-celestial](https://github.com/ofrohn/d3-celestial), BSD license below, compiled from XHIP: Anderson and Francis 2012, VizieR V/137D |
| `deep-stars.b64`, `deep-names.json` | Stars with distances, adapted from the [HYG database 4.1](https://github.com/astronexus/HYG-Database) by David Nash (newer versions: [codeberg.org/astronexus/hyg](https://codeberg.org/astronexus/hyg)), which combines the Hipparcos, Yale Bright Star and Gliese catalogs. These two files, unlike the code, are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changed: fewer columns, ecliptic directions, some distances and colors filled in as described in `tools/data/pack-stars.js` |
| `deep-galaxies.b64` | Two surveys, repacked by `tools/data/pack-galaxies.js`. 43,000 galaxies of the 2MASS Redshift Survey, Huchra et al. 2012, Astrophysical Journal Supplement 199, 26, [doi:10.1088/0067-0049/199/2/26](https://doi.org/10.1088/0067-0049/199/2/26), as kept by NASA's archive [HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/all/twomassrsc.html). 195,000 galaxies and quasars of [DESI Data Release 1](https://data.desi.lbl.gov/doc/releases/dr1/), DESI Collaboration et al. 2026, “Data Release 1 of the Dark Energy Spectroscopic Instrument”, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: a random sample of three catalogs, only positions, with distances calculated from the redshifts. DESI's acknowledgment is below |
| `sunspots.b64` | Daily sunspot groups of the Royal Greenwich Observatory (1874–1976), the US Air Force and NOAA (from 1977), in the common format prepared by David Hathaway, [Solar Cycle Science](http://solarcyclescience.com/activeregions.html), formerly at NASA's Marshall Space Flight Center. The last weeks are from the Solar Region Summaries of the NOAA Space Weather Prediction Center. Groups that never grew beyond 20 millionths of the visible half of the Sun are left out |
| `sunfield.b64` | Magnetic field of the Sun's surface, 222 maps from April 2010 on, one for each turn of the Sun: [synoptic maps](http://jsoc.stanford.edu/data/hmi/synoptic/) of the Helioseismic and Magnetic Imager (`hmi.Synoptic_Mr_small`) from the Joint Science Operations Center at Stanford, [CC0](http://jsoc.stanford.edu/JSOC_Data_Policy.html). Courtesy of NASA/SDO and the AIA and HMI science teams. Reduced to spherical harmonics up to degree 60 by `tools/data/pack-sunfield.js` |
| `flares.b64` | Flares measured in X-rays by the GOES satellites and their forerunners: the [flare report of NOAA's National Centers for Environmental Information](https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/multi/l2/data/xrsf-l2-flrpt_science/) from 1995 on, and the [older reports](https://www.ngdc.noaa.gov/stp/space-weather/solar-data/solar-features/solar-flares/x-rays/goes/xrs/) for 1975 to 1994. Work of the US government. Old strengths are brought to today's scale, and weaker flares are left out; see `tools/data/pack-flares.js` |
| `figures.json` | Constellation figures and star names from [d3-celestial](https://github.com/ofrohn/d3-celestial), BSD license below |
| `places.json` | [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Reduced to towns above 15,000 people and repacked |
| `surface-names.json` | Names, positions and sizes from the [Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov) of the International Astronomical Union (IAU) and the USGS Astrogeology Science Center, public domain. Earth's landmarks from [Natural Earth](https://www.naturalearthdata.com), public domain. Reduced and repacked |
| `rover-tracks.json` | Paths of [Curiosity](https://planetarydata.jpl.nasa.gov/img/data/msl/msl_places/) and [Perseverance](https://pds-geosciences.wustl.edu/missions/mars2020/places.htm) from the PLACES archives of the NASA Planetary Data System, up to July and October 2026. JPL allows [any use without prior permission](https://pds-geosciences.wustl.edu/jplcopyright.html). Courtesy NASA/JPL-Caltech. The flights of Ingenuity are not in these archives; they come from a [map of NASA/JPL-Caltech](https://mars.nasa.gov/mmgis-maps/M20/Layers/json/m20_heli_flight_path.json), for which we found no separate terms of use. Spirit and Opportunity from the [PDS Geosciences Node](https://an.rsl.wustl.edu/mera/AN/pages/mer/mer_traverse.htm), positions by Tim Parker, JPL. Apollo 15 to 17 worked out from the navigation readings in [NASA TN D-7469](https://ntrs.nasa.gov/citations/19740003321) (Smith and Mastin 1973, public domain) and the lander positions of Wagner et al. 2017. Lunokhod 2: 21 measured places from [Karachevtseva et al. 2017](https://doi.org/10.1016/j.icarus.2016.05.021). No coordinates were found for Lunokhod 1, Zhurong and Yutu 2, so their paths are not drawn. |

The rings (`site/js/astro/ringlight.js` and `ring-patch.js`) follow numbers from these papers:

- Colors of Saturn's rings, and how they brighten with the Sun behind you: French et al. 2007, Publications of the Astronomical Society of the Pacific 119, 623
- How ring particles scatter light: Dones, Cuzzi and Showalter 1993, Icarus 105, 184
- Sizes of the pieces inside the rings: Jerousek et al. 2016, Icarus 279, 36, [doi:10.1016/j.icarus.2016.04.039](https://doi.org/10.1016/j.icarus.2016.04.039), and 2020, Icarus 344, 113565, [doi:10.1016/j.icarus.2019.113565](https://doi.org/10.1016/j.icarus.2019.113565)
- How pieces of ice bounce off each other: Bridges, Hatzes and Lin 1984, Nature 309, 333, [doi:10.1038/309333a0](https://doi.org/10.1038/309333a0)
- F ring: Albers et al. 2012, as quoted in Hedman et al. 2016, [arXiv:1608.07844](https://arxiv.org/abs/1608.07844)
- Uranus: French et al. 2024, Icarus 411, 115957, [arXiv:2401.04634](https://arxiv.org/abs/2401.04634)
- Neptune: de Pater et al. 2018, [arXiv:1906.11728](https://arxiv.org/abs/1906.11728), and for the arcs Souami et al. 2022, Astronomy & Astrophysics 657, A134, [arXiv:2110.12669](https://arxiv.org/abs/2110.12669)
- Jupiter, and what is missing above: the [NASA ring fact sheets](https://nssdc.gsfc.nasa.gov/planetary/planetfact.html)

The Sun's field above its surface (`site/js/astro/sunfield.js`) is calculated while you watch, as a potential field up to 2.5 solar radii: Schatten, Wilcox & Ness 1969, Solar Physics 6, 442, [doi:10.1007/BF00146478](https://doi.org/10.1007/BF00146478). The corona fades with height as measured at eclipses: Baumbach 1937, Astronomische Nachrichten 263, 121, [doi:10.1002/asna.19372630602](https://doi.org/10.1002/asna.19372630602).

The Milky Way from outside (`site/js/astro/galaxy.js`) is calculated while you watch, from numbers published in these papers:

- Arms, and the Sun's place among them: Reid et al. 2019, Astrophysical Journal 885, 131, [doi:10.3847/1538-4357/ab4a11](https://doi.org/10.3847/1538-4357/ab4a11)
- Disk and bulge: Bland-Hawthorn and Gerhard 2016, Annual Review of Astronomy and Astrophysics 54, 529, [doi:10.1146/annurev-astro-081915-023441](https://doi.org/10.1146/annurev-astro-081915-023441)
- Bar: Wegg, Gerhard and Portail 2015, Monthly Notices of the Royal Astronomical Society 450, 4050, [doi:10.1093/mnras/stv745](https://doi.org/10.1093/mnras/stv745)
- Bend of the disk: Skowron et al. 2019, Science 365, 478, [doi:10.1126/science.aau3181](https://doi.org/10.1126/science.aau3181)

The nearest galaxies (`site/js/data/galaxies.js`) come from the Updated Nearby Galaxy Catalog, Karachentsev et al. 2013, Astronomical Journal 145, 101, [doi:10.1088/0004-6256/145/4/101](https://doi.org/10.1088/0004-6256/145/4/101), and the Third Reference Catalogue of Bright Galaxies, de Vaucouleurs et al. 1991, both as kept by [HEASARC](https://heasarc.gsfc.nasa.gov). The file names the few exceptions.

The Sirius station (`site/js/deep/stations.js`) takes its distance from the Hipparcos parallax of 379.21 ± 1.58 milliarcseconds in van Leeuwen 2007, Astronomy & Astrophysics 474, 653, [doi:10.1051/0004-6361:20078357](https://doi.org/10.1051/0004-6361:20078357), and its J2000 position from the Tycho Double Star Catalogue, Fabricius et al. 2002, Astronomy & Astrophysics 384, 180, [doi:10.1051/0004-6361:20011822](https://doi.org/10.1051/0004-6361:20011822).

Distances and light travel times across the expanding universe follow from the numbers in Planck Collaboration 2018 VI, Astronomy & Astrophysics 641, A6, [doi:10.1051/0004-6361/201833910](https://doi.org/10.1051/0004-6361/201833910).

DESI: This research used data obtained with the Dark Energy Spectroscopic Instrument (DESI). DESI construction and operations is managed by the Lawrence Berkeley National Laboratory. This material is based upon work supported by the U.S. Department of Energy, Office of Science, Office of High-Energy Physics, under Contract No. DE–AC02–05CH11231, and by the National Energy Research Scientific Computing Center, a DOE Office of Science User Facility under the same contract. Additional support for DESI was provided by the U.S. National Science Foundation (NSF), Division of Astronomical Sciences under Contract No. AST-0950945 to the NSF’s National Optical-Infrared Astronomy Research Laboratory; and by the DESI Member Institutions: [www.desi.lbl.gov/collaborating-institutions](https://www.desi.lbl.gov/collaborating-institutions). The DESI collaboration is honored to be permitted to conduct scientific research on I’oligam Du’ag (Kitt Peak), a mountain with particular significance to the Tohono O’odham Nation. Any opinions, findings, and conclusions or recommendations expressed in this material are those of the author(s) and do not necessarily reflect the views of the U.S. National Science Foundation, the U.S. Department of Energy, or any of the listed funding agencies.

The landing sites in `site/js/data/landings.js` name the paper or table behind every position, most of them from the [NASA Space Science Data Coordinated Archive](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_artifact_impacts.html), NASA/JPL-Caltech and journal articles.

Facts and figures on the info cards come mainly from [JPL Solar System Dynamics](https://ssd.jpl.nasa.gov), the [NASA planetary fact sheets](https://nssdc.gsfc.nasa.gov/planetary/planetfact.html) and [NASA Science](https://science.nasa.gov/solar-system/). Poles and rotation follow the IAU working group (Archinal et al. 2018).

Test data in `tests/reference/` comes from JPL Horizons and the [US Naval Observatory](https://aa.usno.navy.mil/). `eclipses.json`: Eclipse Predictions by Fred Espenak and Jean Meeus ([NASA's GSFC](https://eclipse.gsfc.nasa.gov)).

## Libraries

[Three.js](https://threejs.org) r160, MIT License, Copyright © 2010–2023 three.js authors.

## d3-celestial license

Copyright (c) 2015, Olaf Frohn

All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
