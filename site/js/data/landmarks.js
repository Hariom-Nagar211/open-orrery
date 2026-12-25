/* =====================================================================
   FAMOUS PLACES
   What is worth knowing about the best-known named features. Names are spelled as in the
   IAU gazetteer; tools/data/pack-names.js puts these first in site/data/surface-names.json,
   in this order, and takes their position, size and the origin of their name from there.
   Earth's natural landmarks are placed from Natural Earth by the same script.
   ===================================================================== */
export const LANDMARKS = {
  mercury: {
    'Caloris Planitia':
      'One of the largest impact basins in the solar system, about 1,500 km across and later filled with lava. The shock was so strong that it broke up the hills on the exact opposite side of the planet.',
    Rembrandt:
      'A basin about 715 km across, found in 2008 when MESSENGER flew past for the second time. A cliff cuts right through it.',
    Kuiper:
      'A bright young crater whose rays spread over the older ground. It was the first crater recognized on Mercury, as Mariner 10 approached in 1974.',
    Hokusai: 'Its bright rays are among the longest known: some run for thousands of kilometers across the planet.',
    'Borealis Planitia':
      'Smooth lava plains around the north pole that buried older craters. They cover about 6% of the planet.',
    'Pantheon Fossae':
      'Hundreds of narrow troughs that spread out like the spokes of a wheel from the middle of the Caloris basin.',
    'Enterprise Rupes':
      'One of the longest cliffs on Mercury. It formed when the cooling planet shrank and its crust buckled.',
    Prokofiev:
      'A crater near the north pole. Part of its floor never sees the Sun, and water ice survives there on the planet closest to it.',
    Rachmaninoff: 'A basin with a ring of peaks inside and some of the youngest lava plains on Mercury on its floor.',
    'Discovery Rupes': 'A cliff more than 400 km long that cuts straight through older craters.',
    Beethoven: 'More than 600 km across, among the largest craters on Mercury.',
    Raditladi: 'A young double-ringed basin with a floor cracked into circular troughs.',
  },
  venus: {
    'Maxwell Montes':
      'The highest mountains on Venus, about 11 km above the average ground. Their upper slopes shine in radar, perhaps from a frost of metal compounds. They are among the few features on Venus not named after a woman.',
    'Maat Mons':
      'The highest volcano on Venus, about 8 km tall. Magellan radar pictures taken eight months apart in 1991 show a vent on its side that changed shape, a sign of a volcano at work.',
    'Aphrodite Terra': 'The largest highland on Venus, about as big as Africa, stretched along the equator.',
    'Ishtar Terra': 'A highland in the north, about as big as Australia, that carries the highest mountains of Venus.',
    Mead: 'The largest impact crater on Venus, 270 km across. The thick air burns up small meteoroids, so small craters are missing.',
    'Alpha Regio': 'A patch of wrinkled highland. In 1964 it was the first feature on Venus found by radar from Earth.',
    'Beta Regio': 'A highland pushed up from below, split by a deep rift valley and capped with volcanoes.',
    'Artemis Corona':
      'The largest corona on Venus: a circular trough more than 2,000 km across, probably lifted by hot rock rising from below.',
    'Baltis Vallis':
      'The longest channel known in the solar system, about 6,800 km. Very runny lava probably carved it.',
    'Lakshmi Planum': 'A high plateau ringed by mountains, a little like Tibet.',
    Cleopatra: 'An impact crater 105 km across, high on the slopes of Maxwell Montes.',
    'Idunn Mons': 'A volcano whose flanks glow slightly warmer than expected, so its lava may be young.',
    'Sapas Mons': 'A broad volcano about 400 km across with two flat summits, wrapped in overlapping lava flows.',
    'Devana Chasma': 'A rift valley thousands of kilometers long, where the crust was pulled apart.',
  },
  earth: {
    'Mount Everest': 'The highest point on Earth, 8,849 m above the sea, and still rising a few millimeters a year.',
    Sahara: 'The largest hot desert on Earth. Its bare, bright ground stands out from space.',
    'Amazon Basin':
      'The largest rainforest on Earth, drained by the river that carries more water than any other. Seen from space, clouds often cover it.',
    'Grand Canyon': 'Cut up to 1,800 m deep by the Colorado River, through rock almost two billion years old.',
    'Great Barrier Reef':
      'The largest structure made by living things: about 3,000 reefs along 2,300 km of Australian coast.',
    'Réservoir Manicouagan':
      'A ring-shaped lake in Canada that marks an impact crater about 214 million years old. Astronauts use it as a landmark.',
    Himalayas: 'The highest mountain range on Earth, pushed up where India runs into Asia.',
    Andes: 'The longest mountain range on land, about 7,000 km from end to end.',
    'Lake Baikal': 'The deepest lake on Earth, 1,642 m, holding about a fifth of all unfrozen fresh water.',
    'Mount Kilimanjaro': 'The highest mountain in Africa, 5,895 m: a sleeping volcano that stands alone on the plain.',
    'Uluru (Ayers Rock)': 'A single block of sandstone, 348 m high, sacred to the Anangu people of central Australia.',
    Fuji: 'The highest mountain in Japan, 3,776 m, and an active volcano that last erupted in 1707.',
    Greenland: 'The largest island on Earth. Its ice is up to 3 km thick.',
    'Caspian Sea': 'The largest inland body of water on Earth. Its surface lies below sea level.',
    'Dead Sea': 'Its shore is the lowest land on Earth, more than 400 m below sea level.',
    'Antarctic Peninsula': 'The part of Antarctica that reaches farthest north, toward South America.',
    Denali: 'The highest mountain in North America, 6,190 m.',
    'Cerro Aconcagua': 'The highest mountain outside Asia, 6,961 m.',
    'Victoria Falls': 'The Zambezi river drops about 108 m here, along a curtain of water 1.7 km wide.',
    Vesuvio: 'The volcano that buried Pompeii and Herculaneum in the year 79.',
  },
  moon: {
    'Mare Tranquillitatis':
      'The Sea of Tranquility, a plain of dark lava more than 3.5 billion years old. The first people on the Moon landed near its southwest edge.',
    'Oceanus Procellarum':
      'The Ocean of Storms, the largest of the dark lava plains, about 2,500 km across. It is the only one called an ocean.',
    'Mare Imbrium':
      'The Sea of Showers. Lava filled a basin about 1,150 km wide that a giant impact dug some 3.9 billion years ago.',
    Tycho:
      'One of the youngest large craters on the Moon, about 108 million years old. Its bright rays cross much of the near side and are easy to see at full Moon.',
    Copernicus:
      'A crater with terraced walls and a cluster of central peaks, about 800 million years old. Small telescopes show it beautifully.',
    'Mare Serenitatis': 'The Sea of Serenity. Apollo 17 and Lunokhod 2 explored its eastern shore.',
    'Mare Crisium':
      'The Sea of Crises, an oval plain ringed by mountains. You can find it without a telescope near the edge of the Moon.',
    'Mare Orientale':
      'A bullseye of mountain rings about 930 km across, left by a single impact. From Earth only its edge ever comes into view.',
    Aristarchus: 'The brightest large crater on the near side, bright enough to show in the dim light of earthshine.',
    Clavius:
      'One of the largest craters on the near side, 231 km across, with a curved chain of smaller craters inside. In 2020 the flying telescope SOFIA found traces of water in its sunlit soil.',
    Shackleton:
      'The south pole of the Moon lies on its rim. The floor has not seen sunlight for billions of years, while parts of the rim are lit for most of the year.',
    Tsiolkovskiy:
      'A crater with a dark lava floor, one of the few features Luna 3 showed on the first pictures of the far side in 1959.',
    Plato: 'A crater flooded with dark lava, so its floor looks smooth and flat.',
    'Montes Apenninus': 'The rim of the Imbrium basin, with peaks about 5 km high. Apollo 15 landed at its foot.',
    'Sinus Iridum': 'The Bay of Rainbows: half of a large crater, open to the Sea of Showers.',
    'Rima Hadley': 'A winding channel cut by flowing lava. The crew of Apollo 15 drove to its edge.',
    'Vallis Schröteri': 'The largest winding valley on the Moon, about 185 km long, carved by flowing lava.',
    'Rupes Recta':
      'The Straight Wall, a fault more than 100 km long. It looks like a cliff when the Sun is low, but the slope is gentle.',
    'Vallis Alpes': 'A straight valley, about 155 km long, that cuts through the lunar Alps.',
    'Reiner Gamma':
      'A bright swirl painted on the flat ground, with no height at all. It lies over a patch of magnetized crust.',
    'Mare Moscoviense': 'One of the few dark plains on the far side, found on the first pictures from Luna 3 in 1959.',
    'Mare Nectaris': 'The Sea of Nectar, a small round sea in one of the older impact basins.',
    'Mare Fecunditatis': 'The Sea of Fertility. Luna 16 brought back soil from here in 1970.',
    'Mare Humorum': 'The Sea of Moisture, a round basin with cracks along its edges.',
    'Mare Nubium': 'The Sea of Clouds, a lava plain on the southern near side.',
    'Mare Frigoris': 'The Sea of Cold, a long thin plain in the far north.',
    'Von Kármán': 'A crater on the far side. In 2019 Chang’e 4 made the first landing on that side here.',
    Schrödinger: 'A basin with an inner ring of mountains, near the south pole on the far side.',
    Apollo: 'A large basin on the far side. Craters around it carry the names of astronauts.',
    Kepler: 'A small bright crater surrounded by rays.',
    Theophilus: 'A deep crater with a tall central mountain that cuts into its older neighbor, Cyrillus.',
    Grimaldi: 'A dark lava-filled basin near the western edge of the near side, easy to find.',
  },
  mars: {
    'Olympus Mons':
      'The tallest volcano known in the solar system: about 22 km high and 600 km across. It is so wide that, standing on it, you could not see its foot.',
    'Valles Marineris':
      'A system of canyons about 4,000 km long and up to 7 km deep. On Earth it would reach across the United States.',
    Gale: 'Curiosity has explored this crater since 2012. It found that a lake once lay here, with the ingredients that life needs.',
    Jezero:
      'A crater that held a lake more than 3.5 billion years ago. A river delta still shows at its western edge, where Perseverance landed.',
    'Hellas Planitia':
      'A giant impact basin about 2,300 km across. Its floor is the lowest ground on Mars, about 7 km below the average level.',
    'Ascraeus Mons': 'The second-highest volcano on Mars, about 18 km high.',
    'Pavonis Mons': 'The middle one of three great volcanoes in a row, almost exactly on the equator.',
    'Arsia Mons': 'A broad volcano with a crater 110 km wide on top. In spring a long thin cloud often trails from it.',
    'Elysium Mons': 'The largest volcano on this side of Mars, about 12 km high.',
    'Syrtis Major Planum':
      'A dark volcanic plain. In 1659 Christiaan Huygens drew it: the first marking ever recorded on another planet.',
    'Noctis Labyrinthus':
      'The Labyrinth of the Night, a maze of crossing canyons at the western end of Valles Marineris.',
    'Utopia Planitia':
      'A plain in the largest known impact basin on Mars, about 3,300 km across. Viking 2 and Zhurong landed here, and ice lies under the ground.',
    'Planum Boreum': 'The north polar cap: layers of water ice about 3 km thick, cut by spiral valleys.',
    'Planum Australe': 'The south polar cap, water ice with a thin permanent cover of frozen carbon dioxide.',
    'Argyre Planitia': 'A large impact basin ringed by rugged mountains.',
    'Meridiani Planum': 'A flat plain where Opportunity found minerals that form in water.',
    'Chryse Planitia': 'Ancient floods ended on this smooth plain. Viking 1 landed here in 1976.',
    'Acidalia Planitia': 'A dark northern plain, home of the fictional Ares 3 camp in “The Martian”.',
    'Amazonis Planitia': 'One of the smoothest plains on Mars, covered by fairly young lava.',
    'Elysium Planitia': 'A broad lava plain at the equator, where InSight listened for marsquakes.',
    'Arabia Terra': 'An old, heavily cratered highland in the north.',
    'Aeolis Mons':
      'Also called Mount Sharp: a mountain of layered rock, about 5 km high, in the middle of Gale crater. Curiosity is climbing it.',
    'Cydonia Mensae':
      'Home of the “face on Mars”, a hill that looked like a face in a 1976 Viking 1 picture. Sharper pictures show an ordinary hill.',
    Gusev: 'Spirit landed in this crater in 2004, looking for the bed of an old lake.',
    Schiaparelli: 'A crater about 450 km across near the equator.',
    Huygens: 'One of the largest craters on Mars, about 470 km across.',
    Korolev: 'A crater 82 km wide that holds a permanent mound of water ice about 1.8 km thick.',
    'Alba Mons': 'The widest volcano on Mars, but so flat that its slopes are hard to notice.',
    Eberswalde: 'A crater with one of the best-preserved river deltas on Mars.',
    'Tharsis Montes': 'Three great volcanoes in a straight line: Ascraeus, Pavonis and Arsia.',
  },
  phobos: {
    Stickney:
      'About 9 km across on a moon only 22 km wide. The impact nearly broke Phobos apart. It carries the maiden name of Angeline Stickney, who urged her husband Asaph Hall to go on searching for moons of Mars.',
    Limtoc: 'A crater inside a crater: it sits within Stickney.',
    Hall: 'A large crater near the south pole, named after the astronomer who discovered both moons of Mars in 1877.',
  },
  deimos: {
    Voltaire: 'One of only two named craters on Deimos. In 1752 Voltaire wrote a story that gives Mars two moons.',
    Swift:
      'Jonathan Swift gave Mars two moons in “Gulliver’s Travels” in 1726, a century and a half before anyone saw them.',
  },
  vesta: {
    Rheasilvia:
      'An impact basin almost as wide as Vesta itself, with a mountain about 20 km high in its middle. Pieces thrown out by the impact have fallen on Earth as meteorites.',
    Veneneia: 'An older giant basin, half destroyed when Rheasilvia formed on top of it.',
    Marcia:
      'The largest of three craters in a row that look like a snowman, with dark and bright streaks on its walls.',
    'Divalia Fossae':
      'Long troughs around the equator, some deeper than the Grand Canyon. The Rheasilvia impact probably opened them.',
    'Vestalia Terra': 'A raised block of very old crust.',
    Cornelia: 'A fresh crater with bright and dark material spilling down its walls.',
    'Aricia Tholus': 'A dark hill with a crater on top.',
    Claudia: 'Only about 600 m wide, but it fixes the longitudes on every map of Vesta.',
  },
  ceres: {
    Occator:
      'The bright spots inside are salts, left when salty water reached the surface and dried up. They puzzled everyone while Dawn was still on its way.',
    'Cerealia Facula':
      'The brightest spot on Ceres: a dome covered with sodium carbonate, a salt, in the middle of Occator.',
    'Ahuna Mons': 'A lone mountain about 4 km high. It is probably a volcano that erupted salty, muddy ice.',
    Kerwan: 'The largest clear impact crater on Ceres, about 280 km across and very worn down.',
    Urvara: 'A crater about 170 km across with a ridge in the middle.',
    Yalode: 'A basin about 260 km across, the second-largest on Ceres.',
    Dantu: 'A crater with bright spots of salt on a cracked floor.',
    Haulani: 'A young crater with fresh bluish material thrown out around it.',
    Ernutet: 'Dawn found carbon-rich organic compounds in and around this crater.',
    Juling: 'Water ice was seen on the shadowed wall of this crater.',
  },
  io: {
    'Loki Patera':
      'The most powerful volcano in the solar system. It is probably a lake of lava, about 200 km across, whose crust sinks and renews itself again and again.',
    Pele: 'The big red ring is sulfur that falls from a volcanic plume about 300 km high.',
    Prometheus: 'A plume of gas and dust has been rising here in every close look since 1979.',
    'Boösaule Montes': 'The highest mountains on Io, about 17 km tall, roughly twice as high as Mount Everest.',
    'Tvashtar Paterae': 'New Horizons filmed a plume 330 km high above these craters in 2007.',
    'Pillan Patera': 'In 1997 an eruption here covered an area the size of Arizona with dark ash within a few months.',
    'Ra Patera': 'A volcano surrounded by lava flows that reach hundreds of kilometers.',
    Masubi: 'An erupting volcano whose plume Voyager 1 already saw in 1979.',
    'Tupan Patera': 'Hot lava and red and yellow sulfur meet in this pit.',
  },
  europa: {
    'Conamara Chaos':
      'Blocks of ice that broke loose, drifted and froze again, like icebergs. It hints at an ocean under the ice.',
    Pwyll: 'One of the youngest craters on Europa. Its white rays of fresh ice reach more than 1,000 km.',
    'Thera Macula': 'A dark, sunken spot where the ice collapsed, perhaps above a pocket of water.',
    'Thrace Macula': 'A dark patch of broken ice.',
    Tyre: 'Rings around an old impact, about 150 km across. The impact probably broke right through the ice.',
    Callanish: 'An impact with rings around it instead of a deep crater, because the ice gave way.',
    'Minos Linea': 'One of the long dark cracks that wrap around Europa.',
    'Agenor Linea': 'An unusually bright band about 1,400 km long, where the ice slid sideways.',
  },
  ganymede: {
    'Galileo Regio':
      'The largest patch of dark, ancient crust, more than 3,000 km across. Good amateur telescopes can show it from Earth.',
    'Uruk Sulcus': 'A band of bright grooves, made when the icy crust was pulled apart.',
    Tros: 'A bright crater with long rays of fresh ice.',
    Osiris: 'A young crater surrounded by some of the brightest rays on Ganymede.',
    'Enki Catena': 'Thirteen craters in a neat line. A comet that Jupiter had torn to pieces struck here.',
    Gilgamesh: 'The largest young impact basin on Ganymede, with rugged ice around it.',
    'Memphis Facula': 'A pale, almost flat scar of an old large impact.',
    'Marius Regio':
      'A dark, ancient region named after Simon Marius, who saw the moons of Jupiter at the same time as Galileo.',
  },
  callisto: {
    Valhalla:
      'The largest system of impact rings in the solar system. The rings reach almost 1,900 km from the bright middle.',
    Asgard: 'The second-largest system of rings on Callisto, about 1,600 km across.',
    'Gipul Catena': 'A line of craters about 640 km long, dug by the pieces of a broken comet.',
    Lofn: 'A large, flat, young crater near the south pole.',
    Heimdall:
      'A very bright young crater in the far south. In this map it is a blurred white patch, cut off where sharper pictures begin.',
    Burr: 'A bright crater that dug up clean ice.',
  },
  titan: {
    Xanadu: 'A bright highland the size of Australia, the first feature seen on Titan, by Hubble in 1994.',
    'Shangri-La': 'A dark plain covered with dunes of soot-like grains. NASA’s Dragonfly is to land in its dunes.',
    Selk: 'An impact crater that may once have held liquid water. It is the goal of NASA’s flying Dragonfly mission.',
    Menrva: 'The largest known impact crater on Titan, about 400 km across.',
    'Kraken Mare':
      'The largest sea on Titan, bigger than the Caspian Sea. It is filled with liquid methane and ethane at about −180 °C.',
    'Ligeia Mare':
      'A sea of liquid methane larger than Lake Superior. Cassini’s radar saw down to its floor, about 160 m deep.',
    'Punga Mare': 'The third sea of liquid methane near the north pole.',
    'Ontario Lacus':
      'The largest lake in the south, about the size of Lake Ontario, but filled with liquid methane and ethane.',
    'Doom Mons': 'A mountain that may be an ice volcano, next to a deep pit.',
    Adiri: 'A bright, hilly region. Huygens landed just off its eastern edge.',
    Belet: 'A sea of sand: dark dunes about 100 m high, in rows hundreds of kilometers long.',
    Sinlap: 'One of the freshest craters on Titan, about 80 km across.',
    'Mithrim Montes': 'Three parallel ridges with the highest known peak on Titan, about 3,300 m.',
    'Vid Flumina': 'A river of methane more than 400 km long that ends in Ligeia Mare.',
  },
  mimas: {
    Herschel:
      'A crater 139 km wide on a moon less than 400 km across. Its walls are about 5 km high and the peak in the middle about 6 km. The impact must have come close to breaking Mimas apart.',
    Arthur: 'The second-largest named crater on Mimas, not half as wide as Herschel.',
    'Ossa Chasma': 'One of the long troughs that cross the cratered ground of Mimas.',
  },
  tethys: {
    Odysseus:
      'A crater 445 km wide, two fifths of the width of Tethys. Its floor has sunk back into shape since the impact and now follows the curve of the moon.',
    'Ithaca Chasma':
      'A canyon that runs almost three quarters of the way around Tethys, about 100 km wide and 3 to 5 km deep.',
    'Scheria Montes': 'The mountains in the middle of Odysseus.',
    Penelope: 'A crater about 208 km wide on the side of Tethys that always faces backward along its orbit.',
    Melanthius: 'A crater about 250 km wide with a group of mountains in the middle.',
  },
  dione: {
    'Padua Chasmata':
      'From afar Voyager saw bright wisps here. Cassini found that they are cliffs of bright ice, where the ground has cracked.',
    'Eurotas Chasmata': 'Part of the network of bright ice cliffs that crosses the darker side of Dione.',
    'Palatine Chasmata': 'Long bright cliffs that reach from the middle of the darker side far to the south.',
    'Janiculum Dorsa':
      'A mountain ridge about 800 km long and 1 to 2 km high. The crust seems to bend under its weight, a hint that the ice below was once warm.',
    Evander: 'An impact basin about 350 km across in the far south.',
    Dido: 'A crater about 122 km wide with a peak in the middle.',
  },
  iapetus: {
    'Toledo Montes':
      'The best-known part of the ridge along the equator of Iapetus. The ridge rises up to 20 km high, and nobody knows for sure how it formed.',
    'Cassini Regio':
      'The dark side of Iapetus, as black as coal, while the other side is as bright as snow. The dark dust probably comes from Phoebe, a moon farther out. Giovanni Cassini noticed in the 1600s that Iapetus fades on one side of its orbit.',
    'Roncevaux Terra': 'The bright icy highlands of the north, on the side that faces backward along the orbit.',
    'Carcassone Montes': 'Peaks on the equator with bright icy sides, in line with the great ridge.',
    Turgis: 'A basin about 580 km wide in the dark region.',
    Engelier: 'A basin about 504 km wide. It wiped out part of its older neighbor Gerin.',
    Abisme: 'The largest named basin on Iapetus, about 770 km across.',
  },
  rhea: {
    Tirawa: 'An impact basin about 360 km across with a line of peaks in the middle.',
    Inktomi: 'A young crater with a splash of bright ice around it. It looks like a splat of paint.',
    Mamaldi: 'A giant old basin, about 480 km across, partly overlapped by Tirawa.',
    Powehiwehi: 'A large old crater with bright cliffs of ice nearby.',
    'Yamsi Chasmata': 'Bright ice cliffs. From far away they looked like thin white wisps.',
  },
  enceladus: {
    'Baghdad Sulcus':
      'One of the four “tiger stripes” at the south pole. Jets of water vapor and ice from an ocean below shoot out of these cracks into space.',
    'Damascus Sulcus': 'The most active of the tiger stripes. Its jets of water and ice feed one of Saturn’s rings.',
    'Cairo Sulcus': 'One of the four tiger stripes that spray water from the ocean under the ice.',
    'Alexandria Sulcus': 'One of the four tiger stripes that spray water from the ocean under the ice.',
    'Labtayt Sulci': 'A canyon about 1 km deep that runs north from the active south pole region.',
    'Samarkand Sulci': 'Bands of ridges and grooves that sliced older craters in two.',
    'Ali Baba':
      'One of the largest craters, its floor pushed up into a dome because the ice below was once warm and soft.',
    Aladdin: 'A crater right next to Ali Baba, also with a dome inside.',
    'Sarandib Planitia': 'A fairly smooth plain crossed by low ridges.',
  },
  miranda: {
    'Verona Rupes':
      'Perhaps the tallest cliff in the solar system: estimates from Voyager 2’s pictures reach 20 km. Gravity is so weak that a stone dropped from there would fall for about 12 minutes.',
    'Inverness Corona':
      'A patch of grooves and ridges with a bright, sharply bent stripe, one of three such patches on Miranda.',
    'Arden Corona': 'One of Miranda’s three coronas: bands of ridges and grooves that run around it like a racetrack.',
    'Elsinore Corona': 'The third of Miranda’s coronas, edged by a wide belt of parallel ridges.',
    Alonso: 'The largest named crater on Miranda, about 25 km wide.',
  },
  ariel: {
    'Kachina Chasmata':
      'The longest named canyon on Ariel, more than 600 km. The ground has split and dropped between two faults.',
    'Kewpie Chasma': 'One of the long canyons that cross Ariel, about 470 km.',
    'Brownie Chasma':
      'A canyon with a smooth floor. Something filled it after it opened, perhaps slush from inside the moon.',
    Yangoor: 'The largest named crater on Ariel, about 78 km wide.',
  },
  umbriel: {
    Wunda:
      'A crater with a bright ring on its floor, the brightest thing on this dark moon. It may be frozen carbon dioxide that collected there.',
    Wokolo: 'The largest named crater on Umbriel, about 208 km wide.',
    Vuver: 'A crater with a bright peak in the middle.',
  },
  titania: {
    'Messina Chasmata':
      'A system of canyons almost 1,500 km long. It probably opened when water inside froze and Titania swelled.',
    Gertrude: 'The largest named crater on the moons of Uranus, about 326 km wide.',
    'Rousillon Rupes': 'A cliff about 400 km long.',
    Ursula: 'A crater about 135 km wide.',
  },
  oberon: {
    Hamlet: 'The largest named crater on Oberon, about 206 km wide, with very dark material on its floor.',
    'Mommur Chasma': 'The one named canyon on Oberon, about 540 km long.',
    Macbeth: 'A crater about 203 km wide.',
    Othello: 'A crater about 114 km wide with dark material on its floor.',
  },
  triton: {
    Hili: 'Voyager 2 saw a geyser here in 1989: nitrogen gas and dark dust rising 8 km before the wind carried it away.',
    Mahilani: 'One of the geysers Voyager 2 caught at work. Its dark plume drifted about 150 km downwind.',
    'Leviathan Patera': 'An ice volcano with a pit about 80 km wide in the middle of a smooth plain.',
    'Bubembe Regio': 'The “cantaloupe” terrain: pits and ridges like the skin of a melon, seen nowhere else.',
    'Ruach Planitia': 'A flat, walled plain that looks like a frozen lake of water ice.',
    'Uhlanga Regio': 'The bright southern region covered with nitrogen frost, where the geysers were seen.',
    'Akupara Maculae': 'Dark spots with bright rims, whose origin is still a puzzle.',
    'Cipango Planum': 'A smooth, young plain, covered by ice that erupted like lava.',
  },
  pluto: {
    'Sputnik Planitia':
      'The left half of Pluto’s heart: a glacier of nitrogen ice about 1,000 km across. It has no craters at all, because the ice slowly churns and renews its surface.',
    'Tombaugh Regio': 'The famous heart, named after Clyde Tombaugh, who discovered Pluto in 1930.',
    'Wright Mons': 'About 150 km wide and 4 km high with a hole in the top. It is probably an ice volcano.',
    'Tenzing Montes': 'Mountains of water ice up to 6 km high, the tallest on Pluto.',
    'Hillary Montes': 'Blocks of water ice up to 3.5 km high at the edge of the nitrogen glacier.',
    'Belton Regio': 'A dark red-brown region along the equator, colored by tar-like organic compounds.',
    'Tartarus Dorsa': 'Rows of blades made of methane ice, hundreds of meters high.',
    'Virgil Fossae': 'Long cracks where water ice with ammonia may have erupted.',
    Burney: 'A large old basin, named after Venetia Burney, who was 11 when she suggested the name Pluto.',
    Elliot: 'A crater named after James Elliot, who led the discovery of Pluto’s atmosphere.',
    'Piccard Mons': 'A second broad mountain with a deep pit in the top, probably another ice volcano.',
  },
  charon: {
    'Kubrick Mons': 'A mountain that stands in a moat, as if it had sunk into the ice around it.',
    'Neverland Regio':
      'The dark red cap at the north pole. Gas that escapes from Pluto freezes here, and sunlight turns it red.',
    'Argo Chasma': 'A canyon about 700 km long, perhaps 9 km deep: one of the deepest known.',
    'Mandjet Chasma': 'Part of the belt of canyons that runs across the whole face of Charon.',
    Dorothy: 'The largest known crater on Charon, near the north pole.',
    'Clarke Montes': 'Mountains rising out of the smooth southern plain.',
    'Caleuche Chasma': 'A deep canyon near the north pole.',
  },
};
