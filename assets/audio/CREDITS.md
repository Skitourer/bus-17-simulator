# Sound credits

| File             | Source                                                                                                                                                        | Author           | Licence                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------- |
| `bus-engine.ogg` | [WWS CityBusMANSG220engine.ogg](https://commons.wikimedia.org/wiki/File:WWS_CityBusMANSG220engine.ogg) (Wikimedia Commons), unchanged                         | Work With Sounds | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)     |
| `bus-doors.ogg`  | [WWS CityBusMANSG220dooropeningclosing.ogg](https://commons.wikimedia.org/wiki/File:WWS_CityBusMANSG220dooropeningclosing.ogg) (Wikimedia Commons), unchanged | Work With Sounds | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)     |
| `menu-music.ogg` | [Vintage Menu](https://opengameart.org/content/vintage-menu) (OpenGameArt), as 64 kbit/s Ogg Vorbis                                                           | iamoneabe        | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The menu and the loading screen of the game play `menu-music.ogg` in a loop (`src/common/music.js`), under the volume of the settings (`audio.menuMusicGain`).
The game plays parts of them (the idling loop, the door opening and closing), at a rate that follows the
speed of the bus (`src/hd2d/audio.js`, `audio` group of `src/settings/game.json`).
