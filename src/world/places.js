// Everything here is invented: people, shops and the gang. Coordinates are moved to the closest quiet street corner.

/** The people who give the story missions. */
export const CONTACTS = {
  maya: { name: 'Maya', kind: 'woman', x: -1075, z: -690 },
  bikram: { name: 'Bikram', kind: 'man', x: -600, z: 380 },
};

export const SHOPS = [
  { id: 'food', sign: 'M', name: 'Momo stall', x: -960, z: -650 }, { id: 'food', sign: 'M', name: 'Momo stall', x: 190, z: -980 }, { id: 'food', sign: 'M', name: 'Momo stall', x: 900, z: 540 },
  { id: 'arms', sign: 'G', name: 'Back-room dealer', x: -1230, z: -420 }, { id: 'arms', sign: 'G', name: 'Back-room dealer', x: 640, z: -300 },
  { id: 'clothes', sign: 'C', name: 'Tailor', x: -880, z: -930 }, { id: 'clothes', sign: 'C', name: 'Tailor', x: 420, z: 900 },
  { id: 'paint', sign: 'P', name: 'Workshop', x: -560, z: 420 }, { id: 'paint', sign: 'P', name: 'Workshop', x: 900, z: -1000 },
  { id: 'room', sign: 'R', name: 'Rooftop room', x: -1010, z: -800 },
];

/** Where parcels wait to be delivered, again and again. */
export const DEPOTS = [[-820, -560], [300, -1250], [1100, 300], [-300, 1250], [-1400, 500]];

/** Street races: the course runs through these points; `pace` is the speed of the others on a straight, m/s. */
export const RACES = [
  { id: 'lakes', name: 'Old town sprint', kind: 'bike', entry: 200, pace: 18, via: [[-1000, -700], [-560, -900], [-200, -700], [-690, -200]] },
  { id: 'river', name: 'River run', kind: 'bike', entry: 500, pace: 21, via: [[-400, 660], [300, 900], [900, 540], [420, 240], [-120, 260]] },
  { id: 'wide', name: 'Four wheels', kind: 'car', entry: 800, pace: 21, via: [[640, -300], [900, -1000], [190, -980], [-120, -260], [500, -100]] },
];

/** Corners held by the gang. They come back some time after they were driven off. */
export const HIDEOUTS = [[-1480, -1250], [-120, -260], [760, -760], [1350, 900], [-900, 950], [350, 1500]];

/**
 * Steps: say (who, words), go (a place, maybe within `time` seconds), fight (a group; several numbers are
 * waves), chase (a rider who gets away), lose (the police), heat (the police are called).
 */
export const STORY = [
  { from: 'maya', title: 'Tea and a favour', pay: 300, steps: [
    { say: ['Maya', 'You are back in Kathmandu! Good. My tea delivery never came. Can you fetch it?'] },
    { go: [-690, -690], text: 'Fetch the tea from the depot' }, { say: ['Depot', 'One sack for Maya. Tell her the Black Kites were here again.'] },
    { go: 'maya', text: 'Bring the tea to Maya' }, { say: ['Maya', 'The Black Kites? They want money from every shop in this street now.'] }] },
  { from: 'maya', title: 'Protection money', pay: 450, steps: [
    { say: ['Maya', 'Two of them are waiting round the corner for my money. No guns. Send them home.'] },
    { fight: [2], arms: [null], at: [-1210, -800], text: 'Beat the two collectors' }, { say: ['Maya', 'They ran? Then their boss will hear of you. Be careful.'] }] },
  { from: 'maya', title: 'Stop, thief', pay: 650, steps: [
    { say: ['Maya', 'One of them took my cash box! He is on a scooter. Follow him, quickly!'] },
    { chase: 'scooter', at: [-900, -560], text: 'Stay close to the scooter' }, { fight: [1], arms: [null], here: true, text: 'Take back the cash box' }, { go: 'maya', text: 'Return the cash box' }] },
  { from: 'bikram', title: 'The empty yard', pay: 900, gift: ['pistol', 48], steps: [
    { say: ['Bikram', 'Maya says you can be trusted. The Kites keep stolen bikes in a yard, and three of them are armed.'] },
    { fight: [3], arms: ['pistol'], at: [-1150, 320], text: 'Clear the yard' }, { say: ['Bikram', 'Now the owners can have their bikes back. Take these rounds.'] }] },
  { from: 'bikram', title: 'Three doors', pay: 950, steps: [
    { say: ['Bikram', 'Three shopkeepers will speak up against the gang if my letters reach them before the Kites do.'] },
    { go: [-330, 660], time: 75, text: 'First letter' }, { go: [130, 240], time: 80, text: 'Second letter' }, { go: [-420, -80], time: 95, text: 'Third letter' }] },
  { from: 'bikram', title: 'The storehouse', pay: 1300, gift: ['shotgun', 24], steps: [
    { say: ['Bikram', 'Their guns arrive at a storehouse in the east. Five guards. Use the walls, and reload behind them.'] },
    { fight: [5], arms: ['pistol', 'pistol', 'shotgun'], at: [720, 260], text: 'Take the storehouse' }, { say: ['Bikram', 'A shotgun was in the last box. Keep it.'] }] },
  { from: 'maya', title: 'Wrong friends', pay: 1200, steps: [
    { say: ['Maya', 'Somebody has a list of everyone the Kites pay. It is hidden in the north. Bring it to me.'] },
    { go: [-140, -1400], text: 'Find the list' }, { heat: 3, say: ['Stranger', 'Police! That one there, with the papers!'] }, { lose: true, text: 'Get away from the police' }, { go: 'maya', text: 'Bring the list to Maya' }] },
  { from: 'bikram', title: 'Hold the workshop', pay: 1700, gift: ['rifle', 90], steps: [
    { say: ['Bikram', 'They know who has the list. They are coming here, all of them. Stay with me!'] },
    { fight: [3, 4, 5], arms: ['pistol', 'pistol', 'shotgun', 'rifle'], here: true, text: 'Defend the workshop' }, { say: ['Bikram', 'It is over. For now. One of them dropped a rifle.'] }] },
  { from: 'maya', title: 'The bookkeeper', pay: 2000, steps: [
    { say: ['Maya', 'Their bookkeeper is leaving town with all the money. He knows where Raka hides.'] },
    { chase: 'motorbike', at: [-690, -200], text: 'Stay close to the bookkeeper' }, { fight: [3], arms: ['pistol', 'rifle'], here: true, text: 'Deal with his guards' }, { say: ['Bookkeeper', 'Enough! Raka is by the river, in the south. Let me go!'] }] },
  { from: 'maya', title: 'Raka', pay: 6000, steps: [
    { say: ['Maya', 'So this is the end of the Black Kites, or of us. Come back alive.'] },
    { fight: [5, 4], boss: true, arms: ['rifle', 'pistol', 'shotgun'], at: [420, 1120], text: 'Defeat Raka and the Black Kites' }, { heat: 4, say: ['Raka', 'You will not get out of this street...'] }, { lose: true, text: 'Get away from the police' },
    { go: 'maya', text: 'Go home to Maya' }, { say: ['Maya', 'The shutters are open and nobody is asking for money. The tea is free today. For you, always.'] }] },
];

/** Shirt, trim, trousers. */
export const CLOTHES = [
  ['Green jumper', 0, [0.045, 0.06, 0.055, 0], [0.42, 0.4, 0.36, 0], [0.045, 0.06, 0.11, 0]], ['Red jacket', 450, [0.27, 0.03, 0.025, 0], [0.5, 0.48, 0.44, 0], [0.035, 0.033, 0.032, 0]],
  ['Checked shirt', 600, [0.16, 0.24, 0.33, 2], [0.4, 0.16, 0.05, 0], [0.17, 0.14, 0.095, 0]], ['Black leather', 1200, [0.016, 0.015, 0.015, 0], [0.3, 0.3, 0.3, 0], [0.02, 0.022, 0.03, 0]],
];
export const PAINTS = [['Red', [0.24, 0.016, 0.012]], ['Teal', [0.045, 0.16, 0.19]], ['Night blue', [0.015, 0.035, 0.13]], ['White', [0.55, 0.54, 0.5]], ['Marigold', [0.62, 0.27, 0.015]]];
