import { defaults, type Quiz, type Question } from "../packages/schemas/index";

const rounds: [string, string, [string, string, string, string, string][]][] = [
  ["Dungeons & Dragons General Knowledge", "Tabletop", [
    ["Which die is typically used for an ability check in fifth edition?", "d20", "d4", "d8", "d12"],
    ["What does AC stand for?", "Armor Class", "Action Check", "Adventure Cost", "Attribute Count"],
    ["Which ability generally represents physical power?", "Strength", "Wisdom", "Charisma", "Intelligence"],
    ["Which ability generally represents agility?", "Dexterity", "Constitution", "Strength", "Intelligence"],
    ["Which ability is most associated with physical endurance?", "Constitution", "Dexterity", "Wisdom", "Charisma"],
    ["What is the usual abbreviation for the person running a D&D game?", "DM", "HP", "NPC", "XP"],
    ["Which class is widely associated with Rage?", "Barbarian", "Wizard", "Cleric", "Bard"],
    ["Which class commonly uses Sneak Attack?", "Rogue", "Druid", "Paladin", "Sorcerer"],
    ["Which class typically prepares spells from a spellbook?", "Wizard", "Barbarian", "Monk", "Fighter"],
    ["What does NPC stand for?", "Nonplayer character", "New player campaign", "Narrative progress check", "Neutral party casting"],
  ]],
  ["Monster Identification", "Bestiary", [
    ["Which creature is known for a central eye and several eyestalks?", "Beholder", "Owlbear", "Gelatinous cube", "Griffon"],
    ["Which monster may disguise itself as a treasure chest?", "Mimic", "Banshee", "Harpy", "Wyvern"],
    ["Which monster combines features of an owl and a bear?", "Owlbear", "Griffon", "Cockatrice", "Chimera"],
    ["Which creature is famous for a gaze that turns victims to stone?", "Medusa", "Bugbear", "Wight", "Kobold"],
    ["Which creature is a transparent ooze often found filling corridors?", "Gelatinous cube", "Gargoyle", "Hobgoblin", "Manticore"],
    ["Which aberration is known for tentacles around its mouth and feeding on brains?", "Mind flayer", "Rust monster", "Displacer beast", "Treant"],
    ["Which monster resembles a large feline with two tentacles and a misleading apparent position?", "Displacer beast", "Hell hound", "Winter wolf", "Dire boar"],
    ["Which creature is famous for rapidly regenerating unless harmed by fire or acid?", "Troll", "Goblin", "Ogre", "Satyr"],
    ["Which monster can corrode metal with its antennae?", "Rust monster", "Basilisk", "Drider", "Harpy"],
    ["Which undead spellcaster is commonly associated with a phylactery?", "Lich", "Ghoul", "Wraith", "Skeleton"],
  ]],
  ["Forgotten Realms Lore", "Setting", [
    ["Which city is known as the City of Splendors?", "Waterdeep", "Baldur’s Gate", "Neverwinter", "Luskan"],
    ["What is the name of the vast dungeon beneath Waterdeep?", "Undermountain", "Candlekeep", "Icewind Dale", "Evermeet"],
    ["Who is the famous drow ranger created by R. A. Salvatore?", "Drizzt Do’Urden", "Elminster", "Volo", "Durnan"],
    ["What is the name of Drizzt’s panther companion?", "Guenhwyvar", "Boo", "Icingdeath", "Twinkle"],
    ["Which deity is closely associated with magic and the Weave?", "Mystra", "Tymora", "Tempus", "Kelemvor"],
    ["Which fortress-library lies near the Sword Coast?", "Candlekeep", "Citadel Adbar", "Castle Ravenloft", "Skyhold"],
    ["Which region contains the settlements known as Ten-Towns?", "Icewind Dale", "Chult", "The Dalelands", "Cormyr"],
    ["What is the name of the jungle peninsula containing Port Nyanzaru?", "Chult", "Anauroch", "Thay", "Sembia"],
    ["Which group is known for working against abuses of power and often uses a harp symbol?", "Harpers", "Red Wizards", "Flaming Fist", "Cult of the Dragon"],
    ["Which coastal city is associated with the Flaming Fist mercenary company?", "Baldur’s Gate", "Silverymoon", "Everlund", "Mirabar"],
  ]],
  ["Magic and Spells", "Spellcraft", [
    ["Which school of magic includes Fireball in fifth edition?", "Evocation", "Divination", "Illusion", "Abjuration"],
    ["Which school is associated with gathering hidden information?", "Divination", "Enchantment", "Necromancy", "Transmutation"],
    ["Which school includes many protective spells?", "Abjuration", "Illusion", "Conjuration", "Enchantment"],
    ["Which school includes effects that produce deceptive images?", "Illusion", "Abjuration", "Divination", "Necromancy"],
    ["Which fifth edition spell produces several darts of magical force that normally hit automatically?", "Magic Missile", "Fire Bolt", "Shocking Grasp", "Ray of Frost"],
    ["What is a spell that can be cast without expending a spell slot usually called?", "Cantrip", "Saving throw", "Feat", "Ritual component"],
    ["Which school includes spells that alter physical properties?", "Transmutation", "Divination", "Abjuration", "Necromancy"],
    ["Which spell is designed to interrupt another creature casting a spell?", "Counterspell", "Mage Armor", "Feather Fall", "Light"],
    ["Which spell creates an invisible spectral hand to manipulate objects?", "Mage Hand", "Guidance", "Thaumaturgy", "Resistance"],
    ["Which spell slows the fall of creatures?", "Feather Fall", "Fly", "Longstrider", "Jump"],
  ]],
  ["General Fantasy Trivia", "Fantasy", [
    ["In Greek mythology, which creature was housed in the Labyrinth of Crete?", "Minotaur", "Centaur", "Sphinx", "Pegasus"],
    ["Which mythical bird is famous for rising from its ashes?", "Phoenix", "Roc", "Griffin", "Harpy"],
    ["What name is commonly given to a creature with an eagle’s head and a lion’s body?", "Griffin", "Centaur", "Kraken", "Selkie"],
    ["What creature is traditionally half human and half horse?", "Centaur", "Mermaid", "Minotaur", "Sphinx"],
    ["What is the name of the winged horse in Greek mythology?", "Pegasus", "Cerberus", "Hydra", "Chimera"],
    ["Which sea monster is associated with Scandinavian folklore?", "Kraken", "Basilisk", "Unicorn", "Banshee"],
    ["What sword is most famously associated with King Arthur?", "Excalibur", "Durendal", "Gram", "Joyeuse"],
    ["Who is the wizard most famously associated with King Arthur?", "Merlin", "Prospero", "Circe", "Morgana the Red"],
    ["Which creature is traditionally described as a horse with a single horn?", "Unicorn", "Hippogriff", "Sleipnir", "Manticore"],
    ["Which dog guards the underworld in Greek mythology?", "Cerberus", "Fenrir", "Orthrus", "Argos"],
  ]],
];

export const demoQuizzes: Quiz[] = rounds.map(([title,category,items]) => ({
  title, category, difficulty: "Medium", description: "Sample quiz for the PopQuiz demo campaign.", tags: ["demo"],
  settings: { ...defaults },
  questions: items.map(([text, answer, ...wrong], index) => {
    const options = [...wrong];
    options.splice(index % 4, 0, answer);
    return { id: "q" + (index + 1), text, options: options as Question["options"], correct: (["A","B","C","D"] as const)[index % 4],
      explanation: "", difficulty: "Medium", source: "", image: "", seconds: 30, points: 1000 };
  }),
}));
