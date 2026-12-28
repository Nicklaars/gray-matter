// 25 test chambers. Units are metres; coordinates are [x, y, z] grid cells, max corners exclusive.
// Everything is dark (portal-proof) panelling unless painted with white().
// Openings for entry()/exit() are the min corner of a 2 wide x 3 tall hole in the wall layer.
export const LEVELS = [
  { name: 'Threshold', size: [18, 11, 25],
    text: ['Welcome back. You were asleep for a while. Please do not ask how long.', 'White surfaces accept portals. Step in one, step out of the other.'],
    hint: 'Put one portal on the white panel across the goo and the other on the white panel beside you, then walk through.',
    build(b) {
      b.room([2, 4, 5], [10, 9, 23]).goo([2, 11], [10, 18], 4)
        .white([10, 4, 6], [11, 7, 10]).white([3, 4, 23], [8, 7, 24])
        .entry([5, 4, 4], '+z').exit([10, 4, 19], '+x');
    } },
  { name: 'Higher Ground', size: [18, 15, 21],
    text: ['The exit is upstairs. The stairs were removed to save money.'],
    hint: 'From the back of the room you can see the white wall above the ledge. Put a portal there and one next to you.',
    build(b) {
      b.room([2, 2, 5], [10, 13, 19]).dark([2, 2, 14], [10, 8, 19])
        .white([2, 8, 19], [10, 12, 20]).white([1, 2, 6], [2, 5, 11])
        .entry([5, 2, 4], '+z').exit([10, 8, 15], '+x');
    } },
  { name: 'Dead Weight', size: [16, 12, 27],
    text: ['Doors like this one only stay open while something heavy holds the button down.', 'You are heavy, but you are also needed elsewhere. Find a volunteer.'],
    hint: 'Portal up to the ledge, pick up the cube, drop back down and leave it on the button.',
    build(b) {
      b.room([2, 2, 5], [14, 10, 19]).dark([10, 2, 13], [14, 6, 19])
        .white([14, 6, 14], [15, 9, 18]).white([1, 2, 7], [2, 5, 12])
        .cube([12, 6, 16]).button('b1', [6, 2, 13])
        .entry([7, 2, 4], '+z').exit([4, 2, 19], '+z', ['b1']);
    } },
  { name: 'Through the Bars', size: [18, 9, 27],
    text: ['Grating stops you. It does not stop portals. Draw your own conclusions.'],
    hint: 'Shoot the white wall inside the cage through the grating. Both buttons need a cube.',
    build(b) {
      b.room([2, 2, 5], [16, 7, 19]).dark([12, 2, 7], [16, 7, 8]).dark([12, 2, 14], [16, 7, 15])
        .pane([11.95, 2, 8], [12.05, 7, 14], 'grate').white([16, 2, 9], [17, 5, 13]).white([1, 2, 9], [2, 5, 14])
        .cube([14, 2, 11]).cube([4, 2, 7]).button('b1', [5, 2, 16]).button('b2', [9, 2, 16])
        .entry([6, 2, 4], '+z').exit([12, 2, 19], '+z', ['b1', 'b2']);
    } },
  { name: 'Terminal Velocity', size: [21, 22, 32],
    text: ['Portals change your direction. They do not change your speed.', 'In layman\'s terms: fall fast, leave fast.'],
    hint: 'Portal on the high white panel above the entrance, portal on the pit floor. Jump into the pit.',
    build(b) {
      b.room([2, 3, 5], [12, 20, 30]).dark([2, 3, 5], [12, 12, 10]).dark([2, 3, 21], [12, 8, 30])
        .white([2, 2, 10], [12, 3, 21]).white([3, 16, 4], [11, 19, 5]).white([1, 12, 6], [2, 15, 9])
        .entry([6, 12, 4], '+z').exit([12, 8, 25], '+x');
    } },
  { name: 'Clean Slate', size: [12, 10, 32],
    text: ['That shimmering field wipes your portals and destroys any equipment you carry.', 'It is completely safe for people. That is what we tell people.'],
    hint: 'The cube cannot survive the field, but the window is only grating. Link the two rooms by shooting through it.',
    build(b) {
      b.room([2, 2, 5], [10, 7, 14]).room([2, 2, 15], [10, 7, 24])
        .carve([2, 2, 14], [4, 5, 15]).fizzler([2, 2, 14.45], [4, 5, 14.55])
        .carve([6, 3, 14], [9, 6, 15]).pane([6, 3, 14.45], [9, 6, 14.55], 'grate')
        .white([6, 2, 4], [10, 5, 5]).white([10, 2, 17], [11, 5, 21])
        .cube([8, 2, 9]).button('b1', [6, 2, 20])
        .entry([2, 2, 4], '+z').exit([3, 2, 24], '+z', ['b1']);
    } },
  { name: 'Against the Clock', size: [18, 11, 29],
    text: ['This button gives you four seconds. The previous subject asked for five.'],
    hint: 'Set up both portals before you press the button. One end by the pedestal, one across the goo.',
    build(b) {
      b.room([2, 4, 5], [10, 9, 27]).goo([2, 10], [10, 22], 4)
        .white([1, 4, 6], [2, 7, 9]).white([3, 4, 27], [6, 7, 28])
        .pedestal('t1', [4, 4, 8.5], 4)
        .entry([6, 4, 4], '+z').exit([10, 4, 23], '+x', ['t1']);
    } },
  { name: 'Leap of Faith', size: [22, 16, 26],
    text: ['The plate will throw you at a wall. You may wish to do something about the wall.'],
    hint: 'Put a portal on the small panel the plate aims at, and the other on the long panel facing the ledge.',
    build(b) {
      b.room([2, 4, 5], [14, 14, 24]).goo([2, 9], [14, 24], 4).dark([9, 1, 10], [14, 8, 20])
        .white([5, 10, 24], [7, 12, 25]).white([1, 11, 12], [2, 14, 18])
        .plate([6, 4, 7.5], [6, 11, 24], 12)
        .entry([10, 4, 4], '+z').exit([14, 8, 14], '+x');
    } },
  { name: 'First Light', size: [16, 9, 21],
    text: ['This is a thermal beam. Its receiver opens the door. Do not stand between them.', 'Light is very obedient. It goes through portals without complaining.'],
    hint: 'The beam ends on a white panel. Portal there, and a portal opposite the receiver.',
    build(b) {
      b.room([2, 2, 5], [14, 7, 19]).laser([2, 2.5, 17], '+x').receiver('r1', [14, 2.5, 13], '-x')
        .white([14, 2, 16], [15, 4, 18]).white([1, 2, 12], [2, 4, 14])
        .entry([7, 2, 4], '+z').exit([1, 2, 7], '-x', ['r1']);
    } },
  { name: 'Bent Light', size: [17, 11, 27],
    text: ['A cube with a lens inside. It sends the beam wherever it is facing.', 'It faces wherever you were facing. Choose wisely.'],
    hint: 'Fetch the lens cube from the ledge and set it in the beam while you look straight at the receiver.',
    build(b) {
      b.room([2, 2, 5], [14, 9, 19]).dark([2, 2, 14], [6, 5, 19])
        .laser([12, 2.5, 19], '-z').receiver('r1', [2, 2.5, 12], '+x').cube([4, 5, 17], 'lens')
        .white([1, 5, 15], [2, 8, 18]).white([14, 2, 6], [15, 5, 10])
        .entry([8, 2, 4], '+z').exit([7, 2, 19], '+z', ['r1']);
    } },
  { name: 'Hard Light', size: [14, 12, 36],
    text: ['A bridge made of light. It is perfectly solid. Try not to think about it.'],
    hint: 'The bridge hits a white panel. Send it through, out of the panel beside the entrance.',
    build(b) {
      b.room([2, 4, 5], [12, 10, 28]).goo([2, 10], [12, 23], 4)
        .bridge([2, 4.1, 8], '+x').white([12, 4, 7], [13, 6, 9]).white([8, 4, 4], [10, 6, 5])
        .entry([3, 4, 4], '+z').exit([6, 4, 28], '+z');
    } },
  { name: 'What Goes Down', size: [12, 18, 37],
    text: ['What goes down must come up. This is the only law we still obey.'],
    hint: 'Two floor portals: one below where you jump, one just in front of the far ledge. You rise as high as you fell.',
    build(b) {
      b.room([2, 2, 5], [10, 16, 29]).dark([2, 2, 5], [10, 10, 10]).dark([2, 2, 22], [10, 9, 29])
        .white([2, 1, 10], [10, 2, 22]).white([1, 10, 6], [2, 13, 9])
        .entry([5, 10, 4], '+z').exit([5, 9, 29], '+z');
    } },
  { name: 'Going Up', size: [22, 16, 21],
    text: ['The lift runs on light. It will not wait for you, so be on it.'],
    hint: 'Set one portal, stand on the lift, and only then place the second one.',
    build(b) {
      b.room([2, 2, 5], [14, 14, 19]).laser([2, 2.5, 8], '+x').receiver('r1', [2, 2.5, 13.9], '+x')
        .white([14, 2, 7], [15, 4, 9]).white([14, 2, 13], [15, 4, 15])
        .mover([10, 2, 15.6], [13.9, 2.25, 18.6], [0, 6.75, 0], 2.2, ['r1'])
        .entry([1, 2, 10], '+x').exit([14, 9, 16], '+x');
    } },
  { name: 'Special Delivery', size: [18, 11, 27],
    text: ['The button is in a sealed enclosure. The enclosure has a lovely ceiling.'],
    hint: 'One portal on the ceiling above the button, one on the floor out here. Drop the cube in.',
    build(b) {
      b.room([2, 2, 5], [16, 9, 19]).goo([10, 11], [16, 19], 2, 1).dark([12, 1, 14], [14, 2, 16])
        .pane([9.95, 2, 11], [10.05, 9, 19], 'grate').pane([10, 2, 10.95], [16, 9, 11.05], 'grate')
        .white([12, 9, 14], [14, 10, 16]).white([4, 1, 8], [8, 2, 12])
        .button('b1', [13, 2, 15]).cube([8.5, 2, 15])
        .entry([10, 2, 4], '+z').exit([4, 2, 19], '+z', ['b1']);
    } },
  { name: 'Double Duty', size: [18, 11, 21],
    text: ['One cube. Two jobs. We are all being asked to do more with less.'],
    hint: 'The button sits right in the beam. Leave the lens on it facing the low panel, then portal the light up high.',
    build(b) {
      b.room([2, 2, 5], [16, 9, 19]).laser([9, 2.5, 19], '-z').receiver('r1', [2, 6.5, 15], '+x')
        .button('b1', [9, 2, 10]).cube([5, 2, 8], 'lens')
        .white([16, 2, 9], [17, 4, 11]).white([16, 6, 14], [17, 8, 16])
        .entry([4, 2, 4], '+z').exit([1, 2, 11], '-x', ['b1', 'r1']);
    } },
  { name: 'Second Thoughts', size: [16, 16, 32],
    text: ['You only get two portals. Nobody said they had to stay where you put them.'],
    hint: 'The low panel is useful twice: first to climb to the ledge, then to receive the bridge.',
    build(b) {
      b.room([2, 2, 5], [14, 14, 25]).dark([10, 2, 5], [14, 8, 12]).goo([2, 12], [14, 20], 2, 1).dark([2, 2, 20], [14, 8, 25])
        .bridge([10, 2.1, 10], '-x').white([1, 2, 9], [2, 4, 11]).white([14, 8, 6], [15, 12, 10]).white([11, 8, 4], [13, 10, 5])
        .entry([4, 2, 4], '+z').exit([4, 8, 25], '+z');
    } },
  { name: 'Air Mail', size: [25, 15, 26],
    text: ['The button is out there. The cube is in here. The plate does not care who rides it.'],
    hint: 'The plate always throws to the same panel. Portal there, portal above the island, then drop the cube on the plate.',
    build(b) {
      b.room([2, 4, 5], [18, 13, 24]).goo([2, 9], [18, 24], 4).dark([12, 1, 14], [14, 4, 16])
        .plate([6, 4, 7.5], [6, 9, 24], 9).white([5, 8, 24], [7, 10, 25]).white([12, 13, 14], [14, 14, 16])
        .button('b1', [13, 4, 15]).cube([10, 4, 7.5])
        .entry([13, 4, 4], '+z').exit([18, 4, 6], '+x', ['b1']);
    } },
  { name: 'Perpetual Motion', size: [14, 16, 39],
    text: ['Falling is a renewable resource.', 'You can place portals while falling. We recommend it.'],
    hint: 'Loop between the floor and ceiling until you are at full speed, then move the ceiling portal to the high wall.',
    build(b) {
      b.room([2, 4, 5], [12, 13, 31]).goo([2, 10], [12, 24], 4)
        .white([7, 3, 6], [11, 4, 10]).white([7, 13, 6], [11, 14, 10]).white([2, 9, 4], [6, 12, 5])
        .entry([3, 4, 4], '+z').exit([6, 4, 31], '+z');
    } },
  { name: 'Division of Labor', size: [20, 12, 29],
    text: ['Two beams. Two receivers. One of you.'],
    hint: 'Use portals to fetch the lens first. Lens for the near beam, portals for the far one.',
    build(b) {
      b.room([2, 2, 5], [18, 10, 21]).dark([14, 2, 17], [18, 6, 21])
        .laser([18, 2.5, 8], '-x').laser([8, 2.5, 21], '-z').receiver('r1', [2, 2.5, 14], '+x').receiver('r2', [15, 6.5, 21], '-z')
        .white([1, 2, 7], [2, 4, 9]).white([14, 6, 4], [16, 8, 5]).white([18, 6, 18], [19, 9, 20]).white([1, 2, 16], [2, 5, 20])
        .cube([16.2, 6, 19], 'lens')
        .entry([1, 2, 11], '+x').exit([10, 2, 21], '+z', ['r1', 'r2']);
    } },
  { name: 'Second Span', size: [34, 12, 26],
    text: ['A straight line is the shortest path between two points. You will need two of them.'],
    hint: 'Bridge to the island first. From there, move the exit portal to the wall on your right.',
    build(b) {
      b.room([2, 4, 5], [26, 10, 24]).goo([12, 5], [26, 9], 4).goo([2, 9], [26, 19], 4).goo([2, 19], [5, 24], 4).goo([11, 19], [26, 24], 4)
        .dark([22, 1, 17], [26, 4, 24])
        .bridge([2, 4.1, 7], '+x').white([26, 4, 6], [27, 6, 8]).white([7, 4, 4], [9, 6, 5]).white([1, 4, 20], [2, 6, 22])
        .entry([3, 4, 4], '+z').exit([26, 4, 20], '+x');
    } },
  { name: 'Backstop', size: [20, 18, 32],
    text: ['The plate overshoots. Engineering calls this "generous".'],
    hint: 'A bridge that comes out of the floor is a wall. Put one on the island, in your flight path.',
    build(b) {
      b.room([2, 4, 5], [12, 16, 30]).goo([2, 9], [12, 30], 4).dark([5, 1, 17], [12, 4, 22])
        .plate([9, 4, 7.5], [9, 9, 30], 12).bridge([2, 8.1, 26], '+x').white([12, 8, 25], [13, 10, 27]).white([8, 3, 19], [10, 4, 21])
        .entry([4, 4, 4], '+z').exit([12, 4, 18], '+x');
    } },
  { name: 'Carry-On Baggage', size: [12, 20, 41],
    text: ['The button is over there and your cube is over here. Pack light. Then pack heavy.'],
    hint: 'Same trick as before: fall in, rise out. Hold on to the cube and do not let go.',
    build(b) {
      b.room([2, 2, 5], [10, 18, 33]).dark([2, 2, 5], [10, 11, 10]).dark([2, 2, 23], [10, 9, 33])
        .white([2, 1, 10], [10, 2, 23]).white([1, 11, 6], [2, 14, 9])
        .cube([3.5, 11, 8]).button('b1', [4, 9, 29])
        .entry([5, 11, 4], '+z').exit([7, 9, 33], '+z', ['b1']);
    } },
  { name: 'Power Grid', size: [18, 13, 38],
    text: ['The bridge has no power. The light has no direction. You have no excuse.'],
    hint: 'Lens from the ledge, beam to the receiver, receiver powers the bridge, portals carry the bridge.',
    build(b) {
      b.room([2, 4, 5], [16, 11, 30]).goo([2, 14], [16, 26], 4).dark([12, 4, 5], [16, 8, 9])
        .laser([16, 4.5, 12], '-x').receiver('r1', [10, 4.5, 5], '+z').cube([14, 8, 7], 'lens')
        .bridge([2, 4.1, 10], '+x', ['r1']).white([16, 4, 9], [17, 6, 11]).white([6, 4, 4], [8, 6, 5]).white([16, 8, 6], [17, 11, 9])
        .entry([2, 4, 4], '+z').exit([6, 4, 30], '+z');
    } },
  { name: 'Prerequisites', size: [26, 16, 39],
    text: ['Two chambers this time. The budget for walls came through.'],
    hint: 'Chamber one: drop the cube from the ceiling. Chamber two: place the lens, stand on the lift, then finish the beam with portals.',
    build(b) {
      b.room([2, 2, 5], [18, 9, 19]).goo([11, 11], [18, 19], 2, 1).dark([14, 1, 14], [16, 2, 16])
        .pane([10.95, 2, 11], [11.05, 9, 19], 'grate').pane([11, 2, 10.95], [18, 9, 11.05], 'grate')
        .white([14, 9, 14], [16, 10, 16]).white([3, 1, 8], [7, 2, 12]).button('b1', [15, 2, 15]).cube([4, 2, 16])
        .room([2, 2, 21], [18, 14, 37]).carve([8, 2, 19], [10, 5, 21]).door([8, 2, 20], [10, 5, 21], ['b1']).fizzler([8, 2, 19.35], [10, 5, 19.45])
        .checkpoint([8, 2, 21], [10, 5, 22], [9, 2, 21.8], Math.PI)
        .dark([2, 2, 31], [8, 7, 37]).plate([5, 2, 24], [5, 7.9, 33.5], 10).cube([3.5, 7, 35.5], 'lens')
        .laser([12, 2.5, 37], '-z').receiver('r1', [4, 2.5, 31], '-z').white([1, 2, 25], [2, 4, 27]).white([3, 2, 20], [5, 4, 21])
        .mover([14, 2, 24], [17.9, 2.25, 28], [0, 6.75, 0], 2.2, ['r1'])
        .entry([5, 2, 4], '+z').exit([18, 9, 25], '+x');
    } },
  { name: 'Gray Matter', size: [34, 18, 68],
    text: ['This is the last chamber. It uses everything you know.', 'Whatever happens, I want you to know the data has been excellent.'],
    hint: 'Fall and rise. Then one lens for two jobs. Then two spans of light, with the clock started in between.',
    build(b) {
      b.room([2, 2, 5], [10, 16, 29]).dark([2, 2, 5], [10, 10, 10]).dark([2, 2, 22], [10, 9, 29])
        .white([2, 1, 10], [10, 2, 22]).white([1, 10, 6], [2, 13, 9]).entry([5, 10, 4], '+z')
        // chamber two
        .carve([5, 9, 29], [7, 12, 31]).fizzler([5, 9, 29.95], [7, 12, 30.05]).room([2, 9, 31], [16, 16, 45])
        .checkpoint([5, 9, 31], [7, 12, 32], [6, 9, 32], Math.PI)
        .laser([9, 9.5, 45], '-z').button('b1', [9, 9, 36]).cube([4, 9, 38], 'lens').receiver('r1', [2, 13.5, 41], '+x')
        .white([16, 9, 35], [17, 11, 37]).white([16, 13, 40], [17, 15, 42])
        .carve([3, 9, 45], [5, 12, 47]).door([3, 9, 45], [5, 12, 46], ['b1', 'r1']).fizzler([3, 9, 46.4], [5, 12, 46.5])
        // chamber three
        .room([2, 9, 47], [26, 16, 66]).goo([14, 47], [26, 51], 9).goo([2, 51], [26, 66], 9).dark([8, 6, 61], [14, 9, 66]).dark([22, 6, 60], [26, 9, 66])
        .checkpoint([3, 9, 47], [5, 12, 48], [4, 9, 48], Math.PI)
        .bridge([2, 9.1, 49], '+x').white([26, 9, 48], [27, 11, 50]).white([10, 9, 46], [12, 11, 47]).white([1, 9, 63], [2, 11, 65])
        .pedestal('t1', [9, 9, 62], 7).exit([26, 9, 62], '+x', ['t1']);
    } },
];
