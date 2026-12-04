/* Car Arena maps as data. Positions are in floor pixels of the 1254 px floor art (centre 627,627). props: [type, x, y, size, rotation].
   Types: cup_pink, cup_choc, wedge, donut, lolli, cookie, cookie2, gummy. The start is at pixel (627, ~875): keep it clear.
   look = recolour of the floor art (orig, plum, orange, dark, berry). A new map with its own art only needs a floor image + this block. */
export const MAPS = {
  candy: {
    name: 'Candy Arena', look: 'orig',
    pads: [[334, 329], [918, 329], [341, 910], [913, 910], [253, 994], [1000, 994]],
    props: [
      ['cup_pink', 462, 242, 110, 0], ['wedge', 631, 258, 211, 0], ['donut', 800, 125, 110, 0], ['cup_choc', 795, 237, 110, 0],
      ['lolli', 1039, 212, 87, 0], ['cookie', 1018, 476, 110, 0], ['gummy', 1017, 616, 104, 0], ['cookie2', 1014, 767, 112, 0.3],
      ['donut', 240, 539, 110, 0], ['cup_pink', 232, 673, 110, 0], ['gummy', 233, 806, 104, 0], ['cup_choc', 448, 982, 110, 0],
      ['cookie', 438, 1101, 110, 0], ['wedge', 616, 1017, 211, 3.14159], ['cup_pink', 800, 989, 110, 0], ['cookie', 807, 1101, 110, 0]
    ]
  },
  // Placeholder theme proposal: Strawberry Land = the same floor art recoloured pink, with a different obstacle layout. Real art can replace it later.
  strawberry: {
    name: 'Strawberry Land', look: 'berry', grass: '#e0709a',
    pads: [[627, 220], [250, 330], [1004, 330], [330, 700], [924, 700], [627, 1000]],
    props: [
      ['donut', 430, 200, 110, 0], ['donut', 824, 200, 110, 0], ['wedge', 627, 440, 211, 1.5708], ['lolli', 330, 440, 87, 0],
      ['lolli', 924, 440, 87, 0], ['cookie', 220, 600, 110, 0], ['cookie', 1034, 600, 110, 0], ['gummy', 470, 650, 104, 0],
      ['gummy', 784, 650, 104, 0], ['cup_choc', 250, 880, 110, 0], ['cup_choc', 1004, 880, 110, 0], ['cup_pink', 420, 1040, 110, 0],
      ['cup_pink', 834, 1040, 110, 0], ['cookie2', 627, 1130, 112, 1.5708], ['wedge', 200, 1090, 211, 0.6], ['wedge', 1054, 1090, 211, -0.6]
    ]
  }
};
