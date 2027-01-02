// Made-up game content for `npm run dev:mock`.
export const TIERS = { plankton: 10, tooclever: 15, schooler: 30, rare: 60, deepcut: 80, krillion: 100 } // Krillion's raw scores

const bank = (plankton, tooclever, schooler, rare, deepcut, krillion) =>
  Object.entries({ plankton, tooclever, schooler, rare, deepcut, krillion }).flatMap(([tier, names]) => names.split(', ').map(name => ({ name, tier })))

export const PROMPTS = [
  ['Name a sea creature', bank('Shark, Whale, Dolphin, Fish, Octopus', 'Anglerfish', 'Seahorse, Jellyfish, Squid, Lobster', 'Nautilus, Cuttlefish, Sea cucumber', 'Blobfish, Mantis shrimp', 'Vampire squid')],
  ['Name a type of cheese', bank('Cheddar, Mozzarella, Swiss, Parmesan', 'Limburger', 'Gouda, Brie, Feta, Blue cheese', 'Halloumi, Manchego, Gruyere', 'Epoisses, Taleggio', 'Casu marzu')],
  ['Name something you would find in a toolbox', bank('Hammer, Screwdriver, Wrench, Nails', 'Duct tape', 'Pliers, Tape measure, Drill bit', 'Spirit level, Allen key, Chisel', 'Awl, Plumb bob', 'Feeler gauge')],
  ['Name a city with a famous bridge', bank('San Francisco, London, New York', 'Pisa', 'Sydney, Venice, Paris', 'Porto, Prague, Istanbul', 'Budapest, Mostar', 'Millau')],
  ['Name a board game', bank('Monopoly, Chess, Scrabble, Checkers', 'Mouse Trap', 'Catan, Risk, Cluedo, Sorry', 'Azul, Pandemic, Ticket to Ride', 'Hive, Wingspan', 'Twilight Struggle')],
  ['Name something people collect', bank('Coins, Stamps, Cards, Rocks', 'Bottle caps', 'Vinyl records, Shells, Action figures', 'Matchboxes, Snow globes, Postcards', 'Thimbles, Beer mats', 'Barbed wire')],
  ['Name an extinct animal', bank('Dodo, T-rex, Mammoth, Dinosaur', 'Woolly rhino', 'Sabertooth tiger, Megalodon, Triceratops', 'Thylacine, Great auk, Giant sloth', 'Aurochs, Passenger pigeon', 'Quagga')],
  ['Name a musical instrument', bank('Guitar, Piano, Drums, Violin', 'Didgeridoo', 'Flute, Trumpet, Cello, Saxophone', 'Oboe, Banjo, Bassoon', 'Theremin, Hurdy-gurdy', 'Serpent')],
  ['Name a pasta shape', bank('Spaghetti, Penne, Macaroni', 'Gnocchi', 'Fusilli, Farfalle, Rigatoni', 'Orecchiette, Conchiglie, Bucatini', 'Cavatappi, Strozzapreti', 'Su filindeu')],
  ['Name a kind of hat', bank('Baseball cap, Cowboy hat, Beanie', 'Ushanka', 'Top hat, Beret, Fedora', 'Bowler, Fez, Sombrero', 'Deerstalker, Trilby', 'Pickelhaube')],
]

// The pod everyone who signs up is put in. `skill` leans their answers rarer; `today` is whether they've dived yet.
export const POD = { name: 'The Reef', code: 'REEF42' }
export const MATES = [
  { nickname: 'coral', skill: 0, today: true },
  { nickname: 'finn', skill: 0.25, today: true },
  { nickname: 'barnacle_bob', skill: 0.1, today: true },
  { nickname: 'marina', skill: 0.15, today: false },
]
// Players outside the pod, for the global leaderboard. `days` is how many past days they've dived.
export const STRANGERS = [
  { nickname: 'captain_nemo', skill: 0.4, days: 5 },
  { nickname: 'one_lucky_dive', skill: 0.6, days: 1 },
  { nickname: 'longest_nickname_yet', skill: 0.2, days: 5 },
  { nickname: 'puddle', skill: 0, days: 5 },
  { nickname: 'test', skill: 0.5, days: 5, is_test: true }, // shouldn't show up on it
]
